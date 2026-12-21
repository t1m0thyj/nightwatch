import io
import json
from datetime import datetime, timedelta, timezone
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError, URLError

from scripts import branches as scanner


NOW = datetime(2026, 10, 26, 12, tzinfo=timezone.utc)


def repository(name="acme/widgets", **overrides):
    return dict(full_name=name, html_url="https://github.com/" + name,
                default_branch="main", archived=False, **overrides)


def branch(name, sha, protected=False):
    return {"name": name, "commit": {"sha": sha}, "protected": protected}


def commit(days=100, author="alice", committer="bob"):
    stamp = (NOW - timedelta(days=days)).isoformat()
    return {"oid": "tip", "committedDate": stamp, "authoredDate": stamp,
            "author": {"name": "Alice", "user": {"login": author} if author else None},
            "committer": {"name": "Bob", "user": {"login": committer} if committer else None}}


def batch_response(variables, base_sha="base"):
    repository_data = {"base": {}}
    for key, sha in variables.items():
        if not key.startswith("sha"):
            continue
        index = key[3:]
        repository_data["commit" + index] = dict(commit(0 if sha == base_sha else 91), oid=sha)
        if "head" + index in variables:
            repository_data["base"]["comparison" + index] = {
                "aheadBy": 4, "behindBy": 8,
                "baseTarget": {"oid": base_sha}, "headTarget": {"oid": sha},
            }
    return {"data": {"repository": repository_data}}


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.api = scanner.GitHub("test-token")

    def test_pagination_does_not_stop_at_first_hundred(self):
        self.api.get = Mock(side_effect=[list(range(100)), [100]])
        self.assertEqual(list(self.api.paginate("/repos")), list(range(101)))
        self.assertEqual(self.api.get.call_args_list[1].kwargs, {"per_page": 100, "page": 2})

    def test_pagination_handles_exactly_one_full_page(self):
        self.api.get = Mock(side_effect=[list(range(100)), []])
        self.assertEqual(len(list(self.api.paginate("/repos"))), 100)

    def test_get_sends_auth_and_query(self):
        response = Mock()
        response.__enter__ = Mock(return_value=io.BytesIO(b'{"ok": true}'))
        response.__exit__ = Mock(return_value=False)
        self.api.opener.open = Mock(return_value=response)
        self.assertEqual(self.api.get("/repos", page=2), {"ok": True})
        request = self.api.opener.open.call_args.args[0]
        self.assertEqual(request.full_url, "https://api.github.com/repos?page=2")
        self.assertEqual(request.get_header("Authorization"), "Bearer test-token")

    def test_rate_limits_are_fatal_and_report_reset(self):
        error = HTTPError("https://api.github.com/repos", 403, "Forbidden",
                          {"X-RateLimit-Remaining": "0", "X-RateLimit-Reset": "1793016000"},
                          io.BytesIO(b'{"message":"API rate limit exceeded"}'))
        self.api.opener.open = Mock(side_effect=error)
        with self.assertRaises(scanner.GitHubError) as caught:
            self.api.get("/repos")
        self.assertTrue(caught.exception.fatal)
        self.assertIn("Resets at", str(caught.exception))
        self.assertEqual(self.api.opener.open.call_count, 1)

    @patch.object(scanner.time, "sleep")
    def test_transient_network_failures_retry(self, sleep):
        self.api.opener.open = Mock(side_effect=URLError("offline"))
        with self.assertRaises(scanner.GitHubError):
            self.api.get("/repos")
        self.assertEqual(self.api.opener.open.call_count, 3)
        self.assertEqual(sleep.call_count, 2)

    def test_redirects_cannot_forward_auth(self):
        self.assertIsNone(scanner.NoRedirect().redirect_request(None, None, 302, "", {}, "https://other.test"))

    def graphql_response(self, payload):
        response = Mock()
        response.__enter__ = Mock(return_value=io.BytesIO(json.dumps(payload).encode()))
        response.__exit__ = Mock(return_value=False)
        self.api.opener.open = Mock(return_value=response)

    def test_graphql_posts_query_and_variables_to_correct_endpoint(self):
        self.graphql_response({"data": {"repository": {}}})
        self.api.graphql("query { repository { name } }", {"owner": "acme"})
        request = self.api.opener.open.call_args.args[0]
        self.assertEqual(request.full_url, "https://api.github.com/graphql")
        self.assertEqual(request.get_method(), "POST")
        self.assertEqual(request.get_header("Content-type"), "application/json")
        self.assertEqual(json.loads(request.data)["variables"], {"owner": "acme"})
        enterprise = scanner.GitHub("test", "https://github.example.test/api/v3/")
        self.assertEqual(enterprise.graphql_url, "https://github.example.test/api/graphql")

    def test_graphql_preserves_partial_data_and_errors(self):
        payload = {"data": {"repository": {"commit0": commit()}},
                   "errors": [{"message": "Comparison unavailable", "path": ["repository", "base"]}]}
        self.graphql_response(payload)
        self.assertEqual(self.api.graphql("query", {}), payload)

    def test_graphql_rate_limit_in_http_200_is_fatal(self):
        self.graphql_response({"data": None, "errors": [{"type": "RATE_LIMITED", "message": "Quota exhausted"}]})
        with self.assertRaises(scanner.GitHubError) as caught:
            self.api.graphql("query", {})
        self.assertTrue(caught.exception.fatal)

    def test_graphql_resource_failure_requests_smaller_batch(self):
        self.graphql_response({"data": None, "errors": [{"message": "Query timed out"}]})
        with self.assertRaises(scanner.GitHubError) as caught:
            self.api.graphql("query", {})
        self.assertTrue(caught.exception.retry_smaller)
        self.assertFalse(caught.exception.fatal)

    def test_graphql_schema_error_is_not_retried_as_a_timeout(self):
        self.graphql_response({"errors": [{"message": "Field compare does not exist"}]})
        with self.assertRaises(scanner.GitHubError) as caught:
            self.api.graphql("query", {})
        self.assertFalse(caught.exception.retry_smaller)

    def test_graphql_gateway_timeout_does_not_repeat_the_same_large_query(self):
        self.api.opener.open = Mock(side_effect=HTTPError(
            "https://api.github.com/graphql", 504, "Gateway Timeout", {}, io.BytesIO(b"{}")))
        with self.assertRaises(scanner.GitHubError) as caught:
            self.api.graphql("query", {})
        self.assertTrue(caught.exception.retry_smaller)
        self.assertEqual(self.api.opener.open.call_count, 1)


class ScanTests(unittest.TestCase):
    def setUp(self):
        self.api = Mock()
        self.api.paginate.return_value = [branch("main", "base", True), branch("feature", "tip")]
        self.api.graphql.side_effect = lambda query, variables: batch_response(variables)

    def scan(self, repositories=None):
        return scanner.scan_repositories(self.api, repositories or [repository()], NOW)

    def test_comparison_direction_and_shared_tips_are_batched(self):
        self.api.paginate.return_value = [branch("main", "base", True), branch("feature/a#b", "tip"),
                                          branch("alias", "tip"), branch("same-as-main", "base")]
        result = self.scan()
        self.assertEqual(result["errors"], [])
        main, feature, alias, same = result["scans"]["acme/widgets"]["branches"]
        self.assertTrue(main["protected"])
        self.assertEqual(main["branch"], result["scans"]["acme/widgets"]["default"])
        self.assertEqual(main["ahead"], 0)
        self.assertEqual((feature["ahead"], feature["behind"]), (4, 8))
        self.assertEqual(feature["age_days"], 91)
        self.assertEqual(feature["branch"], "feature/a#b")
        self.assertEqual((feature["author"], feature["committer"]), ("alice", "bob"))
        self.assertEqual(alias["ahead"], 4)
        self.assertEqual(same["ahead"], 0)
        self.assertEqual(self.api.graphql.call_count, 1)
        self.api.get.assert_not_called()  # No REST commit or compare requests.
        query, variables = self.api.graphql.call_args.args
        self.assertEqual(variables["base"], "refs/heads/main")
        self.assertEqual(variables["head1"], "refs/heads/feature/a#b")
        self.assertNotIn("sha2", variables)  # Shared tips need only one lookup.
        self.assertIn("base: ref(qualifiedName: $base)", query)
        self.assertIn("comparison1: compare(headRef: $head1)", query)

    def test_205_distinct_tips_use_three_graphql_calls_and_paginate_protection(self):
        api = scanner.GitHub("test")
        branches = [branch("main", "base", True)] + [branch("feature" + str(i), "tip" + str(i)) for i in range(204)]
        api.get = Mock(side_effect=[branches[:100], branches[100:200], branches[200:]])
        api.graphql = Mock(side_effect=lambda query, variables: batch_response(variables))
        result = scanner.scan_repositories(api, [repository()], NOW)
        self.assertEqual(len(result["scans"]["acme/widgets"]["branches"]), 205)
        self.assertEqual(result["errors"], [])
        self.assertEqual(api.graphql.call_count, 3)
        self.assertEqual(api.get.call_count, 3)
        self.assertTrue(all(call.args[0] == "/repos/acme/widgets/branches" for call in api.get.call_args_list))

    def test_failed_compare_keeps_branch_with_unknown_ahead(self):
        def response(query, variables):
            result = batch_response(variables)
            result["data"]["repository"]["base"]["comparison1"] = None
            return result
        self.api.graphql.side_effect = response
        result = self.scan()
        row = result["scans"]["acme/widgets"]["branches"][1]
        self.assertIsNone(row["ahead"])
        self.assertEqual(row["age_days"], 91)
        self.assertIn("no common ancestor", result["errors"][0])
        self.assertEqual(len(result["errors"]), 1)

    def test_failed_commit_keeps_unknown_age_and_still_compares(self):
        def response(query, variables):
            result = batch_response(variables)
            result["data"]["repository"]["commit1"] = None
            result["errors"] = [{"message": "Tip unavailable", "path": ["repository", "commit1"]}]
            return result
        self.api.graphql.side_effect = response
        result = self.scan()
        row = result["scans"]["acme/widgets"]["branches"][1]
        self.assertIsNone(row["age_days"])
        self.assertEqual(row["ahead"], 4)
        self.assertTrue(any("Tip unavailable" in error for error in result["errors"]))

    def test_inaccessible_repository_does_not_hide_other_repositories(self):
        self.api.paginate.side_effect = [scanner.GitHubError("Forbidden"), [branch("main", "base")]]
        result = self.scan([repository(), repository("acme/other")])
        self.assertEqual(result["failed_repos"], {"acme/widgets"})
        self.assertEqual(result["scans"]["acme/other"]["branches"][0]["branch"], "main")
        self.assertEqual(len(result["errors"]), 1)

    def test_rate_limit_stops_scan_and_preserves_collected_rows(self):
        self.api.paginate.return_value.append(branch("next-batch", "tip2"))
        self.api.graphql.side_effect = [batch_response({"sha0": "base", "sha1": "tip", "head1": "refs/heads/feature"}),
                                        scanner.GitHubError("Rate limit", fatal=True)]
        with patch.object(scanner, "BATCH_SIZE", 2):
            result = self.scan([repository(), repository("acme/other")])
        self.assertEqual(result["failed_repos"], {"acme/widgets", "acme/other"})
        self.assertEqual(self.api.paginate.call_count, 1)
        self.assertEqual(len(result["scans"]["acme/widgets"]["branches"]), 3)
        self.assertEqual(result["scans"]["acme/widgets"]["branches"][1]["age_days"], 91)
        self.assertIsNone(result["scans"]["acme/widgets"]["branches"][2]["age_days"])
        self.assertIn("Scan stopped early", result["errors"][-1])

    def test_missing_default_is_reported_and_empty_repo_is_valid(self):
        self.api.paginate.side_effect = [[branch("feature", "tip")], []]
        result = self.scan([repository(), repository("acme/empty")])
        self.assertIsNone(result["scans"]["acme/widgets"]["branches"][0]["ahead"])
        self.assertEqual(len(result["errors"]), 1)
        self.assertIn("default branch unavailable", result["errors"][0])
        self.assertEqual(self.api.graphql.call_count, 1)
        self.assertNotIn("$base", self.api.graphql.call_args.args[0])

    def test_moving_refs_do_not_mix_metadata_and_comparison_counts(self):
        for moved in ["baseTarget", "headTarget"]:
            def response(query, variables):
                result = batch_response(variables)
                result["data"]["repository"]["base"]["comparison1"][moved]["oid"] = "new-sha"
                return result
            self.api.graphql.side_effect = response
            with self.subTest(moved=moved):
                result = self.scan()
                self.assertIsNone(result["scans"]["acme/widgets"]["branches"][1]["ahead"])
                self.assertEqual(result["scans"]["acme/widgets"]["branches"][1]["age_days"], 91)
                self.assertIn("Branch moved", result["errors"][0])

    def test_resource_failure_splits_the_batch_and_preserves_all_results(self):
        original = self.api.graphql.side_effect
        calls = 0

        def response(query, variables):
            nonlocal calls
            calls += 1
            if calls == 1:
                raise scanner.GitHubError("Query timed out", retry_smaller=True)
            return original(query, variables)
        self.api.graphql.side_effect = response
        result = self.scan()
        self.assertEqual(result["errors"], [])
        self.assertEqual(self.api.graphql.call_count, 3)
        self.assertEqual([row["ahead"] for row in result["scans"]["acme/widgets"]["branches"]], [0, 4])

    def test_nonfatal_failed_batch_does_not_hide_later_batches(self):
        self.api.paginate.return_value.append(branch("later", "tip2"))
        original = self.api.graphql.side_effect

        def response(query, variables):
            if variables["sha0"] == "tip":
                raise scanner.GitHubError("Temporary failure")
            return original(query, variables)
        self.api.graphql.side_effect = response
        with patch.object(scanner, "BATCH_SIZE", 1):
            result = self.scan()
        self.assertEqual(result["scans"]["acme/widgets"]["branches"][2]["age_days"], 91)
        self.assertIsNone(result["scans"]["acme/widgets"]["branches"][1]["age_days"])
        self.assertEqual(len(result["errors"]), 1)

    def test_special_branch_names_are_variables_not_query_source(self):
        special = 'feature/quote"\\日本語'
        query, variables = scanner.branch_query(repository(), [branch(special, "tip")], "base")
        self.assertNotIn(special, query)
        self.assertEqual(variables["head0"], "refs/heads/" + special)

    def test_single_tip_failure_is_not_split_forever(self):
        self.api.paginate.return_value = [branch("main", "base")]
        self.api.graphql.side_effect = scanner.GitHubError("Timeout", retry_smaller=True)
        result = self.scan()
        self.assertEqual(self.api.graphql.call_count, 1)
        self.assertEqual(len(result["errors"]), 1)

    def test_committer_date_and_unlinked_users(self):
        data = commit(100, author=None, committer=None)
        data["authoredDate"] = (NOW - timedelta(days=500)).isoformat()
        details = scanner.commit_details(data, NOW)
        self.assertEqual(details["age_days"], 100)
        self.assertEqual(details["author"], "Alice")
        self.assertEqual(details["committer"], "Bob")

    def test_exact_threshold_and_author_date_fallback(self):
        data = commit(90)
        data["committedDate"] = None
        details = scanner.commit_details(data, NOW)
        self.assertEqual(details["age_days"], 90)
        self.assertFalse(details["age_days"] > 90)
        data["authoredDate"] = None
        with self.assertRaises(scanner.GitHubError):
            scanner.commit_details(data, NOW)
