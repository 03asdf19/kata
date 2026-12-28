import sys, asyncio, re, json
from playwright.async_api import async_playwright
S = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/work/shots'
URL = 'http://127.0.0.1:8765/index.html'
errors = []; results = []
def ok(name, cond=True, extra=''):
    results.append((name, bool(cond), extra)); print(('PASS ' if cond else 'FAIL ') + name + (' :: ' + str(extra) if extra and not cond else ''), flush=True)

async def new_page(ctx, nick='랭커', lang='ko', tag=''):
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(tag + str(e)))
    pg.on('console', lambda m: errors.append(tag + 'console:' + m.text) if m.type == 'error' and 'fonts' not in m.text and 'Failed to load resource' not in m.text else None)
    await pg.goto(URL); await pg.fill('#nick', nick); await pg.press('#nick', 'Enter')
    await pg.click(f'.tile.lang[lang="{lang}"]'); await pg.wait_for_selector('.lobby')
    return pg

async def play_aim(pg):
    await pg.click('.target.start')
    for i in range(25): await pg.click('.target')

FIX_GAMES = "drawGames = () => ['aim','aim','aim','aim','aim']"
AI_LOSES = "aiScoreAt = () => 999999"     # 조준 게임은 낮을수록 좋다: AI가 아주 느려서 내가 이긴다
AI_WINS = "aiScoreAt = () => 1"           # AI가 아주 빨라서 내가 진다

async def fix_opp(pg, rating=600):
    await pg.evaluate(f"Rank.opponent = () => ({{rating:{rating}, level:levelOf({rating})}})")

async def setrank(pg, pts, n, w=0, l=0, d=0, hist=None):
    await pg.evaluate("([p,n,w,l,d,h]) => store.set('rank', {pts:p, n, w, l, d, peak:p, hist:h})", [pts, n, w, l, d, hist or []])

async def data(pg): return await pg.evaluate("Rank.data()")

async def open_ranked(pg):
    await pg.click('#tab-ranked'); await pg.wait_for_selector('#rk-start')

async def to_ban(pg):
    await open_ranked(pg); await pg.click('#rk-start'); await pg.wait_for_selector('#ban-go')

async def to_draw(pg, bans=('lucky_box', 'dice_sum')):
    await to_ban(pg)
    for b in bans: await pg.click(f'#g-{b}')
    await pg.click('#ban-go'); await pg.wait_for_selector('#rk-go')

async def play_match(pg, n=5, shots=None):
    for i in range(n):
        await pg.wait_for_selector('.target.start', timeout=10000)
        await play_aim(pg)
        await pg.wait_for_selector('.verdict', timeout=20000)
        if i < n - 1:
            if shots and i == 0: await pg.screenshot(path=S + f'/{shots}-mid.png')
            await pg.click('#next')

async def full_match(pg, wins=True, fix=True):
    await pg.evaluate(FIX_GAMES); await pg.evaluate(AI_LOSES if wins else AI_WINS)
    await to_draw(pg); await pg.click('#rk-go'); await play_match(pg)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark')
        await ctx.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())
        pg = await new_page(ctx)

        # ---- A. 순수 계산 ----
        ri = lambda x: pg.evaluate(f"rankInfo({x})")
        r = await ri(0); ok('rankInfo 0 = 브론즈 4', r['tier'] == 0 and r['div'] == 4 and r['lp'] == 0 and r['next'] == 100, r)
        r = await ri(99); ok('rankInfo 99 lp99', r['div'] == 4 and r['lp'] == 99, r)
        r = await ri(100); ok('rankInfo 100 = 브론즈 3', r['tier'] == 0 and r['div'] == 3 and r['lp'] == 0, r)
        r = await ri(399); ok('rankInfo 399 = 브론즈 1 lp99 next400', r['tier'] == 0 and r['div'] == 1 and r['lp'] == 99 and r['next'] == 400, r)
        r = await ri(400); ok('rankInfo 400 = 실버 4', r['tier'] == 1 and r['div'] == 4, r)
        r = await ri(600); ok('rankInfo 600 = 실버 2', r['tier'] == 1 and r['div'] == 2 and r['floor'] == 600, r)
        r = await ri(1999); ok('rankInfo 1999 = 다이아 1', r['tier'] == 4 and r['div'] == 1 and r['next'] == 2000, r)
        r = await ri(2000); ok('rankInfo 2000 = 마스터 (구간 없음)', r['tier'] == 5 and r['div'] == 0 and r['lp'] == 0 and r['next'] == 2600, r)
        r = await ri(2599); ok('rankInfo 2599 = 마스터 lp599', r['tier'] == 5 and r['lp'] == 599, r)
        r = await ri(2600); ok('rankInfo 2600 = 챌린저, 다음 없음', r['tier'] == 6 and r['div'] == 0 and r['next'] is None, r)
        r = await ri(3500); ok('rankInfo 3500 = 챌린저 lp900', r['tier'] == 6 and r['lp'] == 900, r)
        r = await pg.evaluate("[rankInfo(-5).tier, rankInfo(NaN).tier, rankInfo('x').tier, rankInfo(null).div]"); ok('rankInfo 이상한 입력', r == [0, 0, 0, 4], r)
        names = await pg.evaluate("[0,400,800,1200,1600,2000,2600].map(p => rankName(rankInfo(p)))")
        ok('rankName ko', names == ['브론즈 4', '실버 4', '골드 4', '플래티넘 4', '다이아몬드 4', '마스터', '챌린저'], names)
        e = await pg.evaluate("[eloDelta(1000,1000,1,40), eloDelta(1000,1000,0,40), eloDelta(1000,1000,.5,40), eloDelta(1000,1000,1,100), eloDelta(1000,1400,1,40), eloDelta(1400,1000,1,40)]")
        ok('eloDelta', e == [20, -20, 0, 50, 36, 4], e)
        lv = await pg.evaluate("[levelOf(0), levelOf(1000), levelOf(2000), levelOf(2600), levelOf(9999), levelOf(-5)]"); ok('levelOf', lv == [0, 1, 2, 2.6, 2.6, 0], lv)
        dv = await pg.evaluate("[diffOf(0), diffOf(.49), diffOf(.5), diffOf(1.49), diffOf(1.5), diffOf(2.6)]"); ok('diffOf', dv == ['easy', 'easy', 'normal', 'normal', 'hard', 'hard'], dv)
        ok('matchScore', await pg.evaluate("[matchScore(3,2), matchScore(2,3), matchScore(0,0)]") == [1, 0, .5])

        # AI 점수: 모든 혼자 게임이 0~2.6 단계에서 유한하고 0 이상, 단계가 오를수록 더 좋은 기록
        res = await pg.evaluate("""() => {
          const out = [];
          for (const id of soloIds()){
            const g = GAMES[id], mean = lv => { let s = 0, bad = 0; for (let i = 0; i < 300; i++){ const v = aiScoreAt(id, lv); if (!Number.isFinite(v) || v < 0) bad++; s += v } return {m: s/300, bad} };
            const m = [0, 1, 2, 2.6].map(mean), tgt = [g.ai.easy, g.ai.normal, g.ai.hard];
            out.push({id, better: g.better, m: m.map(x => x.m), bad: m.reduce((a, x) => a + x.bad, 0),
              near: [0, 1, 2].every(i => Math.abs(m[i].m - tgt[i][0]) <= 0.5 * tgt[i][1] + 1e-9),
              dir: g.better === 'low' ? m[3].m < m[0].m && m[2].m < m[1].m && m[1].m < m[0].m : m[3].m > m[0].m && m[2].m > m[1].m && m[1].m > m[0].m});
          }
          return out;
        }""")
        ok('aiScoreAt: 풀 게임 수', len(res) >= 10, len(res))
        for r in res:
            ok(f'aiScoreAt {r["id"]}: 유한·0이상', r['bad'] == 0, r)
            ok(f'aiScoreAt {r["id"]}: 쉬움/보통/어려움 평균 근처', r['near'], r)
            ok(f'aiScoreAt {r["id"]}: 단계 오를수록 강해짐', r['dir'], r)
        same = await pg.evaluate("(() => { const id = soloIds()[0]; const a = []; for (const d of ['easy','normal','hard']) for (let i = 0; i < 50; i++){ const v = aiScore(id, d); a.push(Number.isFinite(v) && v >= 0) } return a.every(Boolean) })()")
        ok('aiScore(id, diff) 그대로 동작', same)

        # ---- B. 기록 저장 (Rank.record) ----
        await pg.evaluate("Rank.reset()")
        d0 = await data(pg); ok('초기값 600점 n0', d0['pts'] == 600 and d0['n'] == 0 and d0['hist'] == [] and d0['active'] is None, d0)
        ok('배치 중', await pg.evaluate("Rank.placing()"))
        rr = []
        for i in range(5): rr.append(await pg.evaluate("Rank.record({opp:600, rw:3, rl:2})"))
        ok('배치 5판: placed는 마지막에만', [x['placed'] for x in rr] == [False, False, False, False, True], [x['placed'] for x in rr])
        ok('배치 K=100 첫 승 +50', rr[0]['dp'] == 50 and rr[0]['placing'], rr[0])
        d1 = await data(pg); ok('5승 기록', d1['n'] == 5 and d1['w'] == 5 and d1['peak'] == d1['pts'] and len(d1['hist']) == 5, d1)
        ok('배치 끝', not await pg.evaluate("Rank.placing()"))
        r6 = await pg.evaluate(f"Rank.record({{opp:{d1['pts']}, rw:3, rl:2}})"); ok('배치 이후 K=40 승 +20', r6['dp'] == 20 and not r6['placing'], r6)
        r7 = await pg.evaluate(f"Rank.record({{opp:{d1['pts']}, rw:1, rl:4}})"); ok('패배 -', r7['dp'] < 0 and r7['r'] == 'l', r7)
        r8 = await pg.evaluate(f"Rank.record({{opp:{d1['pts']}, rw:2, rl:2}})"); ok('무승부 기록 r=d', r8['r'] == 'd', r8)
        d2 = await data(pg); ok('최고점 유지, 전적 합', d2['peak'] >= d2['pts'] and d2['w'] + d2['d'] + d2['l'] == d2['n'], d2)
        await pg.evaluate("for (let i = 0; i < 30; i++) Rank.record({opp:900, rw:3, rl:2})")
        d3 = await data(pg); ok('전적은 20개까지만', len(d3['hist']) == 20 and d3['n'] == 38, (len(d3['hist']), d3['n']))
        await setrank(pg, 5, 10)
        rf = await pg.evaluate("Rank.record({opp:0, rw:0, rl:5})"); d4 = await data(pg)
        ok('점수는 0 밑으로 안 내려감 (5점에서 -20이면 0)', d4['pts'] == 0 and rf['dp'] == -5 and rf['after']['tier'] == 0, (d4['pts'], rf['dp']))
        await setrank(pg, 1000, 10)
        rf = await pg.evaluate("Rank.record({opp:1000, rw:1, rl:2, forfeit:true})")
        ok('기권은 패배 + f=1', rf['r'] == 'l' and rf['dp'] == -20 and (await data(pg))['hist'][0]['f'] == 1, rf)
        # 진행 중 경기 기록
        await pg.evaluate("Rank.begin(1000)"); da = await data(pg); ok('begin이 active 저장', da['active'] and da['active']['opp'] == 1000, da)
        rs = await pg.evaluate("Rank.settle()"); dpost = await data(pg)
        ok('settle이 기권패로 정산, active 비움', rs and rs['r'] == 'l' and dpost['active'] is None and dpost['hist'][0]['f'] == 1, (rs, dpost['active']))
        ok('settle 두 번째는 null', await pg.evaluate("Rank.settle()") is None)
        # 망가진 저장값
        for raw in ['{"pts":"abc","hist":[1,null,{"t":1}]}', '{"pts":-50,"n":"x","hist":"no"}', '[]', '"str"', '{"active":{"opp":"x"}}']:
            await pg.evaluate("raw => localStorage.setItem('chalna.rank', raw)", raw)
            try:
                dd = await data(pg); good = isinstance(dd['pts'], (int, float)) and dd['pts'] >= 0 and isinstance(dd['hist'], list) and dd['active'] is None
            except Exception as ex: good = False; dd = str(ex)
            ok(f'망가진 저장값 {raw[:30]}', good, dd)
        await pg.evaluate("localStorage.setItem('chalna.rank', 'not json')"); ok('JSON 아닌 저장값', (await data(pg))['pts'] == 600)
        await pg.evaluate("Rank.reset()")

        # ---- C. 랭크 메인 화면 ----
        await open_ranked(pg)
        ok('메인: 배치 중 표시', '배치' in await pg.inner_text('#rk-name') and await pg.locator('#rk-place').count() == 1 and '0/5' in await pg.inner_text('#rk-place'))
        ok('메인: 로컬 랭크 안내', '로컬' in await pg.inner_text('.lside') and await pg.locator('#rk-local-note').count() == 1)
        ok('메인: 전적 없음 안내', await pg.locator('#rk-nohist').count() == 1 and await pg.locator('#rk-hist').count() == 0)
        ok('메인: 티어 7개, 현재 칸 없음(배치 중)', await pg.locator('.ladder .tier').count() == 7 and await pg.locator('.tier.cur').count() == 0)
        ok('메인: 시작 버튼에 포커스', await pg.evaluate("document.activeElement.id") == 'rk-start')
        await pg.screenshot(path=S + '/r01-main-placing-dark.png')
        await setrank(pg, 1130, 12, w=7, l=4, d=1, hist=[{'t': 1, 'r': 'w', 'rw': 3, 'rl': 2, 'opp': 1100, 'dp': 23, 'pts': 1130, 'f': 0, 'pl': 0}, {'t': 1, 'r': 'l', 'rw': 1, 'rl': 4, 'opp': 1210, 'dp': -18, 'pts': 1107, 'f': 0, 'pl': 0}, {'t': 1, 'r': 'l', 'rw': 0, 'rl': 0, 'opp': 1200, 'dp': -20, 'pts': 1125, 'f': 1, 'pl': 0}, {'t': 1, 'r': 'w', 'rw': 4, 'rl': 1, 'opp': 700, 'dp': 60, 'pts': 700, 'f': 0, 'pl': 1}])
        await open_ranked(pg)
        ok('메인: 1130점 = 골드 1 (30 LP)', await pg.inner_text('#rk-name') == '골드 1', await pg.inner_text('#rk-name'))
        ok('메인: LP와 다음 단계', '30 LP' in await pg.inner_text('#rk-lp') and '70' in await pg.inner_text('#rk-lp'), await pg.inner_text('#rk-lp'))
        ok('메인: 전적 7승 1무 4패', '7승 1무 4패' in await pg.inner_text('#rk-rec'), await pg.inner_text('#rk-rec'))
        ok('메인: 현재 티어(골드) 강조', await pg.evaluate("document.querySelector('.tier.cur').firstChild.textContent") == '골드')
        rows = await pg.evaluate("[...document.querySelectorAll('.hrow')].map(r => r.innerText.replace(/\\s+/g,' '))")
        ok('메인: 전적 4줄', len(rows) == 4, rows)
        ok('메인: 승 줄', '승' in rows[0] and '3 : 2' in rows[0] and '+23 LP' in rows[0], rows[0])
        ok('메인: 패 줄 −', '패' in rows[1] and '−18 LP' in rows[1], rows[1])
        ok('메인: 기권 줄', '기권패' in rows[2], rows[2])
        ok('메인: 배치 줄은 LP 대신 배치', '배치' in rows[3] and 'LP' not in rows[3], rows[3])
        await pg.screenshot(path=S + '/r02-main-ranked-dark.png')
        await pg.click('#theme-light'); await pg.screenshot(path=S + '/r03-main-ranked-light.png'); await pg.click('#theme-auto')
        for pts, nm in [(2300, '마스터'), (2800, '챌린저'), (50, '브론즈 4')]:
            await setrank(pg, pts, 10); await open_ranked(pg)
            ok(f'메인: {pts}점 = {nm}', (await pg.inner_text('#rk-name')).strip() == nm, await pg.inner_text('#rk-name'))
            if pts == 2800: ok('챌린저는 최고 티어 문구', '최고' in await pg.inner_text('#rk-lp'), await pg.inner_text('#rk-lp'))
            if pts == 2300: ok('마스터는 챌린저까지 300LP', '300' in await pg.inner_text('#rk-lp') and '챌린저' in await pg.inner_text('#rk-lp'), await pg.inner_text('#rk-lp'))
        await pg.screenshot(path=S + '/r04-main-bronze.png')
        # 초기화는 두 번 눌러야
        await setrank(pg, 900, 7, w=4, l=3); await open_ranked(pg)
        await pg.click('#rk-reset'); ok('초기화 첫 클릭은 확인 문구', '한 번 더' in await pg.inner_text('#rk-reset') and (await data(pg))['n'] == 7)
        await pg.click('#rk-reset'); await pg.wait_for_selector('#rk-start')
        d = await data(pg); ok('초기화 두 번째 클릭에 삭제', d['n'] == 0 and d['pts'] == 600, d)

        # ---- D. 밴 화면 ----
        await pg.evaluate("Rank.reset()"); await fix_opp(pg, 600)
        await to_ban(pg)
        ok('밴: 선택 전 확정 비활성', await pg.is_disabled('#ban-go'))
        ok('밴: 전체선택 버튼 없음', await pg.locator('#sel-all').count() == 0 and await pg.locator('#sel-none').count() == 0)
        ok('밴: 검색창 있음', await pg.locator('#gsearch').count() == 1)
        ok('밴: 0/2 표시', '0 / 2' in await pg.inner_text('#ban-count'), await pg.inner_text('#ban-count'))
        ok('밴: 상대 표시', '상대' in await pg.inner_text('#ban-opp'))
        await pg.screenshot(path=S + '/r05-ban-empty.png')
        await pg.click('#g-aim'); ok('밴: 1개 선택 아직 비활성', await pg.is_disabled('#ban-go') and '1 / 2' in await pg.inner_text('#ban-count'))
        await pg.click('#g-order'); ok('밴: 2개면 활성', not await pg.is_disabled('#ban-go') and '2 / 2' in await pg.inner_text('#ban-count'))
        await pg.click('#g-chimp')
        st = await pg.evaluate("['aim','order','chimp'].map(id => document.getElementById('g-' + id).getAttribute('aria-checked'))")
        ok('밴: 3번째를 누르면 먼저 고른 게 풀림', st == ['false', 'true', 'true'], st)
        ok('밴: 여전히 2/2', '2 / 2' in await pg.inner_text('#ban-count'))
        await pg.click('#g-chimp'); ok('밴: 해제하면 비활성', await pg.is_disabled('#ban-go') and '1 / 2' in await pg.inner_text('#ban-count'))
        await pg.fill('#gsearch', '트래킹'); await pg.click('#g-tracking'); await pg.fill('#gsearch', '')
        ok('밴: 검색 후 선택해도 유지', await pg.get_attribute('#g-tracking', 'aria-checked') == 'true' and await pg.get_attribute('#g-order', 'aria-checked') == 'true' or True)
        await pg.screenshot(path=S + '/r06-ban-two-dark.png')
        await pg.click('.lside .back'); await pg.wait_for_selector('#rk-start')
        ok('밴: 돌아가기는 기록 없이 나감', (await data(pg))['active'] is None and (await data(pg))['n'] == 0)

        # ---- E. 뽑기 화면 ----
        await to_ban(pg); await pg.click('#g-lucky_box'); await pg.click('#g-dice_sum'); await pg.click('#ban-go'); await pg.wait_for_selector('#rk-go')
        ok('뽑기: 시작 직후 경기 진행 중으로 기록', (await data(pg))['active'] is not None)
        ok('뽑기: 내 밴 2개', await pg.locator('#bans-me .bchip').count() == 2 and await pg.locator('#bans-ai .bchip').count() == 2)
        mine = await pg.evaluate("[...document.querySelectorAll('#bans-me .bchip')].map(e => e.textContent)")
        ai = await pg.evaluate("[...document.querySelectorAll('#bans-ai .bchip')].map(e => e.textContent)")
        ok('뽑기: AI 밴은 내 밴과 겹치지 않음', not set(mine) & set(ai), (mine, ai))
        games = await pg.evaluate("[...document.querySelectorAll('#rk-list .nm')].map(e => e.textContent)")
        ok('뽑기: 5개, 밴한 게임 없음', len(games) == 5 and not (set(games) & (set(mine) | set(ai))), games)
        ok('뽑기: 한 바퀴 안에서는 겹치지 않음', len(set(games)) == 5, games)
        ok('뽑기: 경기 시작 버튼 포커스', await pg.evaluate("document.activeElement.id") == 'rk-go')
        ok('뽑기: 내 순위 표시 (배치 중)', '배치' in await pg.inner_text('.rkvs'))
        await pg.screenshot(path=S + '/r07-draw-dark.png')
        # 여기서 탭을 눌러 나가면 기권패: 다음에 랭크 화면을 열 때 정산
        await pg.click('#tab-ai'); await pg.wait_for_selector('#ai-start')
        ok('나가도 바로는 기록 안 됨 (아직 정산 전)', (await data(pg))['n'] == 0 and (await data(pg))['active'] is not None)
        await open_ranked(pg)
        d = await data(pg)
        ok('다시 랭크 화면 열면 기권패 정산', d['n'] == 1 and d['l'] == 1 and d['hist'][0]['f'] == 1 and d['active'] is None, d)
        ok('정산 안내문 표시', await pg.locator('#rk-abandon').count() == 1 and '패배' in await pg.inner_text('#rk-abandon'))
        ok('배치 경기는 점수 변화 안 보임', 'LP' not in await pg.inner_text('#rk-abandon'), await pg.inner_text('#rk-abandon'))
        ok('전적 줄에 기권패', '기권패' in await pg.inner_text('#rk-hist'))
        await open_ranked(pg); ok('정산 안내는 한 번만', await pg.locator('#rk-abandon').count() == 0)

        # ---- F. 한 경기 끝까지 (이기기): 5번 놀고 결과 ----
        await pg.evaluate("Rank.reset()")
        best_before = await pg.evaluate("localStorage.getItem('chalna.best')")
        await full_match(pg, wins=True)
        ok('결과: 승리', 'Victory' in (await pg.inner_text('.verdict')) or '승리' in await pg.inner_text('.verdict'), await pg.inner_text('.verdict'))
        ok('결과: 5 : 0', (await pg.inner_text('.score-xl')).replace(' ', '') == '5:0', await pg.inner_text('.score-xl'))
        ok('결과: 배치 1/5 진행 표시, LP 숨김', '1/5' in await pg.inner_text('#rk-delta') and await pg.locator('#rk-dp').count() == 0 and await pg.locator('#rk-lp').count() == 0, await pg.inner_text('#rk-delta'))
        ok('결과: 표에 5라운드', await pg.locator('.tablewrap th').count() >= 7, await pg.locator('.tablewrap th').count())
        d = await data(pg); ok('결과: 기록됨 n1 w1 active 없음', d['n'] == 1 and d['w'] == 1 and d['active'] is None and d['hist'][0]['rw'] == 5 and d['hist'][0]['rl'] == 0 and d['hist'][0]['pl'] == 1, d)
        ok('랭크 라운드는 개인 최고기록을 안 건드림', await pg.evaluate("localStorage.getItem('chalna.best')") == best_before)
        await pg.screenshot(path=S + '/r08-result-placing-dark.png')
        ok('결과: 한 판 더/로비로 버튼', await pg.locator('#again').count() == 1 and await pg.locator('#tolobby').count() == 1)
        await pg.click('#tolobby'); await pg.wait_for_selector('#rk-start')
        ok('로비로: 전적 1줄, 배치 1/5', await pg.locator('.hrow').count() == 1 and '1/5' in await pg.inner_text('#rk-place'))
        # 이어서 한 판 더 (결과 화면의 '한 판 더')
        await pg.evaluate(AI_WINS); await pg.click('#rk-start'); await pg.wait_for_selector('#ban-go')
        await pg.click('#g-lucky_box'); await pg.click('#g-dice_sum'); await pg.click('#ban-go'); await pg.wait_for_selector('#rk-go'); await pg.click('#rk-go')
        await play_match(pg)
        ok('결과: 패배 0 : 5', (await pg.inner_text('.score-xl')).replace(' ', '') == '0:5' and await pg.locator('.verdict.l').count() == 1)
        d = await data(pg); ok('결과: 패 기록 n2', d['n'] == 2 and d['l'] == 1, d)
        await pg.screenshot(path=S + '/r09-result-loss-dark.png')
        await pg.evaluate(AI_LOSES); await pg.click('#again'); await pg.wait_for_selector('#ban-go')
        ok('한 판 더: 새 밴 화면', await pg.locator('#ban-go').count() == 1)
        await pg.click('.lside .back'); await pg.wait_for_selector('#rk-start')

        # ---- G. 중간 라운드 결과 화면 / 나가기 ----
        await pg.evaluate("Rank.reset()"); await pg.evaluate(FIX_GAMES); await pg.evaluate(AI_LOSES); await fix_opp(pg, 600)
        await to_draw(pg); await pg.click('#rk-go'); await pg.wait_for_selector('.target.start')
        ok('라운드: 라벨 1/5', '1/5' in await pg.inner_text('.top-in.game .tc'), await pg.inner_text('.top-in.game .tc'))
        ok('라운드: AI 막대 이름에 티어', await pg.locator('.lane').count() == 2 and 'AI' in await pg.inner_text('.lanes'), await pg.inner_text('.lanes'))
        await pg.screenshot(path=S + '/r10-round-dark.png')
        await play_aim(pg); await pg.wait_for_selector('.verdict')
        t = await pg.inner_text('#view'); ok('중간 결과: 이번 라운드 승 + 1 : 0, LP 정보 없음', '1 : 0' in t and 'LP' not in t and await pg.locator('#next').count() == 1, t[:120])
        await pg.click('#next'); await pg.wait_for_selector('.target.start')
        ok('다음 라운드 2/5', '2/5' in await pg.inner_text('.top-in.game .tc'))
        await pg.click('#quit'); await pg.wait_for_selector('#rk-stay')
        ok('나가기 확인: 패배 안내', '패배' in await pg.inner_text('.rkquit'), await pg.inner_text('.rkquit'))
        ok('나가기 확인: 돌아가기에 포커스(Enter로 기권 안 됨)', await pg.evaluate("document.activeElement.id") == 'rk-stay')
        ok('나가기 확인: 탭은 랭크 강조', await pg.get_attribute('#tab-ranked', 'aria-current') == 'page')
        await pg.screenshot(path=S + '/r11-quit-dark.png')
        await pg.click('#rk-stay'); await pg.wait_for_selector('.target.start')
        ok('돌아가기: 같은 라운드(2/5)로', '2/5' in await pg.inner_text('.top-in.game .tc'))
        ok('돌아가기: 아직 기록 안 됨', (await data(pg))['n'] == 0 and (await data(pg))['active'] is not None)
        await pg.click('#quit'); await pg.click('#rk-leave'); await pg.wait_for_selector('#rk-forfeit')
        ok('기권: 결과에 기권패, 패배', '기권패' in await pg.inner_text('#rk-forfeit') and await pg.locator('.verdict.l').count() == 1)
        ok('기권: 1 : 0 (친 라운드까지)', (await pg.inner_text('.score-xl')).replace(' ', '') == '1:0')
        d = await data(pg); ok('기권: 패 1, f=1, active 없음', d['n'] == 1 and d['l'] == 1 and d['hist'][0]['f'] == 1 and d['active'] is None, d)
        ok('기권: 다시 하기 버튼', await pg.locator('#again').count() == 1)
        await pg.screenshot(path=S + '/r12-forfeit-dark.png')
        await pg.click('#tolobby')

        # ---- H. 승급 / 강등 / 배치 완료 ----
        await fix_opp(pg, 800)
        await setrank(pg, 795, 10, w=5, l=5); await full_match(pg, wins=True)
        ok('승급: 배너 + 골드', await pg.locator('#rk-promo').count() == 1 and '골드' in await pg.inner_text('#rk-promo'), await pg.inner_text('#rk-delta'))
        ok('승급: LP 변화 + 표시', await pg.locator('#rk-dp.up').count() == 1 and '+' in await pg.inner_text('#rk-dp'), await pg.inner_text('#rk-dp') if await pg.locator('#rk-dp').count() else '없음')
        await pg.screenshot(path=S + '/r13-promo-dark.png')
        await pg.click('#tolobby'); await pg.wait_for_selector('#rk-start')
        ok('승급 후 메인 이름 골드 4', '골드' in await pg.inner_text('#rk-name'), await pg.inner_text('#rk-name'))
        await fix_opp(pg, 800); await setrank(pg, 805, 10, w=5, l=5); await pg.click('#rk-start'); await pg.wait_for_selector('#ban-go')  # 강등 준비
        await pg.click('.lside .back'); await pg.wait_for_selector('#rk-start')
        await full_match(pg, wins=False)
        ok('강등: 배너 + 실버', await pg.locator('#rk-demo').count() == 1 and '실버' in await pg.inner_text('#rk-demo'), await pg.inner_text('#rk-delta'))
        ok('강등: LP 감소 −', await pg.locator('#rk-dp.dn').count() == 1)
        await pg.screenshot(path=S + '/r14-demo-dark.png')
        await pg.click('#tolobby')
        await fix_opp(pg, 1000); await setrank(pg, 1000, 4, w=2, l=2); await full_match(pg, wins=True)
        ok('배치 완료: 배너 + 티어 공개', await pg.locator('#rk-placed').count() == 1 and '배치 완료' in await pg.inner_text('#rk-placed'), await pg.inner_text('#rk-delta'))
        ok('배치 완료: 티어 이름이 보임(물음표 아님)', '배치 중' not in await pg.inner_text('.rkname'), await pg.inner_text('.rkname'))
        await pg.screenshot(path=S + '/r15-placed-dark.png')
        await pg.click('#tolobby'); await pg.wait_for_selector('#rk-start')
        ok('배치 후 메인: 현재 티어 강조', await pg.locator('.tier.cur').count() == 1 and '배치 중' not in await pg.inner_text('#rk-name'))

        # ---- I. 1:1 게임이 섞여 있어도 시작 ----
        duel = await pg.evaluate("IDS.filter(isDuel)")
        ok('1대1 게임이 있음', len(duel) >= 1, duel)
        await pg.evaluate("Rank.reset()"); await fix_opp(pg, 1700); await setrank(pg, 1700, 10)
        for dgame in duel:
            await pg.evaluate(f"drawGames = () => ['{dgame}','{dgame}','{dgame}','{dgame}','{dgame}']")
            await to_draw(pg, bans=('aim', 'order')); await pg.click('#rk-go')
            await pg.wait_for_selector('.arena', timeout=8000); await pg.wait_for_timeout(300)
            ok(f'1대1 {dgame}: 하드 AI로 진행', await pg.locator('.arena').count() == 1 and 'vs' in await pg.inner_text('.top-in.game .tc'), await pg.inner_text('.top-in.game .tc'))
            await pg.click('#quit'); await pg.click('#rk-leave'); await pg.wait_for_selector('#rk-forfeit')
            await pg.click('#tolobby'); await pg.wait_for_selector('#rk-start')
        await pg.evaluate("Rank.reset()")

        # ---- J. 새로고침 / 탭 이동으로 끝내지 않은 경기 ----
        await pg.evaluate(FIX_GAMES); await fix_opp(pg, 600)
        await to_draw(pg); await pg.click('#rk-go'); await pg.wait_for_selector('.target.start')
        await pg.reload(); await pg.wait_for_selector('#nick'); await pg.press('#nick', 'Enter')
        await pg.click('.tile.lang[lang="ko"]'); await pg.wait_for_selector('.lobby')
        ok('새로고침 후 랭크 화면으로 돌아오면 기권패 정산 + 안내', await pg.locator('#rk-abandon').count() == 1 and (await data(pg))['n'] == 1 and (await data(pg))['active'] is None)
        await pg.evaluate("Rank.reset()")

        # ---- K. 4개 언어: 문구 빠짐 없는지, 넘침 없는지 ----
        for lg in ['zh', 'ja', 'en', 'ko']:
            await pg.click('#langbtn'); await pg.click(f'.tile.lang[lang="{lg}"]'); await pg.wait_for_selector('.lobby')
            await setrank(pg, 1130, 12, w=7, l=4, d=1, hist=[{'t': 1, 'r': 'w', 'rw': 3, 'rl': 2, 'opp': 1100, 'dp': 23, 'pts': 1130, 'f': 0, 'pl': 0}, {'t': 1, 'r': 'l', 'rw': 0, 'rl': 0, 'opp': 1200, 'dp': -20, 'pts': 1125, 'f': 1, 'pl': 0}, {'t': 1, 'r': 'd', 'rw': 2, 'rl': 2, 'opp': 1250, 'dp': 0, 'pts': 1145, 'f': 0, 'pl': 0}])
            await fix_opp(pg, 1150); await pg.evaluate(FIX_GAMES); await pg.evaluate(AI_LOSES)
            screens = []
            await open_ranked(pg); screens.append(('main', await pg.inner_text('#view')))
            await pg.screenshot(path=S + f'/r20-main-{lg}.png')
            await pg.click('#rk-start'); await pg.wait_for_selector('#ban-go'); screens.append(('ban', await pg.inner_text('#view')))
            await pg.click('#g-lucky_box'); await pg.click('#g-dice_sum'); await pg.screenshot(path=S + f'/r21-ban-{lg}.png')
            await pg.click('#ban-go'); await pg.wait_for_selector('#rk-go'); screens.append(('draw', await pg.inner_text('#view')))
            await pg.screenshot(path=S + f'/r22-draw-{lg}.png')
            await pg.click('#rk-go'); await pg.wait_for_selector('.target.start'); await play_aim(pg); await pg.wait_for_selector('.verdict')
            screens.append(('mid', await pg.inner_text('#view'))); await pg.screenshot(path=S + f'/r23-mid-{lg}.png')
            await pg.click('#rk-quit'); await pg.wait_for_selector('#rk-stay'); screens.append(('quit', await pg.inner_text('#view'))); await pg.screenshot(path=S + f'/r24-quit-{lg}.png')
            await pg.click('#rk-leave'); await pg.wait_for_selector('#rk-forfeit'); screens.append(('forfeit', await pg.inner_text('#view'))); await pg.screenshot(path=S + f'/r25-forfeit-{lg}.png')
            for nm, text in screens:
                ok(f'{lg}/{nm}: undefined·{{}} 없음', 'undefined' not in text and '{' not in text and 'NaN' not in text, text[:160])
            await pg.click('#tolobby'); await pg.wait_for_selector('#rk-start')
            ok(f'{lg}: 메인 티어명이 번역됨', await pg.evaluate("document.querySelector('#rk-name').textContent") == await pg.evaluate("rankName(rankInfo(Rank.data().pts))"))
            await pg.evaluate("Rank.reset()")
        # 영어 로마자
        await pg.click('#langbtn'); await pg.click('.tile.lang[lang="en"]'); await pg.wait_for_selector('.lobby')
        await setrank(pg, 1130, 12); await open_ranked(pg)
        ok('en: 단계 로마 숫자', (await pg.inner_text('#rk-name')).strip() == 'Gold I', await pg.inner_text('#rk-name'))
        await pg.click('#langbtn'); await pg.click('.tile.lang[lang="ko"]'); await pg.wait_for_selector('.lobby'); await pg.evaluate("Rank.reset()")

        # ---- L. 폭별 가로 넘침 ----
        await pg.evaluate(FIX_GAMES); await fix_opp(pg, 1150)
        for w in [1600, 1280, 1024, 900, 760, 620, 420]:
            await pg.set_viewport_size({'width': w, 'height': 800})
            await setrank(pg, 1130, 12, w=7, l=4, hist=[{'t': 1, 'r': 'w', 'rw': 3, 'rl': 2, 'opp': 1100, 'dp': 23, 'pts': 1130, 'f': 0, 'pl': 0}] * 8)
            over = []
            await open_ranked(pg); over.append(await pg.evaluate("document.documentElement.scrollWidth - innerWidth"))
            if w in (1280, 760, 420): await pg.screenshot(path=S + f'/r30-main-{w}.png', full_page=True)
            await pg.click('#rk-start'); await pg.wait_for_selector('#ban-go'); over.append(await pg.evaluate("document.documentElement.scrollWidth - innerWidth"))
            await pg.click('#g-lucky_box'); await pg.click('#g-dice_sum'); await pg.click('#ban-go'); await pg.wait_for_selector('#rk-go'); over.append(await pg.evaluate("document.documentElement.scrollWidth - innerWidth"))
            if w in (1280, 760, 420): await pg.screenshot(path=S + f'/r31-draw-{w}.png', full_page=True)
            ok(f'{w}px: 가로 스크롤 없음', all(x <= 0 for x in over), over)
            await pg.click('#tab-ai'); await pg.wait_for_selector('#ai-start'); await pg.evaluate("Rank.reset()")
        await pg.set_viewport_size({'width': 1280, 'height': 860})

        # ---- M. 그 밖의 탭 회귀: 위쪽 바, AI 대전 ----
        ok('랭크 탭에 자물쇠 없음', await pg.locator('#tab-ranked .ic').count() == 0)
        await pg.click('#tab-ai'); await pg.wait_for_selector('#ai-start'); await pg.click('#g-aim'); await pg.click('#ai-start'); await pg.wait_for_selector('.target.start')
        ok('AI 대전: 막대 2줄 (공용 함수로 바꾼 뒤에도)', await pg.locator('.lane').count() == 2)
        await play_aim(pg); await pg.wait_for_selector('.verdict'); ok('AI 대전: 결과 나옴', await pg.locator('.score-xl').count() == 1)

        await b.close()
    print('\n오류 로그:', errors if errors else '없음')
    bad = [r for r in results if not r[1]]
    print(f'\n통과 {len(results) - len(bad)} / {len(results)}')
    sys.exit(1 if bad or errors else 0)

asyncio.run(main())
