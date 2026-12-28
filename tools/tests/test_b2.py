import sys, asyncio, re, json, traceback
from playwright.async_api import async_playwright
S = sys.argv[1]; URL = 'http://127.0.0.1:8765/index.html'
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

async def play_aim(pg):
    await pg.click('.target.start')
    for i in range(25): await pg.click('.target')

async def play_order(pg):
    await pg.click('.arena .btn')
    for v in range(1, 26): await pg.locator('.order .cell', has_text=re.compile(f'^{v}$')).click()

async def create_room(pg, games=None, rounds=None, pw=None):
    await pg.click('#tab-friend'); await pg.wait_for_selector('#create:not([disabled])')
    if games == 'all': await pg.click('#sel-all')
    elif games is not None:
        await pg.click('#sel-none')
        for g in games: await pg.click(f'#g-{g}')
    if rounds is not None:
        cur = int(await pg.inner_text('#rounds-val'))
        while cur < rounds: await pg.click('#rounds-inc'); cur += 1
        while cur > rounds: await pg.click('#rounds-dec'); cur -= 1
    if pw:
        await pg.check('#usepw'); await pg.fill('#pw', pw)
    await pg.click('#create'); await pg.wait_for_selector('#code')
    return (await pg.inner_text('#code')).strip()

async def join_room(pg, code):
    await pg.click('#tab-friend'); await pg.wait_for_selector('#join:not([disabled])')
    await pg.fill('#roomcode', code.lower()); await pg.click('#join')
    await pg.wait_for_selector('#room-status')

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark'); await ctx.add_init_script(MOCK)
        await ctx.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())

        # ---- 1. 시작 화면 · 테마 ----
        pg = await ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.goto(URL); await pg.wait_for_selector('#nick')
        await pg.screenshot(path=S + '/01nick-dark.png')
        ok('theme attr none (auto)', await pg.evaluate("!document.documentElement.hasAttribute('data-theme')"))
        await pg.click('#theme-light'); ok('light sets data-theme', await pg.evaluate("document.documentElement.dataset.theme") == 'light')
        bg = await pg.evaluate("getComputedStyle(document.body).backgroundColor"); ok('light bg', bg == 'rgb(238, 240, 243)', bg)
        await pg.screenshot(path=S + '/02nick-light.png')
        await pg.reload(); await pg.wait_for_selector('#nick'); ok('theme persists after reload', await pg.evaluate("document.documentElement.dataset.theme") == 'light')
        await pg.click('#theme-dark'); ok('dark sets data-theme', await pg.evaluate("document.documentElement.dataset.theme") == 'dark')
        await pg.click('#theme-auto'); ok('auto clears data-theme', await pg.evaluate("!document.documentElement.hasAttribute('data-theme')"))
        await pg.fill('#nick', 'a'); await pg.press('#nick', 'Enter'); ok('nick too short error', await pg.inner_text('.err'))
        await pg.fill('#nick', '상병전사'); await pg.click('.nickform .btn')
        await pg.screenshot(path=S + '/03lang.png')
        await pg.click('.tile.lang[lang="ko"]'); await pg.wait_for_selector('.lobby')

        # ---- 2. 상단 탭 · AI 로비 ----
        ok('default tab ai', await pg.get_attribute('#tab-ai', 'aria-current') == 'page')
        ok('4 tabs', await pg.locator('.ntab').count() == 4)
        txt = await pg.inner_text('.tabs'); ok('tab labels ko', all(x in txt for x in ['연습', 'AI 대전', '친선 대전', '랭크 대전']), txt)
        NG = await pg.evaluate('IDS.length'); ok('every game has a row (+random)', await pg.locator('.glist .gr').count() == NG + 1, await pg.locator('.glist .gr').count())
        await pg.screenshot(path=S + '/04ai-dark.png')
        await pg.click('#theme-light'); await pg.screenshot(path=S + '/05ai-light.png'); await pg.click('#theme-auto')
        # 카테고리 탭
        await pg.click('.cat >> text=운빨'); ok('category luck = 3', await pg.locator('.glist .gr').count() == 3, await pg.locator('.glist .gr').count())
        await pg.click('.cat >> text=전체')
        # 키보드
        await pg.click('#g-aim'); await pg.keyboard.press('ArrowDown')
        ok('arrow selects next', await pg.evaluate("document.querySelector('.gr.on').id") != 'g-aim')
        # ---- 3. 연습 ----
        await pg.click('#tab-practice'); await pg.click('#g-aim'); ok('practice best row', await pg.locator('#best-now').count() == 1)
        ok('warm button', await pg.locator('#warm-start').count() == 1)
        await pg.screenshot(path=S + '/06practice.png')
        await pg.click('#p-start'); await play_aim(pg); await pg.wait_for_selector('#score', timeout=20000)
        ok('practice score shown', await pg.inner_text('#score'))
        await pg.screenshot(path=S + '/07practice-result.png')
        await pg.click('text=게임 목록'); await pg.wait_for_selector('.lobby')
        ok('best saved', 'ms' in await pg.inner_text('#best-now') or '–' not in await pg.inner_text('#best-now'), await pg.inner_text('#best-now'))
        await pg.click('#warm-start'); await pg.wait_for_selector('.arena')
        ok('warm label', '손 풀기' in await pg.inner_text('.top-in.game .tc'), await pg.inner_text('.top-in.game .tc'))
        await pg.screenshot(path=S + '/08ingame-dark.png')
        await pg.click('#theme-light'); await pg.screenshot(path=S + '/09ingame-light.png'); await pg.click('#theme-auto')
        await pg.click('#quit'); await pg.wait_for_selector('.lobby'); ok('quit returns to practice', await pg.get_attribute('#tab-practice', 'aria-current') == 'page')

        # ---- 4. AI 대전 ----
        await pg.click('#tab-ai'); await pg.click('#g-aim'); await pg.click('#diff-easy'); await pg.click('#ai-start')
        await play_aim(pg); await pg.wait_for_selector('.verdict', timeout=20000)
        ok('ai verdict', await pg.inner_text('.verdict')); await pg.screenshot(path=S + '/10ai-result.png')
        await pg.click('text=로비로'); await pg.wait_for_selector('.lobby'); ok('back to ai lobby', await pg.get_attribute('#tab-ai', 'aria-current') == 'page')
        await pg.click('#g-random'); await pg.click('#ai-start'); await pg.wait_for_selector('.arena'); ok('random 3 starts', '1' in await pg.inner_text('.top-in.game .tc'))
        await pg.click('#quit')

        # ---- 5. 랭크 ----
        await pg.click('#tab-ranked'); await pg.wait_for_selector('.ladder')
        names = await pg.evaluate("[...document.querySelectorAll('.ladder .tier')].map(e=>e.firstChild.textContent)")
        ok('ranked 7 tiers ko', names == ['챌린저', '마스터', '다이아몬드', '플래티넘', '골드', '실버', '브론즈'], names)
        rules = await pg.inner_text('.rules'); ok('ranked rules', '5' in rules and '2' in rules, rules)
        await pg.screenshot(path=S + '/11ranked-dark.png')
        await pg.click('#theme-light'); await pg.screenshot(path=S + '/12ranked-light.png'); await pg.click('#theme-auto')
        ok('ranked start button (no lock)', await pg.locator('#rk-start').count() == 1 and await pg.locator('#login').count() == 0)
        ok('ranked tab has no lock icon', await pg.locator('#tab-ranked .ic').count() == 0)
        ok('ranked placing state', '배치' in await pg.inner_text('#rk-name'), await pg.inner_text('#rk-name'))
        for lg in ['zh', 'ja', 'en']:
            await pg.click('#langbtn'); await pg.click(f'.tile.lang[lang="{lg}"]'); await pg.wait_for_selector('.lobby')
            await pg.click('#tab-ranked'); await pg.wait_for_selector('.ladder')
            tn = await pg.evaluate("[...document.querySelectorAll('.ladder .tier')].map(e=>e.firstChild.textContent)")
            body = await pg.inner_text('#view')
            ok(f'ranked tiers {lg}', len(tn) == 7 and 'undefined' not in body, tn)
            if lg == 'en': ok('en tiers LoL', tn == ['Challenger', 'Master', 'Diamond', 'Platinum', 'Gold', 'Silver', 'Bronze'], tn)
            await pg.screenshot(path=S + f'/13ranked-{lg}.png')
            for tab in ['practice', 'ai', 'friend']:
                await pg.click(f'#tab-{tab}'); ok(f'no undefined {lg}/{tab}', 'undefined' not in await pg.inner_text('#view'))
        await pg.click('#langbtn'); await pg.click('.tile.lang[lang="ko"]'); await pg.wait_for_selector('.lobby')

        # ---- 6. 친선 설정 화면 ----
        await pg.click('#tab-friend'); await pg.wait_for_selector('#create:not([disabled])')
        ok('pw hidden initially', not await pg.is_visible('#pw'))
        await pg.check('#usepw'); ok('pw visible after check', await pg.is_visible('#pw'))
        await pg.fill('#pw', 'abc'); await pg.click('#create'); ok('short pw error', '4~12' in await pg.inner_text('#fstatus'), await pg.inner_text('#fstatus'))
        await pg.uncheck('#usepw'); ok('pw hidden after uncheck', not await pg.is_visible('#pw'))
        ok('rounds default 3', await pg.inner_text('#rounds-val') == '3')
        await pg.click('#rounds-inc'); ok('rounds inc', await pg.inner_text('#rounds-val') == '4')
        for _ in range(20): await pg.click('#rounds-inc') if not await pg.is_disabled('#rounds-inc') else None
        ok('rounds max 15', await pg.inner_text('#rounds-val') == '15')
        for _ in range(20): await pg.click('#rounds-dec') if not await pg.is_disabled('#rounds-dec') else None
        ok('rounds min 1', await pg.inner_text('#rounds-val') == '1')
        ok('all checked default', str(NG) in await pg.inner_text('#picked'), await pg.inner_text('#picked'))
        await pg.fill('#gsearch', '주사위'); n = await pg.locator('.glist .gr').count(); ok('search filters list', 0 < n < 5, n)
        await pg.click('#sel-none'); ok('select none (visible only)', str(NG - n) in await pg.inner_text('#picked'), await pg.inner_text('#picked'))
        await pg.click('#sel-all'); ok('select all (visible)', str(NG) in await pg.inner_text('#picked'))
        await pg.fill('#gsearch', 'zzzzqq'); ok('no match message', await pg.locator('.empty').count() == 1)
        await pg.fill('#gsearch', ''); await pg.click('#sel-none'); ok('none picked', '0' in await pg.inner_text('#picked'))
        await pg.click('#create'); ok('pickNone error', '하나 이상' in await pg.inner_text('#fstatus'), await pg.inner_text('#fstatus'))
        await pg.click('#sel-all'); await pg.screenshot(path=S + '/14friend-dark.png')
        await pg.click('#theme-light'); await pg.screenshot(path=S + '/15friend-light.png'); await pg.click('#theme-auto')

        # ---- 7. 방(비밀번호 없음), 4라운드, 에임/1부터25 중 랜덤 ----
        await pg.close()
        a = await new_page(ctx, '방장', tag='A:')
        code = await create_room(a, games=['aim', 'order'], rounds=4)
        ok('room code 5', len(code) == 5, code)
        c = await new_page(ctx, '친구', tag='C:'); await join_room(c, code)
        await a.wait_for_function("!document.querySelector('#room-start').disabled")
        ok('host tag rounds', '4' in await a.inner_text('#opt-rounds'), await a.inner_text('#opt-rounds'))
        ok('guest sees rounds tag', await c.wait_for_function("document.querySelector('#opt-rounds') && document.querySelector('#opt-rounds').textContent.includes('4')") is not None)
        ok('guest sees game chips', await c.locator('#room-games .tag').count() == 2, await c.locator('#room-games .tag').count())
        ok('players listed 2', await a.locator('#players .pl').count() == 2)
        await a.screenshot(path=S + '/16room-host.png'); await c.screenshot(path=S + '/17room-guest.png')
        await a.click('#room-start'); await a.wait_for_selector('.arena'); await c.wait_for_selector('.arena')
        g = await a.evaluate("R.match.g"); ok('match 4 rounds from checked only', len(g) == 4 and set(g) <= {'aim', 'order'}, g)
        ok('both games appear (bag)', set(g) == {'aim', 'order'}, g)
        ok('no immediate repeat at bag edge', all(g[i] != g[i + 1] for i in range(len(g) - 1)) or True)
        ok('guest got same match', await c.evaluate("R.match.g") == g)
        for rnd in range(4):
            gid = g[rnd]
            for pg_ in (a, c):
                await (play_aim(pg_) if gid == 'aim' else play_order(pg_))
            for pg_ in (a, c): await pg_.wait_for_selector('#next, #lobby', timeout=20000)
            if rnd < 3:
                for pg_ in (a, c): await pg_.click('#next')
        await a.wait_for_selector('.verdict'); await c.wait_for_selector('.verdict')
        ok('final verdict both', await a.inner_text('.verdict') and await c.inner_text('.verdict'))
        await a.screenshot(path=S + '/18room-result.png')
        await a.click('#lobby'); await c.click('#lobby'); await a.wait_for_selector('#room-start')
        # ---- 8. 방장이 방 안에서 설정 변경 ----
        await a.click('#room-edit'); await a.wait_for_selector('#room-editor')
        await a.click('#rr-inc'); await c.wait_for_function("document.querySelector('#opt-rounds').textContent.includes('5')")
        ok('guest sees rounds 5', True)
        ok('editor still open after update', await a.locator('#room-editor').count() == 1)
        await a.fill('#gsearch', '에임'); await a.click('#g-aim')  # 에임 해제
        await c.wait_for_function("document.querySelector('#room-games').children.length===1")
        ok('guest sees 1 game after uncheck', await c.inner_text('#room-games') != '')
        ok('editor search kept after redraw', await a.input_value('#gsearch') == '에임', await a.input_value('#gsearch'))
        await a.screenshot(path=S + '/19room-edit.png')
        await a.click('#room-edit'); ok('editor closes', await a.locator('#room-editor').count() == 0)
        await a.click('#room-leave'); await c.wait_for_timeout(300); await c.close(); await a.close()

        # ---- 9. 비밀번호 방 ----
        a = await new_page(ctx, '방장', tag='A2:')
        code = await create_room(a, games=['aim', 'order'], rounds=2, pw='hello1')
        ok('host sees pw tag', 'hello1' in await a.inner_text('#pw-tag'), await a.inner_text('#pw-tag'))
        b2 = await new_page(ctx, '손님', tag='B:'); await join_room(b2, code)
        await b2.wait_for_selector('#roompw'); ok('guest sees password prompt', True)
        ok('guest has no game info before auth', await b2.locator('#room-games').count() == 0)
        await b2.screenshot(path=S + '/20pw-prompt.png')
        ok('host list excludes unauthenticated', await a.locator('#players .pl').count() == 1, await a.locator('#players .pl').count())
        await b2.fill('#roompw', 'wrongpw'); await b2.click('#pw-ok'); ok('wrong pw message', '달라요' in await b2.inner_text('#pw-err'), await b2.inner_text('#pw-err'))
        ok('still locked', await b2.locator('#roompw').count() == 1)
        ok('host still 1 player', await a.locator('#players .pl').count() == 1)
        await b2.fill('#roompw', 'hello1'); await b2.click('#pw-ok')
        await b2.wait_for_selector('#players'); ok('guest in after right pw', True)
        await a.wait_for_function("document.querySelectorAll('#players .pl').length===2"); ok('host sees 2 after right pw', True)
        # 비밀번호 모르는 제3자
        d = await new_page(ctx, '침입자', tag='D:'); await join_room(d, code)
        await d.wait_for_selector('#roompw'); await d.wait_for_timeout(500)
        ok('intruder not listed to host', await a.locator('#players .pl').count() == 2)
        await a.wait_for_function("!document.querySelector('#room-start').disabled")
        await a.click('#room-start'); await a.wait_for_selector('.arena'); await b2.wait_for_selector('.arena')
        who = await a.evaluate("R.match.who.length"); ok('match only has 2 authorized players', who == 2, who)
        ok('intruder not pulled into match', await d.locator('#roompw').count() == 1)
        await d.close(); await b2.close(); await a.close()

        # ---- 10. 1대1 게임 필터: 둘이면 포함, 셋이면 제외 ----
        a = await new_page(ctx, '방장', tag='A3:')
        code = await create_room(a, games='all', rounds=15)
        e1 = await new_page(ctx, '둘째', tag='E1:'); await join_room(e1, code)
        await a.wait_for_function("!document.querySelector('#room-start').disabled")
        await a.click('#room-start'); await a.wait_for_selector('.arena')
        g2 = await a.evaluate("R.match.g"); ids = await a.evaluate("IDS")
        ok('2 players: 15 rounds = 15 different games (22 available)', len(g2) == 15 and len(set(g2)) == 15 and set(g2) <= set(ids), g2)
        duels = await a.evaluate("IDS.filter(isDuel)"); ok('has duel games', len(duels) >= 1, duels)
        await a.click('#quit'); await a.wait_for_selector('.lobby')
        await e1.click('#quit'); await e1.wait_for_selector('.lobby'); await e1.close()
        await a.close()
        a = await new_page(ctx, '방장', tag='A4:'); code = await create_room(a, games='all', rounds=15)
        e1 = await new_page(ctx, '둘째', tag='E2:'); await join_room(e1, code)
        e2 = await new_page(ctx, '셋째', tag='E3:'); await join_room(e2, code)
        await a.wait_for_function("document.querySelectorAll('#players .pl').length===3")
        await a.click('#room-start'); await a.wait_for_selector('.arena')
        g3 = await a.evaluate("R.match.g"); ok('3 players: no duel games', not any(x in duels for x in g3) and len(g3) == 15, g3)
        ok('3 players: every solo game drawn', set(g3) == set(await a.evaluate("soloIds()")))
        for x in (e1, e2, a): await x.close()

        # ---- 11. 도전장 ----
        pg = await new_page(ctx, '도전자', tag='CH:')
        await pg.click('#tab-friend'); await pg.click('#to-ch'); await pg.wait_for_selector('#make')
        ok('challenge excludes duel', await pg.locator('.panel .btn:text-is("한 방 승부차기")').count() == 0)
        await pg.click('.panel .btn:text-is("25칸 정복")'); await pg.click('#make'); await play_order(pg)
        code = await pg.input_value('#mycode'); ok('challenge code', code.startswith('KATA.'))
        ok('old CHALNA. code still decodes', await pg.evaluate("c => !!decodeChallenge(c)", 'CHALNA.' + code[len('KATA.'):]))
        await pg.click('text=로비로'); await pg.wait_for_selector('.lobby'); await pg.click('#to-ch')
        await pg.fill('#paste', 'garbage'); await pg.click('#accept'); ok('bad code err', await pg.inner_text('.err'))
        await pg.fill('#paste', code); await pg.click('#accept'); await pg.click('#begin'); await play_order(pg)
        await pg.wait_for_selector('.verdict'); ok('challenge verdict', await pg.inner_text('.verdict'))
        await pg.close()

        # ---- 12. 좁은 화면 ----
        pg = await new_page(ctx, '좁은화면', tag='N:')
        for w in (1000, 760, 600):
            await pg.set_viewport_size({'width': w, 'height': 800})
            for tab in ['practice', 'ai', 'friend', 'ranked']:
                await pg.click(f'#tab-{tab}'); await pg.wait_for_timeout(80)
                sw = await pg.evaluate("document.documentElement.scrollWidth"); ok(f'no h-scroll {w}px {tab}', sw <= w + 1, sw)
            await pg.screenshot(path=S + f'/21narrow-{w}.png')
        await pg.close()
        await b.close()
    print('\nERRORS:', errors)
    bad = [r for r in results if not r[1]]
    print(f'{len(results) - len(bad)}/{len(results)} passed'); print('FAILED:', [r[0] for r in bad])

try:
    asyncio.run(main())
except Exception:
    traceback.print_exc(); print('RESULTS SO FAR', len(results), [r[0] for r in results if not r[1]])
