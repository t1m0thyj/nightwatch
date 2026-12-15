import unittest
from unittest.mock import patch

from scripts.refresh import discover, recent_runs, track, workflow_events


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
        rows = [{'private': False, 'visibility': 'public'}, {'private': True, 'visibility': 'private'},
                {'private': False, 'visibility': 'internal'}, {'private': False}]
        with patch('scripts.refresh.pages', return_value=[rows]):
            self.assertEqual(discover('example/team', True, ''), rows[:1])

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
