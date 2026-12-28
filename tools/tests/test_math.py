import sys, asyncio, re, traceback
from playwright.async_api import async_playwright
S = sys.argv[1]; URL = 'http://127.0.0.1:8765/index.html'
MOCK = """
(()=>{ const real = performance.now.bind(performance); window.__T = null; performance.now = () => window.__T == null ? real() : window.__T; })();
"""
errors = []; results = []
def ok(name, cond=True, extra=''):
    results.append((name, bool(cond), extra)); print(('PASS ' if cond else 'FAIL ') + name + (' :: ' + str(extra) if extra and not cond else ''), flush=True)

async def new_page(ctx, nick='테스터', lang='ko'):
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: errors.append('console:' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    await pg.goto(URL); await pg.fill('#nick', nick); await pg.press('#nick', 'Enter')
    await pg.click(f'.tile.lang[lang="{lang}"]'); await pg.wait_for_selector('.lobby')
    return pg
async def practice_round(pg, gid, seed=1):
    await pg.evaluate("([g, s]) => { const o = Math.random; Math.random = () => s / 4294967296; try { go('play', {id:g}) } finally { Math.random = o } }", [gid, seed])
    await pg.wait_for_selector('.arena')
async def setT(pg, v): await pg.evaluate("v => { window.__T = v }", v)
async def begin(pg, seed):
    await practice_round(pg, 'math_quick', seed); await setT(pg, 1000); await pg.click('.arena .btn'); await pg.wait_for_selector('.mth-q')

KEY = """([code, key]) => { window.dispatchEvent(new KeyboardEvent('keydown', {code, key, bubbles:true, cancelable:true})) }"""
async def key(pg, code, k='Process'): await pg.evaluate(KEY, [code, k])
async def digits(pg, s, numpad=False):
    for ch in s: await key(pg, ('Numpad' if numpad else 'Digit') + ch, 'ㅁ')
async def question(pg): return (await pg.inner_text('.mth-q')).strip()
async def typed(pg):
    t = await pg.inner_text('.mth-in'); return '' if t.strip() == '?' else t.strip()
async def hud(pg): return await pg.inner_text('.hud')
def solve(q):
    expr = q.replace('=', '').replace('−', '-').replace('×', '*').strip()
    assert re.fullmatch(r'[\d +\-*]+', expr), expr
    return eval(expr)
async def next_q(pg, prev):
    await pg.wait_for_function("p => document.querySelector('.mth-q').textContent.trim() !== p && document.querySelector('.mth-q').textContent.trim() !== ''", arg=prev, timeout=4000)
    await pg.wait_for_timeout(30)

async def solve_all(pg, step_ms=1500, wrong_at=None, numpad=False):
    """10문제를 끝까지 푼다. wrong_at=문제번호 이면 그 문제에서 일부러 한 번 틀린다. 반환: (문제들, 끝난 시각)"""
    qs = []; t = 1000
    for i in range(10):
        q = await question(pg); qs.append(q); ans = str(solve(q))
        if wrong_at == i:
            bad = ans[:-1] + str((int(ans[-1]) + 1) % 10)
            t += step_ms; await setT(pg, t); await digits(pg, bad, numpad)
            await pg.wait_for_timeout(300)
            ok(f'q{i+1}: wrong answer is cleared and same question stays', await typed(pg) == '' and await question(pg) == q, (await typed(pg), await question(pg)))
        t += step_ms; await setT(pg, t); await digits(pg, ans, numpad)
        if i < 9: await next_q(pg, q)
    return qs, t

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark'); await ctx.add_init_script(MOCK)
        pg = await new_page(ctx)

        # ---- 목록·기준선 ----
        await pg.click('#tab-practice')
        txt = await pg.inner_text('.lobby'); ok('counts 전체 22 / 피지컬 15', re.search(r'전체\s*22', txt) and re.search(r'피지컬\s*15', txt), txt[:200])
        ok('solo with AI baseline', await pg.evaluate("!isDuel('math_quick') && baseline('math_quick').length === 3"))
        await pg.click('#g-math_quick'); bt = await pg.inner_text('#base'); ok('baseline in seconds', all(x in bt for x in ['38.00초', '26.00초', '17.00초']), bt)
        await pg.click('#tab-friend'); await pg.wait_for_selector('#gsearch')
        for q_ in ['암산', '계산', 'math']:
            await pg.fill('#gsearch', q_); await pg.wait_for_timeout(80)
            ok(f'search "{q_}" finds the game', await pg.locator('#g-math_quick').count() == 1, q_)
        await pg.click('#tab-practice')

        # ---- 문제 생성 (여러 판) ----
        sets = await pg.evaluate("""() => { const out = []; for (let s = 1; s <= 300; s++){ let k = s * 2654435761 >>> 0; const rnd = () => { k = (k + 0x6D2B79F5) | 0; let t = Math.imul(k ^ k >>> 15, 1 | k); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }; out.push(GAMES.math_quick.make(rnd)) } return out }""")
        good = all(len(P) == 10 and all(isinstance(x['a'], int) and 1 <= x['a'] <= 999 and solve(x['q']) == x['a'] for x in P) and len({x['q'] for x in P}) == 10 for P in sets)
        ok('300 generated sets: 10 distinct problems, integer answers 1..999, q matches a', good)
        ok('difficulty ramps up: first 3 are additions, last is "x + c"', all(re.fullmatch(r'\d+ \+ \d+', P[0]['q']) and re.fullmatch(r'\d+ × \d+ \+ \d+', P[9]['q']) for P in sets))

        # ---- 시작 화면 ----
        await begin(pg, 11); q0 = await question(pg)
        ok('question shown with "="', re.fullmatch(r'\d+ [+−×] \d+( [+−×] \d+)? =', q0) is not None, q0)
        ok('answer box starts empty ("?")', await typed(pg) == '' and await pg.locator('.mth-in.empty').count() == 1)
        ok('hud 0 / 10, 실수 0', '0 / 10' in await hud(pg) and '실수 0' in await hud(pg), await hud(pg))
        await pg.screenshot(path=S + '/q01start.png')

        # ---- 같은 seed = 같은 문제, 다른 seed = 다른 문제 ----
        async def first_q(seed): await begin(pg, seed); return await question(pg)
        a, a2, c = await first_q(5), await first_q(5), await first_q(6)
        ok('same seed → same problems', a == a2); ok('different seed → different problems', a != c)

        # ---- 입력: 지우기, 엔터, 오답 ----
        await begin(pg, 21); q = await question(pg); ans = str(solve(q))
        await key(pg, 'Enter'); ok('Enter on empty input does nothing', '실수 0' in await hud(pg))
        await digits(pg, ans[0]); ok('typed digit shows', await typed(pg) == ans[0], await typed(pg))
        await key(pg, 'Backspace'); ok('Backspace erases', await typed(pg) == '')
        await key(pg, 'Backspace'); ok('Backspace on empty is harmless', await typed(pg) == '' and '실수 0' in await hud(pg))
        await key(pg, 'KeyA', 'a'); await key(pg, 'Space', ' '); ok('non-digit keys ignored', await typed(pg) == '' and '실수 0' in await hud(pg))
        await pg.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', {code:'Digit1', key:'1', ctrlKey:true, bubbles:true}))"); ok('Ctrl+digit ignored', await typed(pg) == '')
        # 한 자리만 치고 Enter → 틀림 (정답이 두 자리 이상이고 첫 자리만 일부러 틀리게)
        wrong_first = str((int(ans[0]) % 9) + 1) if len(ans) > 1 else str((int(ans) % 9) + 1)
        await digits(pg, wrong_first)
        if len(ans) > 1:
            ok('partial wrong input is not judged yet', await typed(pg) == wrong_first and '실수 0' in await hud(pg))
            await key(pg, 'Enter')
        await pg.wait_for_timeout(300)
        ok('Enter submits → counted as a mistake', '실수 1' in await hud(pg), await hud(pg))
        ok('wrong flash then cleared, same question', await typed(pg) == '' and await question(pg) == q, (await typed(pg), await question(pg)))
        await digits(pg, ans); await pg.wait_for_function("() => document.querySelector('.hud').textContent.includes('1 / 10')", timeout=3000)
        ok('right answer advances to 1 / 10', '1 / 10' in await hud(pg) and '실수 1' in await hud(pg), await hud(pg))
        await pg.screenshot(path=S + '/q02mid.png')

        # ---- 10문제 완주: 실수 0, 점수 = 걸린 시간 ----
        await begin(pg, 21); qs, t_end = await solve_all(pg)
        ok('10 distinct questions seen', len(set(qs)) == 10, qs)
        await pg.wait_for_selector('#score', timeout=8000); s = await pg.inner_text('#score'); exp = (t_end - 1000) / 1000
        ok('score = elapsed (no mistakes)', abs(float(s.replace('초', '')) - exp) < 0.02, (s, exp))
        await pg.screenshot(path=S + '/q03result.png')

        # ---- 한 번 틀리면 +1초 (숫자패드로 입력) ----
        await begin(pg, 21); qs2, t_end = await solve_all(pg, wrong_at=3, numpad=True)
        ok('same seed → same 10 questions as before', qs2 == qs)
        await pg.wait_for_selector('#score', timeout=8000); s = await pg.inner_text('#score'); exp = (t_end - 1000) / 1000 + 1
        ok('numpad works, one mistake adds 1s', abs(float(s.replace('초', '')) - exp) < 0.02, (s, exp))

        # ---- 끝난 직후 화면 ----
        await begin(pg, 33); t = 1000
        for i in range(10):
            q = await question(pg); t += 1000; await setT(pg, t); await digits(pg, str(solve(q)))
            if i < 9: await next_q(pg, q)
        ok('finish shows time with unit and a check mark', re.search(r'\d+\.\d\d초', await pg.inner_text('.mth')) and '✓' in await pg.inner_text('.mth'), await pg.inner_text('.mth'))
        await pg.screenshot(path=S + '/q04finish.png'); await pg.wait_for_selector('#score', timeout=8000)

        # ---- AI 대전 ----
        await pg.evaluate("go('aiRound', {diff:'normal', choice:'math_quick', games:['math_quick'], seed:3, mine:[], theirs:[]})"); await pg.wait_for_selector('.arena')
        await setT(pg, 1000); await pg.click('.arena .btn'); await setT(pg, 9000); await pg.wait_for_timeout(300)
        lanes = await pg.inner_text('.lanes'); ok('AI lane shows n / 10', re.search(r'\d+\s*/\s*10', lanes), lanes)
        await pg.evaluate("go('mode')"); await pg.mouse.move(300, 300); await pg.wait_for_timeout(300)

        # ---- 4개 국어 + 라이트 + 작은 화면 ----
        for lg in ['zh', 'ja', 'en', 'ko']:
            await pg.evaluate(f"state.lang = '{lg}'"); await begin(pg, 1)
            body = await pg.inner_text('body'); ok(f'{lg}: no undefined/NaN/null', 'undefined' not in body and 'NaN' not in body and not re.search(r'\bnull\b', body), body[:300])
            ok(f'{lg}: status has 0 / 10', '0 / 10' in await hud(pg), await hud(pg))
            ok(f'{lg}: hint text', len((await pg.inner_text('.arena .hint')).strip()) > 5)
            if lg != 'ko': await pg.screenshot(path=S + f'/q05-{lg}.png')
            await pg.evaluate("go('mode')")
        await pg.evaluate("document.documentElement.dataset.theme = 'light'"); await begin(pg, 7); await pg.screenshot(path=S + '/q06-light.png')
        await pg.evaluate("delete document.documentElement.dataset.theme")
        await pg.set_viewport_size({'width': 1024, 'height': 700}); await begin(pg, 7)
        sz = await pg.evaluate("(() => { const r = document.querySelector('.mth').getBoundingClientRect(), a = document.querySelector('.arena').getBoundingClientRect(); return [r.width, r.height, a.width, a.height] })()")
        ok('fits at 1024 wide', sz[0] <= sz[2] + 1 and sz[1] <= sz[3] + 1, sz)
        ok('no sideways scroll', await pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"))
        await pg.close(); await b.close()
    print('\nERRORS:', errors)
    bad = [r for r in results if not r[1]]
    print(f'{len(results) - len(bad)}/{len(results)} passed'); print('FAILED:', [r[0] for r in bad])

try:
    asyncio.run(main())
except Exception:
    traceback.print_exc(); print('RESULTS SO FAR', len(results), [r[0] for r in results if not r[1]])
