import json
import unittest
from unittest.mock import patch

from scripts.refresh import discover, recent_runs, scan, track, workflow_events


class WorkflowScope(unittest.TestCase):
    def test_excludes_mixed_schedules_and_checks(self):
        for source in ['on: [pull_request, schedule]', "on:\n  pull_request:\n  schedule:\n    - cron: '0 3 * * *'"]:
            self.assertFalse(track('audit.yml', workflow_events(source)))

    def test_keeps_project_maintenance_even_with_pr_activity(self):
        self.assertTrue(track('.github/workflows/board.yml',
                              ['issues', 'pull_request_target'], seen_on_pr=True, include_workflows={'.github/workflows/board.yml'}))

    def test_push_workflow_observed_on_pr_is_hidden(self):
        self.assertFalse(track('lint.yml', ['push'], seen_on_pr=True))
        self.assertTrue(track('publish.yml', ['push']))
        self.assertFalse(track('shared.yml', ['workflow_call']))

    def test_public_inventory_fails_closed_on_unknown_visibility(self):
        rows = [{'private': False, 'visibility': 'public', 'archived': False}, {'private': True, 'visibility': 'private'},
                {'private': False, 'visibility': 'internal'}, {'private': False}]
        with patch('scripts.refresh.pages', return_value=[rows]):
            self.assertEqual(discover('example/team', ''), rows[:1])

    def test_discovery_skips_private_and_archived_repositories_in_both_inventory_modes(self):
        active = dict(full_name='example/active', archived=False, private=False, visibility='public')
        archived = dict(active, full_name='example/archived', archived=True)
        private = dict(active, full_name='example/private', private=True, visibility='private')
        rows = [active, archived, private]
        with patch('scripts.refresh.pages', return_value=[rows]):
            self.assertEqual(discover('example/team', ''), [active])
        inventory = json.dumps({'team': 'example/team', 'repositories': [r['full_name'] for r in rows]})
        with patch('scripts.refresh.api', side_effect=rows):
            self.assertEqual(discover('example/team', inventory), [active])

    def test_scan_distinguishes_inactivity_from_manual_disablement_and_run_results(self):
        cases = [
            ('nightly', 'disabled_inactivity', '[schedule, workflow_dispatch]'),
            ('manual', 'disabled_manually', 'schedule'),
            ('removed-schedule', 'disabled_inactivity', 'push'),
            ('pr-check', 'disabled_inactivity', '[schedule, pull_request]'),
            ('enabled', 'active', 'schedule'),
        ]
        workflows, entries = [], []
        for i, (name, state, triggers) in enumerate(cases):
            workflows.append(dict(id=i, name=name, state=state, path=f'.github/workflows/{name}.yml',
                                  html_url=f'https://github.com/example/repo/actions/workflows/{name}.yml'))
            entries.append({'name': name + '.yml', 'object': {'text': 'on: ' + triggers}})
        repo = dict(full_name='example/repo', private=False, archived=False, visibility='public', default_branch='main')
        metadata = {'data': {'repository': {'object': {'entries': entries}, 'pullRequests': {'nodes': []}}}}
        with patch('scripts.refresh.pages', return_value=[workflows]), patch('scripts.refresh.api', return_value=metadata), \
                patch('scripts.refresh.recent_runs', return_value=([], None, None)):
            result = scan(repo, '2026-12-01', set())
        self.assertEqual([(w['name'], w['state']) for w in result['workflows']],
                         [('nightly', 'disabled_inactivity'), ('enabled', 'active')])
        self.assertIsNone(result['workflows'][0]['latest'])

    def test_failed_manual_dispatches_are_skipped_before_selecting_workflow_status(self):
        def run(i, event, result, at):
            return dict(id=i, run_number=i, created_at=at, event=event, conclusion=result,
                        status='completed', html_url='https://github.com/example/repo')

        manual = run(4, 'workflow_dispatch', 'failure', '2026-12-09T03:00:00Z')
        timeout = run(3, 'workflow_dispatch', 'timed_out', '2026-12-09T02:00:00Z')
        nightly = run(2, 'schedule', 'failure', '2026-11-28T02:00:00Z')
        with patch('scripts.refresh.pages', return_value=[[manual, timeout], [nightly]]):
            history, latest, decisive = recent_runs('example/repo', 1, '2026-12-01')
        self.assertEqual(history, [])
        self.assertEqual((latest['id'], decisive['id']), (2, 2))

        passed = run(1, 'workflow_dispatch', 'success', '2026-12-08T02:00:00Z')
        with patch('scripts.refresh.pages', return_value=[[manual, passed]]):
            history, latest, decisive = recent_runs('example/repo', 1, '2026-12-01')
        self.assertEqual([r['id'] for r in history], [1])
        self.assertEqual((latest['id'], decisive['id']), (1, 1))

        with patch('scripts.refresh.pages', return_value=[[manual]]):
            self.assertEqual(recent_runs('example/repo', 1, '2026-12-01'), ([], None, None))

    def test_skipped_run_does_not_clear_an_older_failure(self):
        def run(i, day, result):
            return dict(id=i, run_number=i, created_at=day+'T02:00:00Z', event='schedule',
                        conclusion=result, status='completed', html_url='https://github.com/example/repo')
        batch = [run(3, '2026-12-10', 'skipped'), run(2, '2026-11-01', 'startup_failure'),
                 run(1, '2026-10-30', 'success')]
        with patch('scripts.refresh.pages', return_value=[batch]):
            history, latest, decisive = recent_runs('example/repo', 1, '2026-12-01')
        self.assertEqual([r['id'] for r in history], [3])
        self.assertEqual(latest['result'], 'skipped')
        self.assertEqual(decisive['result'], 'startup_failure')


if __name__ == '__main__':
    unittest.main()
