#!/usr/bin/env python3
"""Release check (no build step): run before committing a change to app/.

1. Every file the app needs is in js/assets.js (the offline cache), and every listed file exists.
2. Every module imported by another module is listed.
3. If anything under app/ changed since the last commit, CACHE in sw.js must have changed too
   (otherwise installed copies never update).

Usage: python3 scripts/check-release.py      (exit code 1 on a problem)
"""
import re, subprocess, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
app = root / 'app'
problems = []

assets_src = (app / 'js' / 'assets.js').read_text(encoding='utf-8')
listed = set(re.findall(r"'([^']+)'", assets_src.split('self.APP_ASSETS', 1)[1]))
listed.discard('./')

for a in sorted(listed):
    if not (app / a).is_file():
        problems.append(f'listed in assets.js but missing: {a}')

shipped = {str(p.relative_to(app)) for p in app.rglob('*') if p.is_file()
           and p.suffix in {'.js', '.css', '.html', '.woff2', '.svg', '.png', '.webmanifest', '.txt'}}
for f in sorted(shipped - listed):
    problems.append(f'not in assets.js (would be missing offline): {f}')

for js in app.rglob('*.js'):
    for imp in re.findall(r"""(?:import|from)\s*\(?\s*['"](\.{1,2}/[^'"]+)['"]""", js.read_text(encoding='utf-8')):
        target = (js.parent / imp).resolve()
        rel = str(target.relative_to(app.resolve()))
        if rel not in listed:
            problems.append(f'{js.relative_to(app)} imports {imp}, which is not in assets.js')

def git(*args):
    return subprocess.run(['git', '-C', str(root), *args], capture_output=True, text=True)

pushed = '--pushed' in sys.argv  # from the pre-push hook: compare the last commit with what is on GitHub
if pushed and git('rev-parse', '--is-inside-work-tree').returncode == 0:
    base = git('rev-parse', '--verify', '-q', 'origin/main').stdout.strip()
    if base:
        changed = [l for l in git('diff', '--name-only', base, 'HEAD', '--', 'app').stdout.split() if l != 'app/sw.js']
        cache = lambda text: (re.search(r"const CACHE = '([^']+)'", text) or [None, None])[1]
        if changed and cache(git('show', 'HEAD:app/sw.js').stdout) == cache(git('show', f'{base}:app/sw.js').stdout):
            problems.append('app/ changed since the published version, but CACHE in sw.js is the same: bump it')
elif git('rev-parse', '--is-inside-work-tree').returncode == 0:
    changed = [l for l in (git('diff', '--name-only', 'HEAD', '--', 'app').stdout.split()) if l != 'app/sw.js']
    changed += [l for l in git('ls-files', '--others', '--exclude-standard', '--', 'app').stdout.split()]
    if changed:
        cache = lambda text: (re.search(r"const CACHE = '([^']+)'", text) or [None, None])[1]
        now = cache((app / 'sw.js').read_text(encoding='utf-8'))
        before = cache(git('show', 'HEAD:app/sw.js').stdout)
        if now == before:
            problems.append(f'app/ changed ({len(changed)} files) but CACHE in sw.js is still {now}: bump it')
else:
    print('(not a git checkout: cache-version check skipped)')

if problems:
    print('Release check FAILED:'); [print(' -', p) for p in problems]; sys.exit(1)
print(f'Release check OK ({len(listed)} assets).')
