#!/usr/bin/env python3
"""Capture comparable, synthetic-data mobile screenshots of the old and local UI.

Run from the checkout with the Playwright-enabled venv:
    .venv/bin/python scripts/review-redesign.py /tmp/atelier-review
Set BROWSER=chromium (and optionally CHROME=/path/to/chrome) for Chromium.
Nothing is restored into the actual installed PWA; each capture gets a fresh
browser context on localhost, and every test backup is generated here.
"""
import argparse
import asyncio
import functools
import http.server
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
BASELINE = 'ad226e0a2b073724b9e1b7bc3c38ac56321ba509'
ROOMS = [
    ('perler', 'testkopi.zip', 'j-1', 'r-test-valmue', 'p-test-bukett', 'beads'),
    ('strikk', 'strikketest.zip', 'j-k7', 'k-vottar', 'p-vottar', 'garn'),
]


class Static(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *_):
        pass


async def capture(browser, directory, data, output):
    server = http.server.ThreadingHTTPServer(
        ('127.0.0.1', 0), functools.partial(Static, directory=str(directory)))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    url = f'http://127.0.0.1:{server.server_port}/'
    failures = []
    try:
        for room, backup, entry, recipe, project, library in ROOMS:
            ctx = await browser.new_context(viewport={'width': 390, 'height': 844},
                                            device_scale_factor=1, accept_downloads=True)
            page = await ctx.new_page()
            page.on('pageerror', lambda e: failures.append(str(e)))

            async def go(route):
                await page.goto(f'{url}?rom={room}#/{route}')
                await page.wait_for_selector('main > *')
                await page.wait_for_timeout(600)
                await page.evaluate('document.fonts.ready')

            async def shot(name):
                await page.wait_for_timeout(250)
                await page.screenshot(path=str(output / f'{room}-{name}.png'))
                if name not in ('print-cover', 'print-entry', 'print-combined'):
                    width = await page.evaluate('document.documentElement.scrollWidth')
                    if width > 390:
                        failures.append(f'{room}/{name}: horizontal overflow ({width}px)')
                print(output.name, room, name, flush=True)

            await go('settings')
            await page.set_input_files('input[type=file]', str(data / backup))
            await page.locator('.choose-option:has-text("utan kopi")').click()
            await page.wait_for_timeout(1800)
            for name, route, check in [
                ('home', '', '.active-card'), ('diary', 'journal', '.entry-plate'),
                ('entry', f'journal/{entry}', '.post'),
                ('recipe', f'recipes/{recipe}', 'h1'),
                ('work', f'arbeid/{project}', '.work-top'),
                ('library', library, '.tube-grid' if room == 'perler' else '.yarn-list'),
                ('settings', 'settings', 'h1'), ('exlibris', 'exlibris', '.bookplate'),
            ]:
                await go(route)
                await page.wait_for_selector(check)
                await shot(name)

            await go(f'arbeid/{project}')
            for _ in range(3):
                if await page.evaluate('document.documentElement.dataset.text') == 'ekstra':
                    break
                await page.locator('button.text-size').click()
                await page.wait_for_timeout(250)
            assert await page.evaluate('document.documentElement.dataset.text') == 'ekstra'
            await shot('work-large')

            await go('journal')
            await page.get_by_role('button', name='+ Nytt', exact=True).click()
            await page.wait_for_selector('dialog[open]')
            await shot('form')
            await go('herbarium')
            await page.get_by_text('Førehandsvis og skriv ut', exact=True).click()
            await page.wait_for_selector('.book-preview .page')
            await shot('print-cover')
            await page.locator('.book-preview .page').last.scroll_into_view_if_needed()
            await shot('print-entry')
            if room == 'perler':
                await page.get_by_role('button', name='Lukk', exact=True).click()
                both = page.locator('input[value=both]')
                if await both.count():
                    await both.check()
                    await page.get_by_text('Førehandsvis og skriv ut', exact=True).click()
                    await page.wait_for_selector('.book-preview .book.both')
                    await shot('print-combined')
            await ctx.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
    return failures


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--baseline', default=BASELINE)
    args = parser.parse_args()
    out = args.output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='atelier-review-') as tmp:
        tmp = Path(tmp)
        old = tmp / 'baseline'
        old.mkdir()
        archive = subprocess.check_output(['git', 'archive', args.baseline, 'app'], cwd=ROOT)
        subprocess.run(['tar', '-xf', '-', '-C', str(old)], input=archive, check=True)
        data = tmp / 'data'
        for script in ('make-test-backup.py', 'make-knit-testset.py'):
            subprocess.run([sys.executable, str(ROOT / 'scripts' / script), str(data)], check=True)
        async with async_playwright() as p:
            engine = os.environ.get('BROWSER', 'webkit')
            options = {'executable_path': os.environ['CHROME']} if engine == 'chromium' and os.environ.get('CHROME') else {}
            browser = await getattr(p, engine).launch(**options)
            failures = []
            for version, app in [('before', old / 'app'), ('after', ROOT / 'app')]:
                target = out / version
                target.mkdir(exist_ok=True)
                failures.extend(await capture(browser, app, data, target))
            await browser.close()
            if failures:
                print('\n'.join(failures))
                sys.exit(1)
    print(f'Comparison saved to {out}')


if __name__ == '__main__':
    asyncio.run(main())
