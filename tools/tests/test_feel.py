import sys, asyncio, re, traceback
from playwright.async_api import async_playwright
S = sys.argv[1]; URL = 'http://127.0.0.1:8765/index.html'
# performance.now 를 __T 로 고정해서 기록을 정확히 만들고, setTimeout 은 __speed 배 빠르게 돌린다
MOCK = """
(()=>{ const real = performance.now.bind(performance); window.__T = null; performance.now = () => window.__T == null ? real() : window.__T;
  window.__speed = 1; const st = window.setTimeout.bind(window); window.setTimeout = (f, ms, ...a) => st(f, (ms || 0) / (window.__speed || 1), ...a); })();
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
async def speed(pg, v): await pg.evaluate("v => { window.__speed = v }", v)
KEY = """([code, key]) => { window.dispatchEvent(new KeyboardEvent('keydown', {code, key, bubbles:true, cancelable:true})) }"""
async def key(pg, code, k='Process'): await pg.evaluate(KEY, [code, k])
async def arena_cls(pg): return await pg.evaluate("document.querySelector('.arena').className")
async def bits(pg): return await pg.evaluate("document.querySelectorAll('.arena .fx-bit').length")
async def detail(pg, timeout=8000):
    await pg.wait_for_selector('#score', timeout=timeout)
    return await pg.evaluate("""[...document.querySelectorAll('#detail .dstat')].map(d => [d.dataset.k, d.querySelector('span').textContent, d.querySelector('b').textContent])""")
def dmap(rows): return {k: v for k, _, v in rows if k != 'custom'}
async def bars(pg): return await pg.evaluate("""(() => { const b = [...document.querySelectorAll('#detail-bars i')]; return {n: b.length, best: b.filter(x => x.className === 'best').length, worst: b.filter(x => x.className === 'worst').length, titles: b.map(x => x.title)} })()""")

# ---------- 에임: 25개를 정해진 시간으로 맞힌다 ----------
async def aim_start(pg, seed=3):
    await practice_round(pg, 'aim', seed); await setT(pg, 1000); await pg.click('.arena .target.start')
    await pg.wait_for_selector('.field-aim .target:not(.start)')
async def miss_click(pg):
    box = await pg.locator('.field-aim').bounding_box(); tb = await pg.locator('.field-aim .target').bounding_box()
    c = [(box['x'] + 20, box['y'] + 20), (box['x'] + box['width'] - 20, box['y'] + box['height'] - 20)]
    x, y = max(c, key=lambda p: (p[0] - tb['x']) ** 2 + (p[1] - tb['y']) ** 2)
    await pg.mouse.click(x, y)
async def play_aim(pg, miss_at=(), fast=6, slow=18, seed=3):
    """표적 24개는 300ms, fast번째 150ms, slow번째 900ms. miss_at 번째 표적 전에 빈 곳을 누른다"""
    await aim_start(pg, seed); t = 1000
    for k in range(1, 26):
        if k in miss_at: await miss_click(pg)
        t += 150 if k == fast else 900 if k == slow else 300
        await setT(pg, t); await pg.click('.field-aim .target')
        if k < 25: await pg.wait_for_function("n => document.querySelector('.hud').textContent.startsWith(n + ' /')", arg=str(k), timeout=3000)

# ---------- 틀린 키/값을 눌러도 안전한 보조 ----------
def solve(q):
    expr = q.replace('=', '').replace('−', '-').replace('×', '*').strip()
    assert re.fullmatch(r'[\d +\-*]+', expr), expr
    return eval(expr)

INK = {'rgb(255, 77, 94)': 0, 'rgb(77, 163, 255)': 1, 'rgb(63, 224, 138)': 2, 'rgb(255, 210, 63)': 3}
ARROW = {'↑': 'ArrowUp', '↓': 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight'}
OPP = {'ArrowUp': 'ArrowDown', 'ArrowDown': 'ArrowUp', 'ArrowLeft': 'ArrowRight', 'ArrowRight': 'ArrowLeft'}
RAF = "const raf = () => new Promise(r => requestAnimationFrame(() => r()));"

async def tracking_run(pg, mode, off=0, step=20, seed=1):
    await practice_round(pg, 'tracking', seed)
    await setT(pg, 1000); await pg.click('.trk-start')
    await pg.evaluate("""async ([mode, off, step]) => { %s
      const dot = document.querySelector('.trk-t'); let n = 0, pcx = null, pcy = null;
      for (let ms = step; ms <= 15000; ms += step, n++){
        window.__T = 1000 + ms; await raf();
        const r = dot.getBoundingClientRect(), cx = r.left + r.width/2, cy = r.top + r.height/2;
        let x = pcx == null ? cx : cx + (cx - pcx), y = pcy == null ? cy : cy + (cy - pcy); pcx = cx; pcy = cy;
        if (mode === 'offset') x += off; else if (mode === 'far'){ x = 3; y = 3 }
        window.dispatchEvent(new PointerEvent('pointermove', {clientX:x, clientY:y, bubbles:true}));
      }
      window.__T = 1000 + 15200; await raf(); await raf(); }""" % RAF, [mode, off, step])

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark'); await ctx.add_init_script(MOCK)
        await ctx.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())
        pg = await new_page(ctx)

        # ---- 1. 걸러내기와 한 번만 꺼내기 ----
        r = await pg.evaluate("""(() => {
          const a = cleanDetail([{k:'acc',v:.5},{k:'acc',v:NaN},{k:'zzz',v:1},{label:'x',value:'y'},{label:'',value:'q'},{label:'n',value:7},null,5,{k:'hits',v:3,of:'x'}], {values:[1,2,3]});
          const b = cleanDetail([{k:'acc',v:1}], {values:[1]});
          const c = cleanDetail([], null), d = cleanDetail('x', {values:Array.from({length:60}, (_, i) => i), better:'high', unit:'ms'}), e = cleanDetail([{k:'miss',v:0}], {values:[2,'a',NaN,3]});
          lastDetail = a; const t1 = takeDetail(), t2 = takeDetail();
          return {a, b, c, d:d && d.series.values.length + d.series.better + d.series.unit, e:e.series.values, t1:!!t1, t2};
        })()""")
        ok('cleanDetail keeps valid kinds and custom entries only', len(r['a']['stats']) == 4 and [x.get('k') or x['label'] for x in r['a']['stats']] == ['acc', 'x', 'n', 'hits'], r['a'])
        ok('bad "of" becomes null', r['a']['stats'][3]['of'] is None, r['a']['stats'][3])
        ok('series needs 2+ numbers, junk dropped', r['a']['series']['values'] == [1, 2, 3] and r['b']['series'] is None and r['e'] == [2, 3], (r['b'], r['e']))
        ok('nothing valid → null', r['c'] is None)
        ok('series capped at 40, better/unit kept', r['d'] == '40highms', r['d'])
        ok('takeDetail hands over once', r['t1'] and r['t2'] is None, r)
        r = await pg.evaluate("""(() => { lastDetail = cleanDetail([{label:'<b>x</b>', value:'<i>1</i>'}, {k:'acc', v:.5}]); const el = detailBlock();
          return {bold: el.querySelectorAll('.dstat span b').length, ital: el.querySelectorAll('.dstat b i').length, again: detailBlock() === null, head: el.querySelector('.dhead').textContent, texts:[...el.querySelectorAll('.dstat')].map(d => d.textContent)} })()""")
        ok('custom text is shown as text (no markup injected)', r['bold'] == 0 and r['ital'] == 0 and r['texts'][0] == '<b>x</b><i>1</i>', r)
        ok('detailBlock empty when nothing was handed over', r['again'])
        r = await pg.evaluate("(() => { lastDetail = {stats:[{k:'acc', v:1, of:null}], series:null}; go('play', {id:'penalty'}); const s = lastDetail; return s })()")
        ok('starting a game clears an old detail', r is None, r)

        # ---- 2. 에임: 빗나감·맞힘 이펙트 ----
        await speed(pg, 1)
        await aim_start(pg)
        c0 = await arena_cls(pg); ok('no effect before the first shot', 'fx-' not in c0 and await bits(pg) == 0, c0)
        await miss_click(pg); c1 = await arena_cls(pg)
        ok('aim miss: red flash, no shake (precision game)', 'fx-miss' in c1 and 'fx-shake' not in c1, c1)
        ok('aim miss: red ring at the click', await pg.evaluate("document.querySelectorAll('.arena .fx-ring.r-miss').length") == 1)
        ok('aim miss: no particles', await pg.evaluate("document.querySelectorAll('.arena .fx-dot').length") == 0)
        await pg.wait_for_timeout(750)
        ok('effect classes and bits are cleaned up', 'fx-' not in await arena_cls(pg) and await bits(pg) == 0, await arena_cls(pg))
        tb = await pg.locator('.field-aim .target').bounding_box(); ab = await pg.locator('.arena').bounding_box()
        await setT(pg, 1300); await pg.click('.field-aim .target'); c2 = await arena_cls(pg)
        ok('aim hit: green flash', 'fx-hit' in c2 and 'fx-miss' not in c2, c2)
        ring = await pg.evaluate("(() => { const r = document.querySelector('.arena .fx-ring.r-hit'); return r && [parseFloat(r.style.left), parseFloat(r.style.top)] })()")
        ok('aim hit: ring sits on the target center', ring and abs(ring[0] - (tb['x'] + tb['width'] / 2 - ab['x'])) < 2 and abs(ring[1] - (tb['y'] + tb['height'] / 2 - ab['y'])) < 2, (ring, tb, ab))
        ok('aim hit: small particle burst', await pg.evaluate("document.querySelectorAll('.arena .fx-dot').length") == 6)
        ok('hit effect does not block the next target', await pg.locator('.field-aim .target').count() == 1)

        # ---- 3. 에임 끝까지: 상세 기록 ----
        await speed(pg, 1)
        await play_aim(pg, miss_at=(5, 12), fast=6, slow=18)
        rows = await detail(pg); d = dmap(rows)
        ok('aim detail: acc / miss / avg / best / worst, in that order', [k for k, _, _ in rows] == ['acc', 'miss', 'avg', 'best', 'worst'], rows)
        ok('aim detail values', d == {'acc': '93%', 'miss': '2', 'avg': '318ms', 'best': '150ms', 'worst': '900ms'}, d)
        ok('aim score includes the penalty', (await pg.inner_text('#score')).startswith('330'), await pg.inner_text('#score'))
        bs = await bars(pg)
        ok('aim bars: 25 targets, one fastest and one slowest', bs['n'] == 25 and bs['best'] == 1 and bs['worst'] == 1 and bs['titles'][5] == '150ms' and bs['titles'][17] == '900ms', bs)
        ok('detail header and label (ko)', (await pg.inner_text('#detail .dhead')) == '이번 판 기록' and (await pg.inner_text('#detail .dseries span')) == '시도별 기록')
        ok('score pops in', await pg.evaluate("getComputedStyle(document.querySelector('#score')).animationName") == 'fxpop')
        await pg.screenshot(path=S + '/f01aim-result.png')

        # ---- 4. 워밍업(손 풀기) 라운드 결과에도 나온다 ----
        await pg.evaluate("go('warm', {games:['aim','order','chimp'], scores:[]})"); await pg.wait_for_selector('.arena')
        await setT(pg, 1000); await pg.click('.arena .target.start'); await pg.wait_for_selector('.field-aim .target:not(.start)')
        t = 1000
        for k in range(1, 26):
            t += 300; await setT(pg, t); await pg.click('.field-aim .target')
            if k < 25: await pg.wait_for_function("n => document.querySelector('.hud').textContent.startsWith(n + ' /')", arg=str(k), timeout=3000)
        await pg.wait_for_selector('#next'); d = dmap(await pg.evaluate("[...document.querySelectorAll('#detail .dstat')].map(d => [d.dataset.k, '', d.querySelector('b').textContent])"))
        ok('warm-up round result shows detail too', d.get('acc') == '100%' and d.get('miss') == '0' and d.get('avg') == '300ms', d)
        bs = await bars(pg); ok('all-equal series: no best/worst colouring', bs['n'] == 25 and bs['best'] == 0 and bs['worst'] == 0, bs)

        # ---- 5. 반응 속도 ----
        await speed(pg, 8)
        await practice_round(pg, 'reaction', 5); await setT(pg, 1000); await pg.click('.pad')
        times = [250, 300, 180, 320, 200]
        for k, ms in enumerate(times):
            await pg.wait_for_selector('.pad.wait', timeout=3000)
            if k == 1:
                await speed(pg, 1); await pg.click('.pad'); c = await arena_cls(pg); await speed(pg, 8)
                ok('early click: red flash + shake', 'fx-miss' in c and 'fx-shake' in c, c)
                await pg.click('.pad'); await pg.wait_for_selector('.pad.wait', timeout=3000)
            await pg.wait_for_selector('.pad.go', timeout=6000)
            base = await pg.evaluate("window.__T"); await setT(pg, base + ms); await speed(pg, 1); await pg.click('.pad')
            if k == 0: ok('good reaction: green flash', 'fx-hit' in await arena_cls(pg), await arena_cls(pg))
            await speed(pg, 8); await pg.wait_for_timeout(40)
            if k < 4: await pg.click('.pad')
        d = dmap(await detail(pg, 10000)); bs = await bars(pg)
        ok('reaction detail: fastest / slowest / false starts', d == {'best': '180ms', 'worst': '320ms', 'miss': '1'}, d)
        ok('reaction bars: 5 tries', bs['n'] == 5 and bs['best'] == 1 and bs['worst'] == 1 and bs['titles'] == ['250ms', '300ms', '180ms', '320ms', '200ms'], bs)

        # ---- 6. 순서대로 누르기 ----
        await speed(pg, 1)
        await practice_round(pg, 'order', 2); await setT(pg, 1000); await pg.click('.arena .btn'); await pg.wait_for_selector('.order .cell')
        wrong = await pg.evaluate("[...document.querySelectorAll('.order .cell')].find(c => c.textContent !== '1' && c.textContent !== '2').textContent")
        await pg.locator('.order .cell', has_text=re.compile(rf'^{wrong}$')).click(); c = await arena_cls(pg)
        ok('order wrong cell: red flash + shake', 'fx-miss' in c and 'fx-shake' in c, c)
        ok('order wrong cell: ring on the cell', await pg.evaluate("document.querySelectorAll('.arena .fx-ring.r-miss').length") == 1)
        await pg.wait_for_timeout(400)
        for n in range(1, 26):
            await setT(pg, 1000 + 400 * n); await pg.locator('.order .cell', has_text=re.compile(rf'^{n}$')).click()
            if n == 1: ok('order right cell: green flash', 'fx-hit' in await arena_cls(pg), await arena_cls(pg))
        d = dmap(await detail(pg)); bs = await bars(pg)
        ok('order detail: time without penalty / misses / per-number average', d == {'time': '10.00초', 'miss': '1', 'avg': '400ms'}, d)
        ok('order score = time + 0.5s per miss', (await pg.inner_text('#score')).startswith('10.5'), await pg.inner_text('#score'))
        ok('order bars: 25 numbers', bs['n'] == 25, bs)

        # ---- 7. 스트룹 ----
        await practice_round(pg, 'stroop', 4); await setT(pg, 1000); await pg.click('.arena .btn'); await pg.wait_for_selector('.str-word')
        for k in range(20):
            col = await pg.evaluate("getComputedStyle(document.querySelector('.str-word')).color"); ink = INK[col]
            press = (ink + 1) % 4 if k in (2, 8) else ink
            await setT(pg, 1000 + 500 * (k + 1)); await key(pg, f'Digit{press + 1}', '1'); c = await arena_cls(pg)
            if k == 2: ok('stroop wrong answer: red flash + shake', 'fx-miss' in c and 'fx-shake' in c, c)
            if k == 3: ok('stroop right answer: green flash', 'fx-hit' in c, c)
            await pg.wait_for_timeout(30)
        d = dmap(await detail(pg)); bs = await bars(pg)
        ok('stroop detail: accuracy / misses / average per question', d == {'acc': '90%', 'miss': '2', 'avg': '500ms'}, d)
        ok('stroop bars: 20 questions', bs['n'] == 20, bs)

        # ---- 8. 콤보 입력 ----
        await practice_round(pg, 'combo', 21); await setT(pg, 1000); await pg.click('.arena .btn'); await pg.wait_for_selector('.cmb-row.now .cmb-key')
        for cb in range(10):
            ks = await pg.eval_on_selector_all('.cmb-row.now .cmb-key', 'els => els.map(e => e.textContent)'); codes = [ARROW[k] for k in ks]
            if cb in (0, 4):
                await key(pg, OPP[codes[0]], 'x'); c = await arena_cls(pg)
                if cb == 0: ok('combo wrong key: red flash + shake', 'fx-miss' in c and 'fx-shake' in c, c)
            for code in codes[:-1]: await key(pg, code, 'x')
            await setT(pg, 1000 + 2000 * (cb + 1)); await key(pg, codes[-1], 'x'); await pg.wait_for_timeout(30)
            if cb == 0: ok('combo finished: green flash', 'fx-hit' in await arena_cls(pg), await arena_cls(pg))
        rows = await detail(pg); d = dmap(rows); bs = await bars(pg)
        ok('combo detail: misses and per-key average (custom label)', d.get('miss') == '2' and any(k == 'custom' and v == '377ms' and l == '키당 평균' for k, l, v in rows), rows)
        ok('combo bars: per-key speed of 10 combos', bs['n'] == 10 and bs['best'] == 2 and bs['worst'] == 3, bs)

        # ---- 9. 단어 타자 ----
        await practice_round(pg, 'typing', 6); await setT(pg, 1000); await pg.click('.arena .btn'); await pg.wait_for_selector('.typ-row.now .typ-key')
        mistakes = 0
        for w in range(12):
            word = ''.join(await pg.eval_on_selector_all('.typ-row.now .typ-key', 'els => els.map(e => e.textContent)')).upper()
            if w in (1, 5, 9):
                bad = 'Q' if word[0] != 'Q' else 'Z'; await key(pg, f'Key{bad}', bad.lower()); mistakes += 1
                if w == 1: ok('typing wrong key: red flash + shake', 'fx-miss' in await arena_cls(pg) and 'fx-shake' in await arena_cls(pg), await arena_cls(pg))
            for ch in word[:-1]: await key(pg, f'Key{ch}', ch.lower())
            await setT(pg, 1000 + 1500 * (w + 1)); await key(pg, f'Key{word[-1]}', word[-1].lower()); await pg.wait_for_timeout(30)
        rows = await detail(pg, 10000); d = dmap(rows)
        ok('typing detail: accuracy / misses', d.get('acc') == '95%' and d.get('miss') == '3', d)
        ok('typing detail: per-key average and keys per minute', ('custom', '키당 평균', '300ms') in [tuple(r) for r in rows] and ('custom', '분당 타수', '185') in [tuple(r) for r in rows], rows)
        bs = await bars(pg); ok('typing bars: 12 words', bs['n'] == 12, bs)

        # ---- 10. 빠른 암산 ----
        await practice_round(pg, 'math_quick', 7); await setT(pg, 1000); await pg.click('.arena .btn'); await pg.wait_for_selector('.mth-q')
        for k in range(10):
            q = (await pg.inner_text('.mth-q')).strip(); ans = str(solve(q))
            if k == 2:
                bad = ans[:-1] + str((int(ans[-1]) + 1) % 10)
                for ch in bad: await key(pg, 'Digit' + ch, 'ㅁ')
                ok('math wrong answer: red flash + shake', 'fx-miss' in await arena_cls(pg) and 'fx-shake' in await arena_cls(pg), await arena_cls(pg))
                await pg.wait_for_timeout(300)
            await setT(pg, 1000 + 1500 * (k + 1))
            for ch in ans: await key(pg, 'Digit' + ch, 'ㅁ')
            if k == 0: ok('math right answer: green flash', 'fx-hit' in await arena_cls(pg), await arena_cls(pg))
            if k < 9: await pg.wait_for_function("q => document.querySelector('.mth-q').textContent.trim() !== q", arg=q, timeout=3000)
        d = dmap(await detail(pg)); bs = await bars(pg)
        ok('math detail: accuracy / misses / average per problem', d == {'acc': '91%', 'miss': '1', 'avg': '1500ms'}, d)
        ok('math bars: 10 problems', bs['n'] == 10, bs)

        # ---- 11. 기억 게임 3종: 마지막 도전에서 어디까지 갔는지 ----
        await speed(pg, 1)
        await practice_round(pg, 'chimp', 8); await pg.click('.arena .btn'); await pg.wait_for_selector('.chimp .cell:not(.empty)')
        async def chimp_click(n): await pg.locator('.chimp .cell', has_text=re.compile(rf'^{n}$')).click(force=True)
        for n in (1, 2, 3, 4):
            await chimp_click(n)
            if n == 2: ok('chimp right cell: green flash', 'fx-hit' in await arena_cls(pg), await arena_cls(pg))
        ok('chimp level clear: big green ring', 'fx-hit' in await arena_cls(pg) and await pg.evaluate("document.querySelectorAll('.arena .fx-ring.r-big').length") == 1, await arena_cls(pg))
        await speed(pg, 6); await pg.wait_for_function("document.querySelector('.hud').textContent.includes('5')", timeout=4000); await speed(pg, 1)
        await pg.wait_for_selector('.chimp .cell:not(.empty)'); await chimp_click(1); await chimp_click(3); c = await arena_cls(pg)
        ok('chimp wrong cell: red flash + shake', 'fx-miss' in c and 'fx-shake' in c, c)
        rows = await detail(pg, 8000)
        ok('chimp detail: how far the last attempt got', rows == [['last', '마지막 도전', '1 / 5']], rows)
        ok('chimp score is the cleared level', (await pg.inner_text('#score')).startswith('4'), await pg.inner_text('#score'))

        await speed(pg, 3)
        await practice_round(pg, 'number', 9); await pg.click('.arena .btn'); await pg.wait_for_selector('.arena .huge')
        num = (await pg.inner_text('.arena .huge')).strip(); await pg.wait_for_selector('#answer', timeout=6000)
        bad = num[:-1] + str((int(num[-1]) + 1) % 10); await pg.fill('#answer', bad); await speed(pg, 1); await pg.press('#answer', 'Enter')
        await pg.wait_for_selector('.arena .btn'); c = await arena_cls(pg)
        ok('number wrong: red flash', 'fx-miss' in c, c)
        await pg.click('.arena .btn'); rows = await detail(pg)
        ok('number detail: correct digits of the last try', rows == [['last', '마지막 도전', f'{len(num) - 1} / {len(num)}']], (rows, num))

        await speed(pg, 1)
        await practice_round(pg, 'sequence', 10); await pg.click('.arena .btn'); await pg.wait_for_selector('.tiles .cell')
        await pg.evaluate("""(() => { window.__lit = []; const cells = [...document.querySelectorAll('.tiles .cell')];
          cells.forEach((c, i) => new MutationObserver(() => { if (c.classList.contains('lit') && !c.__on) { c.__on = true; window.__lit.push(i) } else if (!c.classList.contains('lit')) c.__on = false }).observe(c, {attributes:true, attributeFilter:['class']})) })()""")
        await pg.wait_for_function("window.__lit.length >= 3", timeout=8000)
        await pg.wait_for_timeout(800); seq = await pg.evaluate("window.__lit.slice(0, 3)")
        await pg.locator('.tiles .cell').nth(seq[0]).click(); ok('sequence right tap: green flash', 'fx-hit' in await arena_cls(pg), await arena_cls(pg))
        wrong_i = next(i for i in range(9) if i != seq[1]); await pg.locator('.tiles .cell').nth(wrong_i).click(); c = await arena_cls(pg)
        ok('sequence wrong tap: red flash + shake', 'fx-miss' in c and 'fx-shake' in c, c)
        rows = await detail(pg, 8000); ok('sequence detail: 1 / 3', rows == [['last', '마지막 도전', '1 / 3']], rows)

        # ---- 12. 타이머: 목표와 멈춘 시간 ----
        await speed(pg, 6)
        await practice_round(pg, 'timer_visible', 12); await setT(pg, 5000); await pg.click('.arena .btn'); await pg.wait_for_selector('.tv-pad.count')
        target = int(re.search(r'\d+', await pg.inner_text('.tv-goal b')).group())
        await pg.wait_for_function("document.querySelector('.tv-pad .hint').textContent.length > 0", timeout=8000)
        await setT(pg, 5000 + target * 1000 + 40); await speed(pg, 1); await key(pg, 'Space', ' ')
        c = await arena_cls(pg); ok('timer within 0.05s: green flash with big ring', 'fx-hit' in c, c)
        rows = await detail(pg, 8000)
        ok('timer detail: target and stop time (custom labels, no bars)', [r[1] for r in rows] == ['목표', '멈춘 시간'] and rows[0][2] == f'{target}초' and rows[1][2] == f'{target + 0.04:.2f}초' and (await bars(pg))['n'] == 0, rows)

        # ---- 13. 트래킹 ----
        await speed(pg, 1)
        await tracking_run(pg, 'offset', 12, 20, 1)
        await pg.wait_for_selector('#score', timeout=10000); sc = float((await pg.inner_text('#score')).replace('%', ''))
        rows = await detail(pg); d = dmap(rows); bs = await bars(pg)
        vals = [float(x.replace('%', '')) for x in bs['titles']]
        ok('tracking detail: longest hold', re.fullmatch(r'\d+\.\d초', d.get('hold', '')) and float(d['hold'][:-1]) > 0, d)
        ok('tracking bars: five 3-second windows that average to the score', bs['n'] == 5 and abs(sum(vals) / 5 - sc) < 1.0, (bs['titles'], sc))
        ok('tracking series has its own label', (await pg.inner_text('#detail .dseries span')) == '3초 구간별 유지율')
        await tracking_run(pg, 'far', 20, 1000, 2); await pg.wait_for_selector('#score', timeout=10000)
        d = dmap(await detail(pg)); bs = await bars(pg)
        ok('never on target: 0.0s hold, flat 0% bars', d.get('hold') == '0.0초' and bs['titles'] == ['0%'] * 5 and bs['best'] == 0, (d, bs))

        # ---- 13b. 코리도: 벽에 닿으면 빨간 반짝(흔들림 없음) ----
        await speed(pg, 1)
        await practice_round(pg, 'corridor', 21); await setT(pg, 1000)
        sb = await pg.locator('.cor-start').bounding_box(); cx, cy = sb['x'] + sb['width'] / 2, sb['y'] + sb['height'] / 2
        await pg.mouse.move(cx, cy); await pg.mouse.click(cx, cy)
        ab = await pg.locator('.arena').bounding_box()
        far = (ab['x'] + 6, ab['y'] + 6) if (cx - ab['x']) > ab['width'] / 2 else (ab['x'] + ab['width'] - 6, ab['y'] + 6)
        await pg.mouse.move(far[0], far[1], steps=8); c = await arena_cls(pg)
        ok('corridor wall touch: red flash, no shake', 'fx-miss' in c and 'fx-shake' not in c and '닿음 1' in await pg.inner_text('.hud'), (c, await pg.inner_text('.hud')))

        # ---- 14. 접근성·화면 ----
        await play_aim(pg, miss_at=(3,), fast=6, slow=18); await detail(pg)
        label = await pg.get_attribute('#detail-bars', 'aria-label'); ok('bars have a text alternative', label and '150ms' in label and '900ms' in label and await pg.get_attribute('#detail-bars', 'role') == 'img', label)
        ok('no sideways scroll on the result page', await pg.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        box = await pg.locator('#detail').bounding_box(); ok('detail panel is inside the viewport (1280)', box and box['x'] >= 0 and box['x'] + box['width'] <= 1280, box)

        await pg.set_viewport_size({'width': 1024, 'height': 600})
        info = await pg.evaluate("({sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight})")
        ok('1024x600: still no sideways scroll', info['sw'] <= info['iw'], info); print('INFO 1024x600 result page height', info['sh'], 'of', info['ih'])
        await pg.screenshot(path=S + '/f02aim-result-1024.png', full_page=True)
        await pg.set_viewport_size({'width': 1280, 'height': 860})

        await pg.evaluate("document.documentElement.setAttribute('data-theme','light')"); await pg.wait_for_timeout(100)
        await pg.screenshot(path=S + '/f03aim-result-light.png')
        await pg.evaluate("document.documentElement.removeAttribute('data-theme')")

        # ---- 15. 언어 ----
        for lang, want in [('en', ['This round', 'Accuracy', 'Misses', 'Average', 'Fastest', 'Slowest', 'Per attempt']), ('ja', ['今回の記録', '正確さ', 'ミス', '平均', '最速', '最遅', '試行ごとの記録']), ('zh', ['本局记录', '准确率', '失误', '平均', '最快', '最慢', '每次记录'])]:
            pl = await new_page(ctx, lang=lang); await play_aim(pl, miss_at=(2,), fast=6, slow=18); await detail(pl)
            txt = await pl.inner_text('#detail'); ok(f'{lang}: all detail labels translated', all(w in txt for w in want), txt)
            await pl.close()

        # ---- 16. 움직임 줄이기 설정이면 흔들림·알갱이 없음 ----
        ctx2 = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark', reduced_motion='reduce'); await ctx2.add_init_script(MOCK)
        await ctx2.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())
        pr = await new_page(ctx2)
        await practice_round(pr, 'order', 2); await setT(pr, 1000); await pr.click('.arena .btn'); await pr.wait_for_selector('.order .cell')
        wrong = await pr.evaluate("[...document.querySelectorAll('.order .cell')].find(c => c.textContent !== '1').textContent")
        await pr.locator('.order .cell', has_text=re.compile(rf'^{wrong}$')).click(); c = await arena_cls(pr)
        ok('reduced motion: flash stays, shake and particles are gone', 'fx-miss' in c and 'fx-shake' not in c and await bits(pr) == 0, c)
        await pr.locator('.order .cell', has_text=re.compile(r'^1$')).click()
        ok('reduced motion: hit has no particles', await bits(pr) == 0)
        await pr.close(); await ctx2.close()

        ok('no page errors', not errors, errors[:3])
        await b.close()

try:
    asyncio.run(main())
except Exception:
    traceback.print_exc(); results.append(('crashed', False, ''))
bad = [n for n, c, _ in results if not c]
print('ERRORS:', errors[:5]); print(f'{len(results) - len(bad)}/{len(results)} passed'); print('FAILED:', bad)
