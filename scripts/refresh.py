"""Refresh Nightwatch's workflow and branch snapshot from GitHub."""
import base64
import concurrent.futures
import datetime as dt
import fcntl
import heapq
import json
import os
import re
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from urllib.parse import quote

import yaml

if __package__:
    from . import branches as scanner
else:  # python3 scripts/refresh.py
    import branches as scanner

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
FAILURES = {'failure', 'timed_out', 'startup_failure', 'action_required', 'stale'}
# Runs from these events already appear as PR checks or are reusable calls.
SKIPPED_EVENTS = {'pull_request', 'pull_request_target', 'pull_request_review', 'pull_request_review_comment',
                  'merge_group', 'workflow_call'}
# A workflow with any of these triggers runs as a PR check, so its push runs repeat checks the PR already ran.
PR_CHECK_EVENTS = {'pull_request', 'pull_request_target', 'merge_group'}
SNAPSHOT_PREFIX = 'window.WORKFLOW_SNAPSHOT='


def utcnow():
    return dt.datetime.now(dt.timezone.utc)


def api(*args):
    for attempt in range(3):
        response = subprocess.run(['gh', 'api', '--hostname', 'github.com', *args], capture_output=True, text=True, timeout=120)
        if response.returncode == 0:
            return json.loads(response.stdout)
        if attempt < 2 and any(code in response.stderr for code in ('HTTP 502', 'HTTP 503', 'HTTP 504', 'connection reset', 'EOF')):
            time.sleep(2 ** attempt)
            continue
        raise RuntimeError(response.stderr.strip()[:400] or 'GitHub request failed')


def pages(path, field=None):
    separator = '&' if '?' in path else '?'
    for page in range(1, sys.maxsize):
        result = api(f'{path}{separator}per_page=100&page={page}')
        items = result[field] if field else result
        yield items
        if len(items) < 100:
            return


def workflow_triggers(source):
    """Map each trigger event to its configuration ('' when it has none)."""
    events = yaml.load(source, Loader=yaml.BaseLoader)['on']
    if isinstance(events, str):
        return {events: ''}
    return dict(events) if isinstance(events, dict) else dict.fromkeys(events, '')


def workflow_events(source):
    return list(workflow_triggers(source))


def tracked_events(triggers):
    """Select the trigger events whose runs never show up in PR checks."""
    events = set(triggers) - SKIPPED_EVENTS
    if PR_CHECK_EVENTS & set(triggers):
        events.discard('push')
    return sorted(events)


def run_queries(triggers):
    """Build run-list filters for the tracked events."""
    return [f'?event={quote(event)}' for event in tracked_events(triggers)]


def summarize_runs(runs, cutoff):
    """Select tracked history and outcomes from newest-first runs."""
    history = []
    latest = decisive = None
    for run in runs:
        in_window = run['at'][:10] >= cutoff
        if not in_window and decisive is not None:
            break
        if run['event'] == 'workflow_dispatch' and run['result'] in FAILURES:
            continue
        if latest is None:
            latest = run
        if decisive is None and run['result'] in FAILURES | {'success'}:
            decisive = run
        if in_window:
            history.append(run)
        elif decisive is not None:
            break
    return history, latest, decisive


def recent_runs(repo, workflow_id, cutoff, queries=('',), counted=lambda run: True):
    def runs(query):
        for batch in pages(f'repos/{repo}/actions/workflows/{workflow_id}/runs{query}', 'workflow_runs'):
            for run in batch:
                yield {'id': run['id'], 'number': run['run_number'], 'at': run['created_at'],
                       'event': run['event'], 'result': run['conclusion'] or run['status'],
                       'url': run['html_url'], 'branch': run.get('head_branch') or '', 'attempt': run.get('run_attempt', 1)}

    def merged():
        seen = set()
        newest_first = heapq.merge(*(runs(q) for q in queries), key=lambda r: (r['at'], r['id']), reverse=True)
        for run in newest_first:
            if run['id'] not in seen and run['event'] not in SKIPPED_EVENTS and counted(run):
                seen.add(run['id'])
                yield run
    return summarize_runs(merged(), cutoff)


def scan(repo, cutoff, protected=None):
    full_name = repo['full_name']
    workflows = [
        w for batch in pages(f'repos/{full_name}/actions/workflows', 'workflows') for w in batch
        if w['state'] in {'active', 'disabled_inactivity'} and w['path'].startswith('.github/workflows/')
    ]
    result = {'name': full_name, 'archived': repo['archived'], 'private': repo['private'], 'visibility': repo['visibility'], 'workflows': [], 'excluded': 0, 'checked': utcnow().isoformat()}
    if not workflows:
        return result
    owner, name = full_name.split('/')
    query = """
      query($owner:String!, $name:String!, $expression:String!) {
        repository(owner:$owner, name:$name) {
          object(expression:$expression) { ... on Tree { entries { name object { ... on Blob { text } } } } }
          refs(refPrefix:"refs/tags/", first:100, orderBy:{field:TAG_COMMIT_DATE, direction:DESC}) { nodes { name } }
        }
      }
    """
    metadata = api('graphql', '-f', f'query={query}', '-f', f'owner={owner}', '-f', f'name={name}',
                   '-f', f'expression={repo["default_branch"]}:.github/workflows')['data']['repository']
    tree = metadata['object']
    # Pushes count on the default branch, protected (release) branches and recent tags, not feature branches.
    refs = {repo['default_branch']} | {ref['name'] for ref in (metadata.get('refs') or {}).get('nodes', [])}
    if protected is None:
        protected = {b['name'] for batch in pages(f'repos/{full_name}/branches?protected=true') for b in batch}
    refs |= protected

    def counted(run):
        return run['event'] != 'push' or run['branch'] in refs
    sources = {e['name']: e['object'].get('text') for e in tree['entries']} if tree else {}
    for workflow in workflows:
        path = workflow['path']
        filename = path.rsplit('/', 1)[-1]
        if filename not in sources:  # Deleted or branch-only definition.
            continue
        source = sources[filename]
        if source is None:
            content = api(f'repos/{full_name}/contents/{quote(path)}?ref={quote(repo["default_branch"], safe="")}')
            source = base64.b64decode(content['content']).decode()
        triggers = workflow_triggers(source)
        if workflow['state'] == 'disabled_inactivity' and 'schedule' not in triggers:
            continue
        queries = run_queries(triggers)
        if not queries:  # PR-only or reusable-only.
            result['excluded'] += 1
            continue
        history, latest, decisive = recent_runs(full_name, workflow['id'], cutoff, queries, counted)
        if latest is None and 'schedule' not in triggers:  # No background runs to report.
            result['excluded'] += 1
            continue
        tracked = tracked_events(triggers)
        events = [e for e in triggers if e in tracked]
        result['workflows'].append({'id': workflow['id'], 'name': workflow['name'], 'path': path, 'events': events,
                                    'state': workflow['state'], 'url': workflow['html_url'], 'runs': history, 'latest': latest, 'decisive': decisive})
    return result


def write_script(filename, prefix, value):
    with tempfile.NamedTemporaryFile(mode='w', dir=DATA, delete=False) as handle:
        handle.write(prefix + json.dumps(value, separators=(',', ':')) + ';\n')
        temporary = handle.name
    os.replace(temporary, DATA / filename)


def settings():
    local_file = DATA / 'settings.json'
    local = json.loads(local_file.read_text()) if local_file.exists() else {}
    team = os.environ.get('NIGHTWATCH_TEAM', local.get('team', '')).strip()
    if not re.fullmatch(r'[A-Za-z0-9-]+/[A-Za-z0-9_-]+', team):
        raise ValueError('Set NIGHTWATCH_TEAM to organization/team-slug.')
    return {
        'team': team,
        'schedule': os.environ.get('NIGHTWATCH_SCHEDULE', local.get('schedule', '')),
    }


def discover(team, inventory):
    org, slug = team.split('/')
    if inventory:
        configured = json.loads(inventory)
        if configured['team'] != team:
            raise ValueError('The configured public repository inventory does not match the requested team.')
        repos = []
        for name in sorted(set(configured['repositories'])):
            if not re.fullmatch(re.escape(org) + r'/[A-Za-z0-9_.-]+', name) or name.split('/')[1] in {'.', '..'}:
                raise ValueError('Invalid repository name in inventory.')
            try:
                repo = api(f'repos/{name}')
            except RuntimeError as exc:
                if 'HTTP 404' in str(exc):
                    continue  # Removed or no longer publicly accessible.
                raise
            if repo['full_name'].lower().startswith(org.lower() + '/'):
                repos.append(repo)
    else:
        repos = [r for batch in pages(f'orgs/{org}/teams/{slug}/repos') for r in batch]
    return [r for r in repos if r.get('visibility') == 'public'
            and r.get('private') is False and r.get('archived') is False]


def collect_branches(repos, started):
    """Use only the public inventory from discover(), including repos without workflows."""
    if not repos:
        return {}, set()
    client = scanner.GitHub(scanner.find_token('https://api.github.com'))
    progress = scanner.ConsoleProgress(sys.stderr)
    try:
        report = scanner.scan_repositories(client, repos, started, progress)
    finally:
        progress.finish()
    for error in report['errors']:
        print(error, file=sys.stderr, flush=True)
    return report['scans'], report['failed_repos']


def refresh():
    started = utcnow()
    cutoff = (started.date() - dt.timedelta(days=29)).isoformat()
    config = settings()
    inventory = os.environ.get('NIGHTWATCH_INVENTORY', '')
    repos = discover(config['team'], inventory)
    previous = {}
    snapshot = DATA / 'snapshot.js'
    if snapshot.exists():
        old = json.loads(snapshot.read_text()[len(SNAPSHOT_PREFIX):].strip().rstrip(';'))
        previous = {r['name']: r for r in old['repos'] if r.get('visibility') == 'public'}
    output = []
    branch_scans, branch_errors = collect_branches(repos, started)
    errors = set()
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        tasks = {}
        for repo in repos:
            name = repo['full_name']
            # Reuse the bulk branch listing for push coverage only when it succeeded.
            protected = None if name in branch_errors else {
                b['branch'] for b in branch_scans[name]['branches'] if b['protected']}
            tasks[pool.submit(scan, repo, cutoff, protected)] = repo
        for task in concurrent.futures.as_completed(tasks):
            repo = tasks[task]
            name = repo['full_name']
            try:
                result = task.result()
            except Exception as exc:
                print(f'{name}: {exc}', file=sys.stderr, flush=True)
                errors.add(name)
                result = previous.get(name, {'name': name, 'checked': None, 'workflows': [], 'excluded': 0})
                for workflow in result['workflows']:
                    # Older snapshots may include manual failures or an outcome outside the history window.
                    saved = [workflow['latest'], workflow['decisive'], *workflow['runs']]
                    unique = {run['id']: run for run in saved if run is not None}
                    runs = sorted(unique.values(), key=lambda run: (run['at'], run['id']), reverse=True)
                    workflow['runs'], workflow['latest'], workflow['decisive'] = summarize_runs(runs, cutoff)
                result.update(archived=repo['archived'], private=repo['private'], visibility=repo['visibility'], stale=True)
            branches = branch_scans[name]
            if name in branch_errors:
                branches = previous.get(name, {}).get('branchScan') or branches
                branches['incomplete'] = True
            result['branchScan'] = branches
            output.append(result)
    stamp = utcnow().isoformat()
    write_script('snapshot.js', SNAPSHOT_PREFIX, {'updated': stamp, 'from': cutoff, 'team': config['team'],
                  'schedule': config['schedule'], 'inventorySource': 'configured' if inventory else 'team',
                  'repos': sorted(output, key=lambda r: r['name'])})
    write_script('status.js', 'window.WORKFLOW_STATUS=', {'at': stamp, 'partial': len(errors),
                 'branchPartial': len(branch_errors)})
    print(f'{stamp} | {len(repos)} repositories | {sum(len(r["workflows"]) for r in output)} workflows | '
          f'{sum(len(r["branchScan"]["branches"]) for r in output)} branches | '
          f'{len(errors | branch_errors)} repositories with collection errors', flush=True)
    return bool(errors or branch_errors)


if __name__ == '__main__':
    DATA.mkdir(exist_ok=True)
    with (DATA / 'refresh.lock').open('w') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            sys.exit('A refresh is already running.')
        try:
            sys.exit(int(refresh()))
        except Exception as exc:
            write_script('status.js', 'window.WORKFLOW_STATUS=', {'at': utcnow().isoformat(), 'failed': True})
            sys.exit(f'Refresh failed: {exc}')
