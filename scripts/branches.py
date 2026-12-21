"""Collect branch tips and comparisons for Nightwatch’s public repository inventory."""

from datetime import datetime, timezone
import json
import os
import shutil
import subprocess
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


class GitHubError(RuntimeError):
    def __init__(self, message, fatal=False, retry_smaller=False):
        super().__init__(message)
        self.fatal = fatal
        self.retry_smaller = retry_smaller


class NoRedirect(HTTPRedirectHandler):
    # Never forward the Authorization header to a redirected host.
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class ConsoleProgress:
    """Refresh one terminal line per repository; preserve completed repo lines."""

    def __init__(self, stream):
        self.stream = stream
        self.width = 0
        self.repository = None

    def __call__(self, message):
        if self.stream.isatty():
            # Every update begins with the same [index/total] owner/repo prefix.
            repository = message.partition(" — ")[0]
            if repository != self.repository:
                self.finish()
                self.repository = repository
            self.stream.write("\r" + message + " " * max(0, self.width - len(message)))
            self.width = len(message)
        else:
            self.stream.write(message + "\n")
        self.stream.flush()

    def finish(self):
        if self.width:
            self.stream.write("\n")
            self.stream.flush()
            self.width = 0


class GitHub:
    def __init__(self, token, api_url="https://api.github.com"):
        self.api_url = api_url.rstrip("/")
        self.graphql_url = (self.api_url[:-len("/api/v3")] + "/api/graphql"
                            if self.api_url.endswith("/api/v3") else self.api_url + "/graphql")
        self.token = token
        self.opener = build_opener(NoRedirect())

    def get(self, path, **params):
        url = self.api_url + path
        if params:
            url += "?" + urlencode(params)
        return self._request(url, path)

    def _request(self, url, label, data=None):
        headers = {
            "Authorization": "Bearer " + self.token,
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "nightwatch",
        }
        if data is not None:
            headers["Content-Type"] = "application/json"
        request = Request(url, data=data, headers=headers)
        for attempt in range(3):
            try:
                with self.opener.open(request, timeout=30) as response:
                    return json.load(response)
            except HTTPError as exc:
                try:
                    message = json.loads(exc.read()).get("message", exc.reason)
                except (ValueError, AttributeError):
                    message = exc.reason
                limited = (exc.code == 429 or
                           exc.headers.get("X-RateLimit-Remaining") == "0" or
                           (exc.code == 403 and "rate limit" in str(message).lower()))
                if data is not None and exc.code in (502, 504):
                    raise GitHubError("GraphQL gateway timeout; reducing batch size.", retry_smaller=True) from exc
                if exc.code in (500, 502, 503, 504) and attempt < 2:
                    time.sleep(2 ** attempt)
                    continue
                hint = ""
                if limited:
                    hint = " Rate limit reached; rerun later."
                    reset = exc.headers.get("X-RateLimit-Reset")
                    if reset and reset.isdigit():
                        hint += " Resets at " + datetime.fromtimestamp(
                            int(reset), timezone.utc).isoformat() + "."
                elif exc.code in (401, 403, 404):
                    hint = " Check team visibility, token permissions, and organization SSO authorization."
                raise GitHubError(
                    "{}: HTTP {}: {}.{}".format(label, exc.code, message, hint),
                    fatal=limited or exc.code == 401,
                ) from exc
            except (URLError, TimeoutError, OSError) as exc:
                if data is not None and (isinstance(exc, TimeoutError) or
                                         isinstance(getattr(exc, "reason", None), TimeoutError)):
                    raise GitHubError("GraphQL request timed out; reducing batch size.", retry_smaller=True) from exc
                if attempt < 2:
                    time.sleep(2 ** attempt)
                    continue
                raise GitHubError("{}: network error: {}".format(label, exc)) from exc
            except ValueError as exc:
                raise GitHubError(label + ": invalid JSON response") from exc

    def graphql(self, query, variables):
        body = json.dumps({"query": query, "variables": variables}).encode("utf-8")
        result = self._request(self.graphql_url, "GraphQL", data=body)
        if not isinstance(result, dict):
            raise GitHubError("GraphQL: invalid response")
        errors = result.get("errors") or []
        if errors:
            message = "; ".join(error.get("message", "Unknown GraphQL error") for error in errors)
            kinds = {error.get("type") or (error.get("extensions") or {}).get("code") for error in errors}
            limited = "RATE_LIMITED" in kinds or "rate limit" in message.lower()
            if limited or "UNAUTHORIZED" in kinds:
                raise GitHubError("GraphQL: " + message + ". Rerun after resolving authentication or rate limits.", fatal=True)
            if not result.get("data") or not result["data"].get("repository"):
                smaller = any(word in message.lower() for word in
                              ("timeout", "timed out", "resource limit", "something went wrong while executing"))
                raise GitHubError("GraphQL: " + message, retry_smaller=smaller)
        if not isinstance(result.get("data"), dict):
            raise GitHubError("GraphQL: missing response data")
        # Field-level errors can coexist with useful data. The scanner records
        # them and retains successful fields instead of discarding the batch.
        return result

    def paginate(self, path):
        page = 1
        while True:
            items = self.get(path, per_page=100, page=page)
            if not isinstance(items, list):
                raise GitHubError(path + ": expected a list response")
            yield from items
            if len(items) < 100:
                return
            page += 1


def segment(value):
    return quote(value, safe="")


def identity(commit, role):
    actor = commit.get(role) or {}
    return (actor.get("user") or {}).get("login") or actor.get("name") or "Unknown"


def commit_details(commit, now):
    # Committer date represents when the tip commit was produced, including rebases.
    stamp = commit.get("committedDate") or commit.get("authoredDate")
    if not stamp:
        raise GitHubError("Tip commit has no timestamp")
    try:
        timestamp = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
        if timestamp.tzinfo is None:
            raise ValueError("timestamp lacks timezone")
    except ValueError as exc:
        raise GitHubError("Invalid tip commit timestamp: " + stamp) from exc
    return {
        "last_commit": stamp,
        "age_days": (now - timestamp).total_seconds() / 86400,
        "author": identity(commit, "author"),
        "committer": identity(commit, "committer"),
    }


TIP_FIELDS = """fragment TipCommit on Commit {
  oid committedDate authoredDate
  author { name user { login } }
  committer { name user { login } }
}"""
BATCH_SIZE = 100


def branch_query(repo, branches, base_sha):
    """Batch pinned commit lookups and comparisons using GraphQL aliases."""
    owner, name = repo["full_name"].split("/", 1)
    variables = {"owner": owner, "name": name}
    declarations = ["$owner: String!", "$name: String!"]
    fields, comparisons = [], []
    for index, branch in enumerate(branches):
        sha = branch["commit"]["sha"]
        declarations.append("$sha{}: GitObjectID!".format(index))
        variables["sha{}".format(index)] = sha
        fields.append("commit%d: object(oid: $sha%d) { ...TipCommit }" % (index, index))
        if base_sha and sha != base_sha:
            declarations.append("$head{}: String!".format(index))
            variables["head{}".format(index)] = "refs/heads/" + branch["name"]
            comparisons.append("""comparison%d: compare(headRef: $head%d) {
                aheadBy behindBy baseTarget { oid } headTarget { oid }
            }""" % (index, index))
    if comparisons:
        declarations.append("$base: String!")
        variables["base"] = "refs/heads/" + repo["default_branch"]
        fields.append("base: ref(qualifiedName: $base) { " + "\n".join(comparisons) + " }")
    query = ("query BranchBatch(" + ", ".join(declarations) + ") {\n"
             "repository(owner: $owner, name: $name) {\n" + "\n".join(fields) + "\n}\n}\n" + TIP_FIELDS)
    return query, variables


def fetch_branch_batch(api, repo, branches, base_sha, progress=None):
    query, variables = branch_query(repo, branches, base_sha)
    try:
        result = api.graphql(query, variables)
    except GitHubError as exc:
        if not exc.retry_smaller or len(branches) <= 1:
            raise
        if progress:
            progress("Retrying a smaller query batch after a timeout/resource limit")
        middle = len(branches) // 2
        yield from fetch_branch_batch(api, repo, branches[:middle], base_sha, progress)
        yield from fetch_branch_batch(api, repo, branches[middle:], base_sha, progress)
        return
    yield branches, result


def apply_branch_batch(result, branches, rows_by_sha, base_sha, now, errors, repo_name):
    for error in result.get("errors") or []:
        errors.append(repo_name + ": GraphQL: " + error.get("message", "Unknown error"))
    data = result["data"].get("repository")
    if not isinstance(data, dict):
        raise GitHubError("GraphQL repository unavailable; check repository visibility and token permissions.")
    for index, branch in enumerate(branches):
        sha = branch["commit"]["sha"]
        details, issues = {}, []
        try:
            commit = data.get("commit{}".format(index))
            if not commit or commit.get("oid") != sha:
                raise GitHubError("Tip commit unavailable for scanned SHA")
            details.update(commit_details(commit, now))
        except GitHubError as exc:
            issues.append(str(exc))
        if base_sha and sha != base_sha:
            try:
                comparison = (data.get("base") or {}).get("comparison{}".format(index))
                if not comparison:
                    raise GitHubError("Comparison unavailable (branch missing or no common ancestor)")
                if ((comparison.get("baseTarget") or {}).get("oid") != base_sha or
                        (comparison.get("headTarget") or {}).get("oid") != sha):
                    raise GitHubError("Branch moved during scan; ahead/behind counts are unknown. Rerun for fresh counts.")
                ahead, behind = comparison.get("aheadBy"), comparison.get("behindBy")
                if not isinstance(ahead, int) or not isinstance(behind, int) or min(ahead, behind) < 0:
                    raise GitHubError("Invalid comparison counts")
                details.update(ahead=ahead, behind=behind)
            except GitHubError as exc:
                issues.append(str(exc))
        for row in rows_by_sha[sha]:
            row.update(details)
            for issue in issues:
                errors.append(repo_name + " / " + row["branch"] + ": " + issue)


def scan_repositories(api, repositories, now, progress=None):
    repositories = [repo for repo in repositories if not repo.get("archived")]
    scans = {repo["full_name"]: {"checked": now.isoformat(), "default": repo.get("default_branch"), "branches": []}
             for repo in repositories}
    errors = []
    # Distinguish failed requests from individual unknown fields (e.g. unrelated histories).
    failed_repos = set()
    attempted = 0
    stopped = False
    for repo in repositories:
        attempted += 1
        name = repo["full_name"]
        prefix = "[{}/{}] {}".format(attempted, len(repositories), name)

        def update_progress(message=""):
            if progress:
                progress(prefix + (" — " + message if message else ""))

        update_progress()
        path = "/repos/" + "/".join(segment(part) for part in name.split("/"))
        default = repo.get("default_branch")
        try:
            branches = list(api.paginate(path + "/branches"))
        except GitHubError as exc:
            errors.append(name + ": " + str(exc))
            failed_repos.add(name)
            if exc.fatal:
                stopped = True
                break
            continue
        base_sha = next((b["commit"]["sha"] for b in branches if b["name"] == default), None)
        if branches and not base_sha:
            errors.append(name + ": default branch unavailable; ahead/behind counts are unknown.")
        # The bulk REST listing retains protection flags, including rulesets.
        # GraphQL batches metadata and comparisons once per distinct tip.
        rows_by_sha, unique_tips = {}, {}
        for branch in branches:
            sha = branch["commit"]["sha"]
            row = {
                "branch": branch["name"], "sha": sha,
                "protected": bool(branch.get("protected")),
                "author": "Unknown", "committer": "Unknown",
                "last_commit": None, "age_days": None, "ahead": None, "behind": None,
            }
            if base_sha and sha == base_sha:
                row.update(ahead=0, behind=0)
            scans[name]["branches"].append(row)
            rows_by_sha.setdefault(sha, []).append(row)
            unique_tips.setdefault(sha, branch)
        tips = list(unique_tips.values())
        processed = 0
        update_progress("0/{} branches processed".format(len(branches)))
        for start in range(0, len(tips), BATCH_SIZE):
            batch = tips[start:start + BATCH_SIZE]
            try:
                for subset, result in fetch_branch_batch(api, repo, batch, base_sha, update_progress):
                    apply_branch_batch(result, subset, rows_by_sha, base_sha, now, errors, name)
                    processed += sum(len(rows_by_sha[b["commit"]["sha"]]) for b in subset)
                    update_progress("{}/{} branches processed".format(processed, len(branches)))
            except GitHubError as exc:
                errors.append(name + ": " + str(exc))
                failed_repos.add(name)
                update_progress("{}/{} branches processed (batch failed)".format(processed, len(branches)))
                if exc.fatal:
                    stopped = True
                    break
        if stopped:
            break
    if stopped:
        errors.append("Scan stopped early due to authentication or rate limits; branch inventory is incomplete.")
        failed_repos.update(repo["full_name"] for repo in repositories[attempted:])
    return {"scans": scans, "errors": errors, "failed_repos": failed_repos}


def find_token(api_url):
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    if token:
        return token.strip()
    if shutil.which("gh"):
        host = urlsplit(api_url).hostname
        host = "github.com" if host == "api.github.com" else host
        try:
            result = subprocess.run(["gh", "auth", "token", "--hostname", host],
                                    capture_output=True, text=True, timeout=10)
            if result.returncode == 0 and result.stdout.strip():
                return result.stdout.strip()
        except (OSError, subprocess.TimeoutExpired):
            pass
    raise GitHubError("Set GH_TOKEN or GITHUB_TOKEN, or authenticate with 'gh auth login' for this host.")
