# Embedded video on recipe and technique pages: YouTube/Vimeo links become a play box,
# the player (and any request to those sites) loads only on tap, offline says so, other links stay links.
import asyncio, os
from playwright.async_api import async_playwright
U='http://localhost:8765/'

CASES = {
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ': 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0',
    'https://youtu.be/dQw4w9WgXcQ?t=1m30s': 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0&start=90',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=42': 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0&start=42',
    'https://www.youtube.com/shorts/abcDEF12345': 'https://www.youtube-nocookie.com/embed/abcDEF12345?autoplay=1&playsinline=1&rel=0',
    'https://vimeo.com/76979871': 'https://player.vimeo.com/video/76979871?autoplay=1',
    'https://vimeo.com/76979871/abcdef1234': 'https://player.vimeo.com/video/76979871?autoplay=1&h=abcdef1234',
    'https://www.youtube.com/channel/UCxyz': None,
    'https://example.com/video.mp4': None,
    'javascript:alert(1)': None,
}

async def main():
    errors=[]; outside=[]
    async with async_playwright() as p:
        b = await getattr(p, os.environ.get('BROWSER', 'chromium')).launch(executable_path=(os.environ.get('CHROME') or None) if os.environ.get('BROWSER', 'chromium') == 'chromium' else None)
        ctx = await b.new_context(viewport={'width':390,'height':844})
        # Never reach the video sites from the tests; record any attempt.
        async def block(route): outside.append(route.request.url); await route.abort()
        await ctx.route(lambda url: 'youtube' in url or 'vimeo' in url or 'ytimg' in url, block)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(U+'#/'); await pg.wait_for_selector('.hero')

        got = await pg.evaluate('''async (cases) => { const v = await import('./js/video.js'); return Object.fromEntries(cases.map((c) => [c, v.embedUrl(c)])); }''', list(CASES))
        for k, want in CASES.items():
            print('embed', k, '->', got[k]); assert got[k] == want, (k, got[k])

        await pg.evaluate('''async () => { const { db } = await import('./js/db.js');
          await db.put('recipes', { id: 'vt-yt', name: 'Videotest', video: 'https://youtu.be/dQw4w9WgXcQ?t=42', steps: 'Steg', updatedAt: Date.now() });
          await db.put('recipes', { id: 'vt-other', name: 'Annan video', video: 'https://example.com/video', steps: 'Steg', updatedAt: Date.now() });
          await db.put('recipes', { id: 'vt-tech', kind: 'technique', name: 'Teknikk med video', video: 'https://vimeo.com/76979871', steps: 'Steg', updatedAt: Date.now() }); }''')

        await pg.goto(U+'#/recipes/vt-yt'); await pg.wait_for_selector('.video-play')
        await pg.wait_for_timeout(500)
        print('requests before tap:', outside); assert outside == []
        assert await pg.locator('a.button.video').count() == 0, 'old button still shown next to the player'
        assert await pg.locator('.video-open a').count() == 1 and await pg.locator('.video-open button:has-text("Mac")').count() == 1
        await pg.screenshot(path='/tmp/hd/s18-box.png', full_page=True)

        # Offline: message, no player
        await ctx.set_offline(True)
        await pg.click('.video-play')
        print('offline note:', await pg.locator('.video-note').is_visible(), '| iframes:', await pg.locator('iframe').count())
        assert await pg.locator('.video-note').is_visible() and await pg.locator('iframe').count() == 0
        await ctx.set_offline(False)

        await pg.click('.video-play'); await pg.wait_for_selector('.video-box iframe')
        fr = await pg.evaluate("(() => { const f = document.querySelector('.video-box iframe'); return [f.src, f.getAttribute('referrerpolicy'), f.allow, f.hasAttribute('allowfullscreen')]; })()")
        print('iframe:', fr)
        assert fr[0].startswith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ') and '&start=42' in fr[0] and fr[1] == 'strict-origin-when-cross-origin' and fr[3]
        await pg.wait_for_timeout(500)
        print('requests after tap:', [u[:60] for u in outside]); assert outside and all('youtube-nocookie.com' in u for u in outside)

        # Not embeddable: the plain button as before
        await pg.goto(U+'#/recipes/vt-other'); await pg.wait_for_selector('a.button.video')
        assert await pg.locator('.video-play').count() == 0

        # Technique page (Vimeo)
        await pg.goto(U+'#/recipes/vt-tech'); await pg.wait_for_selector('.video-play')
        await pg.click('.video-play'); await pg.wait_for_selector('.video-box iframe')
        print('technique iframe:', await pg.get_attribute('.video-box iframe', 'src'))
        await b.close()
    print('errors', errors)
asyncio.run(main())
