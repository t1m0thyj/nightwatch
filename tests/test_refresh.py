import json
import unittest
from unittest.mock import patch

from scripts.refresh import discover, recent_runs, run_queries, scan, workflow_triggers


class WorkflowScope(unittest.TestCase):
    def test_mixed_workflows_query_only_background_events(self):
        for source in ['on: [pull_request, schedule]', "on:\n  pull_request:\n  schedule:\n    - cron: '0 3 * * *'"]:
            self.assertEqual(run_queries(workflow_triggers(source)), ['?event=schedule'])
        self.assertEqual(run_queries(workflow_triggers("on:\n  push:\n    tags: ['v*']\n  release:")),
                         ['?event=push', '?event=release'])

    def test_pr_only_and_reusable_workflows_have_no_queries(self):
        for source in ['on: pull_request', 'on: [pull_request, merge_group]', 'on: pull_request_target', 'on: workflow_call']:
            self.assertEqual(run_queries(workflow_triggers(source)), [])

    def test_push_runs_are_skipped_when_the_workflow_also_runs_as_a_pr_check(self):
        for pr_event in ['pull_request', 'pull_request_target', 'merge_group']:
            self.assertEqual(run_queries(workflow_triggers(f'on: [push, {pr_event}]')), [])
            self.assertEqual(run_queries(workflow_triggers(f'on: [push, {pr_event}, schedule]')), ['?event=schedule'])

    def test_runs_from_pr_events_and_feature_branches_are_not_counted(self):
        def run(i, event, branch):
            return dict(id=i, run_number=i, created_at=f'2026-12-{20 - i:02d}T02:00:00Z', event=event, head_branch=branch,
                        conclusion='failure', status='completed', html_url='https://github.com/example/repo')
        batch = [run(1, 'push', 'feature'), run(2, 'pull_request', 'feature'), run(3, 'push', 'v1.0.0'),
                 run(4, 'push', 'main'), run(5, 'issues', 'main')]
        counted = lambda r: r['event'] != 'push' or r['branch'] in {'main', 'v1.0.0'}
        with patch('scripts.refresh.pages', return_value=[batch]):
            history, latest, decisive = recent_runs('example/repo', 1, '2026-12-01', ['?event=push', '?event=issues'], counted)
        self.assertEqual([r['id'] for r in history], [3, 4, 5])
        self.assertEqual((latest['id'], decisive['id']), (3, 3))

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
            ('mixed', 'disabled_inactivity', '[schedule, pull_request]'),
            ('enabled', 'active', 'schedule'),
            ('pr-only', 'active', 'pull_request'),
            ('unused-push', 'active', 'push'),
        ]
        workflows, entries = [], []
        for i, (name, state, triggers) in enumerate(cases):
            workflows.append(dict(id=i, name=name, state=state, path=f'.github/workflows/{name}.yml',
                                  html_url=f'https://github.com/example/repo/actions/workflows/{name}.yml'))
            entries.append({'name': name + '.yml', 'object': {'text': 'on: ' + triggers}})
        repo = dict(full_name='example/repo', private=False, archived=False, visibility='public', default_branch='main')
        metadata = {'data': {'repository': {'object': {'entries': entries}, 'refs': {'nodes': []}}}}
        fake_pages = lambda path, field=None: [[]] if '/branches' in path else [workflows]
        with patch('scripts.refresh.pages', side_effect=fake_pages), patch('scripts.refresh.api', return_value=metadata), \
                patch('scripts.refresh.recent_runs', return_value=([], None, None)):
            result = scan(repo, '2026-12-01')
        self.assertEqual([(w['name'], w['state']) for w in result['workflows']],
                         [('nightly', 'disabled_inactivity'), ('mixed', 'disabled_inactivity'), ('enabled', 'active')])
        self.assertEqual(result['workflows'][1]['events'], ['schedule'])
        self.assertEqual(result['excluded'], 2)
        self.assertIsNone(result['workflows'][0]['latest'])

    def test_scan_counts_pushes_to_default_protected_and_tag_refs_only(self):
        def run(i, event, branch):
            return dict(id=i, run_number=i, created_at=f'2026-12-{20 - i:02d}T02:00:00Z', event=event, head_branch=branch,
                        conclusion='failure', status='completed', html_url='https://github.com/example/repo')
        runs = [run(1, 'push', 'feature'), run(2, 'push', 'v3.x/master'), run(3, 'push', 'v1.0.0'), run(4, 'push', 'main')]
        workflow = dict(id=7, name='ci', state='active', path='.github/workflows/ci.yml', html_url='https://github.com/example/repo')

        def fake_pages(path, field=None):
            if '/branches?protected=true' in path:
                return [[{'name': 'main'}, {'name': 'v3.x/master'}]]
            return [runs] if '/runs?event=push' in path else [[workflow]]
        entries = [{'name': 'ci.yml', 'object': {'text': 'on: push'}}]
        metadata = {'data': {'repository': {'object': {'entries': entries}, 'refs': {'nodes': [{'name': 'v1.0.0'}]}}}}
        repo = dict(full_name='example/repo', private=False, archived=False, visibility='public', default_branch='main')
        with patch('scripts.refresh.pages', side_effect=fake_pages), patch('scripts.refresh.api', return_value=metadata):
            result = scan(repo, '2026-12-01')
        self.assertEqual([r['branch'] for r in result['workflows'][0]['runs']], ['v3.x/master', 'v1.0.0', 'main'])
        self.assertEqual(result['workflows'][0]['events'], ['push'])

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
