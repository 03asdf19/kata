"use strict";
/* [고정] 화면과 대전 방식 */
/* ---------- 화면 전환 ---------- */
const view = document.getElementById("view"), top_ = document.getElementById("top"), foot_ = document.getElementById("foot");
const APP_VERSION = "1.1";
const TABS = ["practice","ai","friend","ranked"];
const TAB_OF = {practice:"practice", ai:"ai", aiResult:"ai", friend:"friend", challenge:"friend", chIntro:"friend", chBetween:"friend", chResult:"friend", room:"friend", ranked:"ranked", daily:"practice", dailyBetween:"practice", rankedBan:"ranked", rankedDraw:"ranked", rankedRound:"ranked", rankedResult:"ranked", rankedQuit:"ranked"};
let lastTab = store.get("tab", "ai"); if (!TABS.includes(lastTab)) lastTab = "ai";
let screenCtx = makeCtx(), current = ["nick", {}];
function go(name, params={}){
  if (name === "mode") name = lastTab;
  if (current[0] === "room" && name !== "room") leaveRoom();
  screenCtx.dispose(); screenCtx = makeCtx(); current = [name, params];
  if (TABS.includes(name)){ lastTab = name; store.set("tab", name) }
  document.documentElement.lang = state.lang;
  document.title = t("brand");
  drawTop(name); drawGate();
  view.replaceChildren();
  SCREENS[name](params);
  window.scrollTo(0,0);
}
function themeToggle(){
  const g = h("div",{class:"tgl cut",role:"group","aria-label":t("theme")});
  const mark = () => [...g.children].forEach(b => { const on = b.dataset.k === state.theme; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)) });
  [["auto","themeAuto","monitor"],["dark","themeDark","moon"],["light","themeLight","sun"]].forEach(([k, label, icon]) =>
    g.append(h("button",{type:"button",class:"seg","data-k":k,id:"theme-" + k,"aria-label":t(label),title:t(label),onclick:() => { setTheme(k); mark() }}, ico(icon))));
  mark();
  return g;
}
function soundToggle(){
  const b = h("button",{type:"button",class:"seg",id:"sound-btn","aria-label":t("sound"),title:t("sound")});
  const paint = () => { b.replaceChildren(ico(sfx.on ? "sound" : "mute")); b.setAttribute("aria-pressed", String(sfx.on)); b.classList.toggle("on", sfx.on) };
  b.addEventListener("click", () => { sfx.toggle(); paint() });
  paint();
  return h("div",{class:"tgl cut"}, b);
}
/* 위쪽 바의 데일리 칩: 불꽃 + 연속일. 오늘 아직 안 했으면 점이 붙는다 */
function dailyChip(){
  if (!soloIds().length) return null;
  const n = Daily.streak(), done = !!Daily.result();
  return h("button",{type:"button",class:"chip daily" + (n ? " hot" : "") + (done ? " done" : " todo"),id:"dailybtn","aria-label":n ? t("dailyAria",{n}) : t("daily"),title:t("daily"),onclick:() => go("daily")},
    ico("flame"), h("span",{class:"dl"}, t("daily")), n ? h("b",{class:"num"}, String(n)) : null);
}
/* 화면 맨 아래 줄: 개인정보·이용안내 링크와 버전. 게임 중에는 감춘다 */
function drawFoot(){
  foot_.hidden = false;
  foot_.replaceChildren(h("a",{href:"privacy.html",target:"_blank",rel:"noopener",id:"privacy-link"}, t("footPrivacy")), h("span",{}, " · "), h("span",{}, t("brand") + " v" + APP_VERSION));
}
function drawTop(name){
  drawFoot();
  const tab = TAB_OF[name] || (TABS.includes(name) ? name : null), inner = h("div",{class:"top-in"});
  if (name === "nick") inner.append(h("span"), h("span"), h("div",{class:"tools"}, themeToggle()));
  else inner.append(
    h("button",{type:"button",class:"brand",id:"brand",onclick:() => go("mode")}, logo(), h("span",{}, t("brand"))),
    h("nav",{class:"tabs","aria-label":t("modeNav")}, TABS.map(k => h("button",{type:"button",class:"ntab" + (k === tab ? " on" : ""),id:"tab-" + k,"aria-current":k === tab ? "page" : null,onclick:() => go(k)}, t(k)))),
    h("div",{class:"tools"},
      dailyChip(),
      h("button",{type:"button",class:"chip",id:"nickbtn","aria-label":t("editNick"),title:t("editNick"),onclick:() => go("nick",{edit:true})}, logo(), h("span",{class:"tx"}, state.nick)),
      name === "lang" ? null : h("button",{type:"button",class:"chip",id:"langbtn","aria-label":t("changeLang"),title:t("changeLang"),onclick:() => go("lang",{back:true})}, ico("globe"), h("span",{class:"tx"}, LANGS[state.lang])),
      soundToggle(), themeToggle()));
  top_.replaceChildren(inner);
}
/* 게임 중에는 위쪽 바를 얇게: 나가기 · 게임 이름 · 모드 · 테마 */
function drawGameTop(title, sub, quitTo){
  foot_.hidden = true;
  top_.replaceChildren(h("div",{class:"top-in game"},
    h("div",{class:"tl"}, h("button",{type:"button",class:"btn",id:"quit",onclick:() => go(quitTo)}, ico("back"), t("quit"))),
    h("div",{class:"tc"}, h("b",{}, title), sub ? [h("i",{class:"sep"}), h("span",{class:"muted"}, sub)] : null),
    h("div",{class:"tools"}, soundToggle(), themeToggle())));
}
function drawGate(){
  document.getElementById("gate").replaceChildren(logo(), h("h2",{}, t("pcTitle")), h("p",{class:"muted"}, t("pcDesc")), btn(t("pcAnyway"), () => document.body.classList.add("gate-ok")));
}
const page = (...kids) => view.append(h("div",{class:"stack pg"}, kids));
const back = to => btn(t("back"), () => go(to), "ghost back");

/* 한 라운드 플레이 */
function playRound({id, seed, label, quitTo, side, duel, onReport, onDone}){
  const hud = h("div",{class:"hud","aria-live":"polite"}), stage = h("div",{class:"arena"});
  drawGameTop(gname(id), label, quitTo);
  page(side || null, hud, stage);
  sfx.play("go");
  runGame(id, {stage, hud, ctx:screenCtx, seed, duel, report: r => onReport && onReport(r), finish:onDone});
}
function lane(name, mine){
  const bar = h("i"), st = h("span",{class:"state"});
  const el = h("div",{class:"lane" + (mine ? " me" : "")}, h("span",{class:"who"}, name), h("div",{class:"track"}, bar), st);
  return {el, set(f, text){ bar.style.width = Math.round(Math.max(0, Math.min(1, f || 0))*100) + "%"; st.textContent = text || "" }};
}
function scoreTable(games, players){
  const head = h("tr",{}, h("th",{}, t("rankCol")), games.map(g => h("th",{}, gname(g))), h("th",{}, t("pts")));
  const rows = players.map(p => h("tr",{class:p.me ? "me" : ""}, h("td",{}, p.name),
    games.map((g,i) => h("td",{class: p.scores[i] != null && players.every(o => o === p || compare(g, p.scores[i], o.scores[i]) > 0) ? "win" : ""}, fmt(g, p.scores[i]))),
    h("td",{class:"num"}, p.pts)));
  return h("div",{class:"panel tablewrap"}, h("table",{}, h("thead",{}, head), h("tbody",{}, rows)));
}
/* 라운드마다 이긴 상대 수만큼 점수, 비기면 0.5 */
function rank(games, players){
  players.forEach(p => p.pts = games.reduce((sum,g,i) => sum + players.reduce((s,o) => {
    if (o === p || (p.scores[i] == null && o.scores[i] == null)) return s;
    const c = compare(g, p.scores[i], o.scores[i]); return s + (c > 0 ? 1 : c === 0 ? .5 : 0) }, 0), 0));
  return [...players].sort((a,b) => b.pts - a.pts);
}
function verdict(c, win="mWin", lose="mLose", draw="mDraw"){ return h("div",{class:"verdict " + (c > 0 ? "w" : c < 0 ? "l" : "d")}, t(c > 0 ? win : c < 0 ? lose : draw)) }
const defaultChoice = (pool=IDS) => pool.length >= 3 ? "random" : pool[0];
function gameSelect(chosen, onPick, pool=IDS){
  if (!pool.length) return h("p",{class:"muted"}, t("noGames"));
  const wrap = h("div",{class:"row",role:"group","aria-label":t("pickGame")});
  [...(pool.length >= 3 ? ["random"] : []), ...pool].forEach(id => wrap.append(btn(id === "random" ? t("random3") : gname(id), e => { onPick(id); [...wrap.children].forEach(b => b.setAttribute("aria-pressed", String(b === e.currentTarget))) }, "", {"aria-pressed": String(id === chosen)})));
  return wrap;
}
const pickGames = (c, pool=IDS) => c === "random" ? shuffle([...pool], Math.random).slice(0,3) : [c];
/* 체크한 게임 풀에서 n라운드 분량을 뽑는다. 한 바퀴 다 돌기 전에는 겹치지 않고, 바퀴가 바뀔 때 같은 게임이 연달아 나오지 않게 */
function drawGames(pool, n, rand=Math.random){
  const out = []; let bag = [];
  while (pool.length && out.length < n){
    if (!bag.length){ bag = shuffle([...pool], rand); if (out.length && bag.length > 1 && bag[0] === out[out.length-1]) bag.push(bag.shift()) }
    out.push(bag.shift());
  }
  return out;
}
function saveBest(id, score){
  const rank = Board.add(id, score);   /* 최고 기록을 고치기 전에 */
  const old = state.best[id], better = old == null || compare(id, score, old) > 0;
  if (better){ state.best[id] = score; store.set("best", state.best); try{ if (Board.remote) Board.remote.submit(id, score) }catch(e){} }
  return {old, better, rank};
}

/* ---------- AI 기준선 표시 ---------- */
const pipsEl = n => n == null ? null : h("span",{class:"pips",role:"img","aria-label":n ? t("gradeAt",{d:t(BASE_KEYS[n-1])}) : t("gradeLow")}, [0,1,2].map(k => h("i",{class:k < n ? "on" : null})));
/* 왼쪽 패널: 쉬움/보통/어려움 AI 평균. 내 최고 기록이 넘은 칸에는 표시 */
function baseBlock(id){
  const b = baseline(id); if (!b) return null;
  const mine = state.best[id];
  return h("div",{class:"base",id:"base"}, h("span",{class:"muted"}, t("base")), h("div",{class:"bcells"}, b.map(x => {
    const beat = mine != null && compare(id, mine, x.v) >= 0;
    return h("div",{class:"bc" + (beat ? " beat" : "")}, h("span",{}, t(x.k)), h("b",{class:"num"}, fmt(id, x.v)), beat ? ico("check") : null);
  })));
}
/* 기록판: 솔로 게임은 [내 기록 | 전체 순위] 탭, 대결 게임은 AI와의 전적 숫자만.
   전체 순위는 서버(로그인)가 있을 때만 열린다: Board.remote */
function boardBlock(id){
  if (id === "random") return null;
  const duel = isDuel(id), box = h("div",{class:"brd",id:"lb"});
  if (duel){
    const r = Board.rec(id), n = r.w + r.l + r.d;
    box.append(h("div",{class:"brdhead"}, h("span",{class:"muted"}, t("recTitle"))),
      n ? h("div",{class:"recline"}, h("b",{class:"num",id:"rec-line"}, t("recLine", r)), h("span",{class:"muted",id:"rec-rate"}, t("recRate",{p:Math.round(r.w / n * 100)})))
        : h("div",{class:"muted brdnote",id:"rec-none"}, t("recNone")));
    return box;
  }
  const body = h("div",{class:"brdbody",id:"lb-body"}), global = Board.global();
  let tab = "mine", more = false, seq = 0;
  const mineBtn = btn(t("lbMine"), () => { tab = "mine"; paint() }, "", {id:"lb-mine"});
  const allBtn = btn(t("lbAll"), () => { tab = "all"; paint() }, "", {id:"lb-all","aria-disabled":String(!global),title:global ? null : t("lbLocked")});
  const dateOf = d => d ? new Date(d).toLocaleDateString(state.lang, {month:"numeric", day:"numeric"}) : "–";
  const note = (txt, nid) => h("div",{class:"muted brdnote",id:nid}, txt);
  const mineRows = () => {
    const list = Board.list(id);
    if (!list.length) return [note(t("lbEmpty"), "lb-empty")];
    const shown = more ? list : list.slice(0, 5);
    const out = [h("ol",{class:"brdlist",id:"lb-list"}, shown.map((x, i) => h("li",{class:"brdrow" + (i === 0 ? " first" : "")},
      h("span",{class:"rk num"}, String(i + 1)), h("b",{class:"num"}, fmt(id, x.s)), h("span",{class:"muted dt"}, dateOf(x.d)))))];
    if (list.length > 5) out.push(btn(t(more ? "lbLess" : "lbMore"), () => { more = !more; paint() }, "ghost brdmore", {id:"lb-more"}));
    return out;
  };
  /* 참여 전: 무엇이 올라가는지 알려 주고 동의를 받는다. 동의 전에는 서버와 아무것도 주고받지 않는다 */
  const joinCard = () => {
    const err = h("div",{class:"err",id:"lb-join-err",role:"alert"});
    const yes = btn(t("lbJoinYes"), () => {
      yes.disabled = true; err.textContent = "";
      Board.remote.join().then(() => { if (tab === "all") paint() }, () => { yes.disabled = false; err.textContent = t("lbFail") });
    }, "primary", {id:"lb-join-yes"});
    return h("div",{class:"brdjoin",id:"lb-join"}, h("p",{class:"brdnote"}, t("lbJoinText")),
      h("div",{class:"brdjoinrow"}, yes, h("a",{class:"muted",href:"privacy.html",target:"_blank",rel:"noopener",id:"lb-join-privacy"}, t("footPrivacy"))), err);
  };
  /* 참여 중: 순위표 아래의 "참여 해제·내 서버 기록 삭제" (두 번 눌러야 지워진다) */
  const leaveRow = () => {
    let armed = false; const err = h("div",{class:"err",id:"lb-leave-err",role:"alert"});
    const b = btn(t("lbLeave"), () => {
      if (!armed){ armed = true; b.textContent = t("lbLeaveSure"); b.classList.add("danger"); return }
      b.disabled = true; err.textContent = "";
      Board.remote.leave().then(() => { if (tab === "all") paint() }, () => { b.disabled = false; armed = false; b.textContent = t("lbLeave"); b.classList.remove("danger"); err.textContent = t("lbFail") });
    }, "ghost brdmore", {id:"lb-leave"});
    return h("div",{class:"brdleave"}, b, err);
  };
  const globalRows = r => {
    if (!r.top.length && !r.me) return [note(t("lbEmpty"), "lb-empty")];
    return [h("ol",{class:"brdlist",id:"lb-global"}, r.top.map((x, i) => h("li",{class:"brdrow" + (x.me ? " me" : "")},
        h("span",{class:"rk num"}, String(i + 1)), h("span",{class:"nm"}, x.name), h("b",{class:"num"}, fmt(id, x.score))))),
      h("div",{class:"brdme",id:"lb-me"}, r.me ? [h("span",{class:"muted"}, t("lbMine")), h("b",{class:"num"}, fmt(id, r.me.score)),
        h("span",{class:"pct",id:"lb-pct"}, t("lbPct",{p:Board.pct(r.me.rank, r.me.total)})), h("span",{class:"muted"}, t("lbPlace",{n:r.me.rank}) + " / " + r.me.total)]
        : h("span",{class:"muted"}, t("lbEmpty")))];
  };
  function paint(){
    mineBtn.setAttribute("aria-pressed", String(tab === "mine")); allBtn.setAttribute("aria-pressed", String(tab === "all"));
    box.setAttribute("data-tab", tab);   /* 전체 순위를 볼 때는 그림 칸을 접어서 10위까지 한눈에 */
    if (tab === "mine") return body.replaceChildren(...mineRows());
    if (!global) return body.replaceChildren(note(t("lbLocked"), "lb-locked"));
    if (Board.remote.joined && !Board.remote.joined()) return body.replaceChildren(joinCard());   /* joined가 없는 간단한 remote는 항상 참여한 것으로 본다 */
    const my = ++seq; body.replaceChildren(note(t("lbLoading"), "lb-loading"));
    Board.fetch(id).then(r => { if (my === seq && tab === "all") body.replaceChildren(...globalRows(r), ...(Board.remote.leave ? [leaveRow()] : [])) },
      () => { if (my === seq && tab === "all") body.replaceChildren(note(t("lbFail"), "lb-fail")) });
  }
  box.append(h("div",{class:"brdhead"}, h("span",{class:"muted"}, t("lbTitle")), h("div",{class:"brdseg",role:"group","aria-label":t("lbTitle")}, mineBtn, allBtn)), body);
  paint();
  return box;
}
/* 결과 화면: 이번 기록의 등급과 다음 목표 */
function gradeLine(id, score){
  const b = baseline(id); if (!b) return null;
  const n = grade(id, score), next = b.find(x => compare(id, score, x.v) < 0);
  return h("div",{class:"gline",id:"gradeline"}, pipsEl(n), h("b",{}, n ? t("gradeAt",{d:t(b[n-1].k)}) : t("gradeLow")),
    next ? h("span",{class:"muted"}, t("nextGoal",{d:t(next.k), s:fmt(id, next.v), g:fmt(id, Math.abs(score - next.v))})) : null);
}

/* 결과 화면: 이번 판 상세 기록 (게임이 g.detail로 넘긴 것). 없으면 아무것도 안 그린다 */
const DETAIL_LABEL = {acc:"dAcc", hits:"dHits", miss:"dMiss", avg:"dAvg", best:"dBest", worst:"dWorst", time:"dTime", last:"dLast", hold:"dHold"};
const DETAIL_FMT = {
  acc: x => Math.round(x.v * 100) + "%",
  hits: x => x.of != null ? `${x.v} / ${x.of}` : String(x.v),
  miss: x => String(x.v),
  avg: x => Math.round(x.v) + "ms",
  best: x => Math.round(x.v) + "ms",
  worst: x => Math.round(x.v) + "ms",
  time: x => x.v.toFixed(2) + t("dSec"),
  last: x => x.of != null ? `${x.v} / ${x.of}` : String(x.v),
  hold: x => x.v.toFixed(1) + t("dSec")
};
function detailBlock(){
  const d = takeDetail(); if (!d) return null;
  const chips = d.stats.map(x => h("div",{class:"dstat","data-k":x.k || "custom"},
    h("span",{class:"muted"}, x.k ? t(DETAIL_LABEL[x.k]) : x.label), h("b",{class:"num"}, x.k ? DETAIL_FMT[x.k](x) : x.value)));
  let series = null;
  if (d.series){
    const vs = d.series.values, max = Math.max(...vs), min = Math.min(...vs), high = d.series.better === "high";
    const good = high ? max : min, bad = high ? min : max;
    const unit = d.series.unit, round = v => String(Math.round(v * 10) / 10) + unit;
    const bars = h("div",{class:"dbars",id:"detail-bars",role:"img","aria-label":`${t("dBest")} ${round(good)} · ${t("dWorst")} ${round(bad)}`},
      vs.map(v => { const b = h("i",{class:good !== bad && v === good ? "best" : good !== bad && v === bad ? "worst" : null, title:round(v)}); b.style.height = Math.max(8, max > 0 ? v / max * 100 : 8) + "%"; return b }));
    series = h("div",{class:"dseries"}, h("span",{class:"muted"}, d.series.label || t("dEach")), bars);
  }
  return h("div",{class:"detail",id:"detail"}, h("div",{class:"dhead muted"}, t("dTitle")), chips.length ? h("div",{class:"dstats"}, chips) : null, series);
}

/* ---------- 데일리 챌린지: 날짜가 시드. 같은 날짜면 누구에게나 같은 3게임, 같은 문제 ---------- */
const pad2 = n => String(n).padStart(2, "0");
const dayKey = (d=new Date()) => `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`;
const dayShift = (key, n) => { const [y, m, d] = key.split("-").map(Number); return dayKey(new Date(y, m-1, d+n)) };
const strSeed = s => { let a = 2166136261; for (const c of s) a = Math.imul(a ^ c.codePointAt(0), 16777619); return a >>> 0 };
const Daily = {
  data(){ const d = store.get("daily", null); return d && typeof d === "object" && d.days && typeof d.days === "object" ? d : {streak:0, best:0, last:"", days:{}} },
  plan(key=dayKey()){
    const pool = soloIds(), seed = strSeed("chalna-daily-" + key);
    return {key, seed, games:shuffle([...pool], rng(seed)).slice(0, Math.min(3, pool.length))};
  },
  /* 그날 처음 끝까지 한 기록. 저장된 게 이상하면 없는 걸로 */
  result(key=dayKey()){ const r = Daily.data().days[key]; return r && Array.isArray(r.g) && Array.isArray(r.s) && r.g.length && r.g.length === r.s.length && r.s.every(validScore) ? r : null },
  /* 어제나 오늘까지 이어졌을 때만 연속일이 살아 있다 */
  streak(){ const d = Daily.data(), today = dayKey(); return d.last === today || d.last === dayShift(today, -1) ? (d.streak | 0) : 0 },
  save(plan, scores){
    const d = Daily.data(); if (d.days[plan.key]) return;
    d.days[plan.key] = {g:plan.games, s:scores};
    d.streak = d.last === dayShift(plan.key, -1) ? (d.streak | 0) + 1 : d.last === plan.key ? (d.streak | 0) : 1;
    d.last = plan.key; d.best = Math.max(d.best | 0, d.streak);
    const keys = Object.keys(d.days).sort(); while (keys.length > 30) delete d.days[keys.shift()];
    store.set("daily", d);
  }
};
/* 공유용 글: 게임 이름, 기록, 기준선 점 */
function dailyText(plan, res, streak){
  return [`${t("brand")} · ${t("daily")} ${plan.key.slice(5).replace("-", "/")} 🔥${streak}`,
    ...plan.games.map((id, i) => { const g = grade(id, res.s[i]); return `${gname(id)} ${fmt(id, res.s[i])}${g == null ? "" : " " + pips(g)}` })].join("\n");
}

/* ---------- 로비 부품: 왼쪽 패널(고른 게임 정보 + 이 모드에 필요한 버튼) · 오른쪽 목록 ---------- */
function lobby(side, ...main){
  view.append(h("div",{class:"lobby"}, h("aside",{class:"lside"}, side), h("section",{class:"lmain"}, main)));
}
function infoBlock(id){
  const rand = id === "random", well = h("div",{class:"well cut"});
  if (rand) well.append(ico("shuffle","big"));
  else if (GAMES[id].icon) well.innerHTML = `<svg viewBox="0 0 150 76" aria-hidden="true">${GAMES[id].icon}</svg>`;
  else well.append(h("span",{class:"mid"}, [...gname(id)][0]));
  const tags = h("div",{class:"tags"});
  if (rand) tags.append(h("span",{class:"tag"}, t("rand3Badge")));
  else { tags.append(h("span",{class:"tag"}, t(CAT_KEY[catOf(id)]))); if (isDuel(id)) tags.append(h("span",{class:"tag"}, t("duelTag"))) }
  return [well, h("div",{class:"info"}, h("h2",{}, rand ? t("random3") : gname(id)), tags, h("p",{}, rand ? t("random3Desc") : gdesc(id)))];
}
/* 게임 목록. checked(Set)를 주면 체크 목록, 아니면 하나만 고르는 목록. 위/아래 화살표로 옮기고 Enter로 시작 */
function gameBrowser({pool=IDS, random=false, sel=null, checked=null, best=false, search=false, bulk=true, extra=null, memo={}, onSelect, onStart, onCheck}){
  const multi = !!checked;
  memo.cat = memo.cat || "all"; memo.q = memo.q || "";
  const list = h("div",{class:"glist",role:multi ? "group" : "listbox","aria-label":t("pickGame")});
  const tabs = h("div",{class:"cats",role:"tablist","aria-label":t("catLabel")});
  const cats = CATS.filter(c => pool.some(id => catOf(id) === c));
  const rows = new Map();
  const q = () => memo.q.trim().toLowerCase();
  const match = id => !q() || (gname(id) + " " + gdesc(id) + " " + (GAMES[id].text[state.lang].alias || "")).toLowerCase().includes(q());
  const visible = () => pool.filter(id => (memo.cat === "all" || catOf(id) === memo.cat) && match(id));
  const bestOf = id => state.best[id] == null ? "–" : fmt(id, state.best[id]);
  function pick(id){ sel = id; paint(); onSelect && onSelect(id) }
  function toggle(id){ if (checked.has(id)) checked.delete(id); else checked.add(id); paint(); onCheck && onCheck() }
  function key(e, id){
    const order = [...list.querySelectorAll(".gr")], i = order.indexOf(e.currentTarget);
    if (e.key === "ArrowDown" || e.key === "ArrowUp"){
      e.preventDefault();
      const n = order[Math.max(0, Math.min(order.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
      n.focus(); if (!multi) n.click();
    } else if (e.key === "Enter" && !multi){ e.preventDefault(); pick(id); onStart && onStart() }
  }
  function makeRow(id){
    const rand = id === "random";
    return h("button",{type:"button",class:"gr",id:"g-" + id,role:multi ? "checkbox" : "option",onclick:() => multi ? toggle(id) : pick(id),ondblclick:() => { if (!multi){ pick(id); onStart && onStart() } },onkeydown:e => key(e, id)},
      multi ? h("span",{class:"box"}, ico("check")) : null, gicon(id), h("span",{class:"nm"}, rand ? t("random3") : gname(id)),
      rand ? h("span",{class:"bd"}, t("rand3Badge")) : isDuel(id) ? h("span",{class:"bd"}, t("duelBadge")) : null,
      h("span",{class:"sp"}), best && !rand ? h("span",{class:"bs"}, bestOf(id)) : null, multi ? null : ico("next","chev"));
  }
  function paint(){
    rows.forEach((el, id) => {
      const on = multi ? checked.has(id) : id === sel;
      el.classList.toggle("on", !multi && on);
      el.setAttribute(multi ? "aria-checked" : "aria-selected", String(on));
    });
  }
  function render(){
    tabs.replaceChildren(...["all", ...cats].map(c => h("button",{type:"button",role:"tab",class:"cat" + (c === memo.cat ? " on" : ""),"aria-selected":String(c === memo.cat),
      onclick:() => { memo.cat = c; render(); tabs.querySelector(".cat.on").focus() }}, t(CAT_KEY[c]), h("span",{class:"n"}, pool.filter(id => c === "all" || catOf(id) === c).length))));
    rows.clear(); const kids = [], add = id => { const el = makeRow(id); rows.set(id, el); kids.push(el) };
    if (random && memo.cat === "all" && !q()) add("random");
    const shown = visible();
    (memo.cat === "all" ? cats : [memo.cat]).forEach(c => {
      const ids = shown.filter(id => catOf(id) === c); if (!ids.length) return;
      if (memo.cat === "all" && cats.length > 1) kids.push(h("div",{class:"gh"}, t(CAT_KEY[c])));
      ids.forEach(add);
    });
    if (!rows.size) kids.push(h("p",{class:"muted empty",role:"status"}, t("noMatch")));
    list.replaceChildren(...kids); paint();
  }
  const input = search ? h("input",{class:"field sm",type:"search",id:"gsearch",autocomplete:"off",placeholder:t("searchPh"),"aria-label":t("searchPh"),value:memo.q,oninput:() => { memo.q = input.value; render() }}) : null;
  const setAll = on => () => { visible().forEach(id => on ? checked.add(id) : checked.delete(id)); paint(); onCheck && onCheck() };
  const tools = h("div",{class:"gtools"}, search ? [input, ...(bulk ? [btn(t("selAll"), setAll(true), "", {id:"sel-all"}), btn(t("selNone"), setAll(false), "", {id:"sel-none"})] : [])] : null, extra);
  render();
  return {el: h("div",{class:"gb"}, h("div",{class:"ghead"}, tabs, tools), list), paint, get sel(){ return sel }};
}

/* ---------- 로컬 랭크 부품 ---------- */
const TIER_COLORS = ["#c07a4a","#aeb7c4","#e0b13c","#3fb8a8","#5a8cff","#b45be6","#f2c94c"];
/* 티어 문장 (임시 그림): 방패 + 갈매기 줄, 마스터부터 보석, 챌린저는 겹테두리. tier가 null이면 배치 중(물음표) */
function emblem(tier){
  const none = tier == null, c = none ? "var(--arena-muted)" : TIER_COLORS[tier], n = none ? 0 : [1,1,2,2,3,2,2][tier];
  const y0 = 56 - (n - 1) * 8 + (tier >= 5 ? 6 : 0);
  const chev = Array.from({length:n}, (_, i) => { const y = y0 + i * 16; return `<path d="M44 ${y}L60 ${y + 14}L76 ${y}" style="fill:none;stroke:${c};stroke-width:5;stroke-linecap:square"/>` }).join("");
  const gem = tier >= 5 ? `<path d="M60 26L69 36L60 46L51 36Z" style="fill:${c}"/>` : "";
  const ring = tier === 6 ? `<path d="M60 2L113 20V66L60 118L7 66V20Z" style="fill:none;stroke:${c};stroke-width:2;opacity:.6"/>` : "";
  const q = none ? `<text x="60" y="78" text-anchor="middle" style="font:900 54px var(--f-display);fill:${c}">?</text>` : "";
  const el = h("span",{class:"emb",role:"img","aria-label":none ? t("rkUnranked") : tierName(tier)});
  el.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true">${ring}<path d="M60 8L106 24V64L60 112L14 64V24Z" style="fill:color-mix(in srgb,${c} 22%,transparent);stroke:${c};stroke-width:4;stroke-linejoin:miter${none ? ";stroke-dasharray:8 6" : ""}"/>${chev}${gem}${q}</svg>`;
  return el;
}
const dpText = dp => (dp > 0 ? "+" : dp < 0 ? "−" : "±") + Math.abs(dp) + " " + t("lp");
/* 단계 안 점수(LP)와 다음 단계까지 막대 */
function lpBlock(pts){
  const info = rankInfo(pts), top = info.next == null;
  const fill = top ? 1 : clampN((pts - info.floor) / (info.next - info.floor), 0, 1);
  return h("div",{class:"lp",id:"rk-lp"},
    h("div",{class:"lprow"}, h("b",{class:"num"}, info.lp + " " + t("lp")), h("span",{}, top ? t("rkTopTier") : t("rkNext",{t:rankName(rankInfo(info.next)), n:info.next - pts}))),
    h("div",{class:"lpbar"}, h("i",{style:`width:${Math.round(fill * 100)}%`})));
}
function histRow(x){
  return h("div",{class:"hrow"},
    h("span",{class:"res " + x.r}, t({w:"rkW", l:"rkL", d:"rkD"}[x.r])),
    h("span",{class:"hs num"}, x.f ? t("forfeit") : `${x.rw} : ${x.rl}`),
    h("span",{class:"ho"}, t("opp") + " " + rankName(rankInfo(x.opp))),
    h("span",{class:"hd num" + (x.pl ? "" : x.dp > 0 ? " up" : x.dp < 0 ? " dn" : "")}, x.pl ? t("rkPl") : dpText(x.dp)));
}
/* 경기가 끝난 뒤 티어 변화 카드. 배치 중에는 점수 변화를 숨기고 진행만 보여 준다 */
function rkDelta(rec){
  const a = rec.after, b = rec.before, hide = rec.placing && !rec.placed;
  const promo = !rec.placing && a.floor > b.floor, demo = !rec.placing && a.floor < b.floor;
  const banner = promo ? ["up", t("rkPromo",{r:rankName(a)}), "rk-promo"] : demo ? ["dn", t("rkDemo",{r:rankName(a)}), "rk-demo"] : rec.placed ? ["up", t("rkPlaced",{r:rankName(a)}), "rk-placed"] : null;
  return h("div",{class:"panel rkdelta",id:"rk-delta"}, emblem(hide ? null : a.tier),
    h("div",{class:"stack",style:"gap:8px;flex:1;min-width:0"},
      h("b",{class:"rkname"}, hide ? t("rkUnranked") : rankName(a)),
      hide ? h("span",{class:"muted"}, t("rkPlaceProg",{n:rec.n, m:RANKED.place}))
           : [rec.placed ? null : h("div",{class:"dp " + (rec.dp > 0 ? "up" : rec.dp < 0 ? "dn" : ""),id:"rk-dp"}, dpText(rec.dp)), lpBlock(a.floor + a.lp)],
      banner ? h("div",{class:"rkbanner " + banner[0],id:banner[2]}, banner[1]) : null));
}
const rkTally = m => { const res = m.mine.map((s, k) => compare(m.games[k], s, m.theirs[k])); return {res, w:res.filter(x => x > 0).length, l:res.filter(x => x < 0).length} };
/* 밴 개수: 규칙대로 2개, 게임이 모자라면 줄인다 (5라운드 분량이 남아야 하니까) */
const rkBanN = () => Math.max(0, Math.min(RANKED.ban, Math.floor((IDS.length - RANKED.rounds) / 2)));
/* 밴이 끝난 뒤: AI 밴, 출제 게임, 시드를 정한 경기 계획 */
function rkPlan(opp, mine){
  const ai = shuffle(IDS.filter(id => !mine.includes(id)), Math.random).slice(0, rkBanN());
  const pool = IDS.filter(id => !mine.includes(id) && !ai.includes(id));
  return {opp, bans:{me:mine, ai}, games:drawGames(pool.length ? pool : IDS, RANKED.rounds), seed:newSeed(), mine:[], theirs:[]};
}
/* 밴을 확정하면 경기가 시작된 것으로 치고 기록해 둔다. 끝내지 않고 나가면 기권패 */
function rkCommit(opp, mine){ const plan = rkPlan(opp, mine); Rank.begin(opp.rating); go("rankedDraw", plan) }
function rkStart(){ const opp = Rank.opponent(); if (rkBanN() > 0) go("rankedBan", {opp}); else rkCommit(opp, []) }
let rkActive = null;     /* 진행 중인 경기 상태: 나가기 확인 화면이 읽는다 */

/* 혼자 점수 겨루는 게임에서 내 막대와 AI 막대. AI 기록(ai)은 미리 정해 두고, 내 진행에 맞춰 같이 달린다 */
function aiLanes(id, ai, ctx, aiName){
  const mineL = lane(state.nick, true), aiL = lane(aiName, false);
  mineL.set(0, ""); aiL.set(0, t("aiWait"));
  const how = GAMES[id].ai; let running = false, first = null;
  function onReport(r){
    mineL.set(r.frac, "");
    if (how.duration){            /* 시간 재는 게임: AI 막대가 실시간으로 달린다 */
      if (!r.started || running) return;
      running = true; const total = Math.max(1, how.duration(ai)), t0 = performance.now();
      const tick = () => { const f = Math.min(1,(performance.now()-t0)/total); aiL.set(f, f >= 1 ? t("aiDone",{s:fmt(id,ai)}) : how.steps ? Math.floor(f*how.steps) + " / " + how.steps : Math.floor(f*100) + "%") };
      tick(); ctx.every(tick, 80);
    } else if (r.level != null){  /* 단계 올리는 게임: AI가 자기 기록까지 따라온다 */
      if (first == null) first = r.level;
      aiL.set((Math.min(r.level, ai) - first)/10, r.level > ai ? t("aiOut",{s:fmt(id,ai)}) : t("aiTrying"));
    } else if (r.frac > 0){       /* 그 밖: 내 진행에 맞춰 함께 간다 */
      aiL.set(r.frac, r.frac >= 1 ? t("aiDone",{s:fmt(id,ai)}) : how.tick ? how.tick(ai) : t("aiTrying"));
    }
  }
  return {side:h("div",{class:"lanes"}, mineL.el, aiL.el), onReport};
}

/* ---------- 화면들 ---------- */
const SCREENS = {
  nick(p){
    const mine = h("span",{class:"a"}, state.nick || t("me"));
    const err = h("div",{class:"err",role:"alert"});
    const input = h("input",{class:"field",id:"nick",maxlength:"12",autocomplete:"off",placeholder:t("nickPh"),"aria-label":t("nickTitle"),value:state.nick,
      oninput:() => { mine.textContent = input.value.trim() || t("me"); err.textContent = "" }});
    view.append(h("div",{class:"hero"},
      logo(), h("div",{}, h("h1",{}, t("brand")), h("p",{class:"muted"}, t("tagline"))),
      h("h2",{}, t("nickTitle")),
      h("form",{class:"nickform",onsubmit:e => { e.preventDefault(); const v = input.value.trim(); if ([...v].length < 2){ err.textContent = t("nickErr"); return input.focus() } state.nick = v; store.set("nick", v); try{ if (Board.remote) Board.remote.sync() }catch(e){} go(p && p.edit ? "mode" : "lang") }},
        input, h("button",{type:"submit",class:"btn primary big"}, t("confirm"))),
      err,
      h("div",{class:"vsline","aria-hidden":"true"}, mine, h("i",{}, "VS"), h("span",{class:"b"}, "???"))
    ));
    input.focus({preventScroll:true});
  },
  lang(p){
    const sample = {ko:"시작", zh:"开始", ja:"スタート", en:"Start"};
    view.append(h("div",{class:"hero"}, h("h1",{}, t("langTitle")),
      h("div",{class:"grid",style:"width:100%;max-width:1000px"}, Object.entries(LANGS).map(([k,v]) => h("button",{type:"button",class:"tile lang",lang:k,"aria-pressed":String(k === state.lang),onclick:() => { state.lang = k; store.set("lang", k); go("mode") }}, h("b",{}, v), h("span",{class:"muted"}, sample[k])))),
      btn(t("back"), () => go(p && p.back ? "mode" : "nick"), "ghost")));
  },
  practice(){
    if (!IDS.length) return page(h("div",{class:"panel muted"}, t("noGames")));
    let sel = store.get("pp", null); if (!IDS.includes(sel)) sel = IDS[0];
    const slot = h("div",{class:"slot"}), bestEl = h("div",{class:"bestrow"});
    const start = () => { store.set("pp", sel); go("play",{id:sel}) };
    const paintSide = () => {
      slot.replaceChildren(...[...infoBlock(sel), baseBlock(sel), boardBlock(sel)].filter(Boolean));
      bestEl.replaceChildren(h("span",{class:"muted"}, t("best")), h("b",{class:"num",id:"best-now"}, state.best[sel] == null ? t("none") : fmt(sel, state.best[sel])));
    };
    const warmBtn = btn(t("warm"), () => go("warm", {games:pickGames("random", soloIds()), scores:[]}), "", {id:"warm-start",disabled:!soloIds().length});
    warmBtn.prepend(ico("play"));
    const gb = gameBrowser({sel, best:true, extra:warmBtn, onSelect:id => { sel = id; paintSide() }, onStart:start});
    paintSide();
    lobby([slot, h("div",{class:"actions"}, bestEl, h("button",{type:"button",class:"btn primary cta",id:"p-start",onclick:start}, h("span",{}, t("start")), h("kbd",{class:"kbd"}, "Enter")))], gb.el);
  },
  play({id}){
    const seed = newSeed(), duel = isDuel(id) ? aiRival(id, "normal", seed, screenCtx) : null;
    playRound({id, seed, duel, label:t("practice") + (duel ? " · vs " + duel.name : ""), quitTo:"practice", onDone:(score, theirs) => {
      const {old, better, rank} = saveBest(id, score);
      if (duel) Board.record(id, compare(id, score, theirs));
      sfx.play(duel ? (compare(id, score, theirs) > 0 ? "win" : compare(id, score, theirs) < 0 ? "lose" : "draw") : better && old != null ? "best" : "finish");
      drawTop("practice"); view.replaceChildren();
      const again = btn(t("retry"), () => go("play",{id}), "primary big");
      page(h("div",{class:"panel stack center"}, h("h2",{}, gname(id)),
        duel ? [verdict(compare(id, score, theirs)), h("div",{class:"muted"}, `${state.nick} vs ${duel.name}`)] : null,
        h("div",{class:"score-xl",id:"score"}, duel ? `${score} : ${theirs}` : fmt(id, score)),
        duel ? null : gradeLine(id, score),
        duel ? null : detailBlock(),
        better && old != null ? h("div",{class:"mid"}, t("newBest")) : h("div",{class:"muted"}, t("best") + " " + fmt(id, state.best[id])),
        duel ? h("div",{class:"muted",id:"rec-now"}, t("recTitle") + " " + t("recLine", Board.rec(id))) : rank ? h("div",{class:"muted",id:"lb-rank"}, t("lbRankLine",{n:rank})) : null,
        h("div",{class:"row center"}, again, btn(t("toList"), () => go("practice"), "big"))));
      again.focus({preventScroll:true});
    }});
  },
  /* 손 풀기: 혼자 하는 게임 3개를 이어서 */
  warm(c){
    const i = c.scores.length, id = c.games[i];
    playRound({id, seed:newSeed(), label:t("warmLabel") + " · " + t("round",{i:i+1,n:c.games.length}), quitTo:"practice", onDone:score => {
      saveBest(id, score);
      const scores = [...c.scores, score], last = scores.length === c.games.length;
      sfx.play(last ? "best" : "finish");
      drawTop("practice"); view.replaceChildren();
      const next = btn(last ? t("again") : t("next"), () => go("warm", last ? {games:pickGames("random", soloIds()), scores:[]} : {...c, scores}), "primary big", {id:"next"});
      page(h("div",{class:"panel stack center"},
        last ? h("h2",{}, t("warmDone")) : h("h2",{}, gname(id)),
        last ? h("div",{class:"tablewrap"}, h("table",{}, h("tbody",{}, c.games.map((g,k) => h("tr",{}, h("td",{}, gname(g)), h("td",{class:"num"}, fmt(g, scores[k])), h("td",{}, pipsEl(grade(g, scores[k])))))))) : [h("div",{class:"score-xl"}, fmt(id, score)), gradeLine(id, score), detailBlock()],
        h("div",{class:"row center"}, next, btn(t("toList"), () => go("practice"), "big"))));
      next.focus({preventScroll:true});
    }});
  },
  ai(){
    let diff = store.get("diff","normal"), choice = defaultChoice(); if (!["easy","normal","hard"].includes(diff)) diff = "normal";
    const slot = h("div",{class:"slot"});
    const paintSide = () => { if (choice) slot.replaceChildren(...infoBlock(choice)) };
    const start = () => { if (!choice) return; const games = pickGames(choice); go("aiRound",{diff, choice, games, seed:newSeed(), mine:[], theirs:[]}) };
    const dwrap = h("div",{class:"dif3 cut",role:"group","aria-label":t("difficulty")});
    ["easy","normal","hard"].forEach(d => dwrap.append(btn(t(d), e => { diff = d; store.set("diff", d); [...dwrap.children].forEach(b => b.setAttribute("aria-pressed", String(b === e.currentTarget))) }, "", {"aria-pressed":String(d === diff),id:"diff-" + d})));
    const gb = gameBrowser({random:IDS.length >= 3, sel:choice, onSelect:id => { choice = id; paintSide() }, onStart:start});
    paintSide();
    lobby([slot, h("div",{class:"actions"}, dwrap, h("button",{type:"button",class:"btn primary cta",id:"ai-start",disabled:!IDS.length,onclick:start}, h("span",{}, t("startMatch")), h("kbd",{class:"kbd"}, "Enter")))], gb.el);
  },
  aiRound(m){
    const i = m.mine.length, id = m.games[i], aiName = t("aiName",{d:t(m.diff)});
    const label = t("ai") + " · " + t(m.diff) + (m.games.length > 1 ? " · " + t("round",{i:i+1,n:m.games.length}) : "");
    const done = (score, theirs) => { if (isDuel(id)) Board.record(id, compare(id, score, theirs)); go("aiResult", {...m, mine:[...m.mine, score], theirs:[...m.theirs, theirs]}) };
    if (isDuel(id)){
      const seed = roundSeed(m.seed,i);
      return playRound({id, seed, label:label + " · vs " + aiName, quitTo:"ai", duel:aiRival(id, m.diff, seed, screenCtx), onDone:done});
    }
    const ai = aiScore(id, m.diff), L = aiLanes(id, ai, screenCtx, aiName);
    playRound({id, seed:roundSeed(m.seed,i), label, quitTo:"ai", side:L.side, onReport:L.onReport, onDone:score => done(score, ai)});
  },
  aiResult(m){
    const i = m.mine.length - 1, id = m.games[i];
    const res = m.mine.map((s,k) => compare(m.games[k], s, m.theirs[k]));
    const w = res.filter(x => x > 0).length, l = res.filter(x => x < 0).length;
    const over = m.mine.length === m.games.length || w === 2 || l === 2;
    const played = m.games.slice(0, m.mine.length), aiName = t("aiName",{d:t(m.diff)});
    const players = [{name:state.nick, scores:m.mine, me:true}, {name:aiName, scores:m.theirs}]; rank(played, players);
    const cv = over ? w - l : res[i]; sfx.play(cv > 0 ? "win" : cv < 0 ? "lose" : "draw");
    const main = over ? btn(t("rematch"), () => { go("aiRound",{diff:m.diff, choice:m.choice, games:pickGames(m.choice), seed:newSeed(), mine:[], theirs:[]}) }, "primary big")
                      : btn(t("next"), () => go("aiRound", m), "primary big", {id:"next"});
    page(over ? h("div",{class:"center muted"}, t("result")) : h("div",{class:"center muted"}, t("round",{i:i+1,n:m.games.length}) + " · " + gname(id)),
      over ? verdict(w - l) : verdict(res[i], "rWin", "rLose", "rDraw"),
      h("div",{class:"score-xl center"}, `${w} : ${l}`),
      scoreTable(played, players),
      h("div",{class:"row center"}, main, btn(t("toVersus"), () => go("ai"), "big")));
    main.focus({preventScroll:true});
  },
  friend(){
    const ctx = screenCtx;
    let rounds = Math.max(1, Math.min(ROOM_MAX, Math.round(Number(store.get("fr", 3))) || 3));
    const saved = store.get("fg", null), checked = new Set((Array.isArray(saved) ? saved : IDS).filter(id => IDS.includes(id)));
    if (!checked.size) IDS.forEach(id => checked.add(id));
    const status = h("p",{class:"muted",role:"status",id:"fstatus"}, t("checking"));
    const usePw = h("input",{type:"checkbox",id:"usepw",onchange:() => { pwIn.hidden = !usePw.checked; if (usePw.checked) pwIn.focus() }});
    const pwIn = h("input",{class:"field sm",type:"text",id:"pw",maxlength:"12",autocomplete:"off",spellcheck:"false",placeholder:t("pwPh"),"aria-label":t("pwPh"),hidden:true});
    const useTeam = h("input",{type:"checkbox",id:"useteam",checked:store.get("ft", false) === true,onchange:() => { store.set("ft", useTeam.checked); teamDesc.hidden = !useTeam.checked }});
    const teamDesc = h("p",{class:"setnote",id:"team-desc",hidden:!useTeam.checked}, t("teamPlayDesc"));
    const rv = h("output",{id:"rounds-val","aria-live":"polite"}, String(rounds));
    const setRounds = n => { rounds = Math.max(1, Math.min(ROOM_MAX, n)); rv.textContent = String(rounds); store.set("fr", rounds); dec.disabled = rounds <= 1; inc.disabled = rounds >= ROOM_MAX };
    const dec = h("button",{type:"button",class:"btn step",id:"rounds-dec","aria-label":t("roundsDec"),onclick:() => setRounds(rounds - 1)}, "−");
    const inc = h("button",{type:"button",class:"btn step",id:"rounds-inc","aria-label":t("roundsInc"),onclick:() => setRounds(rounds + 1)}, "+");
    const count = h("span",{id:"picked",class:"num"});
    const paintCount = () => { count.textContent = t("picked",{n:checked.size}); store.set("fg", IDS.filter(id => checked.has(id))) };
    const codeIn = h("input",{class:"field",id:"roomcode",maxlength:"5",autocomplete:"off",placeholder:t("roomPh"),"aria-label":t("roomPh")});
    const create = h("button",{type:"button",class:"btn primary cta single",id:"create",disabled:true,onclick:() => {
      if (!checked.size){ status.textContent = t("pickNone"); return }
      const pw = usePw.checked ? pwIn.value.trim() : "";
      if (usePw.checked && ([...pw].length < 4 || [...pw].length > 12)){ status.textContent = t("pwErr"); return pwIn.focus() }
      enter(newRoomCode(), true, {pw, rounds, games:IDS.filter(id => checked.has(id)), team:useTeam.checked});
    }}, t("createRoom"));
    const join = h("button",{type:"submit",class:"btn",disabled:true,id:"join"}, t("joinRoom"));
    let busy = false;
    async function enter(code, host, opts){
      if (busy) return; busy = true; create.disabled = join.disabled = true; status.textContent = t("checking");
      try{ await enterRoom(code, host, ctx, opts) }
      catch(e){ if (!ctx.dead){ status.textContent = t("joinFail"); create.disabled = join.disabled = false } }
      busy = false;
    }
    setRounds(rounds); paintCount();
    const gb = gameBrowser({checked, search:true, onCheck:paintCount});
    lobby([
      h("div",{class:"slot"}, h("div",{class:"info"}, h("h2",{}, t("roomSet")), h("p",{}, t("randomNote"))),
        h("div",{class:"stack",style:"gap:10px"},
          h("div",{class:"setrow"}, h("label",{for:"usepw"}, usePw, t("pwUse"))), pwIn,
          h("div",{class:"setrow"}, h("label",{for:"useteam"}, useTeam, t("teamPlay"))), teamDesc,
          h("div",{class:"setrow"}, h("span",{class:"num-label",style:"font-weight:700"}, t("rounds")), h("div",{class:"stepper"}, dec, rv, inc)),
          h("div",{class:"setrow"}, h("span",{class:"setnote"}, t("pickGame")), count))),
      h("div",{class:"actions"}, create,
        h("div",{class:"divider"}, t("or")),
        h("form",{class:"joinrow",onsubmit:e => { e.preventDefault(); const c = codeIn.value.trim().toUpperCase(); if (!/^[A-Z0-9]{5}$/.test(c)) return status.textContent = t("badRoom"); enter(c, false) }}, codeIn, join),
        status,
        h("button",{type:"button",class:"link",id:"to-ch",onclick:() => go("challenge")}, t("toCh"), ico("next")))
    ], gb.el);
    getRoom().then(room => { if (ctx.dead) return; if (room){ create.disabled = join.disabled = false; status.textContent = "" } else status.textContent = t("liveNo") });
  },
  challenge(){
    const solo = soloIds();
    let choice = defaultChoice(solo);
    const paste = h("textarea",{class:"field",id:"paste",placeholder:t("pastePh"),"aria-label":t("pasteTitle")});
    const perr = h("div",{class:"err",role:"alert"});
    page(back("friend"), h("h1",{}, t("ch")),
      h("section",{class:"panel stack"}, h("p",{class:"muted"}, t("chDesc")),
        gameSelect(choice, v => choice = v, solo),
        solo.length < IDS.length ? h("p",{class:"muted"}, t("duelNoCh")) : null,
        btn(t("make"), () => go("chRound",{games:pickGames(choice, solo), seed:newSeed(), mine:[], from:null}), "primary back", {id:"make", disabled:!solo.length})),
      h("section",{class:"panel stack"}, h("h3",{}, t("pasteTitle")), paste, perr,
        btn(t("accept"), () => { const c = decodeChallenge(paste.value); if (!c) return perr.textContent = t("badCode"); go("chIntro", c) }, "back", {id:"accept"})));
  },
  chIntro(c){
    page(back("friend"), h("div",{class:"panel stack center"}, h("h1",{}, t("from",{n:c.from.name})), h("div",{class:"tiers"}, c.games.map(g => h("span",{class:"badge"}, gname(g)))),
      btn(t("beginCh"), () => go("chRound",{...c, mine:[]}), "primary big", {id:"begin"})));
  },
  chRound(c){
    const i = c.mine.length, id = c.games[i];
    playRound({id, seed:roundSeed(c.seed,i), label:t("ch") + (c.games.length > 1 ? " · " + t("round",{i:i+1,n:c.games.length}) : ""), quitTo:"friend",
      onDone:score => { const mine = [...c.mine, score]; go(mine.length < c.games.length ? "chBetween" : "chResult", {...c, mine}) }});
  },
  chBetween(c){
    const i = c.mine.length - 1, next = btn(t("next"), () => go("chRound", c), "primary big", {id:"next"});
    sfx.play("finish");
    page(h("div",{class:"panel stack center"}, h("h2",{}, gname(c.games[i])), h("div",{class:"score-xl"}, fmt(c.games[i], c.mine[i])), next, btn(t("quit"), () => go("friend"), "ghost")));
    next.focus({preventScroll:true});
  },
  chResult(c){
    const code = encodeChallenge({games:c.games, seed:c.seed, name:state.nick, scores:c.mine});
    const field = h("textarea",{class:"field",id:"mycode",readonly:true,"aria-label":t("myCode")}); field.value = code;
    const copy = btn(t("copy"), () => copyText(code, copy, field), "primary back");
    const players = [{name:state.nick, scores:c.mine, me:true}]; if (c.from) players.push({name:c.from.name, scores:c.from.scores});
    const sorted = rank(c.games, players);
    sfx.play(c.from ? (players[0].pts > players[1].pts ? "win" : players[0].pts < players[1].pts ? "lose" : "draw") : "finish");
    page(c.from ? verdict(players[0].pts - players[1].pts) : h("h1",{class:"center"}, t("result")),
      scoreTable(c.games, sorted),
      h("div",{class:"panel stack"}, h("h2",{}, t("myCode")), h("p",{class:"muted"}, c.from ? t("replyIt") : t("sendIt")), field, copy),
      h("div",{class:"row center"}, btn(t("toVersus"), () => go("friend"), "big")));
  },
  daily(p){
    if (!soloIds().length) return page(h("div",{class:"panel muted"}, t("noGames")));
    const plan = Daily.plan(), res = Daily.result(plan.key), streak = Daily.streak(), d = Daily.data();
    const [yy, mm, dd] = plan.key.split("-").map(Number);
    const left = h("p",{class:"muted",role:"status",id:"daily-left"});
    const tick = () => {
      const now = new Date(); if (dayKey(now) !== plan.key) return go("daily");
      const ms = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now;
      left.textContent = t("dailyLeft", {h:Math.floor(ms / 3600000), m:Math.floor(ms % 3600000 / 60000)});
    };
    if (res){ tick(); screenCtx.every(tick, 30000) }
    if (p && p.fresh && res) sfx.play("best");
    const start = () => go("dailyRound", {key:plan.key, seed:plan.seed, games:plan.games, scores:[]});
    const cta = h("button",{type:"button",class:"btn primary cta",id:"daily-start",onclick:start}, h("span",{}, t("beginCh")), h("kbd",{class:"kbd"}, "Enter"));
    const tags = h("div",{class:"tags"}, h("span",{class:"tag"}, new Date(yy, mm - 1, dd).toLocaleDateString(state.lang, {month:"long", day:"numeric"})),
      streak ? h("span",{class:"tag",id:"streak-tag"}, ico("flame"), t("streakDays",{n:streak})) : null,
      res ? h("span",{class:"tag"}, ico("check"), t("dailyDone")) : null);
    const rows = plan.games.map((id, i) => {
      const sc = res ? res.s[i] : null;
      return h("div",{class:"gr static",id:"dg-" + id}, gicon(id), h("span",{class:"nm"}, gname(id)), h("span",{class:"sp"}),
        sc == null ? h("span",{class:"bs"}, "–") : [h("span",{class:"bs strong"}, fmt(id, sc)), pipsEl(grade(id, sc))]);
    });
    let share = null;
    if (res){
      const text = dailyText(plan, res, streak);
      const field = h("textarea",{class:"field",id:"dshare",readonly:true,rows:String(plan.games.length + 1),"aria-label":t("dailyShare")}); field.value = text;
      const copy = btn(t("copy"), () => copyText(text, copy, field), "primary", {id:"dcopy"});
      share = [h("h3",{style:"margin-top:22px"}, t("dailyShare")), field, h("div",{class:"row"}, copy)];
    }
    lobby([
      h("div",{class:"slot"}, h("div",{class:"well cut"}, ico("flame","big")),
        h("div",{class:"info"}, h("h2",{}, t("daily")), tags, h("p",{}, t("dailyDesc")))),
      h("div",{class:"actions"}, res ? [left, btn(t("practice"), () => go("practice"), "", {id:"daily-practice"})] : cta)
    ], h("div",{class:"stack",style:"padding-top:22px;gap:6px"}, h("h2",{}, t("dailyGames")), h("div",{class:"glist"}, rows), share));
    if (!res) cta.focus({preventScroll:true});
  },
  dailyRound(c){
    const i = c.scores.length, id = c.games[i];
    playRound({id, seed:roundSeed(c.seed, i), label:t("daily") + " · " + t("round",{i:i+1, n:c.games.length}), quitTo:"daily", onDone:score => {
      saveBest(id, score);
      const scores = [...c.scores, score];
      if (scores.length < c.games.length) return go("dailyBetween", {...c, scores});
      Daily.save({key:c.key, games:c.games}, scores); go("daily", {fresh:true});
    }});
  },
  dailyBetween(c){
    const i = c.scores.length - 1, id = c.games[i], next = btn(t("next"), () => go("dailyRound", c), "primary big", {id:"next"});
    sfx.play("finish");
    page(h("div",{class:"panel stack center"}, h("h2",{}, gname(id)), h("div",{class:"score-xl"}, fmt(id, c.scores[i])), gradeLine(id, c.scores[i]), next, btn(t("quit"), () => go("daily"), "ghost")));
    next.focus({preventScroll:true});
  },
  ranked(){
    const settled = Rank.settle(), ctx = screenCtx;
    const d = Rank.data(), placing = d.n < RANKED.place, info = rankInfo(d.pts);
    const cta = h("button",{type:"button",class:"btn primary cta",id:"rk-start",disabled:!IDS.length,onclick:rkStart}, h("span",{}, t("rkPlay")), h("kbd",{class:"kbd"}, "Enter"));
    const tiers = t("tiers").split(",");
    const ladder = h("div",{class:"ladder"}, tiers.map((name, i) => [name, i]).reverse().map(([name, i]) => {
      const cur = !placing && i === info.tier;
      return h("div",{class:"tier" + (cur ? " cur" : ""),"aria-current":cur ? "true" : null,style:`width:${52 + i * 48 / (tiers.length - 1)}%;--tc:${TIER_COLORS[i]}`}, name, h("span",{}, i < RANKED.noDivFrom ? t("tierDiv") : t("tierNoDiv")));
    }));
    let armed = false;
    const reset = h("button",{type:"button",class:"link",id:"rk-reset",onclick:() => {
      if (armed){ Rank.reset(); return go("ranked") }
      armed = true; reset.textContent = t("rkResetSure"); ctx.later(() => { armed = false; reset.textContent = t("rkReset") }, 4000);
    }}, t("rkReset"));
    lobby([
      h("div",{class:"slot"}, h("div",{class:"well cut"}, emblem(placing ? null : info.tier)),
        h("div",{class:"info"}, h("h2",{id:"rk-name"}, placing ? t("rkUnranked") : rankName(info)),
          h("div",{class:"tags"}, h("span",{class:"tag"}, t("rkLocal")), placing ? h("span",{class:"tag",id:"rk-place"}, t("rkPlacing",{n:d.n, m:RANKED.place})) : null),
          placing ? h("p",{}, t("rkPlaceNote",{m:RANKED.place})) : lpBlock(d.pts),
          d.n ? h("p",{class:"rkrec",id:"rk-rec"}, t("rkRecord",{w:d.w, d:d.d, l:d.l})) : null)),
      h("div",{class:"actions"}, cta)
    ], h("div",{class:"rkmain"},
      settled ? h("div",{class:"rknote",role:"status",id:"rk-abandon"}, t("rkAbandon") + (settled.placing ? "" : " " + dpText(settled.dp))) : null,
      h("div",{class:"rkgrid"},
        h("section",{class:"stack",style:"gap:10px"}, h("h2",{}, t("rkHist")),
          d.hist.length ? h("div",{class:"rkhist",id:"rk-hist"}, d.hist.slice(0, 8).map(histRow)) : h("p",{class:"muted",id:"rk-nohist"}, t("rkHistNone"))),
        h("section",{class:"stack",style:"gap:0"}, h("h2",{}, t("tiersPlan")), ladder)),
      h("div",{class:"stack",style:"gap:6px"},
        h("h3",{}, t("rkTitle")),
        h("div",{class:"rules"}, [t("rkRounds",{n:RANKED.rounds}), t("rkBan",{n:RANKED.ban}), t("rkPick",{n:RANKED.rounds})].map(x => h("span",{class:"badge"}, x))),
        h("p",{class:"muted",style:"font-size:13px;margin-top:6px"}, t("rkNote")),
        h("p",{class:"muted",style:"font-size:13px",id:"rk-local-note"}, t("rkLocalNote"))),
      reset));
    cta.focus({preventScroll:true});
  },
  rankedBan(m){
    const n = rkBanN(), bans = new Set(), memo = {}, oi = rankInfo(m.opp.rating);
    const count = h("b",{class:"num",id:"ban-count"});
    const ok = h("button",{type:"button",class:"btn primary cta single",id:"ban-go",disabled:true,onclick:() => rkCommit(m.opp, [...bans])}, t("banGo"));
    const upd = () => { while (bans.size > n) bans.delete(bans.values().next().value); gb.paint(); count.textContent = t("banCount",{a:bans.size, b:n}); ok.disabled = bans.size !== n };
    const gb = gameBrowser({pool:IDS, search:true, bulk:false, checked:bans, memo, onCheck:upd});
    gb.el.classList.add("ban"); upd();
    lobby([
      h("div",{class:"slot"}, h("div",{class:"well cut"}, emblem(oi.tier)),
        h("div",{class:"info"}, h("h2",{}, t("banTitle",{n})), h("div",{class:"tags"}, h("span",{class:"tag",id:"ban-opp"}, t("opp") + " " + rankName(oi))),
          h("p",{}, t("banHint",{n})), h("div",{class:"bancount"}, count))),
      h("div",{class:"actions"}, ok, back("ranked"))
    ], gb.el);
  },
  rankedDraw(m){
    const d = Rank.data(), placing = d.n < RANKED.place, oi = rankInfo(m.opp.rating);
    const bansRow = (label, ids, id) => h("div",{class:"bans",id}, h("span",{class:"muted"}, label), ids.map(g => h("span",{class:"bchip"}, gname(g))));
    const go_ = h("button",{type:"button",class:"btn primary cta",id:"rk-go",onclick:() => go("rankedRound", m)}, h("span",{}, t("rkGo")), h("kbd",{class:"kbd"}, "Enter"));
    page(h("div",{class:"panel stack rkdraw"},
      h("h2",{class:"center"}, t("drawTitle")),
      h("div",{class:"rkvs"}, h("div",{}, h("b",{}, state.nick), h("span",{class:"muted"}, placing ? t("rkUnranked") : rankName(rankInfo(d.pts)))), h("i",{}, "VS"), h("div",{}, h("b",{}, t("aiName",{d:rankName(oi)})), h("span",{class:"muted"}, t("rkLocal")))),
      m.bans.me.length ? bansRow(t("banMine"), m.bans.me, "bans-me") : null,
      m.bans.ai.length ? bansRow(t("banAi"), m.bans.ai, "bans-ai") : null,
      h("h3",{}, t("drawList")),
      h("ol",{class:"dlist",id:"rk-list"}, m.games.map((g, i) => h("li",{}, h("span",{class:"num"}, String(i + 1)), gicon(g), h("span",{class:"nm"}, gname(g)), isDuel(g) ? h("span",{class:"bd"}, t("duelBadge")) : null))),
      go_));
    go_.focus({preventScroll:true});
  },
  rankedRound(m){
    rkActive = m;
    const i = m.mine.length, id = m.games[i], aiName = t("aiName",{d:rankName(rankInfo(m.opp.rating))});
    const label = t("ranked") + " · " + t("round",{i:i+1, n:m.games.length});
    let fin = false;
    const done = (score, theirs) => {
      if (fin) return; fin = true;
      const next = {...m, mine:[...m.mine, score], theirs:[...m.theirs, theirs]};
      if (next.mine.length >= m.games.length){ const {w, l} = rkTally(next); next.rec = Rank.record({opp:m.opp.rating, rw:w, rl:l}) }
      go("rankedResult", next);
    };
    const seed = roundSeed(m.seed, i);
    if (isDuel(id)) return playRound({id, seed, label:label + " · vs " + aiName, quitTo:"rankedQuit", duel:aiRival(id, diffOf(m.opp.level), seed, screenCtx), onDone:done});
    const ai = aiScoreAt(id, m.opp.level), L = aiLanes(id, ai, screenCtx, aiName);
    playRound({id, seed, label, quitTo:"rankedQuit", side:L.side, onReport:L.onReport, onDone:score => done(score, ai)});
  },
  rankedResult(m){
    const forfeit = !!m.forfeit, over = forfeit || m.mine.length >= m.games.length, rec = m.rec || null;
    const i = m.mine.length - 1, {res, w, l} = rkTally(m), played = m.games.slice(0, m.mine.length);
    const aiName = t("aiName",{d:rankName(rankInfo(m.opp.rating))});
    const players = [{name:state.nick, scores:m.mine, me:true}, {name:aiName, scores:m.theirs}]; if (played.length) rank(played, players);
    const promo = !!rec && !rec.placing && rec.after.floor > rec.before.floor, cv = over ? (forfeit ? -1 : w - l) : res[i];
    sfx.play(over && rec && (promo || rec.placed) ? "best" : cv > 0 ? "win" : cv < 0 ? "lose" : "draw");
    rkActive = over ? null : m;
    const btns = over ? [btn(t("rematch"), rkStart, "primary big", {id:"again"}), btn(t("toVersus"), () => go("ranked"), "big", {id:"tolobby"})]
                      : [btn(t("next"), () => go("rankedRound", m), "primary big", {id:"next"}), btn(t("quit"), () => go("rankedQuit"), "big", {id:"rk-quit"})];
    page(h("div",{class:"center muted"}, over ? t("result") : t("round",{i:i+1, n:m.games.length}) + " · " + gname(m.games[i])),
      over ? verdict(cv) : verdict(res[i], "rWin", "rLose", "rDraw"),
      forfeit ? h("div",{class:"center muted",id:"rk-forfeit"}, t("forfeit")) : null,
      h("div",{class:"score-xl center"}, `${w} : ${l}`),
      over && rec ? rkDelta(rec) : null,
      played.length ? scoreTable(played, players) : null,
      h("div",{class:"row center"}, btns));
    btns[0].focus({preventScroll:true});
  },
  rankedQuit(){
    const m = rkActive; if (!m) return go("ranked");
    /* 돌아가면 이 라운드는 새 문제로 처음부터 (이미 본 문제를 다시 풀 수 없게 시드를 바꾼다) */
    const stay = btn(t("stay"), () => go("rankedRound", {...m, seed:newSeed()}), "primary big", {id:"rk-stay"});
    const leave = btn(t("leave"), () => { const {w, l} = rkTally(m); go("rankedResult", {...m, forfeit:true, rec:Rank.record({opp:m.opp.rating, rw:w, rl:l, forfeit:true})}) }, "big", {id:"rk-leave"});
    page(h("div",{class:"panel stack center rkquit"}, h("h2",{}, t("quit")), h("p",{class:"muted"}, t("quitRk")), h("div",{class:"row center"}, stay, leave)));
    stay.focus({preventScroll:true});
  },
  room(){ drawRoom() }
};
