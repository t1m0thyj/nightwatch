# Nightwatch

Nightwatch monitors background GitHub Actions and stale branches across a GitHub team's repositories.

- **Workflows** opens the workflow watchlist, with links to failed runs and filters for workflow, repository, outcome, trigger and date.
- **Stale branches** groups branches by repository and shows the latest commit, author, committer, age and comparison with the default branch.
- **Repositories** lists the monitored repositories. Select a repository name to see its workflows or a stale branch count to open that repository with the default branch filters.

## Nightly GitHub Pages dashboard

The **Nightly workflow dashboard** workflow runs at **02:00 UTC** and also supports manual dispatch. It discovers eligible public repositories, collects workflows and branches in one snapshot, commits the static site to `gh-pages`, and deploys the same site to GitHub Pages. A failed collection request prevents publication, leaving the previous deployment available.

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

Both local and hosted refreshes scan only public, unarchived repositories. Each refresh rechecks visibility and archive status before collecting workflows and branches.

### Stale branches

The [branch scanner](scripts/branches.py) uses the shared repository inventory, including repositories with no tracked workflows. It lists branches through REST and batches GraphQL lookups for up to 100 distinct commit SHAs at a time. If a branch moves during comparison, the counts are marked unknown. Older snapshots will populate the **Stale branches** tab on the next nightly, manual or local refresh.

By default the tab shows unprotected branches whose tip commit is more than 90 days old and at least one commit ahead of the default branch.

Clear **Group by repository** to see all matching branches in one list. The default sort shows the oldest branches first. Select a column heading to change the sort order in either view.

Use the filter icons in the column headings. Each filter applies across all repositories. Open **Branch / Repository** or **Author / Committer** and type part of a name to narrow the choices. Your selections stay checked as you search. Select **Apply filter** to update the table.

Use **Branch / Repository** to search row text or include protected branches. Use **Age (days)** to change the threshold or include recent branches. Use **Ahead** to include branches with no commits ahead. **Reset filters** restores the defaults.

[Preview the combined branch list](docs/combined-branches.png)

Select the trash icon to copy one GitHub CLI delete command. For several branches, select their checkboxes and choose **Copy delete commands**. The header checkbox selects all matching branches in that table except default branches. Filtering out a branch or detecting a new tip during refresh removes it from the selection.

Nightwatch only copies commands. Check each repository and the latest commit before running them. Commands target remote branches by name, even if someone pushed new commits after the scan.

The copied commands use `gh api --silent` to skip the pager. Each command prints `Deleted` or `Failed` with the repository and branch name. GitHub CLI still reports errors. By default, Bash and Zsh continue after a failure. The exit status reflects only the last command.

Age uses the tip's committer date at scan time, falling back to the author date. Ahead and behind count commits relative to the default branch. Squash merges can leave commits ahead. Unrelated histories can prevent comparison. Unknown ages and comparison counts remain visible for review unless another filter excludes them. The public snapshot includes all scanned branch names, tip SHAs, dates, public commit names or logins, protection flags and comparison counts.

### Workflows

**Needs attention** shows workflows whose latest decisive run failed and scheduled workflows GitHub marks `disabled_inactivity`. Filter the Outcome column by **Disabled for inactivity** to find stopped schedules, even if their last run passed or they have no runs. The flag clears on the next refresh after GitHub reports the workflow active. Nightwatch skips failures triggered by manual dispatch (`workflow_dispatch`) when selecting workflow status, reporting run history, and calculating the pass rate. A failed manual run leaves the previous tracked outcome in place. Timeouts, startup failures, stale runs and action-required results count as failures. Later successes clear them. **Failed runs** includes recovered workflows over the last 30 UTC calendar days. Run dates use the start time, and GitHub supplies the current attempt for each run.

The collector reads active and inactivity-disabled workflow definitions on each repository’s default branch and filters their runs by trigger. It tracks only runs that never show up as PR checks, so mixed workflows count only their background runs:

- **Counted:** scheduled, manual, issue, release, `workflow_run` and other events that run the default branch’s workflow code. Push runs count only for workflows with no PR trigger, such as deploy-on-merge or publish-on-tag workflows, and only for pushes to the default branch, protected branches (such as release and LTS lines) and the repository’s 100 most recent tags.
- **Ignored:** `pull_request`, `pull_request_target`, PR review and `merge_group` runs, which already appear as PR checks. Push runs from workflows that also run on pull requests are ignored too, because they repeat checks the PR already ran. Pushes to unprotected branches are always ignored.

Workflows with no counted runs are hidden unless they are scheduled, so PR-only CI stays off the dashboard. Reusable-only workflows are tracked through their callers.

## Local dashboard

Use Python 3.9+ and an authenticated GitHub CLI. Create `data/settings.json` to configure the local collector.

```json
{
  "team": "example/maintainers",
  "schedule": "02:17 local"
}
```

With npm installed, run `npm start` from the project directory. This command creates or reuses `env/`, installs Python dependencies, refreshes the snapshot and starts the server. You can skip `npm install` and environment activation.

Open [the local dashboard](http://127.0.0.1:4187/) or [Stale branches](http://127.0.0.1:4187/#stale-branches). Press Ctrl+C to stop the server.

- Use `npm run serve` to preview UI changes with the saved snapshot.
- Use `npm run refresh` to update the snapshot while the server runs.
- Use `npm test` to run the collector and branch scanner tests.

If the refresh fails, `npm start` warns you and serves the saved snapshot if available. A partial refresh retains the last available results for affected repositories and flags their coverage. The `NIGHTWATCH_TEAM` environment variable overrides the local setting.

To run without npm, use these commands.

```sh
python3 -m venv env
env/bin/python -m pip install -r requirements.txt
env/bin/python scripts/refresh.py
env/bin/python scripts/serve.py
```

On macOS, `env/bin/python scripts/install_macos.py` installs user LaunchAgents for the local web server and a nightly refresh at 02:17 local time while logged in. The installer prints the service labels. To uninstall, run `launchctl bootout "gui/$(id -u)/LABEL"` for each label and remove its plist from `~/Library/LaunchAgents/`.

Without npm, run `env/bin/python -m unittest discover -s tests` to test the collector and branch scanner.

The optional browser tests use Node.js, Playwright and Chromium. They run against local fixtures and require no GitHub credentials.

```sh
node --test tests/test_dashboard.js
```
