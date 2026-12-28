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
    await practice_round(pg, 'typing', seed); await setT(pg, 1000); await pg.click('.arena .btn'); await pg.wait_for_selector('.typ-row.now .typ-key')

# 키를 e.code 로만 보낸다. key 는 한글 자모(IME 상태)처럼 일부러 다르게 준다.
PRESS = """([code, key]) => { window.dispatchEvent(new KeyboardEvent('keydown', {code, key, bubbles:true, cancelable:true})) }"""
async def press_letter(pg, ch, ime=False):
    await pg.evaluate(PRESS, ['Key' + ch.upper(), 'ㅁ' if ime else ch])
async def cur_word(pg):
    return await pg.evaluate("[...document.querySelectorAll('.typ-row.now .typ-key')].map(e => e.textContent).join('').toLowerCase()")
async def next_word(pg):
    return await pg.evaluate("[...document.querySelectorAll('.typ-row.nxt .typ-key')].map(e => e.textContent).join('').toLowerCase()")
async def hud(pg): return await pg.inner_text('.hud')

async def type_all(pg, step_ms=100, ime=False, wrong_at=None, final_extra=0):
    """12 단어를 끝까지 친다. wrong_at=(단어번호, 글자번호) 이면 그 자리에서 일부러 한 번 틀린다. 반환: 친 단어들"""
    seen = []; t = 1000
    for wi in range(12):
        w = await cur_word(pg); seen.append(w)
        for ci, ch in enumerate(w):
            if wrong_at and wrong_at == (wi, ci):
                bad = 'q' if ch != 'q' else 'z'
                t += step_ms; await setT(pg, t); await press_letter(pg, bad, ime)
                ok('wrong key does not advance', (await pg.evaluate("document.querySelectorAll('.typ-row.now .typ-key.done').length")) == ci)
            t += step_ms; await setT(pg, t); await press_letter(pg, ch, ime)
    return seen, t

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark'); await ctx.add_init_script(MOCK)
        pg = await new_page(ctx)

        # ---- 목록·기준선 ----
        await pg.click('#tab-practice')
        txt = await pg.inner_text('.lobby'); ok('counts 전체 22 / 피지컬 15', re.search(r'전체\s*22', txt) and re.search(r'피지컬\s*15', txt), txt[:200])
        ok('solo with AI baseline', await pg.evaluate("!isDuel('typing') && baseline('typing').length === 3"))
        await pg.click('#g-typing'); bt = await pg.inner_text('#base'); ok('baseline in seconds', all(x in bt for x in ['24.00초', '14.00초', '9.00초']), bt)
        await pg.click('#tab-friend'); await pg.wait_for_selector('#gsearch')
        for q_ in ['타자 속도', '키보드', 'typing']:
            await pg.fill('#gsearch', q_); await pg.wait_for_timeout(80)
            ok(f'search "{q_}" finds the game', await pg.locator('#g-typing').count() == 1, q_)
        await pg.click('#tab-practice')

        # ---- 단어 목록 ----
        W = await pg.evaluate("GAMES.typing.words")
        ok('word list: all 5 lowercase letters', all(re.fullmatch(r'[a-z]{5}', w) for w in W), [w for w in W if not re.fullmatch(r'[a-z]{5}', w)])
        ok('word list: no duplicates, at least 60 words', len(set(W)) == len(W) and len(W) >= 60, len(W))

        # ---- 시작 화면 ----
        await begin(pg, 11)
        ok('current word shows 5 keys, next word 5 keys', await pg.locator('.typ-row.now .typ-key').count() == 5 and await pg.locator('.typ-row.nxt .typ-key').count() == 5)
        ok('first key highlighted', await pg.locator('.typ-row.now .typ-key.cur').count() == 1)
        ok('hud shows 0 / 12 and 실수 0', '0 / 12' in await hud(pg) and '실수 0' in await hud(pg), await hud(pg))
        await pg.screenshot(path=S + '/t01start.png')

        # ---- 같은 seed = 같은 단어, 다른 seed = 다른 단어 ----
        async def first_words(seed):
            await begin(pg, seed); return await cur_word(pg), await next_word(pg)
        a, a2, c = await first_words(5), await first_words(5), await first_words(6)
        ok('same seed → same words', a == a2); ok('different seed → different words', a != c)

        # ---- 한 글자 쳐 보기 ----
        await begin(pg, 21); w0 = await cur_word(pg)
        await press_letter(pg, w0[0]); ok('right key → first key done', await pg.locator('.typ-row.now .typ-key.done').count() == 1)
        await press_letter(pg, 'q' if w0[1] != 'q' else 'z')
        ok('wrong key → still one done, 실수 1', await pg.locator('.typ-row.now .typ-key.done').count() == 1 and '실수 1' in await hud(pg), await hud(pg))
        ok('wrong key flashes the row', await pg.locator('.typ-row.now.bad').count() == 1)
        await pg.keyboard.press('Shift'); await pg.keyboard.press('Space'); await pg.keyboard.press('Digit5')
        ok('non-letter keys are ignored (no penalty)', '실수 1' in await hud(pg), await hud(pg))
        await pg.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', {code:'Key' + document.querySelectorAll('.typ-row.now .typ-key')[1].textContent.toUpperCase(), key:'x', ctrlKey:true, bubbles:true}))")
        ok('Ctrl+letter is ignored', await pg.locator('.typ-row.now .typ-key.done').count() == 1)
        await pg.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', {code:'Key' + document.querySelectorAll('.typ-row.now .typ-key')[1].textContent.toUpperCase(), key:'x', repeat:true, bubbles:true}))")
        ok('held key (repeat) is ignored', await pg.locator('.typ-row.now .typ-key.done').count() == 1)

        # ---- 12단어 완주: 실수 0 ----
        await begin(pg, 21)
        seen, t_end = await type_all(pg, 100)
        ok('12 distinct words were shown', len(seen) == 12 and len(set(seen)) == 12, seen)
        ok('every word comes from the list', all(w in W for w in seen))
        await pg.wait_for_selector('#score', timeout=8000); s = await pg.inner_text('#score')
        exp = (t_end - 1000) / 1000
        ok('score = elapsed (no mistakes)', abs(float(s.replace('초', '')) - exp) < 0.02, (s, exp))
        await pg.screenshot(path=S + '/t02result.png')

        # ---- 한글 입력 상태(key 가 'ㅁ')여도 e.code 로 읽는다 + 한 번 틀리면 +0.5초 ----
        await begin(pg, 21)
        seen2, t_end = await type_all(pg, 100, ime=True, wrong_at=(3, 2))
        ok('same seed → same 12 words as before', seen2 == seen)
        await pg.wait_for_selector('#score', timeout=8000); s = await pg.inner_text('#score'); exp = (t_end - 1000) / 1000 + 0.5
        ok('IME-style keys work, one mistake adds 0.5s', abs(float(s.replace('초', '')) - exp) < 0.02, (s, exp))

        # ---- 진행 중 화면과 완료 화면 문구 ----
        await begin(pg, 33)
        t = 1000
        for wi in range(5):
            w = await cur_word(pg)
            for ch in w: t += 120; await setT(pg, t); await press_letter(pg, ch)
        await pg.wait_for_timeout(150)
        ok('hud 5 / 12', '5 / 12' in await hud(pg), await hud(pg))
        await pg.screenshot(path=S + '/t03mid.png')
        for ch in (await cur_word(pg))[:3]: t += 120; await setT(pg, t); await press_letter(pg, ch)
        await pg.screenshot(path=S + '/t04mid2.png')
        await pg.evaluate("go('mode')"); await pg.mouse.move(300, 300); await pg.wait_for_timeout(300)

        # ---- 끝난 직후 화면에 분당 타수 ----
        await begin(pg, 33); t = 1000
        for wi in range(12):
            w = await cur_word(pg)
            for ch in w:
                t += 100; await setT(pg, t); await press_letter(pg, ch)
                if wi == 11 and ch == w[-1]: break
        txt = await pg.inner_text('.typ'); ok('finish shows time and 분당 N타', re.search(r'\d+\.\d\d초 · 분당 \d+타', txt), txt)
        cpm = int(re.search(r'분당 (\d+)타', txt).group(1)); ok('CPM = 60 chars x 60 / seconds', abs(cpm - round(3600 / ((t - 1000) / 1000))) <= 1, (cpm, t))
        await pg.screenshot(path=S + '/t05finish.png')
        await pg.wait_for_selector('#score', timeout=8000)

        # ---- AI 대전 ----
        await pg.evaluate("go('aiRound', {diff:'normal', choice:'typing', games:['typing'], seed:3, mine:[], theirs:[]})"); await pg.wait_for_selector('.arena')
        await setT(pg, 1000); await pg.click('.arena .btn'); await setT(pg, 8000); await pg.wait_for_timeout(300)
        lanes = await pg.inner_text('.lanes'); ok('AI lane shows n / 12', re.search(r'\d+\s*/\s*12', lanes), lanes)
        await pg.evaluate("go('mode')"); await pg.mouse.move(300, 300); await pg.wait_for_timeout(300)

        # ---- 4개 국어 + 라이트 테마 ----
        for lg in ['zh', 'ja', 'en', 'ko']:
            await pg.evaluate(f"state.lang = '{lg}'")
            await begin(pg, 1)
            body = await pg.inner_text('body'); ok(f'{lg}: no undefined/NaN/null', 'undefined' not in body and 'NaN' not in body and not re.search(r'\bnull\b', body), body[:300])
            ok(f'{lg}: status has n / 12', '0 / 12' in await hud(pg), await hud(pg))
            if lg != 'ko': await pg.screenshot(path=S + f'/t06-{lg}.png')
            await pg.evaluate("go('mode')")
        await pg.evaluate("document.documentElement.dataset.theme = 'light'")
        await begin(pg, 7); await pg.screenshot(path=S + '/t07-light.png')
        await pg.evaluate("delete document.documentElement.dataset.theme")

        # ---- 작은 화면 ----
        await pg.set_viewport_size({'width': 1024, 'height': 700}); await begin(pg, 7)
        sz = await pg.evaluate("(() => { const r = document.querySelector('.typ').getBoundingClientRect(), a = document.querySelector('.arena').getBoundingClientRect(); return [r.width, r.height, a.width, a.height] })()")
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
