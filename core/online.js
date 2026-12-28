"use strict";
/* [고정] 친선대전: 도전장 코드와 실시간 방 */
/* ---------- 도전장 코드 ---------- */
function encodeChallenge(c){
  const bytes = new TextEncoder().encode(JSON.stringify([1, c.games, c.seed, c.name, c.scores]));
  return "KATA." + btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
/* 도전장은 3게임까지, 실시간 방은 ROOM_MAX라운드까지 */
const validGames = (g, max=3) => Array.isArray(g) && g.length >= 1 && g.length <= max && g.every(x => IDS.includes(x));
function decodeChallenge(text){
  try{
    const m = String(text).replace(/\s+/g,"").match(/(?:KATA|CHALNA)\.([A-Za-z0-9_-]+)/); if (!m) return null;
    const bin = atob(m[1].replace(/-/g,"+").replace(/_/g,"/"));
    const [v, games, seed, name, scores] = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
    if (v !== 1 || !validGames(games) || games.some(isDuel) || !Number.isInteger(seed) || typeof name !== "string" || !Array.isArray(scores) || scores.length !== games.length || !scores.every(validScore)) return null;
    return {games, seed, from:{name:name.slice(0,12), scores}};
  }catch(e){ return null }
}

/* ---------- 실시간 방 ---------- */
let roomPromise = null, R = null;
function getRoom(){
  if (!roomPromise) roomPromise = (window.claude && window.claude.use ? window.claude.use("room") : Promise.resolve(null)).then(x => x || null, () => null);
  return roomPromise;
}
function newRoomCode(){ const a = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; return Array.from({length:5}, () => a[Math.floor(Math.random()*a.length)]).join("") }
/* 비밀번호는 방에 그대로 올리지 않고 방 코드와 섞은 해시만 올린다. 서버가 없어서 "문 잠금" 수준이다(완전한 보안은 아님) */
function pwHash(code, pw){
  const s = code.toUpperCase() + "\0" + pw; let out = "";
  for (const seed of [11, 23, 47]){
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < s.length; i++){ const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677) }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    out += (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + ".";
  }
  return out;
}
/* opts(방장만): {pw, rounds, games} */
async function enterRoom(code, host, ctx, opts={}){
  const room = await getRoom(); if (!room) throw new Error("no room");
  const handle = await room.join("chalna-" + code.toLowerCase());
  if (ctx.dead){ handle.leave().catch(() => {}); return }
  /* j: 입장할 때마다 새로 만드는 참가 표. 대전 명단(who)에는 이걸 쓴다. 같은 창으로 나갔다 다시 들어와도 지난 대전에 끌려가지 않게 */
  const me = {n:state.nick, h:host, t:Date.now(), j:newSeed().toString(36) + newSeed().toString(36), m:null, p:null, tm:null};
  let cfg = null;
  if (host){
    const rounds = Math.max(1, Math.min(ROOM_MAX, Math.round(Number(opts.rounds)) || 3));
    const games = IDS.filter(id => !opts.games || opts.games.includes(id));
    cfg = {pw:opts.pw || "", rounds, games: games.length ? games : [...IDS], team:!!opts.team};
    me.o = {r:cfg.rounds, g:cfg.games, t:cfg.team ? 1 : 0};
    me.pw = cfg.pw ? pwHash(code, cfg.pw) : "";
  }
  R = {code, host, handle, me, peers:[], sub:"lobby", match:null, seen:null, scores:[], duel:[], peer:null, names:{}, since:Date.now(), error:false, off:null,
       opts:cfg ? {rounds:cfg.rounds, games:cfg.games, team:cfg.team} : null, pw:cfg ? cfg.pw : "", edit:false, memo:{}, shSeen:null};
  const mine = R;
  go("room");
  mine.off = handle.onPeers(ch => { if (R !== mine) return; mine.peers = ch.peers; roomChanged() }, () => { if (R !== mine) return; mine.error = true; mine.sub = "lobby"; redrawRoom() });
  handle.presence(me).catch(() => {});
}
function leaveRoom(){
  if (!R) return; const x = R; R = null;
  try{ x.off && x.off() }catch(e){}
  x.handle.leave().catch(() => {});
}
function setMe(patch){ Object.assign(R.me, patch); R.handle.presence(patch).catch(() => {}) }
/* 다른 사람이 보낸 값은 믿지 않고 모양을 확인 */
const shortStr = (v, n) => typeof v === "string" ? v.slice(0, n) : "";
function people(){
  const list = R.peers.map(p => { const x = p.presence || {}; return {peer:shortStr(x.j, 16), me:!!p.sameTab, name: p.sameTab ? R.me.n : (shortStr(x.n, 12) || "?"), host:x.h === true, t:Number(x.t) || 0, m:x.m, p:x.p, o:x.o, pw:shortStr(x.pw, 64), k:shortStr(x.k, 64), tm:x.tm === 0 || x.tm === 1 ? x.tm : null, sh:x.sh} });
  const self = list.find(p => p.me); if (self) Object.assign(self, {peer:R.me.j, host:R.me.h, t:R.me.t, m:R.me.m, p:R.me.p, o:R.me.o, pw:R.me.pw || "", k:R.me.k || "", tm:R.me.tm === 0 || R.me.tm === 1 ? R.me.tm : null, sh:R.me.sh});
  const all = list.filter(p => p.t && p.peer).sort((a,b) => a.t - b.t);
  /* 비밀번호 방: 방장이 올린 해시와 같은 값을 낸 사람만 명단에 든다 */
  const host = all.find(p => p.host);
  return host && host.pw ? all.filter(p => p === host || p.k === host.pw) : all;
}
const hostOf = list => list.find(p => p.host);
/* 비밀번호 방인데 내가 아직 통과 못 했는가(방장 자신은 해당 없음) */
function lockedOut(){ if (R.host) return false; const host = hostOf(people()); return !!(host && host.pw && R.me.k !== host.pw) }
/* 방장이 올린 설정 확인. 이상한 값이면 기본값 */
function roomOpts(host){
  const o = (host && host.o) || {};
  const rounds = Number.isInteger(o.r) ? Math.max(1, Math.min(ROOM_MAX, o.r)) : 3;
  const games = Array.isArray(o.g) ? IDS.filter(id => o.g.includes(id)) : [...IDS];
  return {rounds, games, team:o.t === 1};
}
function readMatch(m){
  if (!(m && typeof m.id === "string" && validGames(m.g, ROOM_MAX) && Number.isInteger(m.s) && Array.isArray(m.who))) return null;
  if (m.T == null) return !m.g.some(isDuel) || m.who.length === 2 ? m : null;      /* 팀전이 아닌 대전: 1대1 게임은 딱 두 명일 때만 */
  const a = Array.isArray(m.T) ? m.T.filter(x => x === 0).length : -1, b = Array.isArray(m.T) ? m.T.filter(x => x === 1).length : -1;
  return a >= 1 && a === b && a + b === m.T.length && m.T.length === m.who.length ? m : null;   /* 팀전: 두 팀 인원이 같고 모두 팀이 있다 */
}

/* ---------- 팀전: 대전 명단(who)과 같은 순서의 T[i]가 그 사람의 팀(0=A, 1=B) ---------- */
const teamOf = (match, peer) => { const k = match.who.indexOf(peer); return match.T && k >= 0 ? match.T[k] : null };
const teamMembers = (match, k) => match.who.filter((_, i) => match.T[i] === k);
/* 1대1 게임 라운드의 대표: 팀 안에서 순서대로 돌아가며 한 명씩 (1대1 게임이 나온 횟수 기준) */
function repsOf(match, i){
  const turn = match.g.slice(0, i).filter(isDuel).length;
  return [0, 1].map(k => { const ms = teamMembers(match, k); return ms[turn % ms.length] });
}
const ptsText = x => x % 1 ? x.toFixed(1) : String(x);
/* 한 라운드의 팀 결과. scoresOf(peer): 그 사람의 기록 목록(나가서 없으면 null). 팀 평균이 더 좋은 쪽이 이긴다 */
function teamRound(match, i, scoresOf){
  const id = match.g[i], reps = isDuel(id) ? repsOf(match, i) : null;
  const side = [0, 1].map(k => {
    const part = (reps ? [reps[k]] : teamMembers(match, k)).map(peer => ({peer, s:scoresOf(peer)})).filter(x => x.s);
    const vals = part.filter(x => x.s.length > i && validScore(x.s[i])).map(x => x.s[i]);
    return {pending:part.some(x => x.s.length <= i), avg:vals.length ? +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(6) : null};
  });
  if (side.some(x => x.pending)) return {done:false, side, c:0};
  const [a, b] = side;
  return {done:true, side, c:a.avg == null && b.avg == null ? 0 : a.avg == null ? -1 : b.avg == null ? 1 : compare(id, a.avg, b.avg)};
}
/* 지금까지의 팀 결과: 라운드별 결과, 팀 점수(이기면 1, 비기면 .5), 아직 안 끝난 사람이 있는지 */
function teamSnap(match){
  const by = new Map(people().map(p => [p.peer, p]));
  const scoresOf = peer => { const p = by.get(peer); if (!p) return null; return p.me ? R.scores : inMatch(p, match) ? progressOf(p, match).scores : null };
  const rounds = match.g.map((_, i) => teamRound(match, i, scoresOf));
  const pts = [0, 1].map(k => rounds.reduce((sum, r) => sum + (!r.done ? 0 : r.c === 0 ? .5 : (r.c > 0) === (k === 0) ? 1 : 0), 0));
  const waiting = match.who.some(peer => { const s = scoresOf(peer); return s && s.length < match.g.length });
  return {rounds, pts, waiting, scoresOf};
}
/* 방장의 섞기 신호를 안전하게 읽기 */
function readShuffle(host){
  const x = host && host.sh; if (!x || typeof x.id !== "string" || !Array.isArray(x.a) || !Array.isArray(x.b)) return null;
  const ids = v => v.filter(s => typeof s === "string").slice(0, 24);
  return {id:x.id.slice(0, 16), a:ids(x.a), b:ids(x.b)};
}
/* 팀 구성 현황: 시작하려면 두 팀 인원이 같고 한 명 이상 */
function teamPlan(list){
  const a = list.filter(p => p.tm === 0), b = list.filter(p => p.tm === 1), bench = list.filter(p => p.tm !== 0 && p.tm !== 1);
  const ok = a.length >= 1 && a.length === b.length && a.length + b.length <= 24;
  const msg = ok ? (bench.length ? t("teamBench",{n:bench.length}) : "") : a.length + b.length > 24 ? t("teamMax") : !a.length && !b.length ? t("teamEmpty") : t("teamSizes",{a:a.length, b:b.length});
  return {a, b, bench, ok, msg};
}
/* 내 진행 상황을 방에 알림. d는 1대1 게임에서 주고받는 선택: d[라운드][0]은 준비, 그 뒤는 차례별 선택 */
function sendProgress(match, f=0){ setMe({p:{m:match.id, r:R.scores, f, d:R.duel.map(x => x.slice())}}) }
/* 대결 상대가 실시간 방의 사람일 때 */
function roomRival(match, i, ctx){
  const room = R, reps = match.T ? repsOf(match, i) : null;
  const rivalPeer = reps ? reps.find(x => x !== room.peer) : match.who.find(x => x !== room.peer);
  function swap(slot, value, done){
    while (room.duel[i].length < slot) room.duel[i].push(-1);
    room.duel[i][slot] = value; sendProgress(match);
    let goneSince = 0, idleSince = Date.now();
    const cap = slot === 0 ? 120000 : 30000;     /* 상대가 이 판에 와 있는데 이만큼 말이 없으면 기권 */
    const finish = v => { clearInterval(timer); done(v) };
    const timer = ctx.every(() => {
      const p = people().find(x => x.peer === rivalPeer);
      if (!p || !inMatch(p, match)){ goneSince = goneSince || Date.now(); if (Date.now() - goneSince > 3000) finish(null); return }
      goneSince = 0;
      const x = p.p, list = Array.isArray(x.d) && x.d[i];
      if (Array.isArray(list) && validChoice(list[slot])) return finish(list[slot]);
      const n = progressOf(p, match).scores.length;
      if (n > i) return finish(null);
      if (n < i) idleSince = Date.now();          /* 앞 게임을 아직 하는 중이면 기다린다 */
      else if (Date.now() - idleSince > cap) finish(null);
    }, 120);
  }
  return {
    name: room.names[rivalPeer] || "?", seat: reps ? teamOf(match, room.peer) : match.who.indexOf(room.peer),
    ready: done => swap(0, 1, v => done(v != null)),
    exchange: (turn, mine, done) => swap(turn + 1, mine, done)
  };
}
function progressOf(p, match){
  const x = p && p.p;
  if (!x || x.m !== match.id || !Array.isArray(x.r)) return {scores:[], f:0};
  return {scores:x.r.slice(0, match.g.length).map(s => validScore(s) ? s : null), f:Number(x.f) || 0};
}
/* 이 대전을 실제로 받아 들인 사람만 참가자. 나갔다가 같은 창으로 다시 들어온 사람은 아니다 */
const inMatch = (p, match) => !!(p.p && p.p.m === match.id);
function matchRunning(match){
  if (!match) return false;
  return people().some(p => match.who.includes(p.peer) && inMatch(p, match) && progressOf(p, match).scores.length < match.g.length);
}
function roomChanged(){
  const host = hostOf(people()), m = host && readMatch(host.m), self = people().find(p => p.me);
  /* 방장이 섞기를 누르면 각자 자기 팀을 따라 바꾼다. 처음 들어올 때 이미 있던 신호는 적용하지 않는다 */
  const sh = readShuffle(host);
  if (host && R.shSeen == null) R.shSeen = sh ? sh.id : "";
  else if (sh && sh.id !== R.shSeen){ R.shSeen = sh.id; const tm = sh.a.includes(R.me.j) ? 0 : sh.b.includes(R.me.j) ? 1 : null; if (tm != null && tm !== R.me.tm) setMe({tm}) }
  if (m && self && m.id !== R.seen && m.who.includes(self.peer) && R.sub !== "play"){
    R.seen = m.id; R.match = m; R.scores = []; R.duel = m.g.map(() => []); R.peer = self.peer;
    R.names = Object.fromEntries(people().map(p => [p.peer, p.name]));
    R.sub = "play"; sendProgress(m); return redrawRoom();
  }
  if (R.sub === "play") R.updateLanes && R.updateLanes();
  else redrawRoom();
}
function redrawRoom(){
  const el = document.activeElement, active = el && el.id, y = window.scrollY;
  const typed = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA") && active ? {v:el.value, a:el.selectionStart, b:el.selectionEnd} : null;
  screenCtx.dispose(); screenCtx = makeCtx(); view.replaceChildren(); drawTop("room"); drawRoom();
  if (active){
    const n = document.getElementById(active);
    if (n){ if (typed && "value" in n && n.type !== "checkbox"){ n.value = typed.v; try{ n.setSelectionRange(typed.a, typed.b) }catch(e){} } n.focus({preventScroll:true}) }
  }
  window.scrollTo(0, y);
}
/* 이번 인원으로 뽑을 수 있는 게임: 1대1 게임은 딱 두 명일 때만 */
const roomPool = (games, n, team=false) => team ? [...games] : games.filter(id => n === 2 || !isDuel(id));

function drawRoom(){
  if (!R) return go("friend");
  R.updateLanes = null;
  if (R.sub === "play") return roomPlay();
  if (R.sub === "result") return roomResult();
  const list = people(), host = hostOf(list), m = host && readMatch(host.m), running = matchRunning(m);
  const locked = lockedOut(), opts = R.host ? R.opts : roomOpts(host);
  const status = h("p",{class:"muted",role:"status",id:"room-status"});
  const copy = btn(t("copy"), () => copyText(R.code, copy), "", {id:"copy-code"});
  const tags = h("div",{class:"tags"});
  const hasPw = R.host ? !!R.pw : !!(host && host.pw);
  if (hasPw) tags.append(h("span",{class:"tag",id:"pw-tag"}, ico("lock"), t("pwRoom") + (R.host ? " · " + R.pw : "")));
  if (host && !locked) tags.append(h("span",{class:"tag",id:"opt-rounds"}, t("roomRounds",{n:opts.rounds})), h("span",{class:"tag",id:"opt-games"}, t("roomGames",{n:opts.games.length})));
  if (host && !locked && opts.team) tags.append(h("span",{class:"tag",id:"opt-team"}, t("teamMode")));
  const well = h("div",{class:"well cut"}, locked ? ico("lock","big") : h("span",{class:"code",id:"code"}, R.code));
  let action = null, side2 = null, main;

  if (R.error){ status.textContent = t("roomErr") }
  else if (!host){
    if (Date.now() - R.since < 3000){ status.textContent = t("checking"); screenCtx.later(redrawRoom, 3100 - (Date.now() - R.since)) } else status.textContent = t("noHost");
  } else if (locked){
    const err = h("div",{class:"err",role:"alert",id:"pw-err"});
    const input = h("input",{class:"field",type:"password",id:"roompw",maxlength:"12",autocomplete:"off","aria-label":t("pwEnter"),placeholder:t("pwEnter")});
    action = h("form",{class:"joinrow",onsubmit:e => {
      e.preventDefault();
      if (pwHash(R.code, input.value.trim()) !== host.pw){ err.textContent = t("pwWrong"); return input.focus() }
      setMe({k:host.pw}); redrawRoom();
    }}, input, h("button",{type:"submit",class:"btn primary",id:"pw-ok"}, t("pwJoin")));
    side2 = err;
    status.textContent = t("lockedRoom");
  } else if (R.host){
    const start = h("button",{type:"button",class:"btn primary cta single",id:"room-start",onclick:() => {
      const now = people(), team = R.opts.team, tp = team ? teamPlan(now) : null, pool = roomPool(R.opts.games, now.length, team);
      if (!pool.length || (team ? !tp.ok : now.length < 2)) return redrawRoom();
      const seated = team ? now.filter(p => p.tm === 0 || p.tm === 1) : now;
      setMe({m:{id:newSeed().toString(36), g:drawGames(pool, R.opts.rounds), s:newSeed(), who:seated.map(p => p.peer).slice(0,24), ...(team ? {T:seated.map(p => p.tm).slice(0,24)} : {})}}); roomChanged();
    }}, t("startMatch"));
    const n = list.length, tp = opts.team ? teamPlan(list) : null, pool = roomPool(R.opts.games, n, opts.team);
    start.disabled = running || !pool.length || (tp ? !tp.ok : n < 2);
    status.textContent = running ? t("busyHost") : !R.opts.games.length ? t("pickNone") : tp ? tp.msg : n < 2 ? t("need2") : !pool.length ? t("duelTwo") : "";
    action = start;
  } else status.textContent = running ? t("busy") : t("waitHost");

  /* 오른쪽: 참가자 · 이번 방의 게임 · (방장) 설정 */
  if (locked || !host) main = h("div");
  else {
    const row = p => h("div",{class:"pl" + (p.me ? " me" : "")}, h("b",{}, p.name),
      h("span",{class:"tags"}, p.me ? h("span",{class:"tag"}, t("me")) : null, p.host ? h("span",{class:"tag"}, t("host")) : null));
    const people_ = opts.team ? teamLobby(list, row) : h("div",{class:"plist",id:"players"}, list.map(row));
    const chips = h("div",{class:"tags",id:"room-games"}, opts.games.map(id => h("span",{class:"tag"}, gicon(id), gname(id))));
    const kids = [h("h2",{style:"margin-top:22px"}, (opts.team ? t("teamMode") : t("players")) + " " + list.length), people_,
      h("h3",{style:"margin-top:22px"}, t("roomRounds",{n:opts.rounds}) + " · " + t("roomGames",{n:opts.games.length})), chips];
    if (R.host){
      kids.push(h("div",{class:"row",style:"margin-top:14px"}, btn(R.edit ? t("roomEditDone") : t("roomEdit"), () => { R.edit = !R.edit; redrawRoom() }, "", {id:"room-edit","aria-expanded":String(R.edit)})));
      if (R.edit) kids.push(editor());
    }
    main = h("div",{class:"stack",style:"gap:6px"}, kids);
  }
  lobby([
    h("div",{class:"slot"}, well,
      h("div",{class:"info"}, h("h2",{}, locked ? t("pwRoom") : t("roomCode")), tags, h("div",{class:"row"}, locked ? null : copy))),
    h("div",{class:"actions"}, action, side2, status, btn(t("back"), () => go("friend"), "ghost", {id:"room-leave"}))
  ], main);
}
/* 팀 구성 화면: 내 팀 고르기, (방장) 랜덤으로 섞기, A팀 · B팀 · 팀 없음 명단 */
function teamLobby(list, row){
  const tp = teamPlan(list), me = list.find(p => p.me), mine = me ? me.tm : null;
  const pick = k => { setMe({tm:k}); redrawRoom() };
  const shuffleNow = () => {
    const ids = shuffle(list.map(p => p.peer), Math.random), half = Math.ceil(ids.length / 2), a = ids.slice(0, half), b = ids.slice(half);
    const sh = {id:newSeed().toString(36), a, b}; R.shSeen = sh.id; setMe({sh, tm:a.includes(R.me.j) ? 0 : 1}); redrawRoom();
  };
  const seg = h("div",{class:"tgl cut",role:"group","aria-label":t("teamMode")},
    [0, 1].map(k => h("button",{type:"button",class:"seg tpick t" + k,id:"team-pick-" + "ab"[k],"aria-pressed":String(mine === k),onclick:() => pick(k)}, t(k ? "teamPickB" : "teamPickA"))));
  const col = (k, ps) => h("div",{class:"tcol" + (k == null ? " bench" : " t" + k),id:k == null ? "team-bench" : "team-" + "ab"[k]},
    h("h3",{}, k == null ? t("teamBenchTitle") : t(k ? "teamB" : "teamA"), h("span",{class:"num"}, " " + ps.length)), h("div",{class:"plist"}, ps.map(row)));
  return h("div",{class:"stack",id:"players",style:"gap:12px"},
    h("div",{class:"row"}, seg, R.host ? btn(t("teamShuffle"), shuffleNow, "", {id:"team-shuffle"}) : null),
    h("div",{class:"tcols"}, col(0, tp.a), col(1, tp.b)), tp.bench.length ? col(null, tp.bench) : null,
    h("p",{class:"setnote"}, t("teamNote")));
}
/* 방장의 설정 바꾸기: 라운드 수와 게임 체크. 바꿀 때마다 방에 알린다 */
function editor(){
  const checked = new Set(R.opts.games);
  const publish = () => { R.opts.games = IDS.filter(id => checked.has(id)); setMe({o:{r:R.opts.rounds, g:R.opts.games, t:R.opts.team ? 1 : 0}}); redrawRoom() };
  const rv = h("output",{id:"rr-val","aria-live":"polite"}, String(R.opts.rounds));
  const dec = h("button",{type:"button",class:"btn step",id:"rr-dec","aria-label":t("roundsDec"),disabled:R.opts.rounds <= 1,onclick:() => { R.opts.rounds--; publish() }}, "−");
  const inc = h("button",{type:"button",class:"btn step",id:"rr-inc","aria-label":t("roundsInc"),disabled:R.opts.rounds >= ROOM_MAX,onclick:() => { R.opts.rounds++; publish() }}, "+");
  const gb = gameBrowser({checked, search:true, memo:R.memo, onCheck:publish});
  const tm = h("input",{type:"checkbox",id:"room-team",checked:R.opts.team,onchange:() => { R.opts.team = tm.checked; publish() }});
  return h("section",{class:"panel stack",id:"room-editor",style:"margin-top:12px;gap:12px"},
    h("div",{class:"setrow"}, h("span",{style:"font-weight:700"}, t("rounds")), h("div",{class:"stepper"}, dec, rv, inc)),
    h("div",{class:"setrow"}, h("label",{for:"room-team"}, tm, t("teamPlay"))),
    h("p",{class:"setnote"}, t("randomNote")), gb.el);
}
function roomPlay(){
  const match = R.match, i = R.scores.length, id = match.g[i], mine = R;
  /* 팀전의 1대1 게임: 대표 두 명만 한다. 나머지는 기록 없이(null) 넘어가고 결과 화면에서 지켜본다 */
  const reps = match.T && isDuel(id) ? repsOf(match, i) : null;
  if (reps && !reps.includes(R.peer)){ R.scores = [...R.scores, null]; sendProgress(match); R.sub = "result"; return roomResult() }
  const lanes = h("div",{class:"lanes"}), rows = new Map();
  const order = match.T ? match.who.map((peer, k) => [peer, match.T[k]]).sort((a, b) => a[1] - b[1]).map(x => x[0]) : match.who;
  R.updateLanes = () => {
    const list = people();
    order.forEach(peer => {
      const p = list.find(x => x.peer === peer);
      let row = rows.get(peer);
      if (!row){ if (!p) return; row = lane((match.T ? "AB"[teamOf(match, peer)] + " · " : "") + p.name, p.me); if (match.T) row.el.classList.add("t" + teamOf(match, peer)); rows.set(peer, row); lanes.append(row.el) }
      if (!p) return row.set(0, t("gone"));
      const pr = progressOf(p, match), n = pr.scores.length, full = n >= match.g.length;
      row.set(full ? 1 : pr.f, full ? t("finished") : t("round",{i:n+1, n:match.g.length}) + (n ? " · " + fmt(match.g[n-1], pr.scores[n-1]) : ""));
    });
  };
  let last = 0;
  const duel = isDuel(id) ? roomRival(match, i, screenCtx) : null;
  if (duel) R.updateLanes = null;
  playRound({id, seed:roundSeed(match.s,i), duel, label:t("friend") + (match.T ? " · " + t(teamOf(match, R.peer) ? "teamB" : "teamA") : "") + " · " + t("round",{i:i+1,n:match.g.length}) + (duel ? " · vs " + duel.name : ""), quitTo:"friend", side:duel ? null : lanes,
    onReport:r => { const now = performance.now(); if (now - last < 120 && r.frac < 1) return; last = now; sendProgress(match, r.frac || 0); mine.updateLanes && mine.updateLanes() },
    onDone:score => { mine.scores = [...mine.scores, score]; sendProgress(match); mine.sub = "result"; redrawRoom() }});
  R.updateLanes && R.updateLanes();
}
function roomResult(){
  if (R.match.T) return roomTeamResult();
  const match = R.match, n = match.g.length, list = people(), done = R.scores.length >= n;
  const players = match.who.map(peer => { const p = list.find(x => x.peer === peer); if (!p || (!p.me && !inMatch(p, match))) return null; return {name:p.name, me:p.me, scores:p.me ? R.scores : progressOf(p, match).scores} }).filter(Boolean);
  const waiting = players.some(p => p.scores.length < n);
  const sorted = rank(match.g, players), self = players.find(p => p.me);
  let head, sound = "finish", over = false;
  if (!done) head = h("div",{class:"score-xl center"}, fmt(match.g[R.scores.length-1], R.scores[R.scores.length-1]));
  else if (waiting) head = h("h2",{class:"center"}, t("waitOthers"));
  else { const best = sorted[0].pts, tie = sorted.filter(p => p.pts === best).length > 1, cv = self && self.pts === best ? (tie ? 0 : 1) : -1; head = verdict(cv); over = true; sound = cv > 0 ? "win" : cv < 0 ? "lose" : "draw" }
  /* 다시 그려질 때마다 소리가 반복되지 않게, 단계가 바뀔 때 한 번만 */
  const key = match.id + ":" + (over ? "end" : R.scores.length);
  if (R.snd !== key){ R.snd = key; sfx.play(sound) }
  const action = !done ? btn(t("next"), () => { R.sub = "play"; sendProgress(match); redrawRoom() }, "primary big", {id:"next"})
                       : btn(t("toLobby"), () => { R.sub = "lobby"; roomChanged() }, "primary big", {id:"lobby"});
  page(head, done && !waiting ? h("div",{class:"center muted"}, t("finalRank")) : null, scoreTable(match.g, sorted), h("div",{class:"row center"}, action, btn(t("quit"), () => go("friend"), "big")));
}

/* 팀전 결과: 라운드마다 팀 평균 기록, 팀 점수, 팀원 개인 기록 */
function roomTeamResult(){
  const match = R.match, n = match.g.length, done = R.scores.length >= n, snap = teamSnap(match);
  const me = teamOf(match, R.peer), last = R.scores.length - 1, id = match.g[last], rd = snap.rounds[last], nm = peer => R.names[peer] || "?";
  let head, sound = "finish", over = false;
  if (done && !snap.waiting){
    const mp = snap.pts[me], op = snap.pts[1 - me], cv = mp > op ? 1 : mp < op ? -1 : 0;
    head = [verdict(cv), h("div",{class:"score-xl center",id:"team-score"}, `${ptsText(snap.pts[0])} : ${ptsText(snap.pts[1])}`)];
    over = true; sound = cv > 0 ? "win" : cv < 0 ? "lose" : "draw";
  } else if (done) head = h("h2",{class:"center"}, t("waitOthers"));
  else {
    const reps = isDuel(id) ? repsOf(match, last) : null, watching = reps && !reps.includes(R.peer);
    const mineLine = watching ? h("div",{class:"stack center",id:"team-watch"}, h("div",{class:"muted"}, t("teamRep")), h("h2",{}, nm(reps[0]) + " vs " + nm(reps[1])))
                              : h("div",{class:"score-xl center"}, fmt(id, R.scores[last]));
    const c = me === 0 ? rd.c : -rd.c;
    head = [mineLine, rd.done ? verdict(c, "rWin", "rLose", "rDraw") : h("div",{class:"center muted",id:"team-wait"}, t(watching ? "teamWaitDuel" : "teamWaitRound"))];
  }
  const key = match.id + ":" + (over ? "end" : R.scores.length);
  if (R.snd !== key){ R.snd = key; sfx.play(sound) }
  const action = !done ? btn(t("next"), () => { R.sub = "play"; sendProgress(match); redrawRoom() }, "primary big", {id:"next"})
                       : btn(t("toLobby"), () => { R.sub = "lobby"; roomChanged() }, "primary big", {id:"lobby"});
  page(head, over ? h("div",{class:"center muted"}, t("finalRank")) : null, teamTable(match, snap, me), h("div",{class:"row center"}, action, btn(t("quit"), () => go("friend"), "big")));
}
function teamTable(match, snap, me){
  const nm = peer => R.names[peer] || "?";
  const head = h("tr",{}, h("th",{}, t("teamCol")), match.g.map(g => h("th",{}, gname(g))), h("th",{}, t("pts")));
  const rows = [];
  [0, 1].forEach(k => {
    rows.push(h("tr",{class:"trow t" + k + (k === me ? " me" : ""),id:"trow-" + "ab"[k]}, h("td",{}, h("b",{}, t(k ? "teamB" : "teamA")), k === me ? h("span",{class:"tag"}, t("me")) : null),
      snap.rounds.map((rd, i) => { const win = rd.done && (k === 0 ? rd.c > 0 : rd.c < 0); return h("td",{class:win ? "win" : ""}, !rd.done ? "…" : rd.side[k].avg == null ? "–" : fmt(match.g[i], rd.side[k].avg)) }),
      h("td",{class:"num"}, ptsText(snap.pts[k]))));
    teamMembers(match, k).forEach(peer => {
      const sc = snap.scoresOf(peer);
      rows.push(h("tr",{class:"mrow t" + k + (peer === R.peer ? " me" : "")}, h("td",{}, nm(peer)),
        match.g.map((g, i) => { const reps = isDuel(g) ? repsOf(match, i) : null; return h("td",{}, reps && !reps.includes(peer) ? "·" : !sc ? "–" : sc.length > i ? fmt(g, sc[i]) : "…") }), h("td",{})));
    });
  });
  return h("div",{class:"panel tablewrap teamtable"}, h("table",{}, h("thead",{}, head), h("tbody",{}, rows)));
}

/* games/index.js가 게임을 다 불러오면 부른다 */
function boot(){ go("nick"); getRoom() }
