import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

from scripts import refresh


def repository(name, **flags):
    return dict(full_name='org/' + name, html_url='https://github.com/org/' + name,
                default_branch='main', visibility='public', private=False, archived=False) | flags


class BranchRefresh(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.data = Path(directory.name)
        self.repos = [repository('widgets'), repository('empty'), repository('archived', archived=True),
                      repository('private', private=True, visibility='private')]
        self.client = Mock()
        self.client.paginate.side_effect = lambda path: [] if 'empty' in path else [
            {'name': 'main', 'commit': {'sha': 'base'}, 'protected': True},
            {'name': 'feature/test', 'commit': {'sha': 'tip'}, 'protected': False}]
        self.client.graphql.return_value = {'data': {'repository': {
            'commit0': {'oid': 'base', 'committedDate': '2025-01-01T00:00:00Z'},
            'commit1': {'oid': 'tip', 'committedDate': '2025-01-01T00:00:00Z',
                        'author': {'user': {'login': 'alice'}}, 'committer': {'name': 'Bob'}},
            'base': {'comparison1': {'baseTarget': {'oid': 'base'}, 'headTarget': {'oid': 'tip'},
                                     'aheadBy': 1, 'behindBy': 3}},
        }}}

    def collect(self, failed=False):
        def pages(path, field=None):
            if path == 'orgs/org/teams/team/repos':
                return [self.repos]
            if path.endswith('/actions/workflows'):
                return [[]]
            raise AssertionError(path)

        with patch.object(refresh, 'DATA', self.data), patch.object(refresh, 'pages', side_effect=pages), \
                patch.dict('os.environ', NIGHTWATCH_TEAM='org/team', NIGHTWATCH_INVENTORY=''), \
                patch.object(refresh.scanner, 'find_token', return_value='test-token'), \
                patch.object(refresh.scanner, 'GitHub', return_value=self.client), \
                patch('sys.stdout', new_callable=io.StringIO), patch('sys.stderr', new_callable=io.StringIO):
            self.assertEqual(refresh.refresh(), failed)
        script = (self.data / 'snapshot.js').read_text()
        self.assertNotIn('test-token', script)
        self.assertNotIn('raw API failure', script)
        snapshot = json.loads(script[len(refresh.SNAPSHOT_PREFIX):].strip().rstrip(';'))
        return {r['name']: r for r in snapshot['repos']}

    def test_only_discovered_public_repos_including_those_without_workflows(self):
        results = self.collect()
        self.assertEqual([call.args[0] for call in self.client.paginate.call_args_list],
                         ['/repos/org/widgets/branches', '/repos/org/empty/branches'])
        self.assertEqual(set(results), {'org/widgets', 'org/empty'})
        self.assertEqual(results['org/empty']['branchScan']['branches'], [])
        scan = results['org/widgets']['branchScan']
        self.assertEqual(scan['default'], 'main')
        main, feature = scan['branches']
        self.assertTrue(main['protected'])
        self.assertEqual((feature['branch'], feature['ahead'], feature['behind']), ('feature/test', 1, 3))
        self.assertEqual((feature['author'], feature['committer']), ('alice', 'Bob'))

    def test_unknown_comparison_preserves_tip_and_workflow_coverage(self):
        self.client.graphql.return_value['data']['repository']['base'] = None
        result = self.collect()['org/widgets']
        feature = result['branchScan']['branches'][1]
        self.assertIsNone(feature['ahead'])
        self.assertIsNotNone(feature['age_days'])
        self.assertNotIn('stale', result)

    def test_rate_limit_preserves_previous_branches_and_marks_unattempted_repos(self):
        previous = self.collect()
        self.client.paginate.side_effect = refresh.scanner.GitHubError('raw API failure', fatal=True)
        results = self.collect(failed=True)
        for name, repo in results.items():
            self.assertEqual(repo['branchScan'], dict(previous[name]['branchScan'], incomplete=True))
            self.assertNotIn('stale', repo)

    def test_workflow_failure_does_not_discard_fresh_branches(self):
        with patch.object(refresh, 'scan', side_effect=RuntimeError('raw API failure')):
            results = self.collect(failed=True)
        self.assertTrue(results['org/widgets']['stale'])
        self.assertEqual(len(results['org/widgets']['branchScan']['branches']), 2)
