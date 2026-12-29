"use strict";
/* [고정] 서버(Supabase) 연결: 게임별 전체 순위.
   config.js 의 url/key 가 비어 있거나 잘못됐으면 이 파일은 아무것도 하지 않고, 화면은 "전체 순위는 서버가 있어야 열려요"로 남는다.
   · 사용자가 "전체 순위 참여"에 동의하기 전에는 네트워크 요청도, 외부 스크립트 로드도 없다.
   · 동의하면 익명 로그인(닉네임만, 이메일·비밀번호 없음)을 하고, 게임별 최고 기록을 올린다.
   · 서버 규칙(테이블·보안·점수 범위)은 supabase/schema.sql 에 있다. 브라우저는 함수 3개(submit_scores, board, delete_my_data)만 부른다. */
const SERVER = (() => {
  const LIB = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.97.0";    /* 버전을 고정한 UMD 빌드. 올릴 때는 이 숫자만 바꾼다 */
  const CFG = (typeof window !== "undefined" && window.KATA_SERVER) || {};
  const TIMEOUT = 12000;

  /* 설정 검사: 공개용 키만 받는다. 비밀 키가 들어오면 켜지 않고 크게 알린다 */
  const jwtRole = k => { try{ return JSON.parse(atob(k.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role }catch(e){ return null } };
  const urlOk = u => typeof u === "string" && /^https:\/\/[a-z0-9]{8,40}\.supabase\.co\/?$/.test(u);
  const keyKind = k => typeof k !== "string" ? "" : /^sb_publishable_[A-Za-z0-9_-]{8,}$/.test(k) ? "ok" : /^sb_secret_/.test(k) ? "secret" : k.split(".").length === 3 ? (jwtRole(k) === "anon" ? "ok" : "secret") : "bad";
  const kind = keyKind(CFG.key);
  if (kind === "secret") console.error("[카타] config.js 에 비밀 키가 들어 있어요. 서버 기능을 껐어요. 공개용(sb_publishable_) 키로 바꾸고, 노출된 비밀 키는 Supabase에서 다시 발급하세요.");
  else if ((CFG.url || CFG.key) && (!urlOk(CFG.url) || kind !== "ok")) console.error("[카타] config.js 의 url 또는 key 형식이 맞지 않아요. 서버 기능을 껐어요.");
  /* Claude 아티팩트 안에서는 바깥 서버로 나가는 요청이 막혀 있어서 켜지 않는다 */
  const sandbox = typeof window !== "undefined" && !!window.claude;
  const enabled = urlOk(CFG.url) && kind === "ok" && !sandbox;
  const base = enabled ? CFG.url.replace(/\/$/, "") : "";

  const joined = () => store.get("srvOn", 0) === 1;
  const timeout = (p, ms = TIMEOUT) => new Promise((res, rej) => { const id = setTimeout(() => rej(new Error("timeout")), ms); p.then(v => { clearTimeout(id); res(v) }, e => { clearTimeout(id); rej(e) }) });

  /* ---------- 라이브러리와 로그인 ---------- */
  let client = null, libP = null, sessP = null;
  function loadLib(){
    if (window.supabase && window.supabase.createClient) return Promise.resolve(window.supabase);
    if (!libP) libP = new Promise((res, rej) => {
      const s = document.createElement("script"); s.src = LIB; s.async = true;
      s.onload = () => window.supabase && window.supabase.createClient ? res(window.supabase) : rej(new Error("lib"));
      s.onerror = () => rej(new Error("lib"));
      document.head.append(s);
    }).catch(e => { libP = null; throw e });
    return libP;
  }
  async function getClient(){
    if (client) return client;
    const lib = await loadLib();
    client = lib.createClient(base, CFG.key, {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:false, storageKey:"chalna.srv.auth"}});
    return client;
  }
  function session(){
    if (!sessP) sessP = (async () => {
      const c = await getClient();
      const g = await c.auth.getSession();
      if (g.error) throw g.error;
      if (g.data && g.data.session) return g.data.session;
      const r = await c.auth.signInAnonymously();
      if (r.error || !(r.data && r.data.session)) throw r.error || new Error("auth");
      return r.data.session;
    })().finally(() => { sessP = null });
    return sessP;
  }
  /* 서버 함수 호출. 로그인이 풀려 있으면 한 번만 새로 로그인해서 다시 시도 */
  async function rpc(fn, args, retry = true){
    await timeout(session());
    const c = await getClient();
    const r = await timeout(Promise.resolve(c.rpc(fn, args)));
    if (r.error){
      const m = String(r.error.message || "");
      if (retry && (r.status === 401 || /jwt|not_signed_in/i.test(m))){ try{ await c.auth.signOut({scope:"local"}) }catch(e){} return rpc(fn, args, false) }
      throw new Error(m || "rpc");
    }
    return r.data;
  }

  /* ---------- 기록 올리기: 모아서 한꺼번에, 실패하면 나중에 다시 ---------- */
  let pending = new Map(), timer = 0, busy = null, fails = 0;
  function enqueue(id, score){
    if (isDuel(id) || !validScore(score)) return;
    const old = pending.get(id);
    if (old === undefined || compare(id, score, old) > 0) pending.set(id, score);
  }
  const schedule = ms => { clearTimeout(timer); timer = setTimeout(() => { timer = 0; flush() }, ms) };
  function flush(){
    if (busy) return busy;
    if (!pending.size || !joined()) return Promise.resolve();
    const items = [...pending].slice(0, 30).map(([game, score]) => ({game, score}));
    items.forEach(x => pending.delete(x.game));
    busy = rpc("submit_scores", {p_name: state.nick, p_items: items}).then(() => { fails = 0 }, e => {
      const m = String(e && e.message || "");
      if (/bad_name|bad_items/.test(m)){ pending = new Map(); return }      /* 다시 해도 소용없는 오류 */
      items.forEach(x => enqueue(x.game, x.score));
      fails++;
      if (/rate_limited/.test(m)) schedule(2600); else if (fails <= 3) schedule(5000 * fails * fails); else pending = new Map();   /* 계속 안 되면 포기: 다음에 열 때 다시 맞춘다 */
    }).finally(() => { busy = null; if (pending.size && !timer) schedule(800) });
    return busy;
  }
  /* 이 기기의 솔로 게임 최고 기록을 전부 올린다 (서버는 더 좋은 기록일 때만 바꾼다) */
  function syncAll(){
    IDS.forEach(id => enqueue(id, state.best[id]));
    return flush();
  }

  const remote = {
    ready: () => enabled,
    joined,
    /* 참여: 익명 로그인 → 동의 기록 → 이 기기의 기록 올리기. 로그인이 안 되면 참여하지 않은 상태로 남는다 */
    async join(){
      await timeout(session());
      store.set("srvOn", 1);
      try{ await syncAll() }catch(e){}
    },
    /* 참여 해제: 서버의 내 기록을 지우고(가능하면 익명 계정도), 이 기기에서도 로그아웃 */
    async leave(){
      pending = new Map(); clearTimeout(timer); timer = 0;
      await rpc("delete_my_data", {});
      store.set("srvOn", 0);
      try{ const c = await getClient(); await c.auth.signOut({scope:"local"}) }catch(e){}
    },
    fetch: id => rpc("board", {p_game: id}),
    /* 새 최고 기록이 나왔을 때 (참여 중일 때만 올린다) */
    submit(id, score){ if (!joined()) return; enqueue(id, score); schedule(800) },
    /* 닉네임을 바꿨을 때: 순위표에 보이는 이름도 새로 올린다 */
    sync(){ if (joined()) syncAll().catch(() => {}) }
  };
  if (enabled){
    Board.remote = remote;
    if (joined()) setTimeout(() => syncAll().catch(() => {}), 2500);
  }
  return {enabled, remote, reason: enabled ? "" : sandbox ? "sandbox" : kind === "secret" ? "secret" : (CFG.url || CFG.key) ? "bad" : "empty"};
})();
