import sys, asyncio, re, json, traceback
from playwright.async_api import async_playwright
S = sys.argv[1]; URL = 'http://127.0.0.1:8765/index.html'
ONLY = sys.argv[2] if len(sys.argv) > 2 else ''
MOCK = """
(()=>{ const real = performance.now.bind(performance); window.__T = null; performance.now = () => window.__T == null ? real() : window.__T;
  window.__osc = 0; const A = window.AudioContext || window.webkitAudioContext; if (A){ const o = A.prototype.createOscillator; A.prototype.createOscillator = function(){ window.__osc++; return o.apply(this, arguments) } } })();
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

async def ai_round(pg, gid, seed=1):
    await pg.evaluate("([g, s]) => go('aiRound', {diff:'normal', choice:g, games:[g], seed:s, mine:[], theirs:[]})", [gid, seed])
    await pg.wait_for_selector('.arena')

async def practice_round(pg, gid, seed=1):
    """연습 화면으로 열되, newSeed()가 정확히 seed를 돌려주도록 Math.random을 잠깐 바꾼다"""
    await pg.evaluate("([g, s]) => { const o = Math.random; Math.random = () => s / 4294967296; try { go('play', {id:g}) } finally { Math.random = o } }", [gid, seed])
    await pg.wait_for_selector('.arena')

async def setT(pg, v): await pg.evaluate("v => { window.__T = v }", v)
async def score_text(pg, timeout=20000):
    await pg.wait_for_selector('#score', timeout=timeout); return await pg.inner_text('#score')

RAF = "const raf = () => new Promise(r => requestAnimationFrame(() => r()));"

async def tracking_run(pg, mode, off=0, step=20, seed=1):
    await practice_round(pg, 'tracking', seed)
    await setT(pg, 1000); await pg.click('.trk-start')
    await pg.evaluate("""async ([mode, off, step]) => { %s
      const dot = document.querySelector('.trk-t'); let n = 0, pcx = null, pcy = null;
      for (let ms = step; ms <= 15000; ms += step, n++){
        window.__T = 1000 + ms; await raf();
        const r = dot.getBoundingClientRect(), cx = r.left + r.width/2, cy = r.top + r.height/2;
        let x = pcx == null ? cx : cx + (cx - pcx), y = pcy == null ? cy : cy + (cy - pcy); pcx = cx; pcy = cy;   /* 다음 프레임 위치를 예측해서 따라간다 */
        if (mode === 'offset') x += off; else if (mode === 'half' && n %% 2){ x = -50; y = -50 } else if (mode === 'far'){ x = 3; y = 3 }
        window.dispatchEvent(new PointerEvent('pointermove', {clientX:x, clientY:y, bubbles:true}));
      }
      window.__T = 1000 + 15200; await raf(); await raf(); }""" % RAF, [mode, off, step])

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark'); await ctx.add_init_script(MOCK)
        await ctx.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())
        pg = await new_page(ctx)

        # ---- 목록 ----
        await pg.click('#tab-practice')
        for gid in ('tracking', 'combo', 'stroop'): ok(f'list has {gid}', await pg.locator(f'#g-{gid}').count() == 1)
        txt = await pg.inner_text('.lobby'); ok('counts 전체 22 / 피지컬 15', re.search(r'전체\s*22', txt) and re.search(r'피지컬\s*15', txt), txt[:200])
        ok('new games are solo (have AI baseline)', await pg.evaluate("['tracking','combo','stroop'].every(i => !isDuel(i) && baseline(i).length === 3)"))
        await pg.click('#g-tracking'); bt = await pg.inner_text('#base'); ok('tracking baseline shown in %', all(x in bt for x in ['30.0%', '45.0%', '62.0%']), bt)
        await pg.click('#g-combo'); bt = await pg.inner_text('#base'); ok('combo baseline', all(x in bt for x in ['32.00초', '22.00초', '15.00초']), bt)
        await pg.screenshot(path=S + '/n01list.png')

        if ONLY in ('', 'tracking'):
            # ---- 트래킹: 경로 ----
            await practice_round(pg, 'tracking', 11)
            ok('start target shown, no moving dot yet', await pg.locator('.trk-start').count() == 1 and await pg.locator('.trk-t').count() == 0)
            ok('hint in status', '클릭' in await pg.inner_text('.hud'), await pg.inner_text('.hud'))
            await setT(pg, 1000); await pg.click('.trk-start')
            path = await pg.evaluate("""async () => { %s
              const dot = document.querySelector('.trk-t'), f = document.querySelector('.trk').getBoundingClientRect(), out = [];
              for (let ms = 0; ms < 15000; ms += 100){ window.__T = 1000 + ms; await raf(); const r = dot.getBoundingClientRect(); out.push([ms, (r.left + r.width/2 - f.left)/f.width, (r.top + r.height/2 - f.top)/f.height]) }
              return {out, w:f.width, h:f.height} }""" % RAF)
            pts = path['out']; w, h_ = path['w'], path['h']
            inside = all(0.02 <= x <= 0.98 and 0.04 <= y <= 0.96 for _, x, y in pts); ok('path stays inside the field', inside, min(p[1] for p in pts))
            ok('starts at center', abs(pts[0][1] - .5) < .01 and abs(pts[0][2] - .5) < .02, pts[0])
            sp = [((pts[i+1][1]-pts[i][1])*w) ** 2 + ((pts[i+1][2]-pts[i][2])*h_) ** 2 for i in range(len(pts)-1)]; sp = [s ** .5 / .1 for s in sp]
            ok('speed sane (mean 220~400px/s = 2/3 of the first version, max<800)', 220 < sum(sp)/len(sp) < 400 and max(sp) < 800, (round(sum(sp)/len(sp)), round(max(sp))))
            dsz = await pg.evaluate("(() => { const r = document.querySelector('.trk-t').getBoundingClientRect(); return [r.width, r.height] })()"); ok('target is 44px wide (1.3x of the first 34px)', dsz == [44, 44], dsz)
            ok('field size', w > 600 and 380 < h_ < 460, (w, h_))
            await pg.screenshot(path=S + '/n02tracking-mid.png')
            await pg.evaluate("go('mode')")

            # ---- 트래킹: 같은 seed = 같은 길 ----
            async def sample(seed):
                await practice_round(pg, 'tracking', seed); await setT(pg, 1000); await pg.click('.trk-start')
                r = await pg.evaluate("""async () => { %s
                  const dot = document.querySelector('.trk-t'), f = document.querySelector('.trk').getBoundingClientRect(), out = [];
                  for (const ms of [500, 1500, 3000, 6000, 10000, 14000]){ window.__T = 1000 + ms; await raf(); const r = dot.getBoundingClientRect(); out.push([(r.left + r.width/2 - f.left)/f.width, (r.top + r.height/2 - f.top)/f.height]) }
                  return out }""" % RAF)
                await pg.evaluate("go('mode')"); return r
            a, a2, c = await sample(5), await sample(5), await sample(6)
            same = all(abs(p[0]-q[0]) < .002 and abs(p[1]-q[1]) < .002 for p, q in zip(a, a2)); diff = max(abs(p[0]-q[0]) + abs(p[1]-q[1]) for p, q in zip(a, c))
            ok('same seed → same path', same, (a, a2)); ok('different seed → different path', diff > .1, diff)

            # ---- 트래킹: 점수 ----
            await tracking_run(pg, 'offset', 12); s = await score_text(pg); v = float(s.replace('%', ''))
            ok('follow with 12px offset (inside the 22px radius) ≈ 100%', v >= 98, s)
            await pg.screenshot(path=S + '/n03tracking-result.png')
            await tracking_run(pg, 'half'); s = await score_text(pg); v = float(s.replace('%', ''))
            ok('on target every other frame ≈ 50%', 47 <= v <= 53, s)
            await tracking_run(pg, 'far', step=1000); s = await score_text(pg); v = float(s.replace('%', ''))
            ok('pointer parked in the corner ≈ 0%', v < 2, s)
            await tracking_run(pg, 'offset', 19); s = await score_text(pg); v = float(s.replace('%', ''))
            ok('19px away (outside the old 17px radius, inside the new 22px one) ≈ 100%', v >= 95, s)
            await tracking_run(pg, 'offset', 28); s = await score_text(pg); v = float(s.replace('%', ''))
            ok('28px away (outside the 22px radius) ≈ 0%', v < 3, s)


            # ---- 트래킹: 시작 전 / 나가기 / AI 막대 ----
            await ai_round(pg, 'tracking', 3); await setT(pg, 1000); await pg.click('.trk-start')
            await pg.evaluate("window.__T = 1000 + 5000"); await pg.wait_for_timeout(300)
            lanes = await pg.inner_text('.lanes'); ok('AI lane shows n / 15', re.search(r'\d+ / 15', lanes), lanes)
            ok('hud shows remaining time', '남은' in await pg.inner_text('.hud'), await pg.inner_text('.hud'))
            await pg.evaluate("go('mode')"); await pg.mouse.move(300, 300); await pg.wait_for_timeout(300)
            ok('no errors after leaving mid-game', len(errors) == 0, errors)

        if ONLY in ('', 'combo'):
            # ---- 콤보 ----
            ARROW = {'↑': 'ArrowUp', '↓': 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight'}
            WASD = {'↑': 'w', '↓': 's', '←': 'a', '→': 'd'}
            async def read(pg_):
                return await pg_.evaluate("[...document.querySelectorAll('.cmb-row.now .cmb-key')].map(e => [e.textContent, e.className])")
            async def miss_n(pg_):
                m = re.search(r'(\d+) / 10 · 실수 (\d+)', await pg_.inner_text('.hud')); return (int(m.group(1)), int(m.group(2))) if m else None
            async def play_combo(pg_, seed, wrong_at=None, use_wasd=False, final_time=13000):
                await practice_round(pg_, 'combo', seed); await setT(pg_, 1000); await pg_.click('.arena .btn')
                await pg_.wait_for_selector('.cmb-row.now .cmb-key')
                seen = []; wrongs = 0; keys = 0
                while True:
                    row = await read(pg_)
                    if not row: break
                    pos = next((i for i, (t, c) in enumerate(row) if 'done' not in c), None)
                    if pos is None: break
                    if pos == 0: seen.append(''.join(t for t, _ in row))
                    n_done, miss = await miss_n(pg_)
                    if wrong_at and wrongs == 0 and n_done == wrong_at[0] and pos == wrong_at[1]:
                        right = row[pos][0]; bad = next(a for a in ARROW if a != right)
                        await pg_.keyboard.press(ARROW[bad]); wrongs += 1; row2 = await read(pg_)
                        ok('wrong key resets combo', all('done' not in c for _, c in row2) and (await miss_n(pg_))[1] == 1, row2)
                        continue
                    if n_done == 9 and pos == len(row) - 1: await setT(pg_, final_time)
                    k = row[pos][0]; await pg_.keyboard.press((WASD if use_wasd and keys % 2 else ARROW)[k]); keys += 1
                return seen, keys
            await pg.click('#tab-practice'); await pg.click('#g-combo'); await pg.click('#p-start'); await setT(pg, 1000); await pg.click('.arena .btn')
            ok('combo screen has now/next rows', await pg.locator('.cmb-row.now .cmb-key').count() == 4 and await pg.locator('.cmb-row.nxt .cmb-key').count() == 4, await pg.locator('.cmb-row.nxt .cmb-key').count())
            ok('first key is highlighted', 'cur' in (await read(pg))[0][1])
            await pg.evaluate('sfx.last = 0'); n0 = await pg.evaluate('window.__osc'); first = (await read(pg))[0][0]; await pg.keyboard.press(ARROW[first]); n1 = await pg.evaluate('window.__osc')
            ok('correct key marks done + sound', 'done' in (await read(pg))[0][1] and n1 > n0, (n0, n1))
            # 길게 누름/다른 키는 무시
            nxt_key = (await read(pg))[1][0]
            await pg.evaluate("c => window.dispatchEvent(new KeyboardEvent('keydown', {code:c, repeat:true, bubbles:true}))", ARROW[nxt_key])
            await pg.keyboard.press('q'); await pg.keyboard.press('Space'); await pg.keyboard.press('Enter')
            ok('held-down repeat and other keys do nothing', await miss_n(pg) == (0, 0) and sum('done' in c for _, c in await read(pg)) == 1, await miss_n(pg))
            await pg.screenshot(path=S + '/n04combo-mid.png')
            await pg.evaluate("go('mode')")
            seen1, k1 = await play_combo(pg, 21); s1 = await score_text(pg)
            ok('combo lengths 4,4,4,5,5,5,6,6,7,7', [len(x) for x in seen1] == [4,4,4,5,5,5,6,6,7,7], [len(x) for x in seen1])
            ok('no 3 identical in a row', not any(re.search(r'(.)\1\1', x) for x in seen1), seen1)
            ok('exactly 53 key presses, score = 12.00초 (frozen clock)', k1 == 53 and s1 == '12.00초', (k1, s1))
            await pg.screenshot(path=S + '/n05combo-result.png')
            seen2, _ = await play_combo(pg, 21, use_wasd=True); s2 = await score_text(pg)
            ok('same seed → same combos (WASD also works)', seen1 == seen2 and s2 == '12.00초', (seen1, seen2, s2))
            seen3, _ = await play_combo(pg, 22); await score_text(pg)
            ok('different seed → different combos', seen3 != seen1)
            seen4, k4 = await play_combo(pg, 21, wrong_at=(2, 2)); s4 = await score_text(pg)
            ok('mistake costs only a restart (more presses, same clock rule)', k4 == 53 + 2 and s4 == '12.00초', (k4, s4))
            # AI 대전 결과로 이어짐
            await ai_round(pg, 'combo', 21); await setT(pg, 1000); await pg.click('.arena .btn'); await pg.wait_for_selector('.cmb-row.now .cmb-key')
            lanes = await pg.inner_text('.lanes'); ok('AI lane waits for the clock then runs (n / 10)', re.search(r'\d+ / 10|AI', lanes), lanes)
            for _ in range(60):
                row = await read(pg)
                if not row: break
                pos = next((i for i, (t, c) in enumerate(row) if 'done' not in c), None)
                if pos is None: break
                n_done, _m = await miss_n(pg)
                if n_done == 9 and pos == len(row) - 1: await setT(pg, 1000 + 9000)       # 9초: 보통 AI(22초)보다 빠름
                await pg.keyboard.press(ARROW[row[pos][0]])
            await pg.wait_for_selector('.verdict', timeout=15000)
            vt = await pg.inner_text('.verdict'); ok('AI result: fast human beats the AI on a low-is-better game', '승' in vt or 'Win' in vt or '이겼' in vt, vt)
            tbl = await pg.inner_text('.tablewrap'); ok('AI result table has 9.00초', '9.00초' in tbl, tbl)

        if ONLY in ('', 'stroop'):
            INKS = {'rgb(255, 77, 94)': 0, 'rgb(77, 163, 255)': 1, 'rgb(63, 224, 138)': 2, 'rgb(255, 210, 63)': 3}
            async def trial(pg_):
                return await pg_.evaluate("(() => { const w = document.querySelector('.str-word'); return [w.textContent, getComputedStyle(w).color] })()")
            async def play_stroop(pg_, seed, wrong_at=(), use_click=False, final_time=13000):
                await practice_round(pg_, 'stroop', seed); await setT(pg_, 1000); await pg_.click('.arena .btn'); await pg_.wait_for_selector('.str-word')
                seen = []
                for i in range(20):
                    text, col = await trial(pg_); ink = INKS[col]; seen.append((text, ink))
                    if i == 19: await setT(pg_, final_time)
                    ans = ink if i not in wrong_at else (ink + 1) % 4
                    if use_click and i % 2: await pg_.locator('.str-btn').nth(ans).click()
                    else: await pg_.keyboard.press(f'Digit{ans + 1}')
                return seen
            await pg.click('#tab-practice'); await pg.click('#g-stroop'); await pg.click('#p-start'); await setT(pg, 1000); await pg.click('.arena .btn')
            ok('stroop: 4 buttons + word', await pg.locator('.str-btn').count() == 4 and await pg.locator('.str-word').count() == 1)
            labels = await pg.evaluate("[...document.querySelectorAll('.str-btn')].map(b => b.textContent)"); ok('button labels (neutral)', labels == ['1빨강', '2파랑', '3초록', '4노랑'], labels)
            await pg.screenshot(path=S + '/n06stroop-mid.png')
            await pg.evaluate("go('mode')")
            s1 = await play_stroop(pg, 31); sc1 = await score_text(pg)
            incong = sum(1 for t, i in s1 if {'빨강': 0, '파랑': 1, '초록': 2, '노랑': 3}[t] != i)
            ok('stroop: 20 trials, mostly incongruent (word ≠ color)', len(s1) == 20 and 12 <= incong <= 20, incong)
            ok('stroop: no identical stimulus twice in a row', all(s1[i] != s1[i+1] for i in range(19)))
            ok('stroop: perfect run = 12.00초 (frozen clock)', sc1 == '12.00초', sc1)
            await pg.screenshot(path=S + '/n07stroop-result.png')
            s2 = await play_stroop(pg, 31, use_click=True); sc2 = await score_text(pg)
            ok('stroop: same seed → same trials; clicks also work', s1 == s2 and sc2 == '12.00초', (sc2,))
            s3 = await play_stroop(pg, 32); await score_text(pg); ok('stroop: different seed → different trials', s3 != s1)
            s4 = await play_stroop(pg, 31, wrong_at=(0, 7, 19)); sc4 = await score_text(pg)
            ok('stroop: 3 mistakes = +3 seconds', sc4 == '15.00초', sc4)
            # 오답 표시
            await practice_round(pg, 'stroop', 31); await setT(pg, 1000); await pg.click('.arena .btn'); text, col = await trial(pg)
            await pg.keyboard.press(f'Digit{(INKS[col] + 1) % 4 + 1}'); ok('stroop: miss counter on HUD', '실수 1' in await pg.inner_text('.hud'), await pg.inner_text('.hud'))
            ok('stroop: wrong button flashes', await pg.locator('.str-btn.bad').count() == 1)
            await pg.keyboard.press('Digit9'); await pg.keyboard.press('KeyA')
            ok('stroop: other keys ignored', '1 / 20' in await pg.inner_text('.hud'), await pg.inner_text('.hud'))
            await pg.evaluate("go('mode')"); await pg.keyboard.press('Digit1'); await pg.wait_for_timeout(200)

        if ONLY in ('', 'lang'):
            # ---- 4개 국어 ----
            for lg in ['zh', 'ja', 'en', 'ko']:
                await pg.evaluate(f"state.lang = '{lg}'")
                for gid in ('tracking', 'combo', 'stroop'):
                    await ai_round(pg, gid, 1)
                    if gid != 'tracking': await setT(pg, 1000); await pg.click('.arena .btn')
                    else: await setT(pg, 1000); await pg.click('.trk-start'); await setT(pg, 3000); await pg.wait_for_timeout(200)
                    body = await pg.inner_text('body'); ok(f'{gid} {lg}: no undefined/null in game screen', 'undefined' not in body and 'NaN' not in body and not re.search(r'\bnull\b', body), body[:300])
                    if lg != 'ko': await pg.screenshot(path=S + f'/n08-{gid}-{lg}.png')
                    await pg.evaluate("go('mode')")
            await pg.evaluate("state.lang = 'ko'; go('daily')"); ok('daily with 22 games', await pg.locator('.gr.static').count() == 3)
        await pg.close(); await b.close()
    print('\nERRORS:', errors)
    bad = [r for r in results if not r[1]]
    print(f'{len(results) - len(bad)}/{len(results)} passed'); print('FAILED:', [r[0] for r in bad])

try:
    asyncio.run(main())
except Exception:
    traceback.print_exc(); print('RESULTS SO FAR', len(results), [r[0] for r in results if not r[1]])
