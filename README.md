# Nightwatch

Nightwatch tracks failing nightly and background GitHub Actions workflows across a GitHub team's repositories. The watchlist links directly to failed runs and supports sorting and filtering by workflow, repository, outcome, trigger and date.

## Nightly GitHub Pages dashboard

The **Nightly workflow dashboard** workflow runs at **02:00 UTC** and also supports manual dispatch. It discovers eligible public repositories, reads their workflow definitions and runs, commits the static site to `gh-pages`, and deploys the same site to GitHub Pages. A collection error fails the run before publication, leaving the previous deployment available.

Every push to `main` rebuilds the site without recollecting: they reuse the results already published on `gh-pages`, falling back to a full collection when none exist. Collector changes in `scripts/refresh.py` take effect on the next nightly or manual run.

1. In **Settings → Pages → Build and deployment**, select **GitHub Actions**.
2. In **Settings → Secrets and variables → Actions**, configure the following repository variables and secret.
3. Open **Actions → Nightly workflow dashboard → Run workflow** to deploy immediately. A dispatch input can override the team for that run.

| Setting | Purpose |
| --- | --- |
| Variable `NIGHTWATCH_TEAM` | Team identifier in `organization/team-slug` form. |
| Secret `TEAM_READ_TOKEN` | Required. Discovers the team's repositories on every run. Use a fine-grained personal access token whose resource owner is the organization, with **Public repositories** access and the **Members: Read-only** organization permission. The token owner must be able to see the team. |

The public site only includes repositories that GitHub identifies as public. Local settings, refresh logs and local snapshots are excluded from the source repository.

## Coverage

Both local and hosted refreshes scan only public, unarchived repositories. Each refresh rechecks visibility and archive status before collecting workflows.

**Needs attention** shows workflows whose latest decisive run failed and scheduled workflows GitHub marks `disabled_inactivity`. Filter the Outcome column by **Disabled for inactivity** to find stopped schedules, even if their last run passed or they have no runs. The flag clears on the next refresh after GitHub reports the workflow active. Nightwatch skips failures triggered by manual dispatch (`workflow_dispatch`) when selecting workflow status, reporting run history, and calculating the pass rate. A failed manual run leaves the previous tracked outcome in place. Timeouts, startup failures, stale runs and action-required results count as failures. Later successes clear them. **Failed runs** includes recovered workflows over the last 30 UTC calendar days. Run dates use the start time, and GitHub supplies the current attempt for each run.

The collector reads active and inactivity-disabled workflow definitions on each repository’s default branch and filters their runs by trigger. It tracks only runs that never show up as PR checks, so mixed workflows count only their background runs:

- **Counted:** scheduled, manual, issue, release, `workflow_run` and other events that run the default branch’s workflow code. Push runs count only for workflows with no PR trigger, such as deploy-on-merge or publish-on-tag workflows, and only for pushes to the default branch, protected branches (such as release and LTS lines) and the repository’s 100 most recent tags.
- **Ignored:** `pull_request`, `pull_request_target`, PR review and `merge_group` runs, which already appear as PR checks. Push runs from workflows that also run on pull requests are ignored too, because they repeat checks the PR already ran. Pushes to unprotected branches are always ignored.

Workflows with no counted runs are hidden unless they are scheduled, so PR-only CI stays off the dashboard. Reusable-only workflows are tracked through their callers.

## Local dashboard

Use Python 3.9+, PyYAML and an authenticated GitHub CLI. Create `data/settings.json` to configure the local collector.

```json
{
  "team": "example/maintainers",
  "schedule": "02:17 local"
}
```

```sh
python3 -m pip install -r requirements.txt
python3 scripts/refresh.py
python3 scripts/serve.py
```

Open [the local dashboard](http://127.0.0.1:4187/). A partial local refresh retains the last available results for affected repositories and flags their coverage. The `NIGHTWATCH_TEAM` environment variable overrides the local setting.

On macOS, `python3 scripts/install_macos.py` installs user LaunchAgents for the local web server and a nightly refresh at 02:17 local time while logged in. The installer prints the service labels. To uninstall, run `launchctl bootout "gui/$(id -u)/LABEL"` for each label and remove its plist from `~/Library/LaunchAgents/`.

Run collector regression checks with `python3 -m unittest discover -s tests`.
