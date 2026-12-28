import sys, asyncio, re, json
from playwright.async_api import async_playwright
S = sys.argv[1]; URL = 'http://127.0.0.1:8765/index.html'
errors = []; results = []
def ok(name, cond=True, extra=''):
    results.append((name, bool(cond), extra)); print(('PASS ' if cond else 'FAIL ') + name + (' :: ' + str(extra) if extra and not cond else ''), flush=True)

async def new_page(ctx, nick='테스터', lang='ko', tag=''):
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(tag + str(e)))
    pg.on('console', lambda m: errors.append(tag + 'console:' + m.text) if m.type == 'error' and 'fonts' not in m.text and 'Failed to load resource' not in m.text else None)
    await pg.goto(URL); await pg.fill('#nick', nick); await pg.press('#nick', 'Enter')
    await pg.click(f'.tile.lang[lang="{lang}"]'); await pg.wait_for_selector('.lobby')
    return pg

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for scheme in ('dark', 'light'):
            ctx = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme=scheme)
            await ctx.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())
            # 이름: 언어별
            for lang, want in (('ko', '카타'), ('zh', 'Kata'), ('ja', 'Kata'), ('en', 'Kata')):
                pg = await new_page(ctx, lang=lang, tag=f'{scheme}-{lang}:')
                ok(f'{scheme} {lang} document.title', await pg.title() == want, await pg.title())
                txt = await pg.inner_text('#brand')
                ok(f'{scheme} {lang} topbar brand text', txt.strip().lower() == want.lower(), txt)
                body = await pg.evaluate("document.body.innerText + JSON.stringify(LANGS) + JSON.stringify(IDS.map(i => GAMES[i].text))")
                ok(f'{scheme} {lang} no old name left', not re.search(r'찰나|刹那|Chalna|CHALNA', body))
                if lang == 'ko':
                    # 로고: 마크 구조와 크기
                    info = await pg.evaluate("""() => {
                      const svg = document.querySelector('#brand .logo svg');
                      const a = svg.querySelector('path.a'), g = svg.querySelector('path.b');
                      const nums = g.getAttribute('d').match(/-?\\d+(?:\\.\\d+)?/g).map(Number);
                      const pts = []; for (let i = 0; i < nums.length; i += 2) pts.push([nums[i], nums[i+1]]);
                      return {strokes: (g.getAttribute('d').match(/M/g) || []).length, plate: a.getAttribute('d'), pts,
                        wordTransform: getComputedStyle(document.querySelector('#brand > span:not(.logo)')).textTransform,
                        icon: (document.querySelector('link[rel~=icon]') || {}).href || '',
                        fill: getComputedStyle(a).fill, inkFill: getComputedStyle(g).fill,
                        size: document.querySelector('#brand .logo').getBoundingClientRect().width};
                    }""")
                    ok(f'{scheme} logo has 9 strokes', info['strokes'] == 9, info['strokes'])
                    inside = all(0 <= x <= 28 and 0 <= y <= 28 and (x - y) <= 20 and (y - x) <= 20 for x, y in info['pts'])
                    ok(f'{scheme} 型 stays clear of plate corner cuts', inside)
                    ok(f'{scheme} wordmark uppercase', info['wordTransform'] == 'uppercase', info['wordTransform'])
                    ok(f'{scheme} favicon is inline svg', info['icon'].startswith('data:image/svg+xml'), info['icon'][:40])
                    ok(f'{scheme} logo colors differ (plate vs 型)', info['fill'] != info['inkFill'], (info['fill'], info['inkFill']))
                    ok(f'{scheme} topbar logo size 26', round(info['size']) == 26, info['size'])
                    await pg.screenshot(path=f'{S}/brand_top_{scheme}.png', clip={'x': 0, 'y': 0, 'width': 1280, 'height': 70})
                    chip = pg.locator('#nickbtn')
                    await chip.screenshot(path=f'{S}/brand_chip_{scheme}.png')
                await pg.close()
            # 닉네임 화면(히어로)
            pg = await ctx.new_page(); await pg.goto(URL); await pg.wait_for_selector('.hero')
            tl = await pg.evaluate("() => Object.fromEntries(Object.keys(LANGS).map(l => [l, L[l].tagline]))")
            ok(f'{scheme} taglines set', tl == {'ko': '한 판 더, 손에 익을 때까지', 'zh': '再来一局，练到手熟为止', 'ja': 'もう一戦、手に馴染むまで', 'en': "One more round, until it's second nature"}, tl)
            ok(f'{scheme} hero tagline shown', (await pg.inner_text('.hero p.muted')).strip() in tl.values())
            ok(f'{scheme} hero logo is large', round(await pg.evaluate("document.querySelector('.hero .logo').getBoundingClientRect().width")) == 96)
            for h in (860, 720):
                await pg.set_viewport_size({'width': 1280, 'height': h}); await pg.wait_for_timeout(150)
                vs = await pg.locator('.vsline').bounding_box()
                ok(f'{scheme} hero fits at 1280x{h}', vs['y'] + vs['height'] <= h and await pg.evaluate('document.documentElement.scrollHeight') <= h + 1, (vs, await pg.evaluate('document.documentElement.scrollHeight')))
                await pg.screenshot(path=f'{S}/brand_hero_{scheme}_{h}.png')
            await pg.set_viewport_size({'width': 560, 'height': 900}); await pg.wait_for_timeout(150)
            ok(f'{scheme} hero no sideways scroll at 560', await pg.evaluate('document.documentElement.scrollWidth') <= 560)
            await pg.screenshot(path=f'{S}/brand_hero_{scheme}_560.png')
            await pg.set_viewport_size({'width': 1280, 'height': 860})
            ok(f'{scheme} hero shows brand', (await pg.inner_text('.hero h1')).strip().lower() in ('카타', 'kata'), await pg.inner_text('.hero h1'))
            await pg.screenshot(path=f'{S}/brand_hero_{scheme}.png')
            await pg.close(); await ctx.close()
        await b.close()
    ok('no page errors', not errors, errors[:3])
    bad = [r for r in results if not r[1]]
    print(f'\n{len(results) - len(bad)}/{len(results)} passed'); sys.exit(1 if bad else 0)
asyncio.run(main())
