import sys, asyncio, re, traceback
from playwright.async_api import async_playwright
S = sys.argv[1]; URL = 'http://127.0.0.1:8765/index.html'
# 기다리는 시간을 줄이기 위해 setTimeout 을 __speed 배 빠르게 돌린다 (게임 안의 g.later 가 setTimeout 을 쓴다)
MOCK = """
(()=>{ window.__speed = 1; const st = window.setTimeout.bind(window); window.setTimeout = (f, ms, ...a) => st(f, (ms || 0) / (window.__speed || 1), ...a); })();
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

async def open_game(pg, ai=None, speed=1):
    """연습으로 눈치 카드를 열고 시작 버튼을 누른다. ai: AI가 낼 카드 목록(없으면 원래 AI), None 이면 그대로"""
    await pg.evaluate("s => { window.__speed = s }", speed)
    if ai is not None:
        await pg.evaluate("seq => { if (!GAMES.mind_cards.__orig) GAMES.mind_cards.__orig = GAMES.mind_cards.ai.choose; GAMES.mind_cards.ai.choose = ({turn}) => seq[turn] }", ai)
    else:
        await pg.evaluate("() => { if (GAMES.mind_cards.__orig) GAMES.mind_cards.ai.choose = GAMES.mind_cards.__orig }")
    await pg.evaluate("go('play', {id:'mind_cards'})"); await pg.wait_for_selector('.arena')
    await pg.click('.arena .btn'); await pg.wait_for_selector('.mc .mc-card')

async def slots(pg):
    return await pg.evaluate("[document.querySelector('.mc-slot.me').textContent, document.querySelector('.mc-slot.rv').textContent]")
async def scores(pg):
    return await pg.evaluate("[+document.querySelector('.mc-score .me b').textContent, +document.querySelector('.mc-score .rv b').textContent]")
async def msg(pg): return await pg.inner_text('.mc-msg')
async def pick(pg, n, how='click'):
    if how == 'click': await pg.click(f'.mc-card:text-is("{n}")')
    else: await pg.keyboard.press(f'Digit{n}')
async def wait_reveal(pg, rnd):
    """rnd번째 라운드(1부터)의 결과가 나올 때까지 기다린다 = 상대 카드가 보인다"""
    await pg.wait_for_function("() => /^[1-7]$/.test(document.querySelector('.mc-slot.rv').textContent)", timeout=6000)
def beats(a, b): return True if (a == 1 and b == 7) else False if (a == 7 and b == 1) else a > b

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark'); await ctx.add_init_script(MOCK)
        pg = await new_page(ctx)

        # ---- 목록 ----
        await pg.click('#tab-practice')
        txt = await pg.inner_text('.lobby'); ok('counts 전체 22', re.search(r'전체\s*22', txt), txt[:200])
        ok('duel game (no AI baseline)', await pg.evaluate("isDuel('mind_cards') && GAMES.mind_cards.cat === 'tension'"))
        await pg.click('#tab-friend'); await pg.wait_for_selector('#gsearch')
        for q_ in ['심리전', '눈치', 'mind cards', '카드']:
            await pg.fill('#gsearch', q_); await pg.wait_for_timeout(80)
            ok(f'search "{q_}" finds the game', await pg.locator('#g-mind_cards').count() == 1, q_)
        await pg.click('#tab-practice')

        # ---- 시작 화면 ----
        await open_game(pg, ai=[7, 1, 5, 2, 6, 3, 4])
        ok('7 cards in hand, 7 rival chips', await pg.locator('.mc-card').count() == 7 and await pg.locator('.mc-chip').count() == 7)
        ok('all cards enabled, empty slots', await pg.locator('.mc-card:not(:disabled)').count() == 7 and await slots(pg) == ['', ''])
        ok('status shows round 1/7 and countdown', '1/7' in await pg.inner_text('.hud') and '남은 시간' in await pg.inner_text('.hud'), await pg.inner_text('.hud'))
        ok('hint mentions 1 beats 7', '1은 7을 이겨요' in await pg.inner_text('.mc .hint'))
        await pg.screenshot(path=S + '/m01start.png')

        # ---- 규칙 판정: 1이 7을 잡는다 / 7이 1에게 잡힌다 / 무승부 / 큰 수 / 작은 수 ----
        mine_seq = [1, 7, 5, 6, 2, 4, 3]; ai_seq = [7, 1, 5, 2, 6, 3, 4]
        exp_w = exp_l = 0
        for r in range(7):
            m_, a_ = mine_seq[r], ai_seq[r]
            await pick(pg, m_, 'click' if r % 2 == 0 else 'key')
            ok(f'r{r+1}: my card shown, hand locked', (await slots(pg))[0] == str(m_) and await pg.locator('.mc-card:not(:disabled)').count() == 0)
            if r == 0: await pg.screenshot(path=S + '/m02picked.png')
            await wait_reveal(pg, r + 1)
            sl = await slots(pg); ok(f'r{r+1}: rival card revealed = {a_}', sl == [str(m_), str(a_)], sl)
            if m_ == a_: res = 'draw'
            elif beats(m_, a_): res = 'win'; exp_w += 1
            else: res = 'lose'; exp_l += 1
            sc = await scores(pg); ok(f'r{r+1}: score {exp_w}-{exp_l}', sc == [exp_w, exp_l], sc)
            mtxt = await msg(pg)
            want = {'draw': '무승부', 'win': '1이 7을 잡았다' if (m_, a_) == (1, 7) else '이겼다', 'lose': '7이 1에게 잡혔다' if (m_, a_) == (7, 1) else '졌다'}[res]
            ok(f'r{r+1}: message "{want}"', want in mtxt, mtxt)
            used = await pg.evaluate("[...document.querySelectorAll('.mc-chip.used')].map(e => +e.textContent).sort()")
            ok(f'r{r+1}: rival chips used = {sorted(ai_seq[:r+1])}', used == sorted(ai_seq[:r+1]), used)
            if r < 6:
                await pg.wait_for_function("() => document.querySelector('.mc-slot.me').textContent === ''", timeout=6000)
                dis = await pg.evaluate("[...document.querySelectorAll('.mc-card:disabled')].map(e => +e.textContent).sort()")
                ok(f'r{r+2}: used cards stay disabled', dis == sorted(mine_seq[:r+1]), dis)
                if r == 0:
                    st_before = await pg.locator('.mc-card:disabled').count()
                    await pg.evaluate("document.querySelector('.mc-card:disabled').click()")      # 이미 쓴 카드를 억지로 눌러도 무시
                    await pg.keyboard.press('Digit1'); await pg.wait_for_timeout(120)
                    ok('re-playing a used card is ignored', (await slots(pg)) == ['', ''] and await pg.locator('.mc-card:disabled').count() == st_before)
        await pg.wait_for_function("() => document.querySelector('.mc-msg').textContent === '무승부'", timeout=6000)
        ok('final: draw 3-3 → 무승부', await scores(pg) == [3, 3], await scores(pg))
        await pg.screenshot(path=S + '/m03end.png')
        await pg.wait_for_selector('.mc', state='detached', timeout=8000)
        await pg.wait_for_timeout(400); await pg.screenshot(path=S + '/m04result.png')

        # ---- 7전 전승: 승리 ----
        await open_game(pg, ai=[1, 2, 3, 4, 5, 6, 7], speed=12)
        for r, c in enumerate([2, 3, 4, 5, 6, 7, 1]):
            await pick(pg, c); await wait_reveal(pg, r + 1)
            if r < 6: await pg.wait_for_function("() => document.querySelector('.mc-slot.me').textContent === ''", timeout=6000)
        await pg.wait_for_function("() => document.querySelector('.mc-msg').textContent.includes('승리')", timeout=6000)
        ok('7-0 → 승리!', await scores(pg) == [7, 0], (await msg(pg), await scores(pg)))
        await pg.wait_for_selector('.mc', state='detached', timeout=8000)

        # ---- 전패: 패배 ----
        await open_game(pg, ai=[2, 3, 4, 5, 6, 7, 1], speed=12)
        for r, c in enumerate([1, 2, 3, 4, 5, 6, 7]):
            await pick(pg, c); await wait_reveal(pg, r + 1)
            if r < 6: await pg.wait_for_function("() => document.querySelector('.mc-slot.me').textContent === ''", timeout=6000)
        await pg.wait_for_function("() => document.querySelector('.mc-msg').textContent.includes('패배')", timeout=6000)
        ok('0-7 → 패배…', await scores(pg) == [0, 7], (await msg(pg), await scores(pg)))
        await pg.wait_for_selector('.mc', state='detached', timeout=8000)

        # ---- 상대가 이상한 값(범위 밖, 이미 쓴 카드)을 보내도 상대의 가장 낮은 남은 카드로 친다 ----
        await open_game(pg, ai=[99, 3, 3, -1, 0, 3.5, 3], speed=12)
        rv = []
        for r, c in enumerate([4, 5, 6, 7, 1, 2, 3]):
            await pick(pg, c); await wait_reveal(pg, r + 1); rv.append((await slots(pg))[1])
            if r < 6: await pg.wait_for_function("() => document.querySelector('.mc-slot.me').textContent === ''", timeout=6000)
        ok('bad rival values → lowest remaining card each time', rv == ['1', '3', '2', '4', '5', '6', '7'], rv)
        await pg.wait_for_selector('.mc', state='detached', timeout=8000)

        # ---- 시간 초과: 남은 카드 중 하나가 자동으로 나간다 ----
        await open_game(pg, ai=[4, 4, 4, 4, 4, 4, 4], speed=10)
        await pg.wait_for_function("() => /^[1-7]$/.test(document.querySelector('.mc-slot.me').textContent)", timeout=5000)
        ok('timeout plays a card automatically', await pg.locator('.mc-card:disabled').count() >= 1)
        await pg.wait_for_function("() => /^[1-7]$/.test(document.querySelector('.mc-slot.rv').textContent)", timeout=5000)
        ok('then the round resolves normally', len(await msg(pg)) > 0, await msg(pg))
        await pg.evaluate("go('mode')"); await pg.wait_for_timeout(300)

        # ---- 상대가 나가면 ----
        await open_game(pg, ai=[None] * 7, speed=10)
        await pick(pg, 4)
        await pg.wait_for_function("() => document.querySelector('.mc-msg') && document.querySelector('.mc-msg').textContent.includes('나갔')", timeout=5000)
        ok('rival left message', '나갔' in await msg(pg), await msg(pg))
        await pg.wait_for_selector('.mc', state='detached', timeout=8000)

        # ---- 진짜 AI(원래 선택 함수): 7라운드 동안 AI가 1~7을 한 번씩만 낸다 ----
        await open_game(pg, ai=None, speed=12)
        rvs = []; mys = []
        for r, c in enumerate([7, 6, 5, 4, 3, 2, 1]):
            await pick(pg, c); await wait_reveal(pg, r + 1); sl = await slots(pg); mys.append(sl[0]); rvs.append(sl[1])
            if r < 6: await pg.wait_for_function("() => document.querySelector('.mc-slot.me').textContent === ''", timeout=6000)
        ok('real AI plays each card exactly once', sorted(rvs) == ['1', '2', '3', '4', '5', '6', '7'], rvs)
        sc = await scores(pg)
        ew = sum(1 for m_, a_ in zip(mys, rvs) if beats(int(m_), int(a_))); el = sum(1 for m_, a_ in zip(mys, rvs) if int(m_) != int(a_) and not beats(int(m_), int(a_)))
        ok('real AI: score matches the rules', sc == [ew, el], (sc, ew, el))
        await pg.wait_for_selector('.mc', state='detached', timeout=8000)

        # ---- AI 난이도: 읽는 AI가 더 자주 이긴다 (논리만 따로 많이 돌려 본다) ----
        rate = await pg.evaluate("""() => { const beats = (a, b) => a === 1 && b === 7 ? true : a === 7 && b === 1 ? false : a > b, out = {};
          for (const diff of ['easy', 'normal', 'hard']){ let w = 0, l = 0;
            for (let k = 0; k < 600; k++){ const mine = [1,2,3,4,5,6,7].sort(() => Math.random() - .5);
              for (let t = 0; t < 7; t++){ const a = GAMES.mind_cards.__orig ? GAMES.mind_cards.__orig({turn:t, mine:mine[t], diff, seed:k + 1, random:Math.random}) : GAMES.mind_cards.ai.choose({turn:t, mine:mine[t], diff, seed:k + 1, random:Math.random});
                if (beats(a, mine[t])) w++; else if (a !== mine[t]) l++ } }
            out[diff] = w / (w + l) }
          return out }""")
        ok('AI strength easy < normal < hard (AI win rate)', rate['easy'] < rate['normal'] < rate['hard'], rate)
        ok('even hard AI is beatable (win rate < 75%)', rate['hard'] < .75, rate)

        # ---- 4개 국어 + 라이트 + 작은 화면 ----
        for lg in ['zh', 'ja', 'en', 'ko']:
            await pg.evaluate(f"state.lang = '{lg}'")
            await open_game(pg, ai=[4] * 7, speed=1)
            body = await pg.inner_text('body'); ok(f'{lg}: no undefined/NaN/null', 'undefined' not in body and 'NaN' not in body and not re.search(r'\bnull\b', body), body[:300])
            ok(f'{lg}: status has 1/7', '1/7' in await pg.inner_text('.hud'), await pg.inner_text('.hud'))
            await pick(pg, 4); await wait_reveal(pg, 1)
            ok(f'{lg}: result message not empty', len((await msg(pg)).strip()) > 0)
            if lg != 'ko': await pg.screenshot(path=S + f'/m05-{lg}.png')
            await pg.evaluate("go('mode')"); await pg.wait_for_timeout(200)
        await pg.evaluate("document.documentElement.dataset.theme = 'light'")
        await open_game(pg, ai=[7] * 7); await pick(pg, 1); await wait_reveal(pg, 1); await pg.screenshot(path=S + '/m06-light.png')
        await pg.evaluate("delete document.documentElement.dataset.theme; go('mode')"); await pg.wait_for_timeout(200)
        await pg.set_viewport_size({'width': 1024, 'height': 700}); await open_game(pg, ai=[4] * 7)
        sz = await pg.evaluate("(() => { const r = document.querySelector('.mc').getBoundingClientRect(), a = document.querySelector('.arena').getBoundingClientRect(); return [r.width, r.height, a.width, a.height] })()")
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
