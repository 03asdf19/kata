import sys, asyncio, re, json, traceback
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
async def ai_round(pg, gid, seed=1):
    await pg.evaluate("([g, s]) => go('aiRound', {diff:'normal', choice:g, games:[g], seed:s, mine:[], theirs:[]})", [gid, seed])
    await pg.wait_for_selector('.arena')
async def setT(pg, v): await pg.evaluate("v => { window.__T = v }", v)

# 길을 따라 마우스를 움직이는 스크립트. mode: 'perfect' 정중앙 / 'out' 일부 구간에서 길 밖으로 / 'cut' 질러가기 / 'flick' 한 번에 벽 밖으로
RUN = """async ([mode, stepMs, outs, stopAt]) => {
  const svg = document.querySelector('.cor-svg'), m = svg.getScreenCTM();
  const pts = document.querySelector('.cor-trail').getAttribute('d').slice(1).split('L').map(s => s.split(' ').map(Number));
  const N = pts.length, toC = (x, y) => { const p = new DOMPoint(x, y).matrixTransform(m); return [p.x, p.y] };
  const mv = (x, y) => { const [cx, cy] = toC(x, y); window.dispatchEvent(new PointerEvent('pointermove', {clientX:cx, clientY:cy, bubbles:true})) };
  const raf = () => new Promise(r => requestAnimationFrame(() => r()));
  let done = false;
  if (mode === 'cut'){
    for (let k = 1; k <= 60 && !document.querySelector('.cor-done'); k++){ window.__T = 1000 + k * 50; mv(pts[0][0] + (pts[N-1][0] - pts[0][0]) * k / 60, pts[0][1] + (pts[N-1][1] - pts[0][1]) * k / 60) }
    return {N, done: !!document.querySelector('.cor-done'), hud: document.querySelector('.hud').textContent};
  }
  if (mode === 'flick'){
    mv(pts[40][0], pts[40][1]); window.__T = 1100; mv(pts[40][0], pts[40][1] + 170); window.__T = 1200; mv(pts[40][0], pts[40][1] + 170);
    return {N, hud: document.querySelector('.hud').textContent};
  }
  let endT = null;
  for (let i = 0; i < N; i++){
    window.__T = 1000 + i * stepMs;
    let [x, y] = pts[i];
    if (mode === 'out' && outs.some(([a, b]) => i >= a && i <= b)){ const a = pts[Math.max(0, i-1)], b = pts[Math.min(N-1, i+1)], tx = b[0]-a[0], ty = b[1]-a[1], k = Math.hypot(tx, ty) || 1; x += -ty / k * 44; y += tx / k * 44 }
    mv(x, y);
    if (stopAt != null && i === stopAt) return {N, hud: document.querySelector('.hud').textContent, T: window.__T};
    if (document.querySelector('.cor-done')){ endT = window.__T; break }
  }
  return {N, endT, hud: document.querySelector('.hud').textContent};
}"""

async def start_run(pg, seed):
    await practice_round(pg, 'corridor', seed); await setT(pg, 1000); await pg.click('.cor-start')

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark'); await ctx.add_init_script(MOCK)
        await ctx.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())
        pg = await new_page(ctx)

        # ---- 목록 ----
        await pg.click('#tab-practice')
        ok('list has corridor', await pg.locator('#g-corridor').count() == 1)
        txt = await pg.inner_text('.lobby'); ok('counts 전체 22 / 피지컬 15', re.search(r'전체\s*22', txt) and re.search(r'피지컬\s*15', txt), txt[:200])
        ok('solo (has AI baseline)', await pg.evaluate("!isDuel('corridor') && baseline('corridor').length === 3"))
        await pg.click('#g-corridor'); bt = await pg.inner_text('#base'); ok('baseline shown in seconds', all(x in bt for x in ['13.00초', '8.50초', '5.50초']), bt)
        await pg.click('#tab-friend'); await pg.wait_for_selector('#gsearch')
        for q_ in ['정밀 조작', '미로', 'steady hand']:
            await pg.fill('#gsearch', q_); await pg.wait_for_timeout(80)
            ok(f'search "{q_}" finds the game', await pg.locator('#g-corridor').count() == 1, q_)
        await pg.fill('#gsearch', 'zzzqqq'); await pg.wait_for_timeout(80)
        ok('search with no match hides it', await pg.locator('#g-corridor').count() == 0)
        await pg.click('#tab-practice')
        await pg.click('#g-corridor')
        await pg.screenshot(path=S + '/c01list.png')

        # ---- 시작 화면 ----
        await practice_round(pg, 'corridor', 11)
        ok('start circle + end circle drawn', await pg.locator('.cor-start').count() == 1 and await pg.locator('.cor-end').count() == 1)
        ok('hint in status', '초록' in await pg.inner_text('.hud'), await pg.inner_text('.hud'))
        ok('floor + two wall lines', await pg.locator('.cor-floor').count() == 1 and await pg.locator('.cor-edge').count() == 2)
        sz = await pg.evaluate("(() => { const r = document.querySelector('.cor-svg').getBoundingClientRect(), a = document.querySelector('.arena').getBoundingClientRect(); return [r.width, r.height, a.width, a.height] })()")
        ok('svg fits the arena', sz[0] <= sz[2] + 1 and sz[1] <= sz[3] + 1 and sz[0] > 600, sz)
        # 시작 전 움직임은 무시
        await pg.mouse.move(100, 100); await pg.mouse.move(900, 600)
        ok('moving before start does nothing', '초록' in await pg.inner_text('.hud'), await pg.inner_text('.hud'))
        cov = await pg.evaluate("""() => { const f = document.querySelector('.cor-floor'), svg = document.querySelector('.cor-svg'), out = [];
          for (const c of [document.querySelector('.cor-start'), document.querySelector('.cor-end')]){
            const cx = +c.getAttribute('cx'), cy = +c.getAttribute('cy'), r = +c.getAttribute('r'); let miss = 0;
            for (let a = 0; a < 360; a += 15){ const p = new DOMPoint(cx + Math.cos(a * Math.PI/180) * (r - 1), cy + Math.sin(a * Math.PI/180) * (r - 1)); if (!f.isPointInFill(p)) miss++ }
            out.push(miss) } return out }""")
        ok('start and end circles sit fully inside the corridor floor', cov == [0, 0], cov)
        await pg.screenshot(path=S + '/c02start.png')

        # ---- 같은 seed = 같은 길, 다른 seed = 다른 길 ----
        async def path_of(seed):
            await practice_round(pg, 'corridor', seed); return await pg.evaluate("document.querySelector('.cor-trail').getAttribute('d')")
        a, a2, c = await path_of(5), await path_of(5), await path_of(6)
        ok('same seed → same path', a == a2); ok('different seed → different path', a != c)

        # ---- 정중앙으로 가면 벌점 0, 시간 = 걸린 시간 ----
        await start_run(pg, 21)
        r = await pg.evaluate(RUN, ['perfect', 30, [], None])
        ok('perfect run reaches the end', r['endT'] is not None, r)
        ok('hud: 닿음 0', '닿음 0' in r['hud'], r['hud'])
        await pg.wait_for_selector('#score', timeout=8000); s = await pg.inner_text('#score')
        exp = (r['endT'] - 1000) / 1000
        ok('score = elapsed time (no touches)', abs(float(s.replace('초', '')) - exp) < 0.02, (s, exp))
        rows = await pg.evaluate("[...document.querySelectorAll('#detail .dstat')].map(d => [d.dataset.k, d.querySelector('b').textContent])")
        ok('detail: time and touches, no bars', [r_[0] for r_ in rows] == ['time', 'miss'] and rows[1][1] == '0' and abs(float(rows[0][1].replace('초', '')) - exp) < 0.02 and await pg.locator('#detail-bars').count() == 0, rows)
        await pg.screenshot(path=S + '/c03result.png')

        # ---- 두 번 길 밖으로 나가면 +2초 ----
        await start_run(pg, 21)
        await pg.evaluate("async () => { const raf = () => new Promise(r => requestAnimationFrame(() => r())); await raf() }")
        r = await pg.evaluate(RUN, ['out', 30, [[60, 66], [130, 136]], None])
        ok('two excursions → 닿음 2', '닿음 2' in r['hud'], r['hud'])
        await pg.wait_for_selector('#score', timeout=8000); s = await pg.inner_text('#score'); exp = (r['endT'] - 1000) / 1000 + 2
        ok('score = elapsed + 2 x 1s', abs(float(s.replace('초', '')) - exp) < 0.02, (s, exp))
        rows = await pg.evaluate("[...document.querySelectorAll('#detail .dstat')].map(d => [d.dataset.k, d.querySelector('b').textContent])")
        ok('detail: time excludes the penalty, touches = 2', rows[1] == ['miss', '2'] and abs(float(rows[0][1].replace('초', '')) - (exp - 2)) < 0.02, (rows, exp))

        # ---- 길 밖에 계속 있어도 한 번만 센다 ----
        await start_run(pg, 21)
        r = await pg.evaluate(RUN, ['out', 30, [[40, 120]], 100])
        ok('staying outside counts once', '닿음 1' in r['hud'], r['hud'])
        await pg.screenshot(path=S + '/c04hit.png')

        # ---- 질러가기: 길을 무시하고 직선으로 끝까지 가도 끝나지 않는다 ----
        await start_run(pg, 21)
        r = await pg.evaluate(RUN, ['cut', 30, [], None])
        ok('straight line to the end does not finish', not r['done'], r)
        ok('cutting counts as a touch', re.search(r'닿음 [1-9]', r['hud']), r['hud'])

        # ---- 한 번에 크게 휘둘러 벽을 건너도 센다 ----
        await start_run(pg, 21)
        r = await pg.evaluate(RUN, ['flick', 30, [], None])
        ok('one big jump out of the corridor still counts', '닿음 1' in r['hud'], r['hud'])

        # ---- 진행 중 화면 ----
        await start_run(pg, 33)
        await pg.evaluate(RUN, ['perfect', 30, [], 130])
        await pg.wait_for_timeout(100)
        await pg.screenshot(path=S + '/c05mid.png')
        off = await pg.evaluate("document.querySelector('.cor-trail').getAttribute('stroke-dashoffset')")
        ok('trail shows progress', 0 < float(off) < 1000, off)
        await pg.evaluate("go('mode')"); await pg.mouse.move(300, 300); await pg.wait_for_timeout(300)

        # ---- AI 대전 ----
        await ai_round(pg, 'corridor', 3); await setT(pg, 1000); await pg.click('.cor-start')
        await pg.evaluate("window.__T = 1000 + 4000"); await pg.wait_for_timeout(300)
        lanes = await pg.inner_text('.lanes'); ok('AI lane shows %', re.search(r'\d+%', lanes), lanes)
        await pg.evaluate("go('mode')"); await pg.mouse.move(300, 300); await pg.wait_for_timeout(300)

        # ---- 4개 국어 + 라이트 테마 ----
        for lg in ['zh', 'ja', 'en', 'ko']:
            await pg.evaluate(f"state.lang = '{lg}'")
            await practice_round(pg, 'corridor', 1); await setT(pg, 1000); await pg.click('.cor-start')
            body = await pg.inner_text('body'); ok(f'{lg}: no undefined/NaN/null', 'undefined' not in body and 'NaN' not in body and not re.search(r'\bnull\b', body), body[:300])
            ok(f'{lg}: start/end labels drawn', await pg.evaluate("[...document.querySelectorAll('.cor-label')].every(e => e.textContent.trim().length > 0)"))
            if lg != 'ko': await pg.screenshot(path=S + f'/c06-{lg}.png')
            await pg.evaluate("go('mode')")
        await pg.evaluate("document.documentElement.dataset.theme = 'light'")
        await practice_round(pg, 'corridor', 7); await pg.screenshot(path=S + '/c07-light.png')
        await pg.evaluate("delete document.documentElement.dataset.theme")

        # ---- 작은 화면 ----
        await pg.set_viewport_size({'width': 1024, 'height': 700}); await practice_round(pg, 'corridor', 7)
        sz = await pg.evaluate("(() => { const r = document.querySelector('.cor-svg').getBoundingClientRect(), a = document.querySelector('.arena').getBoundingClientRect(); return [r.width, r.height, a.width, a.height] })()")
        ok('fits at 1024 wide', sz[0] <= sz[2] + 1 and sz[1] <= sz[3] + 1, sz)
        sw = await pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"); ok('no sideways scroll', sw)
        await pg.screenshot(path=S + '/c08-1024.png')
        await pg.close(); await b.close()
    print('\nERRORS:', errors)
    bad = [r for r in results if not r[1]]
    print(f'{len(results) - len(bad)}/{len(results)} passed'); print('FAILED:', [r[0] for r in bad])

try:
    asyncio.run(main())
except Exception:
    traceback.print_exc(); print('RESULTS SO FAR', len(results), [r[0] for r in results if not r[1]])
