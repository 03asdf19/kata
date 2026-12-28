import sys, asyncio, re, json, traceback
from playwright.async_api import async_playwright
S = sys.argv[1]; URL = 'http://127.0.0.1:8765/index.html'
AUDIO = """
(()=>{window.__osc=0; const A=window.AudioContext||window.webkitAudioContext; if(!A) return;
 const o=A.prototype.createOscillator; A.prototype.createOscillator=function(){window.__osc++; return o.apply(this,arguments)}})();
"""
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

async def play_aim(pg):
    await pg.click('.target.start')
    for i in range(25): await pg.click('.target')

async def play_order(pg):
    await pg.click('.arena .btn')
    for v in range(1, 26): await pg.locator('.order .cell', has_text=re.compile(f'^{v}$')).click()

async def osc(pg): return await pg.evaluate('window.__osc')

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark'); await ctx.add_init_script(AUDIO)
        await ctx.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())
        pg = await new_page(ctx, tag='A:')

        # ---- 1. 상단 바: 데일리 칩 · 소리 버튼 ----
        ok('daily chip exists', await pg.locator('#dailybtn').count() == 1)
        ok('sound btn exists', await pg.locator('#sound-btn').count() == 1)
        ok('sound default on', await pg.get_attribute('#sound-btn', 'aria-pressed') == 'true')
        ok('chip has todo dot class', 'todo' in (await pg.get_attribute('#dailybtn', 'class')))
        await pg.screenshot(path=S + '/d01topbar.png', clip={'x': 0, 'y': 0, 'width': 1280, 'height': 70})

        # ---- 2. 효과음 ----
        await pg.click('#tab-practice'); await pg.click('#g-aim'); await pg.click('#p-start')
        n0 = await osc(pg); ok('round start sound (go)', n0 > 0, n0)
        await pg.click('.target.start'); await pg.click('.target')
        n1 = await osc(pg); ok('press tick sound', n1 > n0, (n0, n1))
        await pg.click('#sound-btn'); ok('sound toggled off', await pg.get_attribute('#sound-btn', 'aria-pressed') == 'false')
        ok('sound stored off', await pg.evaluate("localStorage.getItem('chalna.sound')") == 'false')
        n2 = await osc(pg)
        for _ in range(5): await pg.click('.target')
        n3 = await osc(pg); ok('no sound when off', n3 == n2, (n2, n3))
        await pg.click('#sound-btn'); n4 = await osc(pg); ok('toggle on plays preview', n4 > n3, (n3, n4))
        await pg.click('#quit'); await pg.wait_for_selector('.lobby')
        await pg.click('#sound-btn'); await pg.reload(); await pg.fill('#nick', '테스터'); await pg.press('#nick', 'Enter')
        await pg.wait_for_selector('.tile.lang'); await pg.click('.tile.lang[lang="ko"]'); await pg.wait_for_selector('.lobby')
        ok('sound off persists after reload', await pg.get_attribute('#sound-btn', 'aria-pressed') == 'false')
        await pg.click('#sound-btn')   # 다시 켬

        # ---- 3. AI 기준선: 순수 함수 ----
        v = await pg.evaluate("""() => ({
          b: baseline('aim').map(x => [x.k, x.v]), pen: baseline('penalty'),
          g450: grade('aim', 450), g451: grade('aim', 451), g590: grade('aim', 590), g800: grade('aim', 800), gnull: grade('aim', null),
          c: baseline('chimp').map(x => x.v), gc_hi: grade('chimp', 20), gc_lo: grade('chimp', 1),
          pips: [pips(0), pips(2), pips(3)]
        })""")
        ok('aim baseline values', v['b'] == [['easy', 780], ['normal', 590], ['hard', 450]], v['b'])
        ok('duel has no baseline', v['pen'] is None)
        ok('grade low-better edges', (v['g450'], v['g451'], v['g590'], v['g800']) == (3, 2, 2, 0), (v['g450'], v['g451'], v['g590'], v['g800']))
        ok('grade null', v['gnull'] is None)
        ok('grade high-better', v['gc_hi'] == 3 and v['gc_lo'] == 0, (v['gc_hi'], v['gc_lo']))
        ok('pips text', v['pips'] == ['○○○', '●●○', '●●●'], v['pips'])

        # ---- 4. 연습 화면 기준선 ----
        await pg.evaluate("localStorage.setItem('chalna.best', JSON.stringify({aim: 500}))")
        await pg.reload(); await pg.fill('#nick', '테스터') if await pg.locator('#nick').count() else None
        if await pg.locator('#nick').count(): await pg.press('#nick', 'Enter'); await pg.wait_for_selector('.tile.lang'); await pg.click('.tile.lang[lang="ko"]')
        await pg.wait_for_selector('.lobby'); await pg.click('#tab-practice'); await pg.click('#g-aim')
        ok('base block shows', await pg.locator('#base .bc').count() == 3)
        ok('base beat marks (500ms beats easy+normal)', await pg.locator('#base .bc.beat').count() == 2, await pg.locator('#base .bc.beat').count())
        txt = await pg.inner_text('#base'); ok('base texts', all(x in txt for x in ['780ms', '590ms', '450ms', '쉬움', '보통', '어려움']), txt)
        await pg.screenshot(path=S + '/d02practice-base.png')
        await pg.click('#g-penalty'); ok('no base for duel game', await pg.locator('#base').count() == 0)
        await pg.click('#g-aim'); await pg.click('#p-start'); await play_aim(pg); await pg.wait_for_selector('#score', timeout=20000)
        gl = await pg.inner_text('#gradeline'); ok('result grade line', '이상' in gl or '아래' in gl, gl)
        await pg.screenshot(path=S + '/d03practice-result.png')
        # 낮은 등급 + 다음 목표 문구
        low = await pg.evaluate("(() => { const e = gradeLine('aim', 700); return e.textContent + '|' + e.querySelectorAll('.pips i.on').length })()")
        ok('low grade next goal', '보통 AI' in low or '다음 목표' in low, low)
        ok('mid grade pips=1', low.endswith('|1'), low)
        top = await pg.evaluate("(() => { const e = gradeLine('aim', 300); return e.textContent + '|' + e.querySelectorAll('.pips i.on').length })()")
        ok('top grade has no next goal', '다음 목표' not in top and top.endswith('|3'), top)

        # ---- 5. 데일리: 계획·연속일 순수 로직 ----
        r = await pg.evaluate("""() => {
          const a = Daily.plan('2026-12-14'), b = Daily.plan('2026-12-14'), c = Daily.plan('2026-12-15'), d = Daily.plan('2026-12-16');
          const solo = soloIds();
          return {same: JSON.stringify(a) === JSON.stringify(b), len: a.games.length, allSolo: a.games.every(x => solo.includes(x)), uniq: new Set(a.games).size,
                  differs: JSON.stringify(a.games) !== JSON.stringify(c.games) || JSON.stringify(a.games) !== JSON.stringify(d.games), seedDiff: a.seed !== c.seed,
                  shift: [dayShift('2026-12-01', -1), dayShift('2026-01-01', -1), dayShift('2026-02-28', 1), dayShift('2024-02-28', 1)], key: dayKey(new Date(2026, 0, 5))}
        }""")
        ok('plan deterministic', r['same'])
        ok('plan 3 unique solo games', r['len'] == 3 and r['allSolo'] and r['uniq'] == 3, r)
        ok('plan varies by date', r['differs'] and r['seedDiff'], r)
        ok('date shift', r['shift'] == ['2026-11-30', '2025-12-31', '2026-03-01', '2024-02-29'] and r['key'] == '2026-01-05', r['shift'])
        s = await pg.evaluate("""() => {
          const out = {}; const today = dayKey(), y = dayShift(today, -1), old = dayShift(today, -3);
          store.set('daily', {streak: 4, best: 6, last: y, days: {}}); out.alive = Daily.streak();
          store.set('daily', {streak: 4, best: 6, last: today, days: {}}); out.todayAlive = Daily.streak();
          store.set('daily', {streak: 4, best: 6, last: old, days: {}}); out.dead = Daily.streak();
          store.set('daily', 'garbage'); out.garbage = Daily.streak();
          store.set('daily', {streak: 4, best: 6, last: y, days: {}}); Daily.save({key: today, games: ['aim', 'order', 'chimp']}, [300, 20, 5]);
          const d = Daily.data(); out.afterSave = [d.streak, d.best, d.last === today, Object.keys(d.days).length];
          Daily.save({key: today, games: ['aim'], }, [1]); out.noOverwrite = Daily.data().days[today].s.length;
          store.set('daily', {streak: 4, best: 6, last: old, days: {}}); Daily.save({key: today, games: ['aim', 'order', 'chimp']}, [300, 20, 5]); out.resetTo = Daily.data().streak;
          const days = {}; for (let i = 40; i > 0; i--) days[dayShift(today, -i)] = {g: ['aim'], s: [1]};
          store.set('daily', {streak: 40, best: 40, last: dayShift(today, -1), days}); Daily.save({key: today, games: ['aim']}, [2]); out.pruned = Object.keys(Daily.data().days).length; out.streak41 = Daily.data().streak;
          store.set('daily', {streak: 1, best: 1, last: today, days: {[today]: {g: ['aim', 'order'], s: [1]}}}); out.badRes = Daily.result();
          store.set('daily', null);
          return out }""")
        ok('streak alive yesterday', s['alive'] == 4); ok('streak alive today', s['todayAlive'] == 4); ok('streak dead after gap', s['dead'] == 0); ok('garbage storage ok', s['garbage'] == 0)
        ok('save continues streak', s['afterSave'] == [5, 6, True, 1], s['afterSave']); ok('save does not overwrite', s['noOverwrite'] == 3, s['noOverwrite'])
        ok('gap resets streak to 1', s['resetTo'] == 1, s['resetTo']); ok('history pruned to 30', s['pruned'] == 30 and s['streak41'] == 41, (s['pruned'], s['streak41']))
        ok('mismatched stored result ignored', s['badRes'] is None, s['badRes'])

        # ---- 6. 데일리 화면 · 전체 흐름 (aim, order, aim 으로 고정) ----
        await pg.evaluate("Daily.plan = (key = dayKey()) => ({key, seed: 12345, games: ['aim', 'order', 'aim']}); go('mode')")
        await pg.click('#dailybtn'); await pg.wait_for_selector('#daily-start')
        ok('daily tab highlights practice', await pg.get_attribute('#tab-practice', 'aria-current') == 'page')
        ok('daily 3 rows', await pg.locator('.gr.static').count() == 3)
        ok('daily no share before done', await pg.locator('#dshare').count() == 0)
        ok('daily desc shown', '같은 3게임' in await pg.inner_text('.info'), await pg.inner_text('.info'))
        await pg.screenshot(path=S + '/d04daily-before.png')
        await pg.click('#daily-start'); await pg.wait_for_selector('.arena')
        ok('daily round label', '오늘의 챌린지' in await pg.inner_text('.top-in.game .tc') and '1' in await pg.inner_text('.top-in.game .tc'), await pg.inner_text('.top-in.game .tc'))
        await pg.click('#quit'); await pg.wait_for_selector('#daily-start')
        ok('quit does not save', await pg.evaluate("Daily.result() === null && Daily.streak() === 0"))
        await pg.click('#daily-start'); await play_aim(pg); await pg.wait_for_selector('#next'); ok('between screen shows grade', await pg.locator('#gradeline').count() == 1)
        await pg.click('#next'); await play_order(pg); await pg.wait_for_selector('#next'); await pg.click('#next')
        await play_aim(pg); await pg.wait_for_selector('#dshare', timeout=20000)
        ok('daily saved', await pg.evaluate("!!Daily.result()")); ok('streak 1', await pg.evaluate("Daily.streak()") == 1)
        share = await pg.input_value('#dshare'); lines = share.split('\n')
        ok('share text format', len(lines) == 4 and '카타' in lines[0] and '🔥1' in lines[0] and lines[1].startswith('표적 25연타') and re.search(r'[●○]{3}$', lines[1]), share)
        ok('streak tag', '1일 연속' in await pg.inner_text('#streak-tag'), await pg.inner_text('#streak-tag'))
        ok('done tag + left text', '시간' in await pg.inner_text('#daily-left'), await pg.inner_text('#daily-left'))
        ok('no start after done', await pg.locator('#daily-start').count() == 0 and await pg.locator('#daily-practice').count() == 1)
        rows = [await pg.inner_text(f'#dg-{g}') for g in ['aim', 'order']]
        ok('rows have scores', all('–' not in r_ for r_ in rows), rows)
        ok('chip updated (streak 1, done)', '1' in await pg.inner_text('#dailybtn') and 'done' in await pg.get_attribute('#dailybtn', 'class'))
        await pg.screenshot(path=S + '/d05daily-after.png')
        await pg.click('#dcopy'); await pg.wait_for_timeout(300); ok('copy button reacts', await pg.inner_text('#dcopy') in ('복사됨', '선택됨. Ctrl+C로 복사'), await pg.inner_text('#dcopy'))
        ok('personal best updated by daily', await pg.evaluate("state.best.order != null"))
        await pg.click('#theme-light'); await pg.screenshot(path=S + '/d06daily-light.png'); await pg.click('#theme-auto')
        await pg.reload(); await pg.fill('#nick', '테스터') if await pg.locator('#nick').count() else None
        if await pg.locator('#nick').count(): await pg.press('#nick', 'Enter'); await pg.wait_for_selector('.tile.lang'); await pg.click('.tile.lang[lang="ko"]')
        await pg.wait_for_selector('.lobby'); ok('state survives reload', await pg.evaluate("Daily.streak()") == 1 and 'hot' in await pg.get_attribute('#dailybtn', 'class'))
        await pg.click('#dailybtn'); await pg.wait_for_selector('#dshare'); ok('daily screen shows saved result after reload', await pg.locator('#dshare').count() == 1)

        # ---- 7. 날짜가 바뀌면 새 챌린지 ----
        await pg.evaluate("""() => { const d = Daily.data(), t = dayKey(); const days = {}; days[dayShift(t, -1)] = d.days[t]; store.set('daily', {streak: 1, best: 1, last: dayShift(t, -1), days}); go('daily') }""")
        await pg.wait_for_selector('#daily-start'); ok('new day: not done again, streak still alive', await pg.evaluate("Daily.streak()") == 1)
        ok('new day chip has dot (todo)', 'todo' in await pg.get_attribute('#dailybtn', 'class'))

        # ---- 8. 4개 국어 ----
        for lg in ['zh', 'ja', 'en']:
            await pg.evaluate(f"state.lang = '{lg}'; go('daily')")
            body = await pg.inner_text('body'); ok(f'daily {lg} no undefined', 'undefined' not in body and 'null' not in body.lower().replace('nullable', ''), body[:200])
            await pg.evaluate("go('practice')"); await pg.click('#g-aim')
            ok(f'practice base {lg}', await pg.locator('#base .bc').count() == 3 and 'undefined' not in await pg.inner_text('#base'))
            lab = await pg.get_attribute('#sound-btn', 'aria-label'); ok(f'sound label {lg}', lab and 'undefined' not in lab, lab)
            await pg.screenshot(path=S + f'/d07daily-{lg}.png')
        await pg.evaluate("state.lang = 'ko'; go('mode')")

        # ---- 9. 좁은 화면(상단 바) ----
        await pg.evaluate("store.set('daily', {streak: 12, best: 12, last: dayKey(), days: {}}); go('practice')")
        for w in (1440, 1280, 1100, 1000, 900, 760, 600):
            await pg.set_viewport_size({'width': w, 'height': 800})
            for tab in ['practice', 'ai', 'friend', 'ranked', 'daily']:
                await pg.evaluate(f"go('{tab}')"); await pg.wait_for_timeout(60)
                sw = await pg.evaluate("document.documentElement.scrollWidth"); ok(f'no h-scroll {w}px {tab}', sw <= w + 1, sw)
            r = await pg.evaluate("(() => { const t = document.querySelector('.tools').getBoundingClientRect(), n = document.querySelector('.tabs').getBoundingClientRect(); return [t.left, n.right, t.top, n.top, t.height] })()")
            if w >= 900: ok(f'topbar tools do not overlap tabs {w}px', r[0] >= r[1] - 1, r)
            await pg.screenshot(path=S + f'/d08top-{w}.png', clip={'x': 0, 'y': 0, 'width': w, 'height': 120})
        await pg.close(); await b.close()
    print('\nERRORS:', errors)
    bad = [r for r in results if not r[1]]
    print(f'{len(results) - len(bad)}/{len(results)} passed'); print('FAILED:', [r[0] for r in bad])

try:
    asyncio.run(main())
except Exception:
    traceback.print_exc(); print('RESULTS SO FAR', len(results), [r[0] for r in results if not r[1]])
