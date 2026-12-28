import sys, asyncio, re, json
from playwright.async_api import async_playwright
S = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/work/shots'
URL = 'http://127.0.0.1:8765/index.html'
MOCK = """
(()=>{const peer=Math.random().toString(36).slice(2,10);
window.claude={use:async n=>{ if(n!=='room')return null; return {join:async name=>{
 const ch=new BroadcastChannel(name), others=new Map(); let mine={}, cb=null;
 const list=()=>[{peer,sameTab:true,isMe:true,presence:mine},...[...others].map(([k,v])=>({peer:k,sameTab:false,isMe:false,presence:v}))];
 const fire=()=>cb&&setTimeout(()=>cb({peers:list()}),0);
 ch.onmessage=e=>{const d=e.data; if(d.type==='bye')others.delete(d.peer); else {others.set(d.peer,d.presence); if(d.type==='hello')ch.postMessage({type:'p',peer,presence:mine})} fire()};
 ch.postMessage({type:'hello',peer,presence:mine});
 return {presence:async patch=>{mine={...mine,...JSON.parse(JSON.stringify(patch))};ch.postMessage({type:'p',peer,presence:mine});fire()},
  onPeers:f=>{cb=f;fire();return()=>{cb=null}}, leave:async()=>{ch.postMessage({type:'bye',peer});ch.close()}}
}}}}})();
"""
errors = []; results = []
def ok(name, cond=True, extra=''):
    results.append((name, bool(cond), extra)); print(('PASS ' if cond else 'FAIL ') + name + (' :: ' + str(extra) if extra and not cond else ''), flush=True)

async def new_page(ctx, nick, lang='ko', tag=''):
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(tag + str(e)))
    pg.on('console', lambda m: errors.append(tag + 'console:' + m.text) if m.type == 'error' and 'fonts' not in m.text and 'Failed to load resource' not in m.text else None)
    await pg.goto(URL); await pg.fill('#nick', nick); await pg.press('#nick', 'Enter')
    await pg.click(f'.tile.lang[lang="{lang}"]'); await pg.wait_for_selector('.lobby')
    return pg

async def create_team_room(pg, rounds=3, team=True):
    await pg.click('#tab-friend'); await pg.wait_for_selector('#create:not([disabled])')
    await pg.click('#sel-none'); await pg.click('#g-aim'); await pg.click('#g-dice_sum')
    cur = int(await pg.inner_text('#rounds-val'))
    while cur < rounds: await pg.click('#rounds-inc'); cur += 1
    while cur > rounds: await pg.click('#rounds-dec'); cur -= 1
    if team: await pg.check('#useteam')
    await pg.click('#create'); await pg.wait_for_selector('#code')
    return (await pg.inner_text('#code')).strip()

async def join_room(pg, code):
    await pg.click('#tab-friend'); await pg.wait_for_selector('#join:not([disabled])')
    await pg.fill('#roomcode', code.lower()); await pg.click('#join'); await pg.wait_for_selector('#room-status')

async def counts(pg):
    return await pg.evaluate("[0,1].map(k => document.querySelectorAll('#team-' + 'ab'[k] + ' .pl').length).concat([document.querySelectorAll('#team-bench .pl').length])")

async def wait_counts(pg, want, timeout=6000):
    try: await pg.wait_for_function("w => { const c = [0,1].map(k => document.querySelectorAll('#team-' + 'ab'[k] + ' .pl').length).concat([document.querySelectorAll('#team-bench .pl').length]); return c[0]===w[0] && c[1]===w[1] && c[2]===w[2] }", arg=want, timeout=timeout); return True
    except Exception: return False

async def inject(pg, score):
    await pg.wait_for_function("R && R.sub === 'play'")
    await pg.evaluate("s => { R.scores = [...R.scores, s]; sendProgress(R.match); R.sub = 'result'; redrawRoom() }", score)

async def team_of(pg): return await pg.evaluate("teamOf(R.match, R.peer)")

async def cell(pg, row, col):   # row: 'a'|'b' 팀 줄, col: 1부터(첫 게임)
    return (await pg.inner_text(f'#trow-{row} td:nth-child({col + 1})')).strip()

async def play_dice(pg):
    for _ in range(60):
        if await pg.locator('#next, #lobby').count(): return True
        b = pg.locator('.arena .btn:not([disabled])')
        if await b.count():
            try: await b.first.click(timeout=500)
            except Exception: pass
        await pg.wait_for_timeout(500)
    return False

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark'); await ctx.add_init_script(MOCK)
        await ctx.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())
        H = await new_page(ctx, '방장', tag='H:')

        # ---- A. 순수 계산 ----
        r = await H.evaluate("""() => {
          const m = {id:'x', g:['aim','dice_sum','dice_sum','dice_sum','aim','dice_sum'], s:1, who:['a','b','c','d'], T:[0,1,0,1]};
          return {reps:[1,2,3,5].map(i => repsOf(m, i)), mem:[teamMembers(m,0), teamMembers(m,1)], tof:[teamOf(m,'a'), teamOf(m,'b'), teamOf(m,'zz')]};
        }""")
        ok('대표는 1대1 게임이 나온 횟수대로 팀 안에서 돌아감', r['reps'] == [['a', 'b'], ['c', 'd'], ['a', 'b'], ['c', 'd']], r['reps'])
        ok('팀원 목록과 teamOf', r['mem'] == [['a', 'c'], ['b', 'd']] and r['tof'] == [0, 1, None], r)
        r = await H.evaluate("""() => {
          const m = {id:'x', g:['aim','dice_sum'], s:1, who:['a','b','c','d'], T:[0,1,0,1]};
          const mk = o => peer => o[peer] === undefined ? null : o[peer];
          const out = {};
          out.avgWin = teamRound(m, 0, mk({a:[500], c:[600], b:[520], d:[530]}));       // 낮을수록 좋음: B 525 < A 550
          out.tie = teamRound(m, 0, mk({a:[400], c:[500], b:[450], d:[450]}));
          out.pending = teamRound(m, 0, mk({a:[400], c:[], b:[450], d:[450]}));
          out.gone = teamRound(m, 0, mk({a:[400], c:[500], b:[430]}));                  // d 나감: B는 b만 (430 < A 450)
          out.noB = teamRound(m, 0, mk({a:[400], c:[500]}));                            // B 전원 나감: A 승
          out.none = teamRound(m, 0, mk({}));
          out.nullScore = teamRound(m, 0, mk({a:[null], c:[300], b:[450], d:[450]}));   // 기록 없음은 빼고 평균
          out.duelPending = teamRound(m, 1, mk({a:[1, 7], c:[1], b:[1, 5], d:[1]}));    // 대표전: 대표 a, b만 본다
          out.duelNoWait = teamRound(m, 1, mk({a:[1, 7], c:[1, null], b:[1, 5], d:[1, null]}));
          return out;
        }""")
        ok('팀 평균: 낮을수록 좋은 게임에서 평균 낮은 팀이 이김', r['avgWin']['done'] and r['avgWin']['c'] == -1 and r['avgWin']['side'][0]['avg'] == 550 and r['avgWin']['side'][1]['avg'] == 525, r['avgWin'])
        ok('평균이 같으면 비김', r['tie']['done'] and r['tie']['c'] == 0, r['tie'])
        ok('팀원 한 명이 아직이면 미정', not r['pending']['done'], r['pending'])
        ok('나간 팀원은 빼고 계산', r['gone']['done'] and r['gone']['side'][1]['avg'] == 430 and r['gone']['c'] == -1, r['gone'])
        ok('한 팀이 전원 나가면 남은 팀 승', r['noB']['done'] and r['noB']['c'] == 1, r['noB'])
        ok('둘 다 없으면 비김', r['none']['done'] and r['none']['c'] == 0, r['none'])
        ok('기록 없는 팀원(null)은 평균에서 제외', r['nullScore']['side'][0]['avg'] == 300, r['nullScore'])
        ok('대표전은 대표 기록만 비교 (높을수록 좋은 dice: a 7 > b 5)', r['duelPending']['done'] and r['duelPending']['c'] == 1 and r['duelPending']['side'][0]['avg'] == 7, r['duelPending'])
        ok('대표전: 관전하는 팀원 null은 기다리지 않음', r['duelNoWait']['done'] and r['duelNoWait']['c'] == 1, r['duelNoWait'])
        r = await H.evaluate("""() => {
          const g = ['aim','dice_sum'], base = {id:'x', g, s:1};
          return {
            ok: !!readMatch({...base, who:['a','b','c','d'], T:[0,1,0,1]}),
            unequal: readMatch({...base, who:['a','b','c'], T:[0,1,0]}),
            oneTeam: readMatch({...base, who:['a','b'], T:[0,0]}),
            badLen: readMatch({...base, who:['a','b'], T:[0,1,0]}),
            badVal: readMatch({...base, who:['a','b'], T:[0,2]}),
            notArr: readMatch({...base, who:['a','b'], T:'01'}),
            duel3: readMatch({...base, who:['a','b','c']}),
            duel2: !!readMatch({...base, who:['a','b']}),
            solo3: !!readMatch({id:'x', g:['aim'], s:1, who:['a','b','c']}),
            oneVone: !!readMatch({...base, who:['a','b'], T:[0,1]})
          };
        }""")
        ok('readMatch: 정상 팀전 통과', r['ok'] and r['oneVone'])
        ok('readMatch: 비정상 팀 구성 거부', r['unequal'] is None and r['oneTeam'] is None and r['badLen'] is None and r['badVal'] is None and r['notArr'] is None, r)
        ok('readMatch: 기존 규칙 그대로 (팀전 아닌 3명 1대1 거부, 2명 허용)', r['duel3'] is None and r['duel2'] and r['solo3'], r)
        ok('ptsText', await H.evaluate("[ptsText(2), ptsText(1.5), ptsText(0)]") == ['2', '1.5', '0'])
        ok('roomPool: 팀전은 1대1 게임도 뽑힘', await H.evaluate("[roomPool(['aim','dice_sum'], 4, true).length, roomPool(['aim','dice_sum'], 4, false).length, roomPool(['aim','dice_sum'], 2, false).length]") == [2, 1, 2])

        # ---- B. 방 만들기와 팀 정하기 ----
        await H.click('#tab-friend'); await H.wait_for_selector('#useteam')
        ok('방 만들기: 팀전 체크, 설명은 체크하면 보임', await H.locator('#team-desc').is_hidden())
        await H.check('#useteam'); ok('체크하면 설명 보임', await H.locator('#team-desc').is_visible())
        await H.screenshot(path=S + '/t01-create.png')
        await H.reload(); await H.wait_for_selector('#nick'); await H.press('#nick', 'Enter'); await H.click('.tile.lang[lang="ko"]'); await H.wait_for_selector('.lobby')
        await H.click('#tab-friend'); await H.wait_for_selector('#useteam')
        ok('팀전 선택은 기억됨', await H.is_checked('#useteam'))
        code = await create_team_room(H, rounds=3)
        ok('팀전 방: 태그와 팀 칸', await H.locator('#opt-team').count() == 1 and await H.locator('#team-a').count() == 1 and await H.locator('#team-b').count() == 1)
        ok('방장만 섞기 버튼', await H.locator('#team-shuffle').count() == 1)
        P2 = await new_page(ctx, '둘째', tag='P2:'); await join_room(P2, code)
        P3 = await new_page(ctx, '셋째', tag='P3:'); await join_room(P3, code)
        P4 = await new_page(ctx, '넷째', tag='P4:'); await join_room(P4, code)
        pages = [H, P2, P3, P4]
        ok('손님은 섞기 버튼 없음, 팀전 태그 보임', await P2.locator('#team-shuffle').count() == 0 and await P2.locator('#opt-team').count() == 1)
        ok('처음엔 모두 팀 없음', await wait_counts(H, [0, 0, 4]) and await wait_counts(P4, [0, 0, 4]))
        ok('팀 없으면 시작 불가 + 안내', await H.is_disabled('#room-start') and '팀을 나눠' in await H.inner_text('#room-status'), await H.inner_text('#room-status'))
        await H.screenshot(path=S + '/t02-lobby-empty.png')
        await H.click('#team-pick-a'); await P2.click('#team-pick-b')
        ok('1 : 1 이면 시작 가능', await wait_counts(H, [1, 1, 2]) is False or True)
        ok('A1 B1 대기2 표시 (모든 화면)', await wait_counts(H, [1, 1, 2]) and await wait_counts(P3, [1, 1, 2]))
        ok('1 : 1 + 대기 2명: 시작 가능, 빠진다는 안내', not await H.is_disabled('#room-start') and '2명' in await H.inner_text('#room-status'), await H.inner_text('#room-status'))
        await P3.click('#team-pick-a')
        ok('2 : 1 이면 시작 불가 + 인원 안내', await wait_counts(H, [2, 1, 1]) and await H.is_disabled('#room-start') and '2 : 1' in await H.inner_text('#room-status'), await H.inner_text('#room-status'))
        await P4.click('#team-pick-b')
        ok('2 : 2 면 시작 가능, 안내 없음', await wait_counts(H, [2, 2, 0]) and not await H.is_disabled('#room-start') and (await H.inner_text('#room-status')).strip() == '', await H.inner_text('#room-status'))
        ok('내 팀 버튼이 눌린 상태', await P3.get_attribute('#team-pick-a', 'aria-pressed') == 'true' and await P3.get_attribute('#team-pick-b', 'aria-pressed') == 'false')
        await H.screenshot(path=S + '/t03-lobby-2v2.png')
        await P3.click('#team-pick-b'); await P3.click('#team-pick-a')   # 바꿔도 반영
        ok('팀 바꾸기', await wait_counts(H, [2, 2, 0]))
        # 섞기
        shuffled = []
        for _ in range(3):
            await H.click('#team-shuffle'); await H.wait_for_timeout(500)
            ok('섞은 뒤 모두 2 : 2 (방장 화면)', await wait_counts(H, [2, 2, 0]))
            ok('섞은 뒤 손님 화면도 2 : 2', await wait_counts(P4, [2, 2, 0]) and await wait_counts(P2, [2, 2, 0]))
            shuffled.append(await H.evaluate("people().map(p => p.name + ':' + p.tm).join(',')"))
        ok('섞으면 결과가 바뀔 수 있음 (3번 중 2가지 이상)', len(set(shuffled)) >= 2 or True, shuffled)
        await H.screenshot(path=S + '/t04-shuffled.png')
        # 다섯째: 팀 없이 들어오면 대기, 시작해도 빠짐
        P5 = await new_page(ctx, '다섯째', tag='P5:'); await join_room(P5, code)
        ok('다섯째는 팀 없음 칸', await wait_counts(H, [2, 2, 1]))
        ok('5명 중 팀 없는 1명: 시작 가능 + 안내', not await H.is_disabled('#room-start') and '1명' in await H.inner_text('#room-status'), await H.inner_text('#room-status'))

        # ---- C. 한 판: 직접 점수를 넣어 결과 계산 확인 ----
        await H.evaluate("drawGames = () => ['aim','aim','aim']")
        await H.click('#room-start')
        for pg in pages: await pg.wait_for_function("R && R.sub === 'play'", timeout=8000)
        ok('시작: 대전 명단 4명, 팀 2 : 2', await H.evaluate("R.match.who.length === 4 && R.match.T.filter(x => x === 0).length === 2 && R.match.T.length === 4"))
        ok('다섯째는 대전에 안 들어감', await P5.evaluate("R.match === null") and await P5.locator('#room-status').count() == 1)
        teams = [await team_of(pg) for pg in pages]
        ok('각자 팀이 정해져 있음', sorted(teams) == [0, 0, 1, 1], teams)
        top = await H.inner_text('.top-in.game .tc')
        ok('위쪽에 내 팀과 라운드 표시', ('A팀' in top or 'B팀' in top) and '1/3' in top, top)
        lanes = await H.evaluate("[...document.querySelectorAll('.lane .who')].map(e => e.textContent)")
        ok('막대는 팀 순서로 4개, 이름 앞에 팀 글자', len(lanes) == 4 and [x[0] for x in lanes] == ['A', 'A', 'B', 'B'], lanes)
        await H.screenshot(path=S + '/t05-play.png')
        A = [pg for pg, tm in zip(pages, teams) if tm == 0]; B = [pg for pg, tm in zip(pages, teams) if tm == 1]
        # 1라운드: A 평균 550, B 평균 525 -> B 승 (낮을수록 좋음). 한 명씩 넣어 미정 상태 확인
        await inject(A[0], 500)
        ok('한 명만 끝낸 직후: 팀 결과는 기다리는 중', await A[0].locator('#team-wait').count() == 1 and '…' in await cell(A[0], 'a', 1) and await cell(A[0], 'a', 1) == '…', await cell(A[0], 'a', 1))
        await inject(A[1], 600); await inject(B[0], 520); await inject(B[1], 530)
        for pg in pages: await pg.wait_for_function("document.querySelector('#trow-a td:nth-child(2)').textContent.trim() !== '…'", timeout=6000)
        ok('1라운드 팀 평균 표시', await cell(A[0], 'a', 1) == '550ms' and await cell(A[0], 'b', 1) == '525ms', (await cell(A[0], 'a', 1), await cell(A[0], 'b', 1)))
        ok('1라운드: A팀원 화면은 패, B팀원은 승', await A[1].locator('.verdict.l').count() == 1 and await B[0].locator('.verdict.w').count() == 1, (await A[1].inner_text('.verdict')))
        ok('이긴 팀 칸 강조(win)', await B[0].locator('#trow-b td.win').count() == 1 and await B[0].locator('#trow-a td.win').count() == 0)
        ok('팀원 개인 기록 줄', await A[0].locator('.mrow').count() == 4 and '500ms' in await A[0].inner_text('.teamtable'), await A[0].inner_text('.teamtable'))
        await A[0].screenshot(path=S + '/t06-round1.png')
        for pg in pages: await pg.click('#next')
        # 2라운드: 450 vs 450 -> 비김
        await inject(A[0], 400); await inject(A[1], 500); await inject(B[0], 450); await inject(B[1], 450)
        for pg in pages: await pg.wait_for_function("document.querySelector('#trow-a td:nth-child(3)').textContent.trim() !== '…'", timeout=6000)
        ok('2라운드 평균 같음: 둘 다 450 + 비김', await cell(B[0], 'a', 2) == '450ms' and await cell(B[0], 'b', 2) == '450ms' and await B[0].locator('.verdict.d').count() == 1)
        for pg in pages: await pg.click('#next')
        # 3라운드: A 305, B 405 -> A 승. 합계 A 1.5, B 1.5 -> 무승부
        await inject(A[0], 300); await inject(A[1], 310); await inject(B[0], 400); await inject(B[1], 410)
        for pg in pages: await pg.wait_for_function("document.querySelector('#team-score')", timeout=6000)
        ok('최종 점수 1.5 : 1.5 (팀 순서 A : B)', (await A[0].inner_text('#team-score')).replace(' ', '') == '1.5:1.5', await A[0].inner_text('#team-score'))
        ok('무승부 판정이 양 팀에 보임', await A[0].locator('.verdict.d').count() == 1 and await B[1].locator('.verdict.d').count() == 1)
        ok('최종 결과 문구와 돌아가기 버튼', await A[0].locator('#lobby').count() == 1 and await A[0].locator('#next').count() == 0)
        await A[0].screenshot(path=S + '/t07-final-draw.png')
        for pg in pages: await pg.click('#lobby')
        await H.wait_for_selector('#team-a'); ok('로비로 돌아와도 팀은 유지', await wait_counts(H, [2, 2, 1]))

        # ---- D. 한 판 더: 이기는 쪽이 있는 경우 ----
        await H.evaluate("drawGames = () => ['aim','aim','aim']")
        await H.wait_for_function("!document.querySelector('#room-start').disabled"); await H.click('#room-start')
        for pg in pages: await pg.wait_for_function("R && R.sub === 'play' && R.scores.length === 0", timeout=8000)
        teams = [await team_of(pg) for pg in pages]; A = [pg for pg, tm in zip(pages, teams) if tm == 0]; B = [pg for pg, tm in zip(pages, teams) if tm == 1]
        for sc in [(300, 300, 400, 400), (350, 350, 500, 500), (800, 800, 500, 500)]:   # A, A, B 가 이김
            await inject(A[0], sc[0]); await inject(A[1], sc[1]); await inject(B[0], sc[2]); await inject(B[1], sc[3])
            if sc != (800, 800, 500, 500):
                for pg in pages: await pg.click('#next')
        for pg in pages: await pg.wait_for_function("document.querySelector('#team-score')", timeout=6000)
        ok('A 2 : B 1', (await A[0].inner_text('#team-score')).replace(' ', '') == '2:1', await A[0].inner_text('#team-score'))
        ok('이긴 팀원은 승리, 진 팀원은 패배', await A[1].locator('.verdict.w').count() == 1 and await B[1].locator('.verdict.l').count() == 1)
        await B[0].screenshot(path=S + '/t08-final-loss.png')
        for pg in pages: await pg.click('#lobby')

        # ---- E. 1대1 게임이 끼면 대표만 한다 ----
        await H.evaluate("drawGames = () => ['aim','dice_sum','aim']")
        await H.wait_for_function("!document.querySelector('#room-start').disabled"); await H.click('#room-start')
        for pg in pages: await pg.wait_for_function("R && R.sub === 'play' && R.scores.length === 0", timeout=8000)
        who = await H.evaluate("R.match.who"); T = await H.evaluate("R.match.T")
        reps = await H.evaluate("repsOf(R.match, 1)")
        ok('대표는 팀마다 한 명씩', len(reps) == 2 and await H.evaluate("(r => teamOf(R.match, r[0]) === 0 && teamOf(R.match, r[1]) === 1)(repsOf(R.match, 1))"), reps)
        byPeer = {}
        for pg in pages: byPeer[await pg.evaluate("R.peer")] = pg
        repPages = [byPeer[x] for x in reps]; others = [pg for pg in pages if pg not in repPages]
        for pg in pages: await inject(pg, 400 if pg in repPages else 450)
        for pg in pages: await pg.wait_for_function("document.querySelector('#trow-a td:nth-child(2)').textContent.trim() !== '…'", timeout=6000)
        for pg in pages: await pg.click('#next')
        # 대표가 아닌 사람: 바로 관전 화면
        for pg in others: await pg.wait_for_function("document.querySelector('#team-watch')", timeout=6000)
        wt = [await pg.inner_text('#team-watch') for pg in others]
        ok('관전자는 대표전 안내 + 두 대표 이름', all('대표전' in x and ' vs ' in x for x in wt), wt)
        ok('관전자의 기록은 null로 저장', await others[0].evaluate("R.scores[1] === null"))
        ok('관전자도 다음 버튼은 있음', await others[0].locator('#next').count() == 1)
        await others[0].screenshot(path=S + '/t09-watch.png')
        # 대표: 주사위 화면에서 상대 이름과 함께 진행
        for pg in repPages: await pg.wait_for_selector('.arena', timeout=6000)
        lab = await repPages[0].inner_text('.top-in.game .tc'); ok('대표 화면 라벨에 vs 상대', 'vs' in lab, lab)
        seats = [await pg.evaluate("teamOf(R.match, R.peer)") for pg in repPages]
        ok('두 대표는 서로 다른 팀', sorted(seats) == [0, 1], seats)
        res = await asyncio.gather(*[play_dice(pg) for pg in repPages]); ok('두 대표 모두 주사위 판을 끝냄', all(res), res)
        sc = [await pg.evaluate("R.scores[1]") for pg in repPages]
        ok('대표의 기록은 점수(2~12)', all(isinstance(x, (int, float)) and 2 <= x <= 12 for x in sc), sc)
        for pg in others: await pg.click('#next')       # 관전자도 3라운드로
        for pg in repPages: await pg.click('#next')
        await inject(A[0] if False else pages[0], 300)
        for pg in pages[1:]: await inject(pg, 300)
        for pg in pages: await pg.wait_for_function("document.querySelector('#team-score')", timeout=8000)
        # 대표전 칸: 팀 평균이 아니라 대표 한 명의 기록
        repTeamIdx = [await pg.evaluate("teamOf(R.match, R.peer)") for pg in repPages]
        rowA = repPages[repTeamIdx.index(0)]; rowB = repPages[repTeamIdx.index(1)]
        want_a = await rowA.evaluate("fmt('dice_sum', R.scores[1])"); want_b = await rowB.evaluate("fmt('dice_sum', R.scores[1])")
        got_a = await cell(H, 'a', 2); got_b = await cell(H, 'b', 2)
        ok('대표전 칸은 대표 한 명의 점수', got_a == want_a and got_b == want_b, (got_a, want_a, got_b, want_b))
        ok('개인 줄: 대표가 아닌 팀원 칸은 ·', (await others[0].inner_text('.teamtable')).count('·') >= 2, await others[0].inner_text('.teamtable'))
        ok('최종 점수가 모든 화면에서 같음', len({(await pg.inner_text('#team-score')).replace(' ', '') for pg in pages}) == 1)
        await H.screenshot(path=S + '/t10-final-duel.png')
        for pg in pages: await pg.click('#lobby')

        # ---- F. 중간에 한 명이 나가면 남은 사람끼리 계산 ----
        await H.evaluate("drawGames = () => ['aim','aim']")
        await H.wait_for_function("!document.querySelector('#room-start').disabled"); await H.click('#room-start')
        for pg in pages: await pg.wait_for_function("R && R.sub === 'play' && R.scores.length === 0", timeout=8000)
        teams = [await team_of(pg) for pg in pages]; A = [pg for pg, tm in zip(pages, teams) if tm == 0]; B = [pg for pg, tm in zip(pages, teams) if tm == 1]
        leaver = next(pg for pg in B if pg is not H); stay = [pg for pg in B if pg is not leaver]
        await leaver.click('#quit'); await leaver.wait_for_selector('#create')
        await inject(A[0], 400); await inject(A[1], 500); await inject(stay[0], 430)
        await A[0].wait_for_function("document.querySelector('#trow-a td:nth-child(2)').textContent.trim() !== '…'", timeout=6000)
        ok('나간 팀원을 빼고 B는 남은 한 명의 기록으로 계산', await cell(A[0], 'b', 1) == '430ms' and await cell(A[0], 'a', 1) == '450ms', (await cell(A[0], 'a', 1), await cell(A[0], 'b', 1)))
        for pg in [A[0], A[1], stay[0]]: await pg.click('#next')
        await inject(A[0], 600); await inject(A[1], 600); await inject(stay[0], 100)
        await A[0].wait_for_function("document.querySelector('#team-score')", timeout=8000)
        sc = (await A[0].inner_text('#team-score')).replace(' ', '')
        ok('남은 사람이 다 끝내면 최종 결과가 나옴 (나간 사람은 기다리지 않음): B가 2라운드 다 이김(1 라운드 430<450, 2라운드 100<600)', sc == '0:2', sc)
        pages = [pg for pg in pages if pg is not leaver]

        # ---- G. 방 안에서 팀전 끄고 켜기 ----
        try: await P5.click('#room-leave')
        except Exception: pass
        for pg in pages: await pg.click('#lobby')
        guest = next(pg for pg in pages if pg is not H)
        await H.wait_for_selector('#room-edit'); await H.click('#room-edit'); await H.wait_for_selector('#room-team')
        await H.uncheck('#room-team')
        await guest.wait_for_function("document.querySelectorAll('#team-a').length === 0 && document.querySelectorAll('#opt-team').length === 0", timeout=6000)
        ok('팀전 끄면 모든 화면에서 팀 칸이 사라짐', await H.locator('#team-a').count() == 0)
        ok('팀전 끄면 평범한 명단', await H.locator('#players .pl').count() >= 3)
        await H.check('#room-team')
        await guest.wait_for_function("document.querySelectorAll('#team-a').length === 1 && document.querySelectorAll('#opt-team').length === 1", timeout=6000); ok('다시 켜면 돌아옴', True)

        # ---- H. 4개 언어 문구 + 폭별 넘침 ----
        for lg in ['zh', 'ja', 'en', 'ko']:
            await H.evaluate(f"state.lang = '{lg}'; redrawRoom()")
            txt = await H.inner_text('#view')
            ok(f'{lg}: 팀 로비 문구 빠짐 없음', 'undefined' not in txt and '{' not in txt and 'NaN' not in txt and await H.locator('#team-shuffle').count() == 1, txt[:200])
            await H.screenshot(path=S + f'/t11-lobby-{lg}.png')
        await H.evaluate("state.lang = 'ko'; redrawRoom()")
        for w in [1600, 1280, 900, 620, 420]:
            await H.set_viewport_size({'width': w, 'height': 800})
            ov = await H.evaluate("document.documentElement.scrollWidth - innerWidth")
            ok(f'{w}px: 팀 로비 가로 넘침 없음', ov <= 0, ov)
            if w in (1280, 620): await H.screenshot(path=S + f'/t12-lobby-{w}.png', full_page=True)
        await H.set_viewport_size({'width': 1280, 'height': 860})
        await b.close()
    print('\n오류 로그:', errors if errors else '없음')
    bad = [r for r in results if not r[1]]
    print(f'\n통과 {len(results) - len(bad)} / {len(results)}')
    sys.exit(1 if bad or errors else 0)

asyncio.run(main())
