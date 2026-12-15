# Nightwatch

Nightwatch tracks failing nightly and background GitHub Actions workflows across a GitHub team's repositories. The watchlist links directly to failed runs and supports sorting and filtering by workflow, repository, outcome, trigger and date.

## Nightly GitHub Pages dashboard

The **Nightly workflow dashboard** workflow runs at **07:17 UTC** and also supports manual dispatch. It discovers eligible public repositories, reads their workflow definitions and runs, commits the static site to `gh-pages`, and deploys the same site to GitHub Pages. A collection error fails the run before publication, leaving the previous deployment available.

1. In **Settings → Pages → Build and deployment**, select **GitHub Actions**.
2. In **Settings → Secrets and variables → Actions**, configure the following repository variables and optional secret.
3. Open **Actions → Nightly workflow dashboard → Run workflow** to deploy immediately. Dispatch inputs can override the team and add workflow paths for that run.

| Setting | Purpose |
| --- | --- |
| Variable `NIGHTWATCH_TEAM` | Team identifier in `organization/team-slug` form. |
| Variable `NIGHTWATCH_INCLUDE_WORKFLOWS` | Optional whitespace-separated workflow file paths to monitor even when PR events trigger them. Useful for project-board maintenance. |
| Secret `TEAM_READ_TOKEN` | Enables live team discovery. Use an organization-authorized read credential with access to team membership, repository metadata, contents, Actions, pull requests and checks. |
| Variable `NIGHTWATCH_INVENTORY` | Alternative when a team credential is unavailable. Supply JSON such as `{"team":"example/maintainers","repositories":["example/service"]}`. Refresh this list when team assignments change. Each run rechecks visibility and collects fresh results using the built-in workflow token. |

The public site only includes repositories that GitHub identifies as public. Local settings, refresh logs and local snapshots are excluded from the source repository.

## Coverage

Each refresh checks repository archive status before scanning workflows. Archived repositories drop out of the watchlist, repository inventory and totals. An eligible repository rejoins the scan after it is unarchived.

**Needs attention** shows workflows whose latest decisive run failed and scheduled workflows GitHub marks `disabled_inactivity`. Filter the Outcome column by **Disabled for inactivity** to find stopped schedules, even if their last run passed or they have no runs. The flag clears on the next refresh after GitHub reports the workflow active. Run history and pass rate use actual runs. Timeouts, startup failures, stale runs and action-required results count as failures. Later successes clear them. **Failed runs** includes recovered workflows over the last 30 UTC calendar days. Run dates use the start time, and GitHub supplies the current attempt for each run.

The collector reads active and inactivity-disabled workflow definitions on each repository’s default branch. It excludes PR and merge-queue workflows, including mixed PR/scheduled workflows, unless their paths are explicitly included. It checks up to 100 check suites on the head commit of each of the 25 most recently updated PRs to identify push-triggered PR checks. That sample can miss rarely used push-only checks. Reusable-only workflows are tracked through their callers.

## Local dashboard

Use Python 3.9+, PyYAML and an authenticated GitHub CLI. Create `data/settings.json` to configure the local collector. The optional `include_workflows` array accepts exact workflow paths.

```json
{
  "team": "example/maintainers",
  "include_workflows": [],
  "schedule": "02:17 local"
}
```

```sh
python3 -m pip install -r requirements.txt
python3 scripts/refresh.py
python3 scripts/serve.py
```

Open [the local dashboard](http://127.0.0.1:4187/). The local collector can include private repositories accessible to the signed-in account. A partial local refresh retains the last available results for affected repositories and flags their coverage. Set `NIGHTWATCH_PUBLIC_ONLY=true` for public-only collection. Environment variables `NIGHTWATCH_TEAM` and `NIGHTWATCH_INCLUDE_WORKFLOWS` override the local settings.

On macOS, `python3 scripts/install_macos.py` installs user LaunchAgents for the local web server and a nightly refresh at 02:17 local time while logged in. The installer prints the service labels. To uninstall, run `launchctl bootout "gui/$(id -u)/LABEL"` for each label and remove its plist from `~/Library/LaunchAgents/`.

Run collector regression checks with `python3 -m unittest discover -s tests`.
