"""Install the user's loopback dashboard and nightly refresh as macOS LaunchAgents."""
import json
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
AGENTS = Path.home() / 'Library' / 'LaunchAgents'
DOMAIN = f'gui/{os.getuid()}'


def install(role, script, settings):
    config = ROOT / 'data' / 'settings.json'
    local = json.loads(config.read_text()) if config.exists() else {}
    label = local.get('service_prefix', 'local.nightwatch') + '.' + role
    target = AGENTS / f'{label}.plist'
    job = {
        'Label': label,
        'ProgramArguments': [sys.executable, str(ROOT / 'scripts' / script)],
        'WorkingDirectory': str(ROOT),
        'EnvironmentVariables': {'PATH': f'{Path(shutil.which("gh")).parent}:/usr/bin:/bin:/usr/sbin:/sbin', 'PYTHONUNBUFFERED': '1'},
        'StandardOutPath': str(ROOT / 'data' / f'{role}.log'),
        'StandardErrorPath': str(ROOT / 'data' / f'{role}.log'),
        **settings,
    }
    desired = plistlib.dumps(job)
    if target.exists() and target.read_bytes() != desired:
        raise SystemExit(f'Existing job has different settings: {target}')
    if not target.exists():
        with target.open('xb') as file:
            file.write(desired)
    if subprocess.run(['launchctl', 'print', f'{DOMAIN}/{label}'], capture_output=True).returncode:
        subprocess.run(['launchctl', 'bootstrap', DOMAIN, str(target)], check=True)
    print(f'Loaded {label}')


if __name__ == '__main__':
    if sys.platform != 'darwin' or not shutil.which('gh'):
        sys.exit('macOS and an authenticated GitHub CLI are required.')
    import yaml  # Check that the scheduled interpreter can load PyYAML.
    AGENTS.mkdir(parents=True, exist_ok=True)
    (ROOT / 'data').mkdir(exist_ok=True)
    install('refresh', 'refresh.py', {'StartCalendarInterval': {'Hour': 2, 'Minute': 17}})
    install('web', 'serve.py', {'RunAtLoad': True, 'KeepAlive': True, 'ThrottleInterval': 30})
