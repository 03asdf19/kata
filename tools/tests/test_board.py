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

async def play_aim(pg):
    await pg.click('.target.start')
    for i in range(25): await pg.click('.target')

async def play_duel(pg, done_sel):
    for _ in range(80):
        if await pg.locator(done_sel).count(): return True
        b = pg.locator('.arena .btn:not([disabled])')
        if await b.count():
            try: await b.first.click(timeout=500)
            except Exception: pass
        await pg.wait_for_timeout(400)
    return False

async def to_practice(pg, gid=None):
    await pg.click('#tab-practice'); await pg.wait_for_selector('.lobby')
    if gid: await pg.click(f'#g-{gid}')

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark')
        await ctx.add_init_script("window.KATA_SERVER = {url: '', key: ''}")      # 이 시험은 서버가 꺼진 상태와 가짜 remote를 본다 (진짜 서버 연결은 test_server.py)
        await ctx.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())
        pg = await new_page(ctx, tag='A:')

        # ---- 1. 이름 ----
        names = await pg.evaluate("""() => IDS.map(id => [id, ...Object.keys(LANGS).map(l => GAMES[id].text[l].name)])""")
        ok('22 games', len(names) == 22, len(names))
        want = {'aim': '표적 25연타', 'reaction': '초록불 번개', 'water_glass': '한 방울만 더', 'penalty': '한 방 승부차기', 'order': '25칸 정복', 'stroop': '색깔만 봐'}
        ok('ko names applied', all(next(n for n in names if n[0] == k)[1] == v for k, v in want.items()))
        ok('every language has a name', all(all(isinstance(x, str) and x.strip() for x in n[1:]) for n in names))
        ok('names unique per language', all(len({n[i] for n in names}) == 22 for i in range(1, 5)), [i for i in range(1, 5) if len({n[i] for n in names}) != 22])
        old = ['에임 테스트', '반응속도', '숫자 기억', '순서 기억', '침팬지 테스트', '1부터 25', '물컵 채우기', '풍선 터뜨리기', '테이블 끝 밀기', '주사위 합계', '슬롯머신', '럭키 박스', '스트룹', '콤보 입력', '트래킹 에임', '타이머 맞추기']
        ko = [n[1] for n in names]
        ok('no old ko names left', not any(o in k for o in old for k in ko), [k for k in ko if any(o in k for o in old)])
        await to_practice(pg)
        listed = await pg.locator('.glist .nm').all_inner_texts()
        ok('practice list shows new names', '표적 25연타' in listed and '에임 테스트' not in listed, listed[:4])

        # 옛 이름으로도 검색된다
        await pg.click('#tab-friend'); await pg.wait_for_selector('#gsearch')
        found = {}
        for q, gid in [('에임', 'aim'), ('트래킹', 'tracking'), ('침팬지', 'chimp'), ('물컵', 'water_glass'), ('스트룹', 'stroop'), ('1부터 25', 'order'), ('슬롯', 'slot_machine'), ('타이머', 'timer_hidden')]:
            await pg.fill('#gsearch', q); found[q] = await pg.locator(f'#g-{gid}').count() == 1
        ok('old names still searchable', all(found.values()), found)
        await pg.fill('#gsearch', '에임'); ok('search 에임 finds both aim games', await pg.locator('#g-aim').count() == 1 and await pg.locator('#g-tracking').count() == 1)
        await pg.fill('#gsearch', '없는게임이름'); ok('no match hides all', await pg.locator('.glist .gr').count() == 0)
        await pg.fill('#gsearch', '')
        await to_practice(pg)

        # ---- 2. 순수 함수 ----
        v = await pg.evaluate("""() => {
          localStorage.clear(); state.best = {};
          const out = {};
          out.g = Board.global();
          out.r1 = [Board.add('aim', 600), Board.add('aim', 500), Board.add('aim', 700), Board.add('aim', 500)];   // 낮을수록 좋음: 1, 1, 3, 3(동점은 뒤)
          out.l1 = Board.list('aim').map(x => x.s);
          for (let i = 0; i < 12; i++) Board.add('aim', 400 + i * 10);
          out.l2 = Board.list('aim').map(x => x.s);
          out.cap = Board.add('aim', 9999);
          out.hi = [Board.add('chimp', 5), Board.add('chimp', 9), Board.add('chimp', 7)];   // 높을수록 좋음: 1, 1, 2
          out.hl = Board.list('chimp').map(x => x.s);
          out.duel = Board.add('penalty', 3);
          out.bad = [Board.add('aim', -1), Board.add('aim', NaN), Board.add('aim', 'x')];
          out.stored = JSON.parse(localStorage.getItem('chalna.runs')).aim.length;
          out.pct = [Board.pct(1, 1000), Board.pct(37, 120), Board.pct(120, 120), Board.pct(1, 1), Board.pct(5, 100)];
          return out;
        }""")
        ok('global off by default', v['g'] is False)
        ok('add returns ranks (low better, ties go after the equal one)', v['r1'] == [1, 1, 3, 2], v['r1'])
        ok('list sorted', v['l1'] == [500, 500, 600, 700], v['l1'])
        ok('list capped at 10, best first', len(v['l2']) == 10 and v['l2'] == sorted(v['l2']) and v['l2'][0] == 400, v['l2'])
        ok('11th place is not stored', v['cap'] is None)
        ok('high-better ranks', v['hi'] == [1, 1, 2] and v['hl'] == [9, 7, 5], (v['hi'], v['hl']))
        ok('duel game has no run board', v['duel'] is None)
        ok('bad scores rejected', v['bad'] == [None, None, None], v['bad'])
        ok('storage stays at 10', v['stored'] == 10, v['stored'])
        ok('percent calc', v['pct'] == [1, 31, 100, 100, 5], v['pct'])

        v = await pg.evaluate("""() => {
          localStorage.setItem('chalna.runs', JSON.stringify({aim: [{s: 800, d: 1}, {s: 'x', d: 2}, null, {s: 400, d: 3}, {s: 600, d: 'z'}, {s: 500, d: 4}], chimp: 'oops'}));
          localStorage.setItem('chalna.rec', JSON.stringify({penalty: {w: 3, l: -2, d: 'x'}, dice_sum: 5}));
          return {a: Board.list('aim').map(x => x.s), c: Board.list('chimp'), r: Board.rec('penalty'), r2: Board.rec('dice_sum'), r3: Board.rec('slot_machine')};
        }""")
        ok('corrupt runs are cleaned and sorted', v['a'] == [400, 500, 800] and v['c'] == [], v)
        ok('corrupt rec cleaned', v['r'] == {'w': 3, 'l': 0, 'd': 0} and v['r2'] == {'w': 0, 'l': 0, 'd': 0} and v['r3'] == {'w': 0, 'l': 0, 'd': 0}, (v['r'], v['r2'], v['r3']))
        v = await pg.evaluate("""() => { localStorage.clear(); Board.record('penalty', 1); Board.record('penalty', 1); Board.record('penalty', -1); Board.record('penalty', 0); Board.record('aim', 1); return [Board.rec('penalty'), Board.rec('aim'), JSON.parse(localStorage.getItem('chalna.rec'))] }""")
        ok('record counts W/L/D, ignores solo games', v[0] == {'w': 2, 'l': 1, 'd': 1} and v[1] == {'w': 0, 'l': 0, 'd': 0} and 'aim' not in v[2], v)

        # ---- 3. 연습 화면: 내 기록 ----
        await pg.evaluate("() => { localStorage.clear(); state.best = {} }")
        await pg.reload(); await pg.fill('#nick', '테스터'); await pg.press('#nick', 'Enter'); await pg.wait_for_selector('.tile.lang'); await pg.click('.tile.lang[lang="ko"]'); await pg.wait_for_selector('.lobby')
        await to_practice(pg, 'aim')
        ok('record block exists for solo game', await pg.locator('#lb').count() == 1 and await pg.locator('#lb-mine').count() == 1 and await pg.locator('#lb-all').count() == 1)
        ok('empty note', await pg.locator('#lb-empty').count() == 1, await pg.inner_text('#lb'))
        ok('mine tab pressed by default', await pg.get_attribute('#lb-mine', 'aria-pressed') == 'true' and await pg.get_attribute('#lb-all', 'aria-pressed') == 'false')
        ok('global tab marked unavailable', await pg.get_attribute('#lb-all', 'aria-disabled') == 'true')
        await pg.click('#lb-all', force=True)   # aria-disabled라 playwright는 '비활성'으로 보지만 실제 사용자는 눌러 볼 수 있다
        ok('locked note when no server is connected', await pg.locator('#lb-locked').count() == 1 and '공개 사이트' in await pg.inner_text('#lb-locked'), await pg.inner_text('#lb'))
        ok('tab switches to all', await pg.get_attribute('#lb-all', 'aria-pressed') == 'true')
        await pg.click('#lb-mine'); ok('back to mine', await pg.locator('#lb-empty').count() == 1)
        await pg.click('#g-chimp'); ok('other solo game also has its own block', await pg.locator('#lb-empty').count() == 1)
        await pg.click('#g-aim')

        # 한 판 하면 이 기기 기록 1위
        await pg.click('#p-start'); await play_aim(pg); await pg.wait_for_selector('#score')
        ok('result shows device rank 1', await pg.locator('#lb-rank').count() == 1 and '1위' in await pg.inner_text('#lb-rank'), await pg.inner_text('.panel'))
        await pg.click('.row.center .btn:last-child'); await pg.wait_for_selector('.lobby')
        await pg.click('#g-aim')
        ok('list has one row', await pg.locator('#lb-list li').count() == 1)
        txt = await pg.inner_text('#lb-list li')
        ok('row shows rank, score, date', re.search(r'1\s*\n?\s*[\d.]+ms', txt) is not None and re.search(r'\d+\. ?\d+\.', txt) is not None, txt)
        await pg.click('#p-start'); await play_aim(pg); await pg.wait_for_selector('#score')
        ok('second run ranks 1 or 2', await pg.locator('#lb-rank').count() == 1, await pg.inner_text('.panel'))
        await pg.click('.row.center .btn:last-child'); await pg.wait_for_selector('.lobby'); await pg.click('#g-aim')
        ok('two rows after two runs', await pg.locator('#lb-list li').count() == 2)

        # 7개 넣고 5개만 보이다가 펼치기
        await pg.evaluate("() => { for (let i = 0; i < 8; i++) Board.add('aim', 300 + i * 20) }")
        await pg.click('#g-chimp'); await pg.click('#g-aim')
        ok('5 rows shown by default when more exist', await pg.locator('#lb-list li').count() == 5)
        ok('more button visible', await pg.locator('#lb-more').count() == 1)
        await pg.click('#lb-more'); ok('expands to 10', await pg.locator('#lb-list li').count() == 10)
        ok('button toggles label', '접기' in await pg.inner_text('#lb-more'))
        await pg.click('#lb-more'); ok('collapses to 5', await pg.locator('#lb-list li').count() == 5)
        ok('first row highlighted as best', 'first' in await pg.get_attribute('#lb-list li:first-child', 'class'))
        await pg.screenshot(path=S + '/b01mine-dark.png')

        # ---- 4. 전체 순위 (가짜 서버) ----
        await pg.evaluate("""() => {
          window.__mode = 'ok';
          Board.remote = {ready: () => true, fetch: async id => {
            if (window.__mode === 'fail') throw new Error('x');
            if (window.__mode === 'empty') return {top: [], me: null};
            if (window.__mode === 'best') return {top: [{name: '나', score: 300, me: true}], me: {score: 300, rank: 1, total: 4000}};
            return {top: Array.from({length: 14}, (_, i) => ({name: i === 2 ? '<b>해커</b>' : '플레이어' + (i + 1), score: 280 + i * 12, me: i === 6})), me: {score: 352, rank: 37, total: 120}};
          }};
        }""")
        await pg.click('#g-chimp'); await pg.click('#g-aim')
        ok('global tab enabled when remote is ready', await pg.get_attribute('#lb-all', 'aria-disabled') == 'false')
        await pg.click('#lb-all'); await pg.wait_for_selector('#lb-global')
        ok('global top 10 only', await pg.locator('#lb-global li').count() == 10, await pg.locator('#lb-global li').count())
        ok('my record below the list', await pg.evaluate("() => document.querySelector('#lb-me').previousElementSibling.id") == 'lb-global')
        ok('percent shown', '상위 31%' in await pg.inner_text('#lb-pct'), await pg.inner_text('#lb-me'))
        ok('rank / total shown', '37위 / 120' in await pg.inner_text('#lb-me'), await pg.inner_text('#lb-me'))
        ok('my score shown', '352ms' in await pg.inner_text('#lb-me'))
        ok('own row highlighted', await pg.locator('#lb-global li.me').count() == 1 and '플레이어7' in await pg.inner_text('#lb-global li.me'))
        ok('names are text, not markup', await pg.locator('#lb-global b:text-is("해커")').count() == 0 and '<b>해커</b>' in await pg.inner_text('#lb-global'))
        ok('global tab folds the art so the whole list fits', not await pg.locator('.lside .well').is_visible())
        me = await pg.locator('#lb-me').bounding_box(); st = await pg.locator('#p-start').bounding_box()
        ok('my record row is visible above the start button at 860 high', me is not None and st is not None and me['y'] + me['height'] <= st['y'] + 1, (me, st))
        await pg.screenshot(path=S + '/b02global-dark.png')
        await pg.set_viewport_size({'width': 1280, 'height': 720}); await pg.wait_for_timeout(100)
        ok('at 720 high the panel scrolls instead of overlapping', await pg.evaluate("() => { const s = document.querySelector('.lside .slot'); return s.scrollHeight >= s.clientHeight }"))
        await pg.screenshot(path=S + '/b02global-720.png')
        await pg.set_viewport_size({'width': 1280, 'height': 860}); await pg.wait_for_timeout(100)
        await pg.evaluate("window.__mode = 'best'"); await pg.click('#lb-mine'); await pg.click('#lb-all'); await pg.wait_for_selector('#lb-pct')
        ok('rank 1 shows top 1%', '상위 1%' in await pg.inner_text('#lb-pct'), await pg.inner_text('#lb-me'))
        await pg.evaluate("window.__mode = 'empty'"); await pg.click('#lb-mine'); await pg.click('#lb-all'); await pg.wait_for_selector('#lb-empty')
        ok('empty global shows note', True)
        await pg.evaluate("window.__mode = 'fail'"); await pg.click('#lb-mine'); await pg.click('#lb-all'); await pg.wait_for_selector('#lb-fail')
        ok('failed fetch shows note, no crash', 'ms' not in await pg.inner_text('#lb-fail'))
        # 늦게 도착한 응답이 탭을 바꾼 뒤 화면을 덮지 않는다
        await pg.evaluate("""() => { window.__mode = 'ok'; const f = Board.remote.fetch; Board.remote.fetch = id => new Promise(r => setTimeout(() => r(f(id)), 600)) }""")
        await pg.click('#lb-mine'); await pg.click('#lb-all'); await pg.click('#lb-mine'); await pg.wait_for_timeout(900)
        ok('late response does not overwrite mine tab', await pg.locator('#lb-global').count() == 0 and await pg.locator('#lb-list').count() == 1)
        await pg.evaluate("Board.remote = null")

        # ---- 5. 대결형: 순위표 없이 전적만 ----
        await pg.click('#g-penalty')
        ok('duel game has no tabs', await pg.locator('#lb-mine').count() == 0 and await pg.locator('.lbseg').count() == 0)
        ok('duel shows empty record note', await pg.locator('#rec-none').count() == 1)
        await pg.evaluate("() => { Board.record('penalty', 1); Board.record('penalty', 1); Board.record('penalty', -1) }")
        await pg.click('#g-aim'); await pg.click('#g-penalty')
        ok('duel record line', '2승 1패 0무' in await pg.inner_text('#rec-line'), await pg.inner_text('#lb'))
        ok('duel win rate', '승률 67%' in await pg.inner_text('#rec-rate'), await pg.inner_text('#lb'))
        await pg.evaluate("() => { localStorage.removeItem('chalna.rec') }")
        await pg.click('#g-dice_sum')
        await pg.click('#p-start'); ok('duel practice finished', await play_duel(pg, '#score'))
        ok('practice duel adds one match to record', await pg.evaluate("() => { const r = Board.rec('dice_sum'); return r.w + r.l + r.d }") == 1)
        ok('result shows record', await pg.locator('#rec-now').count() == 1 and '대결 전적' in await pg.inner_text('#rec-now'), await pg.inner_text('.panel'))
        ok('duel does not create run board', await pg.evaluate("() => Board.list('dice_sum').length") == 0)
        # AI 대전에서도 쌓임
        await pg.evaluate("() => go('aiRound', {diff:'normal', choice:'dice_sum', games:['dice_sum'], seed:7, mine:[], theirs:[]})")
        ok('ai match duel finished', await play_duel(pg, '.verdict'))
        ok('ai match adds to record', await pg.evaluate("() => { const r = Board.rec('dice_sum'); return r.w + r.l + r.d }") == 2)
        # 랭크/방 쪽 점수는 건드리지 않음
        await pg.evaluate("() => go('practice')"); await pg.wait_for_selector('.lobby')

        # ---- 6. 예전 기록(최고 기록만 있던 기기) ----
        ctx2 = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='light')
        await ctx2.add_init_script("window.KATA_SERVER = {url: '', key: ''}")
        await ctx2.add_init_script("if (!localStorage.getItem('chalna.__seeded')) { localStorage.setItem('chalna.best', JSON.stringify({aim: 500, chimp: 8})); localStorage.setItem('chalna.__seeded', '1') }")
        await ctx2.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())
        pg2 = await new_page(ctx2, tag='B:')
        await to_practice(pg2, 'aim')
        ok('old best becomes the first record', await pg2.locator('#lb-list li').count() == 1 and '500ms' in await pg2.inner_text('#lb-list li'), await pg2.inner_text('#lb'))
        ok('old record has no date', '–' in await pg2.inner_text('#lb-list li'))
        await pg2.click('#p-start'); await play_aim(pg2); await pg2.wait_for_selector('#score')
        n = await pg2.evaluate("() => Board.list('aim').length")
        ok('new run joins the old record', n == 2, n)
        await pg2.click('.row.center .btn:last-child'); await pg2.wait_for_selector('.lobby'); await pg2.click('#g-aim')
        await pg2.screenshot(path=S + '/b03mine-light.png')

        # ---- 7. 기록 위치: 웜업·데일리도 쌓임 ----
        v = await pg2.evaluate("""() => { const before = Board.list('reaction').length; saveBest('reaction', 321); saveBest('reaction', 300); return [before, Board.list('reaction').map(x => x.s), state.best.reaction] }""")
        ok('saveBest feeds the board and keeps best', v == [0, [300, 321], 300], v)

        # ---- 8. 4개 언어 · 레이아웃 ----
        for lang in ['zh', 'ja', 'en', 'ko']:
            await pg2.evaluate(f"() => {{ state.lang = '{lang}'; store.set('lang', '{lang}'); go('practice') }}"); await pg2.wait_for_selector('.lobby')
            await pg2.click('#g-aim')
            txt = await pg2.inner_text('#lb')
            ok(f'{lang}: record block has no undefined/braces', 'undefined' not in txt and '{' not in txt and txt.strip() != '', txt[:80])
            await pg2.click('#g-penalty'); txt = await pg2.inner_text('#lb')
            ok(f'{lang}: duel record text ok', 'undefined' not in txt and '{' not in txt, txt[:80])
            await pg2.click('#g-aim'); await pg2.click('#lb-all', force=True)
            ok(f'{lang}: locked text ok', 'undefined' not in await pg2.inner_text('#lb-locked'))
            if lang == 'en': await pg2.screenshot(path=S + '/b04en-light.png')
        for w, hgt in [(1280, 720), (1024, 700), (620, 800), (420, 800)]:
            await pg2.set_viewport_size({'width': w, 'height': hgt}); await pg2.wait_for_timeout(100)
            await pg2.click('#g-aim')
            over = await pg2.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
            ok(f'no horizontal overflow at {w}', over <= 0, over)
            if w == 1280: await pg2.screenshot(path=S + '/b05-1280x720.png')
        await pg2.set_viewport_size({'width': 1280, 'height': 860})
        # 시작 버튼이 화면 안에 있다
        await pg2.click('#g-aim'); box = await pg2.locator('#p-start').bounding_box()
        ok('start button still visible at 860 high', box is not None and box['y'] + box['height'] <= 860, box)

        ok('no page errors', not errors, errors[:5])
        await b.close()
    bad = [r for r in results if not r[1]]
    print(f'\n{len(results) - len(bad)}/{len(results)} passed'); sys.exit(1 if bad else 0)

asyncio.run(main())
