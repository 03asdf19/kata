"""전체 순위(서버 연결) 점검.
· 서버 쪽은 진짜 Postgres 에 supabase/schema.sql 을 올려서 쓴다 (test_sql.py 의 도구를 빌려 온다).
· 브라우저가 부르는 Supabase 주소와 라이브러리(jsDelivr)는 playwright 가 가로채서, 이 파일 안의 가짜 서버/가짜 라이브러리가 대신 답한다.
  가짜 서버는 받은 요청을 진짜 DB 함수(submit_scores / board / delete_my_data)로 그대로 넘긴다.
· 진짜 supabase-js 는 이 환경에서 받을 수 없어서 못 돌려 봤다. 가짜 라이브러리는 우리가 쓰는 호출(createClient, auth.getSession/signInAnonymously/signOut, rpc)만 흉내 낸다."""
import sys, asyncio, json, os, re, time, traceback, uuid, base64
from playwright.async_api import async_playwright
import test_sql as T

S = sys.argv[1]
T.DIR, T.PORT = "/tmp/kata-pgsrv", "54331"
DB = "kata_srv"
URL = "http://127.0.0.1:8765/index.html"
SB = "https://vvefrfwkmnpvhmqbfykh.supabase.co"
KEY = "sb_publishable_wYS3L7QbUEcR-jveyEsqIQ__ZSJScYZ"
errors = []; results = []
def ok(name, cond=True, extra=''):
    results.append((name, bool(cond), extra)); print(('PASS ' if cond else 'FAIL ') + name + (' :: ' + str(extra)[:400] if extra and not cond else ''), flush=True)

CORS = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}
lit = lambda x: "'" + str(x).replace("'", "''") + "'"
def dbq(sql): return T.psql(DB, sql)[1]

# 가짜 supabase-js: 우리가 쓰는 부분만. 모든 통신은 fetch 로 SB 주소에 간다 (위에서 가로챈다)
FAKELIB = r"""
window.__libLoads = (window.__libLoads || 0) + 1;
window.supabase = { createClient(url, key, opts){
  const SK = opts && opts.auth && opts.auth.storageKey, read = () => { try{ return JSON.parse(localStorage.getItem(SK)) }catch(e){ return null } };
  window.__clientOpts = opts; window.__clientArgs = [url, key];
  const api = async (path, body, token) => {
    const r = await fetch(url + path, {method:"POST", headers:{apikey:key, "Content-Type":"application/json", Authorization:"Bearer " + (token || key)}, body: JSON.stringify(body || {})});
    let j = null; try{ j = await r.json() }catch(e){} return {status:r.status, json:j};
  };
  return {
    auth: {
      async getSession(){ return {data:{session: read()}, error:null} },
      async signInAnonymously(){
        const r = await api("/auth/v1/signup", {});
        if (r.status !== 200) return {data:{session:null, user:null}, error:{message:(r.json && r.json.msg) || "auth failed", status:r.status}};
        localStorage.setItem(SK, JSON.stringify(r.json)); return {data:{session:r.json, user:r.json.user}, error:null};
      },
      async signOut(o){ localStorage.removeItem(SK); return {error:null} }
    },
    async rpc(fn, args){
      const s = read(), r = await api("/rest/v1/rpc/" + fn, args, s && s.access_token);
      if (r.status >= 200 && r.status < 300) return {data:r.json, error:null, status:r.status};
      return {data:null, error:{message:(r.json && r.json.message) || "error", code:r.json && r.json.code}, status:r.status};
    }
  };
} };
"""

class Fake:
    def __init__(self): self.reset()
    def reset(self): self.calls = []; self.signups = 0; self.fail = set(); self.lib_loads = 0; self.lib_abort = False; self.requests = []
    def n(self, fn): return sum(1 for c in self.calls if c[0] == fn)
FAKE = Fake()

async def jr(route, status, obj):
    await route.fulfill(status=status, headers={**CORS, "content-type": "application/json"}, body="" if obj is None else json.dumps(obj))

async def sb_handler(route):
    req = route.request; path = req.url[len(SB):]
    if req.method == "OPTIONS": return await route.fulfill(status=204, headers=CORS)
    body = json.loads(req.post_data) if req.post_data else {}
    if path.startswith("/auth/v1/signup"):
        FAKE.signups += 1
        if "signup" in FAKE.fail: return await jr(route, 500, {"msg": "boom"})
        uid = str(uuid.uuid4()); T.psql(DB, f"insert into auth.users values ('{uid}')")
        return await jr(route, 200, {"access_token": "tok-" + uid, "refresh_token": "r-" + uid, "expires_in": 3600, "token_type": "bearer", "user": {"id": uid, "is_anonymous": True}})
    m = re.match(r"/rest/v1/rpc/(\w+)", path)
    if not m: return await jr(route, 404, {"message": "not found"})
    fn = m.group(1); FAKE.calls.append((fn, body))
    if fn in FAKE.fail: return await jr(route, 500, {"message": "server down"})
    tok = (req.headers.get("authorization") or "").replace("Bearer ", ""); uid = tok[4:] if tok.startswith("tok-") else None
    if not uid or not dbq(f"select 1 from auth.users where id = '{uid}'"): return await jr(route, 401, {"message": "JWT invalid", "code": "PGRST301"})
    if fn == "submit_scores": sql = f"select public.submit_scores({lit(body.get('p_name'))}, {lit(json.dumps(body.get('p_items')))}::jsonb)"
    elif fn == "board": sql = f"select public.board({lit(body.get('p_game'))})"
    elif fn == "delete_my_data": sql = "select public.delete_my_data()"
    else: return await jr(route, 404, {"message": "no such function"})
    okk, out, err = T.psql(DB, sql, role="authenticated", sub=uid)
    if okk and fn == 'delete_my_data': return await jr(route, 204, None)      # 값이 없는 함수는 PostgREST 도 204
    if okk: return await jr(route, 200, json.loads(out.splitlines()[-1]))
    mm = re.search(r"ERROR:\s+(\w+)", err); return await jr(route, 400, {"message": mm.group(1) if mm else err[:100], "code": "P0001"})

async def lib_handler(route):
    if FAKE.lib_abort: return await route.abort()
    FAKE.lib_loads += 1
    await route.fulfill(status=200, headers={"content-type": "application/javascript", "access-control-allow-origin": "*"}, body=FAKELIB)

async def new_ctx(b, init=None):
    ctx = await b.new_context(viewport={'width': 1280, 'height': 860}, color_scheme='dark')
    await ctx.route(re.compile(r'https://fonts\..*'), lambda r: r.abort())
    await ctx.route(SB + "/**", sb_handler); await ctx.route("https://cdn.jsdelivr.net/**", lib_handler)
    if init: await ctx.add_init_script(init)
    return ctx

async def new_page(ctx, nick='테스터', lang='ko', tag='', best=None):
    pg = await ctx.new_page(); logs = []
    pg.on('pageerror', lambda e: errors.append(tag + str(e)))
    pg.on('console', lambda m: logs.append(m.text) if m.type == 'error' else None)
    pg.on('request', lambda r: FAKE.requests.append(r.url) if ('supabase.co' in r.url or 'jsdelivr' in r.url) else None)
    pg.logs = logs
    await pg.goto(URL); await pg.fill('#nick', nick); await pg.press('#nick', 'Enter')
    await pg.click(f'.tile.lang[lang="{lang}"]'); await pg.wait_for_selector('.lobby')
    if best: await pg.evaluate("b => { Object.assign(state.best, b); store.set('best', state.best) }", best)
    return pg

async def open_board(pg, gid, tab='all'):
    await pg.evaluate("go('mode')"); await pg.click('#tab-practice'); await pg.wait_for_selector('.lobby'); await pg.click(f'#g-{gid}')
    await pg.wait_for_selector('#lb')
    if tab == 'all': await pg.click('#lb-all')

async def wait_for(cond, timeout=8.0, step=0.2):
    end = time.time() + timeout
    while time.time() < end:
        if cond(): return True
        await asyncio.sleep(step)
    return cond()

def jwt(role):
    b = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")
    return b({"alg": "HS256", "typ": "JWT"}) + "." + b({"role": role, "iss": "supabase"}) + ".sig"

async def main():
    T.start(); T.setup(DB, False)
    okk, err = T.apply_schema(DB); ok('schema applied for the browser test', okk, err)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch()

            # ---- 1. 설정 검사 ----
            cases = [
                ('config.js as shipped (real url + publishable key)', None, True, ''),
                ('empty config', "window.KATA_SERVER = {url:'', key:''}", False, 'empty'),
                ('sb_secret_ key is refused', f"window.KATA_SERVER = {{url:'{SB}', key:'sb_secret_abcdefghijklmnop12345'}}", False, 'secret'),
                ('service_role JWT is refused', f"window.KATA_SERVER = {{url:'{SB}', key:'{jwt('service_role')}'}}", False, 'secret'),
                ('legacy anon JWT is accepted', f"window.KATA_SERVER = {{url:'{SB}', key:'{jwt('anon')}'}}", True, ''),
                ('url that is not supabase.co is refused', f"window.KATA_SERVER = {{url:'https://evil.example.com', key:'{KEY}'}}", False, 'bad'),
                ('http:// url is refused', f"window.KATA_SERVER = {{url:'http://vvefrfwkmnpvhmqbfykh.supabase.co', key:'{KEY}'}}", False, 'bad'),
                ('inside the Claude artifact sandbox it stays off', "window.claude = {use: async () => null}", False, 'sandbox'),
            ]
            for name, init, want_on, want_reason in cases:
                ctx = await new_ctx(b, init); pg = await ctx.new_page(); logs = []
                pg.on('console', lambda m, l=logs: l.append(m.text) if m.type == 'error' else None)
                await pg.goto(URL); await pg.wait_for_selector('#nick')
                r = await pg.evaluate("[SERVER.enabled, SERVER.reason, Board.global(), !!Board.remote]")
                ok(f'config: {name}', r == [want_on, want_reason, want_on, want_on], r)
                if want_reason in ('secret', 'bad'): ok(f'config: {name} -> loud console error', any('config.js' in x for x in logs), logs)
                await ctx.close()
            ok('no page needs the server before anyone joins: nothing requested yet', not [u for u in FAKE.requests], FAKE.requests)

            # ---- 2. 서버가 꺼져 있을 때의 화면 ----
            ctx = await new_ctx(b, "window.KATA_SERVER = {url:'', key:''}"); pg = await new_page(ctx, tag='off:')
            await open_board(pg, 'aim', tab='mine')
            ok('disabled: global tab is marked disabled', await pg.get_attribute('#lb-all', 'aria-disabled') == 'true')
            await pg.click('#lb-all', force=True); await pg.wait_for_selector('#lb-locked')
            ok('disabled: locked note explains it', '공개 사이트' in await pg.inner_text('#lb-locked'), await pg.inner_text('#lb-locked'))
            ok('disabled: no join card', await pg.locator('#lb-join').count() == 0)
            await pg.evaluate("saveBest('aim', 300)"); await asyncio.sleep(1.3)
            ok('disabled: a new best makes no network request', FAKE.requests == [] and FAKE.calls == [], (FAKE.requests, FAKE.calls))
            await ctx.close()

            # ---- 3. 참여 전에는 서버와 아무것도 주고받지 않는다 ----
            FAKE.reset()
            ctx1 = await new_ctx(b); A = await new_page(ctx1, '테스터', tag='A:', best={'aim': 480, 'reaction': 250, 'tracking': 40.5, 'number': 8})
            await open_board(A, 'aim')
            await A.wait_for_selector('#lb-join')
            jt = await A.inner_text('#lb-join')
            ok('consent card shows what is uploaded', all(w in jt for w in ('닉네임', '최고 기록', '지울')), jt)
            ok('consent card links to the privacy page', await A.get_attribute('#lb-join-privacy', 'href') == 'privacy.html' and await A.get_attribute('#lb-join-privacy', 'target') == '_blank')
            await A.click('#lb-mine'); await A.click('#lb-all'); await A.evaluate("saveBest('aim', 470)"); await asyncio.sleep(1.4)
            keys = await A.evaluate("Object.keys(localStorage)")
            ok('before joining: zero requests (no library, no server)', FAKE.requests == [] and FAKE.calls == [] and FAKE.lib_loads == 0, (FAKE.requests, FAKE.calls))
            ok('before joining: no auth/consent keys saved', 'chalna.srvOn' not in keys and 'chalna.srv.auth' not in keys, keys)
            await A.evaluate("state.best.aim = 480; store.set('best', state.best)")   # 위 시험으로 올라간 470을 되돌린다

            # ---- 4. 참여: 익명 로그인 + 이 기기의 최고 기록 올리기 ----
            await A.click('#lb-join-yes'); await A.wait_for_selector('#lb-global', timeout=15000)
            uidA = dbq("select id from auth.users order by id limit 1") if FAKE.signups == 1 else None
            ok('join: library loaded once, one anonymous sign-in', FAKE.lib_loads == 1 and FAKE.signups == 1, (FAKE.lib_loads, FAKE.signups))
            ok('join: library URL is pinned', any(u.startswith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.97.0') for u in FAKE.requests), FAKE.requests)
            ok('join: client got the config values and a private storage key', await A.evaluate("window.__clientArgs") == [SB, KEY] and (await A.evaluate("window.__clientOpts.auth.storageKey")) == 'chalna.srv.auth')
            ok('join: only 2 hosts were contacted', {re.match(r'https://([^/]+)', u).group(1) for u in FAKE.requests} == {'cdn.jsdelivr.net', 'vvefrfwkmnpvhmqbfykh.supabase.co'}, FAKE.requests)
            sub = [c for c in FAKE.calls if c[0] == 'submit_scores']
            ok('join: one batched upload of this device\'s bests with the nickname', len(sub) == 1 and sub[0][1]['p_name'] == '테스터' and {i['game']: i['score'] for i in sub[0][1]['p_items']} == {'aim': 480, 'reaction': 250, 'tracking': 40.5, 'number': 8}, sub)
            rows = dict(l.split('|') for l in dbq("select game_id || '|' || score from public.scores").splitlines())
            ok('join: rows are in the real database', rows == {'aim': '480', 'reaction': '250', 'tracking': '40.5', 'number': '8'}, rows)
            ok('join: consent + login saved on this device', await A.evaluate("[localStorage.getItem('chalna.srvOn'), !!localStorage.getItem('chalna.srv.auth')]") == ['1', True])
            ok('join: board shows me as #1 with my record', await A.locator('#lb-global .brdrow.me .nm').inner_text() == '테스터' and '480' in await A.locator('#lb-global .brdrow.me').inner_text())
            ok('join: leave button is shown, join card is gone', await A.locator('#lb-leave').count() == 1 and await A.locator('#lb-join').count() == 0)
            await A.screenshot(path=S + '/s01global.png')

            # ---- 5. 둘째 사람과 순위 ----
            ctx2 = await new_ctx(b); B = await new_page(ctx2, '라이벌', tag='B:', best={'aim': 430, 'reaction': 300, 'tracking': 55})
            await open_board(B, 'aim'); await B.click('#lb-join-yes'); await B.wait_for_selector('#lb-global', timeout=15000)
            names = await B.locator('#lb-global .nm').all_inner_texts()
            ok('2nd player: aim board is ordered (lower is better)', names == ['라이벌', '테스터'], names)
            ok('2nd player: me row highlighted', await B.locator('#lb-global .brdrow.me .nm').inner_text() == '라이벌')
            await open_board(A, 'reaction')
            await A.wait_for_selector('#lb-global'); await A.wait_for_function("document.querySelector('#lb-pct')")
            ok('first player: reaction rank 1 of 2 → top 50%', '50%' in await A.inner_text('#lb-pct') and '1위' in await A.inner_text('#lb-me') and '/ 2' in await A.inner_text('#lb-me'), await A.inner_text('#lb-me'))
            await open_board(A, 'tracking'); await A.wait_for_selector('#lb-global')
            ok('tracking board: higher is better, I am #2', await A.locator('#lb-global .nm').all_inner_texts() == ['라이벌', '테스터'] and '2위' in await A.inner_text('#lb-me'), await A.inner_text('#lb-me'))
            await open_board(A, 'combo'); await A.wait_for_selector('#lb-empty')
            ok('empty board shows the empty note', True)

            # ---- 6. 새 최고 기록 올리기 ----
            FAKE.calls.clear()
            await A.evaluate("saveBest('aim', 400)")
            ok('new best reaches the database', await wait_for(lambda: dbq(f"select score from public.scores where user_id = '{uidA}' and game_id = 'aim'") == '400'), dbq("select * from public.scores"))
            n0 = FAKE.n('submit_scores'); await A.evaluate("saveBest('aim', 450)"); await asyncio.sleep(1.6)
            ok('a worse score is not uploaded at all', FAKE.n('submit_scores') == n0 and dbq(f"select score from public.scores where user_id = '{uidA}' and game_id = 'aim'") == '400', (n0, FAKE.n('submit_scores')))
            ok('only the new best was sent (not the whole list)', [i['game'] for c in FAKE.calls if c[0] == 'submit_scores' for i in c[1]['p_items']] == ['aim'], FAKE.calls)

            # ---- 7. 모아서 보내기 + 너무 잦으면 서버가 거절 → 기다렸다 다시 ----
            FAKE.calls.clear(); T.psql(DB, "update public.profiles set last_submit = now()")
            await A.evaluate("saveBest('reaction', 200); saveBest('order', 20)")
            ok('retry: both bests arrive after the rate limit passes', await wait_for(lambda: dbq(f"select string_agg(game_id || '=' || score, ',' order by game_id) from public.scores where user_id = '{uidA}' and game_id in ('reaction','order')") == 'order=20,reaction=200', 12), dbq("select * from public.scores"))
            subs = [c for c in FAKE.calls if c[0] == 'submit_scores']
            ok('retry: the two scores travelled in ONE call, first attempt refused', len(subs) >= 2 and all(sorted(i['game'] for i in c[1]['p_items']) == ['order', 'reaction'] for c in subs), subs)

            # ---- 8. 닉네임을 바꾸면 순위표 이름도 바뀐다 ----
            await A.evaluate("go('nick', {edit:true})"); await A.fill('#nick', '새이름'); await A.press('#nick', 'Enter')
            ok('nickname change is pushed to the board', await wait_for(lambda: dbq(f"select name from public.profiles where user_id = '{uidA}'") == '새이름', 12), dbq("select name from public.profiles"))
            await open_board(B, 'aim')
            await B.wait_for_selector('#lb-global'); ok('other player sees the new name', '새이름' in await B.locator('#lb-global .nm').all_inner_texts(), await B.locator('#lb-global .nm').all_inner_texts())

            # ---- 9. 새로고침해도 로그인이 이어지고 다시 가입하지 않는다 ----
            signups = FAKE.signups; FAKE.calls.clear()
            A2 = await new_page(ctx1, '새이름', tag='A2:')
            ok('reload: still joined (consent kept)', await A2.evaluate("Board.remote.joined()"))
            ok('reload: startup re-sync runs without a new sign-in', await wait_for(lambda: FAKE.n('submit_scores') >= 1, 8) and FAKE.signups == signups, (FAKE.calls, FAKE.signups, signups))
            await A2.close()

            # ---- 10. 오류 처리 ----
            FAKE.fail = {'board'}; await open_board(A, 'aim'); await A.wait_for_selector('#lb-fail')
            ok('board error shows the failure note', True); FAKE.fail = set()
            await A.click('#lb-mine'); await A.click('#lb-all'); await A.wait_for_selector('#lb-global'); ok('board recovers after the server is back', True)

            FAKE.fail = {'delete_my_data'}; await A.click('#lb-leave'); await A.click('#lb-leave')
            await A.wait_for_selector('#lb-leave-err:not(:empty)')
            ok('failed delete: stays joined, button usable again, error shown', await A.evaluate("localStorage.getItem('chalna.srvOn')") == '1' and not await A.is_disabled('#lb-leave') and await A.locator('#lb-leave.danger').count() == 0)
            FAKE.fail = set()

            # 로그인 계정이 서버에서 사라졌을 때(401): 한 번 새로 로그인해서 다시 시도
            signups = FAKE.signups; T.psql(DB, f"delete from auth.users where id = '{uidA}'")
            await A.click('#lb-mine'); await A.click('#lb-all')
            await A.wait_for_selector('#lb-global, #lb-fail')
            ok('401: client signs in again once and the board loads', FAKE.signups == signups + 1 and await A.locator('#lb-global').count() == 1, (FAKE.signups, signups))
            ok('401: the old rows are gone (account was deleted)', dbq(f"select count(*) from public.scores where user_id = '{uidA}'") == '0')

            # ---- 11. 참여 해제: 두 번 눌러야 지워진다 ----
            await A.evaluate("saveBest('stroop', 30)")   # 새 계정에도 기록이 있게
            await wait_for(lambda: dbq("select count(*) from public.profiles where name = '새이름'") == '1', 10)
            uidA2 = dbq("select user_id from public.profiles where name = '새이름'")
            ok('after re-login the profile exists under a new account', uidA2 != '' and uidA2 != uidA, uidA2)
            FAKE.calls.clear()
            await A.click('#lb-leave'); await asyncio.sleep(0.3)
            ok('leave: first press only asks again (no server call yet)', FAKE.n('delete_my_data') == 0 and '정말' in await A.inner_text('#lb-leave'), await A.inner_text('#lb-leave'))
            await A.click('#lb-leave'); await A.wait_for_selector('#lb-join', timeout=15000)
            ok('leave: server rows, profile and account are all gone', dbq(f"select (select count(*) from public.profiles where user_id = '{uidA2}') || '/' || (select count(*) from public.scores where user_id = '{uidA2}') || '/' || (select count(*) from auth.users where id = '{uidA2}')") == '0/0/0')
            ok('leave: device is logged out and consent cleared', await A.evaluate("[localStorage.getItem('chalna.srvOn'), localStorage.getItem('chalna.srv.auth')]") == ['0', None])
            await A.evaluate("saveBest('aim', 390)"); n0 = FAKE.n('submit_scores'); await asyncio.sleep(1.5)
            ok('after leaving: new bests are not uploaded', FAKE.n('submit_scores') == n0, n0)
            await open_board(B, 'aim'); await B.wait_for_selector('#lb-global')
            ok('after leaving: others no longer see me', '새이름' not in await B.locator('#lb-global .nm').all_inner_texts(), await B.locator('#lb-global .nm').all_inner_texts())
            await open_board(A, 'aim'); await A.click('#lb-join-yes'); await A.wait_for_selector('#lb-global', timeout=15000)
            ok('re-join works and uploads the device bests again', await wait_for(lambda: dbq("select count(*) from public.scores s join public.profiles p using (user_id) where p.name = '새이름'") not in ('', '0'), 8))

            # ---- 12. 참여가 실패하면 참여한 것으로 치지 않는다 ----
            for label, setup in (('sign-in fails', lambda: FAKE.fail.add('signup')), ('library cannot load', lambda: setattr(FAKE, 'lib_abort', True))):
                FAKE.reset(); setup(); ctx3 = await new_ctx(b); C = await new_page(ctx3, '실패', tag='C:')
                await open_board(C, 'aim'); await C.click('#lb-join-yes'); await C.wait_for_selector('#lb-join-err:not(:empty)', timeout=15000)
                ok(f'join fails ({label}): error text shown and button usable again', not await C.is_disabled('#lb-join-yes') and await C.evaluate("localStorage.getItem('chalna.srvOn')") is None)
                FAKE.fail = set(); FAKE.lib_abort = False
                await C.click('#lb-join-yes'); await C.wait_for_selector('#lb-global', timeout=15000)
                ok(f'join fails ({label}): retry succeeds', await C.evaluate("Board.remote.joined()"))
                await ctx3.close()

            # ---- 13. 화면 ----
            await open_board(A, 'aim'); await A.wait_for_selector('#lb-global'); await A.screenshot(path=S + '/s02global-me.png')
            await A.evaluate("go('mode')"); await A.click('#tab-practice'); await A.click('#g-aim'); await A.click('#lb-all'); await A.wait_for_selector('#lb-global')
            for lang in ('en', 'ja', 'zh'):
                await A.evaluate(f"state.lang = '{lang}'; store.set('lang', '{lang}'); go('mode')"); await A.click('#tab-practice'); await A.click('#g-aim'); await A.click('#lb-all'); await A.wait_for_selector('#lb-global')
                txt = await A.inner_text('#lb-leave'); ok(f'leave button text in {lang}', len(txt) > 4 and not re.search('[가-힣]', txt) if lang != 'ko' else True, txt)
            await ctx1.close(); await ctx2.close()
            ok('no uncaught page errors', not errors, errors[:4])
            await b.close()
    finally:
        T.stop()
    bad = [r[0] for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)}/{len(results)} passed"); print("FAILED:", bad)

try:
    asyncio.run(main())
except Exception:
    traceback.print_exc(); T.stop(); print("FAILED: [exception]")
