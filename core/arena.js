"use strict";
/* [고정] 공통 도구와 게임 연결부 */
/* ---------- 저장 (이 브라우저에만) ---------- */
const store = {
  get(k, d){ try{ const v = localStorage.getItem("chalna."+k); return v == null ? d : JSON.parse(v) }catch(e){ return d } },
  set(k, v){ try{ localStorage.setItem("chalna."+k, JSON.stringify(v)) }catch(e){} }
};
const guessLang = () => { const n = (navigator.language || "ko").slice(0,2); return L[n] ? n : "ko" };
const savedLang = store.get("lang", null);
const THEMES = ["auto","dark","light"];
const savedTheme = store.get("theme", "auto");
const state = { nick: String(store.get("nick", "") || "").slice(0,12), lang: L[savedLang] ? savedLang : guessLang(), best: store.get("best", {}) || {}, theme: THEMES.includes(savedTheme) ? savedTheme : "auto" };
/* 화면 테마: auto는 브라우저(기기) 설정을 따라간다 */
function applyTheme(){ const r = document.documentElement; if (state.theme === "auto") r.removeAttribute("data-theme"); else r.setAttribute("data-theme", state.theme) }
function setTheme(k){ if (!THEMES.includes(k)) return; state.theme = k; store.set("theme", k); applyTheme() }
applyTheme();
const t = (k, v={}) => String(L[state.lang][k]).replace(/\{(\w+)\}/g, (_, x) => v[x]);

/* ---------- 도구 ---------- */
function h(tag, props, ...kids){
  const el = document.createElement(tag);
  for (const [k,v] of Object.entries(props || {})){
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
  return el;
}
const btn = (label, onclick, cls="", props={}) => h("button", {type:"button", class:"btn "+cls, onclick, ...props}, label);
function rng(seed){ let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296 } }
const newSeed = () => (Math.random() * 4294967296) >>> 0;
const roundSeed = (s, i) => (s + i * 7919) >>> 0;
function shuffle(arr, r){ for (let i = arr.length-1; i > 0; i--){ const j = Math.floor(r()*(i+1)); [arr[i],arr[j]] = [arr[j],arr[i]] } return arr }
function makeCtx(){
  const offs = []; let dead = false;
  const ctx = {
    get dead(){ return dead },
    later(fn, ms){ const id = setTimeout(() => { if (!dead) fn() }, ms); offs.push(() => clearTimeout(id)); return id },
    every(fn, ms){ const id = setInterval(() => { if (!dead) fn() }, ms); offs.push(() => clearInterval(id)); return id },
    frame(fn){ requestAnimationFrame(() => { if (!dead) fn() }) },
    onDispose(fn){ offs.push(fn) },
    dispose(){ if (dead) return; dead = true; offs.forEach(f => f()) }
  };
  return ctx;
}
async function copyText(text, button, field){
  try{ await navigator.clipboard.writeText(text); button.textContent = t("copied") }
  catch(e){ if (field){ field.focus(); field.select() } else { const r = document.createRange(); r.selectNodeContents(button.previousElementSibling); const s = getSelection(); s.removeAllRanges(); s.addRange(r) } button.textContent = t("selected") }
}

/* ---------- 게임 등록 ---------- */
const GAMES = {};
let IDS = [];
const CATS = ["physical","luck","tension"];             /* 피지컬, 운빨, 긴장감. 게임 파일의 cat (없으면 physical) */
const CAT_KEY = {all:"catAll", physical:"catPhysical", luck:"catLuck", tension:"catTension"};
const ROOM_MAX = 15;                                       /* 친선 방 한 대전의 최대 라운드 수 */
/* 랭크대전 규칙 (임시): 세부 내용은 나중에 정한다. 점수는 한 숫자(pts)이고 티어와 단계는 거기서 계산한다.
   브론즈~다이아는 티어마다 4단계 x step점, 마스터는 2000점부터, 챌린저는 top점부터 */
const RANKED = {rounds:5, ban:2, tiers:7, divisions:4, noDivFrom:5,
  step:100, top:2600,          /* 한 단계 점수, 챌린저 시작 점수 */
  start:600, place:5,          /* 처음 점수, 배치 경기 수 */
  k:[100, 40],                 /* 점수 변화 크기: 배치 중, 이후 (Elo의 K) */
  spread:80, perLevel:1000, maxLevel:2.6, keep:20   /* 상대 점수 흔들림(±), 점수 1000당 AI 난이도 1단계(쉬움0 보통1 어려움2), AI 최대 단계, 저장할 전적 수 */
};
const validScore = s => typeof s === "number" && Number.isFinite(s) && s >= 0 && s < 1e9;
const press = (el, fn) => el.addEventListener("pointerdown", e => { if (e.button === 0){ e.preventDefault(); fn(e) } });
function checkGame(d){
  if (!d) return ["정의 없음"];
  const bad = [];
  if (!/^[a-z][a-z0-9_]{0,23}$/.test(d.id || "")) bad.push("id");
  if (d.better !== "low" && d.better !== "high") bad.push("better");
  for (const l of Object.keys(LANGS)){ const x = d.text && d.text[l]; if (!x || !x.name || !x.desc || typeof x.unit !== "string") bad.push("text." + l) }
  if (d.duel){ if (!d.ai || typeof d.ai.choose !== "function") bad.push("ai.choose") }
  else for (const k of ["easy","normal","hard"]){ const a = d.ai && d.ai[k]; if (!Array.isArray(a) || a.length !== 2 || !a.every(Number.isFinite)) bad.push("ai." + k) }
  if (typeof d.play !== "function") bad.push("play");
  if (d.cat != null && !CATS.includes(d.cat)) bad.push("cat");
  if (d.mini != null && typeof d.mini !== "string") bad.push("mini");
  return bad;
}
const Arena = {
  problems: [],
  report(msg){ Arena.problems.push(msg); console.error(msg) },
  addGame(def){
    const bad = checkGame(def);
    if (def && GAMES[def.id]) bad.push("같은 id가 이미 있음");
    if (bad.length) return Arena.report(`[게임 등록 실패] ${def && def.id}: ${bad.join(", ")}`);
    GAMES[def.id] = def;
    if (def.css) document.body.append(h("style", {"data-game":def.id}, def.css));
  },
  /* games/index.js의 목록대로 게임 파일을 불러온 뒤 사이트를 연다 */
  load(ids){
    let waiting = 1;
    const ready = () => {
      if (--waiting) return;
      ids.filter(id => !GAMES[id]).forEach(id => Arena.report(`[게임 없음] games/${id}.js를 불러오지 못했거나 id가 파일 이름과 달라요`));
      IDS = [...new Set(ids)].filter(id => GAMES[id]);
      boot();
    };
    ids.filter(id => !GAMES[id]).forEach(id => {
      waiting++;
      const s = document.createElement("script"); s.src = `games/${id}.js`; s.async = false; s.onload = ready; s.onerror = ready; document.body.append(s);
    });
    ready();
  }
};
/* 1대1 대결 게임(duel): 둘이 차례마다 선택을 주고받는다. 도전장과 3명 이상 방에서는 빠진다 */
const isDuel = id => !!GAMES[id].duel;
const soloIds = () => IDS.filter(id => !isDuel(id));
const validChoice = v => Number.isInteger(v) && v >= -1 && v < 1000;
/* 대결 상대가 AI일 때. 실시간 방의 상대는 online.js의 roomRival */
const aiRival = (id, diff, seed, ctx) => ({
  name: t("aiName",{d:t(diff)}), seat: 0,
  ready: done => ctx.later(() => done(true), 0),
  exchange: (turn, mine, done) => ctx.later(() => done(GAMES[id].ai.choose({turn, mine, diff, seed, random:Math.random})), 250)
});
const gname = id => GAMES[id].text[state.lang].name;
const gdesc = id => GAMES[id].text[state.lang].desc;
const places = id => GAMES[id].decimals || 0;
const fmt = (id, s) => s == null ? "–" : s.toFixed(places(id)) + GAMES[id].text[state.lang].unit;
/* 1: a가 이김, -1: b가 이김, 0: 비김. 기록이 없으면 진 것으로 처리 */
function compare(id, a, b){
  if (a == null || b == null) return a == null ? (b == null ? 0 : -1) : 1;
  if (a === b) return 0;
  return (GAMES[id].better === "low" ? a < b : a > b) ? 1 : -1;
}
/* ---------- 기록판: 솔로 게임은 이 기기의 내 Top 10, 대결 게임은 AI와의 전적.
   전체 순위는 서버가 있어야 해서 Board.remote = {ready(), fetch(id)}를 꽂으면 화면이 알아서 보여준다.
   fetch(id)는 {top:[{name, score, me?}], me:{score, rank, total}|null}로 답한다 ---------- */
const BOARD_N = 10;
const Board = {
  remote: null,
  all(){ const r = store.get("runs", null); return r && typeof r === "object" && !Array.isArray(r) ? r : {} },
  /* 좋은 기록부터. 예전에 최고 기록만 있던 기기는 그 기록 하나로 시작 */
  list(id){
    const a = Board.all()[id];
    const out = Array.isArray(a) ? a.filter(x => x && validScore(x.s) && Number.isFinite(x.d)).sort((p, q) => compare(id, q.s, p.s)).slice(0, BOARD_N) : [];
    return out.length || isDuel(id) || !validScore(state.best[id]) ? out : [{s:state.best[id], d:0}];
  },
  /* 기록을 넣고 순위(1~10)를 돌려준다. 10위 밖이면 null. 최고 기록(state.best)을 고치기 전에 불러야 한다 */
  add(id, score){
    if (isDuel(id) || !validScore(score)) return null;
    const list = Board.list(id);
    let i = list.findIndex(x => compare(id, score, x.s) > 0); if (i < 0) i = list.length;
    if (i >= BOARD_N) return null;
    list.splice(i, 0, {s:score, d:Date.now()}); list.length = Math.min(list.length, BOARD_N);
    const all = Board.all(); all[id] = list; store.set("runs", all);
    return i + 1;
  },
  rec(id){
    const all = store.get("rec", null), r = all && typeof all === "object" && all[id] && typeof all[id] === "object" ? all[id] : {};
    const n = k => Number.isInteger(r[k]) && r[k] > 0 ? Math.min(r[k], 1e6) : 0;
    return {w:n("w"), l:n("l"), d:n("d")};
  },
  /* 대결 한 판 결과(1 이김, -1 짐, 0 비김) */
  record(id, cv){
    if (!isDuel(id)) return;
    const all = store.get("rec", null), o = all && typeof all === "object" && !Array.isArray(all) ? all : {}, r = Board.rec(id);
    if (cv > 0) r.w++; else if (cv < 0) r.l++; else r.d++;
    o[id] = r; store.set("rec", o);
  },
  global(){ try{ return !!(Board.remote && Board.remote.ready()) }catch(e){ return false } },
  async fetch(id){
    const r = await Board.remote.fetch(id);
    const top = (Array.isArray(r && r.top) ? r.top : []).filter(x => x && typeof x.name === "string" && validScore(x.score)).slice(0, BOARD_N).map(x => ({name:x.name.slice(0, 12), score:x.score, me:!!x.me}));
    const m = r && r.me;
    const me = m && validScore(m.score) && Number.isInteger(m.rank) && m.rank >= 1 && Number.isInteger(m.total) && m.total >= m.rank ? {score:m.score, rank:m.rank, total:m.total} : null;
    return {top, me};
  },
  /* 상위 몇 퍼센트 (1등이어도 최소 1) */
  pct: (rank, total) => Math.max(1, Math.ceil(rank / total * 100))
};
const DIFF_LEVEL = {easy:0, normal:1, hard:2};
/* level: 0=쉬움, 1=보통, 2=어려움 평균. 그 사이는 이어 주고, 2보다 크면 어려움을 넘어 같은 간격으로 더 센 AI */
function aiScoreAt(id, level){
  const a = GAMES[id].ai, pts = [a.easy, a.normal, a.hard];
  const lv = Math.max(0, Math.min(RANKED.maxLevel, level)), i = Math.min(1, Math.floor(lv)), u = lv - i;
  const m = pts[i][0] + (pts[i+1][0] - pts[i][0])*u, sd = pts[i][1] + (pts[i+1][1] - pts[i][1])*Math.min(1, u);
  const z = Math.sqrt(-2*Math.log(1-Math.random())) * Math.cos(2*Math.PI*Math.random());
  return Number(Math.max(0, m + Math.max(-2, Math.min(2, z))*sd).toFixed(places(id)));
}
const aiScore = (id, diff) => aiScoreAt(id, DIFF_LEVEL[diff]);
/* AI 기준선: 혼자 점수 겨루는 게임에서 쉬움/보통/어려움 AI의 평균 기록. 내 기록이 어디쯤인지 보여 준다. 1대1 게임은 없음 */
const BASE_KEYS = ["easy","normal","hard"];
const baseline = id => { const d = GAMES[id]; return d && !d.duel ? BASE_KEYS.map(k => ({k, v:d.ai[k][0]})) : null };
/* 0: 쉬움 AI 아래, 1: 쉬움 이상, 2: 보통 이상, 3: 어려움 이상 */
const grade = (id, score) => { const b = baseline(id); return b && score != null ? b.filter(x => compare(id, score, x.v) >= 0).length : null };
const pips = n => "●".repeat(n) + "○".repeat(3 - n);
/* ---------- 랭크 점수 (로컬): 서버가 생기면 이 계산은 서버로 간다 ---------- */
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/* 점수 -> {tier 0~6, div 4~1(마스터부터 0), lp 단계 안 점수(마스터부터 마스터 시작 기준), floor 지금 단계 시작 점수, next 다음 단계 시작 점수(없으면 null)} */
function rankInfo(pts){
  pts = Math.max(0, Math.floor(Number(pts) || 0));
  const per = RANKED.step * RANKED.divisions, mas = RANKED.noDivFrom * per;
  if (pts >= RANKED.top) return {tier:6, div:0, lp:pts - RANKED.top, floor:RANKED.top, next:null};
  if (pts >= mas) return {tier:RANKED.noDivFrom, div:0, lp:pts - mas, floor:mas, next:RANKED.top};
  const lp = pts % RANKED.step;
  return {tier:Math.floor(pts/per), div:RANKED.divisions - Math.floor((pts % per)/RANKED.step), lp, floor:pts - lp, next:pts - lp + RANKED.step};
}
const ROMAN = ["", "I", "II", "III", "IV"];
const tierName = i => t("tiers").split(",")[i];
const rankName = info => tierName(info.tier) + (info.div ? " " + (state.lang === "en" ? ROMAN[info.div] : info.div) : "");
/* 상대 점수에 맞는 AI 난이도 단계(0~maxLevel) */
const levelOf = rating => clampN(rating / RANKED.perLevel, 0, RANKED.maxLevel);
const diffOf = level => level < .5 ? "easy" : level < 1.5 ? "normal" : "hard";
/* Elo: 나(me)와 상대(opp) 점수, 결과 score(승1 무.5 패0), 변화 크기 k -> 점수 변화(정수) */
const eloDelta = (me, opp, score, k) => Math.round(k * (score - 1/(1 + Math.pow(10, (opp - me)/400))));
/* 라운드 이김/짐 수로 경기 결과 (1 승, 0.5 무, 0 패) */
const matchScore = (w, l) => w > l ? 1 : w < l ? 0 : .5;
/* 저장된 랭크 기록. 이상한 값은 걸러서 쓴다 */
const Rank = {
  data(){
    const d = store.get("rank", null) || {}, n = v => Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
    const hist = (Array.isArray(d.hist) ? d.hist : []).filter(x => x && Number.isFinite(x.t) && ["w","l","d"].includes(x.r) && Number.isFinite(x.dp) && Number.isFinite(x.opp)).slice(0, RANKED.keep);
    const pts = Number.isFinite(d.pts) ? clampN(Math.floor(d.pts), 0, 99999) : RANKED.start;
    const a = d.active, active = a && Number.isFinite(a.opp) ? {opp:Math.round(a.opp), t:Number.isFinite(a.t) ? a.t : 0} : null;
    return {pts, n:n(d.n), w:n(d.w), d:n(d.d), l:n(d.l), peak:Math.max(pts, n(d.peak)), hist, active};
  },
  /* 경기 시작을 기록해 둔다. 끝내지 않고 나가면 다음에 랭크 화면을 열 때 기권패로 정산한다 */
  begin(opp){ const d = Rank.data(); d.active = {opp:Math.round(opp), t:Date.now()}; store.set("rank", d) },
  /* 끝내지 않은 경기가 있으면 기권패로 기록하고 변화 내용을 돌려준다 (없으면 null) */
  settle(){ const a = Rank.data().active; return a ? Rank.record({opp:a.opp, rw:0, rl:0, forfeit:true}) : null },
  placing(){ return Rank.data().n < RANKED.place },
  /* 이번 경기 상대: 내 점수 근처의 AI */
  opponent(){
    const rating = clampN(Math.round(Rank.data().pts + (Math.random() - .5) * 2 * RANKED.spread), 0, RANKED.top + 400);
    return {rating, level:levelOf(rating)};
  },
  /* 경기 하나를 기록. rw/rl: 이긴/진 라운드 수, forfeit: 중간에 나감(패배). 변화 내용을 돌려준다 */
  record({opp, rw, rl, forfeit=false}){
    const d = Rank.data(), before = d.pts, placing = d.n < RANKED.place;
    const score = forfeit ? 0 : matchScore(rw, rl), r = score === 1 ? "w" : score === 0 ? "l" : "d";
    const dp = eloDelta(before, opp, score, RANKED.k[placing ? 0 : 1]), pts = Math.max(0, before + dp);
    d.pts = pts; d.n++; d[r]++; d.peak = Math.max(d.peak, pts); d.active = null;
    d.hist = [{t:Date.now(), r, rw, rl, opp, dp:pts - before, pts, f:forfeit ? 1 : 0, pl:placing ? 1 : 0}, ...d.hist].slice(0, RANKED.keep);
    store.set("rank", d);
    return {r, before:rankInfo(before), after:rankInfo(pts), dp:pts - before, placing, placed:placing && d.n >= RANKED.place, n:d.n};
  },
  reset(){ store.set("rank", null) }
};
const catOf = id => GAMES[id] && CATS.includes(GAMES[id].cat) ? GAMES[id].cat : "physical";
const ICONS = {
  lock:'<rect x="5" y="11" width="14" height="9" rx="1"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  monitor:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  moon:'<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  back:'<path d="M15 5l-7 7 7 7"/>', next:'<path d="M9 5l7 7-7 7"/>', check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  search:'<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  play:'<path d="M7 4.5l13 7.5-13 7.5z" style="fill:currentColor"/>',
  shuffle:'<path d="M3 7h4c6 0 6 10 12 10M3 17h4c6 0 6-10 12-10"/><path d="M17 4l3 3-3 3M17 14l3 3-3 3"/>',
  flame:'<path d="M12 2.5c.8 3.2 5.5 5.8 5.5 10.5a5.5 5.5 0 0 1-11 0c0-2.3 1.2-3.8 2.6-5.2.2 1.5.9 2.4 1.9 2.7C10.6 7.4 11 4.8 12 2.5z"/>',
  sound:'<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  mute:'<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'
};
const ico = (name, cls="") => { const s = h("span",{class:("ic " + cls).trim(),"aria-hidden":"true"}); s.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[name]}</svg>`; return s };
/* 목록 줄 앞의 작은 그림. 게임 파일의 mini(48칸 선 그림)를 쓰고, 없으면 이름 첫 글자 */
function gicon(id){
  const s = h("span",{class:"gi","aria-hidden":"true"});
  if (id === "random") s.innerHTML = `<svg viewBox="0 0 24 24">${ICONS.shuffle}</svg>`;
  else if (GAMES[id].mini) s.innerHTML = `<svg viewBox="0 0 48 48"><path d="${GAMES[id].mini.replace(/[^MmLlHhVvCcSsQqTtAaZz0-9 .,-]/g,"")}"/></svg>`;
  else s.textContent = [...gname(id)][0];
  return s;
}
function logo(){ const s = h("span",{class:"logo","aria-hidden":"true"}); s.innerHTML = '<svg viewBox="0 0 28 28"><path class="a" d="M0 0H22L28 6V28H6L0 22Z"/><path class="b" d="M5.7 4.52 14.26 4.52 14.92 5.18 14.92 6.88 5.7 6.88ZM4.46 9.03 14.26 9.03 14.92 9.69 14.92 11.39 5.12 11.39 4.46 10.73ZM9.08 6.88 11.44 6.88 7.33 15.59 4.88 14.67ZM11.64 6.88 13.89 6.88 13.89 15.59 11.64 15.59ZM16.77 4.52 19.02 4.52 19.02 12.31 16.77 12.31ZM21.07 4.52 22.67 4.52 23.32 5.18 23.32 14.36 22.09 15.9 19.43 15.9 19.43 13.75 21.07 13.75ZM6.92 16.82 20.62 16.82 21.28 17.48 21.28 19.18 7.58 19.18 6.92 18.52ZM12.66 16.82 15.12 16.82 15.12 23.38 12.66 23.38ZM4.67 21.12 22.87 21.12 23.53 21.78 23.53 23.48 5.33 23.48 4.67 22.83Z"/></svg>'; return s }
function glyph(id){
  const d = h("div",{class:"glyph","aria-hidden":"true"});
  if (GAMES[id].icon) d.innerHTML = `<svg viewBox="0 0 150 76">${GAMES[id].icon}</svg>`;
  else d.append(h("span",{class:"mid"}, [...gname(id)][0]));
  return d;
}

/* ---------- 효과음: 소리 파일 없이 브라우저가 만든다. 위쪽 바의 스피커 버튼으로 끈다 ---------- */
const sfx = {
  on: store.get("sound", true) !== false, ac: null, last: 0,
  ctx(){
    if (!this.ac){ const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; try{ this.ac = new A() }catch(e){ return null } }
    if (this.ac.state === "suspended") this.ac.resume().catch(() => {});
    return this.ac;
  },
  note(c, freq, at, len, type, gain){
    const o = c.createOscillator(), v = c.createGain(), t0 = c.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    v.gain.setValueAtTime(0.0001, t0); v.gain.exponentialRampToValueAtTime(gain, t0 + 0.006); v.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    o.connect(v); v.connect(c.destination); o.start(t0); o.stop(t0 + len + 0.02);
  },
  /* 이름: tick(누를 때, f=진행 0~1에 따라 음이 올라감) hit(짧게 맞힘) miss(짧게 놓침) go good bad finish best win lose draw */
  play(name, f=0){
    if (!this.on) return;
    try{
      const c = this.ctx(); if (!c) return;
      if (name === "tick"){ const now = performance.now(); if (now - this.last < 35) return; this.last = now }
      const n = (fr, at, len, type="triangle", g=0.1) => this.note(c, fr, at, len, type, g);
      const fanfare = () => [523, 659, 784, 1047].forEach((fr, i) => n(fr, i*.085, i === 3 ? .34 : .14, "triangle", .11));
      const parts = {
        tick: () => n(520 + 420*Math.max(0, Math.min(1, f || 0)), 0, .06, "triangle", .08),
        hit: () => { n(880, 0, .05, "sine", .07); n(1318, .035, .08, "sine", .06) },
        miss: () => n(150, 0, .1, "square", .045),
        go: () => { n(440, 0, .07, "triangle", .07); n(660, .08, .1, "triangle", .07) },
        good: () => { n(660, 0, .09); n(990, .08, .14) },
        bad: () => { n(190, 0, .16, "square", .05); n(140, .13, .2, "square", .045) },
        finish: () => { n(523, 0, .14); n(659, .09, .14); n(784, .18, .22) },
        best: fanfare, win: fanfare,
        lose: () => { n(392, 0, .2); n(330, .16, .2); n(262, .32, .32) },
        draw: () => { n(440, 0, .14); n(440, .17, .2) }
      };
      if (parts[name]) parts[name]();
    }catch(e){}
  },
  toggle(){ this.on = !this.on; store.set("sound", this.on); this.play("go") }
};

/* ---------- 맞음/틀림 이펙트와 결과 상세 기록 ----------
   이펙트는 게임판(.arena)에 클래스를 잠깐 붙였다 떼고, 점 위치가 있으면 작은 파동과 알갱이를 띄운다.
   상세 기록은 게임이 끝나는 순간 lastDetail에 담기고, 결과 화면이 takeDetail()로 한 번 꺼내 쓴다. */
let lastDetail = null;
const takeDetail = () => { const d = lastDetail; lastDetail = null; return d };
const DETAIL_KINDS = ["acc","hits","miss","avg","best","worst","time","last","hold"];
const reducedMotion = () => { try{ return window.matchMedia("(prefers-reduced-motion: reduce)").matches }catch(e){ return false } };
/* 게임이 넘긴 상세 기록을 걸러서 정리한다. 이상한 값은 조용히 버린다 */
function cleanDetail(stats, series){
  const out = {stats:[], series:null}, num = v => typeof v === "number" && Number.isFinite(v);
  (Array.isArray(stats) ? stats : []).forEach(x => {
    if (!x || typeof x !== "object") return;
    if (DETAIL_KINDS.includes(x.k) && num(x.v)) out.stats.push({k:x.k, v:x.v, of:num(x.of) ? x.of : null});
    else if (typeof x.label === "string" && x.label && (typeof x.value === "string" || num(x.value))) out.stats.push({label:x.label, value:String(x.value)});
  });
  if (series && Array.isArray(series.values)){
    const values = series.values.filter(num).slice(0, 40);
    if (values.length >= 2) out.series = {values, label:typeof series.label === "string" ? series.label : "", unit:typeof series.unit === "string" ? series.unit : "", better:series.better === "high" ? "high" : "low"};
  }
  return out.stats.length || out.series ? out : null;
}

/* ---------- 게임에게 넘겨주는 도구 상자 (README의 "게임 도구" 표 참고) ---------- */
function runGame(id, {stage, hud, ctx, seed, report, finish, duel}){
  const def = GAMES[id]; let ended = false, frac = 0, detail = null; lastDetail = null;
  const say = (k, v={}) => String(def.text[state.lang][k] ?? L[state.lang][k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v[x]);
  const fail = e => { console.error(e); ended = true; stage.replaceChildren(h("div",{class:"mid"}, t("gameErr"))) };
  const safe = fn => (...a) => { try{ return fn(...a) }catch(e){ fail(e) } };
  /* 맞음/틀림 이펙트: kind는 "hit"|"miss". at은 요소나 마우스 이벤트(있으면 그 자리에 파동), opts는 {big, still, sound} */
  const fxClasses = ["fx-hit","fx-miss","fx-shake"];
  function fx(kind, at, opts){
    opts = opts || {};
    const quiet = reducedMotion(), big = !!opts.big;
    const sound = opts.sound === false ? null : (opts.sound || (kind === "hit" ? (big ? "good" : "hit") : (big ? "bad" : "miss")));
    if (sound) sfx.play(sound, frac);
    if (ctx.dead || ended) return;
    stage.classList.remove(...fxClasses); void stage.offsetWidth;
    stage.classList.add("fx-" + kind); if (kind === "miss" && !opts.still && !quiet) stage.classList.add("fx-shake");
    ctx.later(() => stage.classList.remove(...fxClasses), 340);
    if (quiet) return;
    const r = stage.getBoundingClientRect(); let p = null;
    if (at && typeof at.getBoundingClientRect === "function"){ const b = at.getBoundingClientRect(); p = {x:b.left + b.width/2 - r.left, y:b.top + b.height/2 - r.top} }
    else if (at && Number.isFinite(at.clientX) && Number.isFinite(at.clientY) && (at.clientX || at.clientY)) p = {x:at.clientX - r.left, y:at.clientY - r.top};
    if (!p || p.x < -8 || p.y < -8 || p.x > r.width + 8 || p.y > r.height + 8) return;
    while (stage.querySelectorAll(".fx-bit").length > 24) stage.querySelector(".fx-bit").remove();
    const bits = [h("i",{class:"fx-bit fx-ring r-" + kind + (big ? " r-big" : "")})];
    if (kind === "hit") for (let k = 0; k < (big ? 10 : 6); k++){
      const a = (k / (big ? 10 : 6)) * Math.PI * 2 + .4, d = (big ? 54 : 34) + (k % 2) * 12;
      const b = h("i",{class:"fx-bit fx-dot"}); b.style.setProperty("--dx", Math.cos(a)*d + "px"); b.style.setProperty("--dy", Math.sin(a)*d + "px"); bits.push(b);
    }
    bits.forEach(b => { b.style.left = p.x + "px"; b.style.top = p.y + "px"; stage.append(b) });
    ctx.later(() => bits.forEach(b => b.remove()), 620);
  }
  const g = {
    id, seed, stage, hud, lang:state.lang,
    get alive(){ return !ctx.dead && !ended },
    t: say,
    el: h,
    button: (label, fn, cls="big") => btn(label, safe(fn), cls),
    press: (el, fn) => press(el, safe(e => { sfx.play("tick", frac); return fn(e) })),
    sfx: (name, f) => sfx.play(name, f),
    hit: (at, opts) => fx("hit", at, opts),
    miss: (at, opts) => fx("miss", at, opts),
    detail: (stats, series) => { detail = cleanDetail(stats, series) },
    show: (...nodes) => stage.replaceChildren(...nodes.flat(Infinity).filter(x => x != null && x !== false)),
    status: text => { hud.textContent = text },
    random: rng(seed),
    randomFor: n => rng(seed ^ Math.imul(n, 2654435761)),
    shuffle: (arr, r) => shuffle(arr, r || g.random),
    later: (fn, ms) => ctx.later(safe(fn), ms),
    every: (fn, ms) => ctx.every(safe(fn), ms),
    frame: fn => ctx.frame(safe(fn)),
    on(target, type, fn){ const f = safe(fn); target.addEventListener(type, f); ctx.onDispose(() => target.removeEventListener(type, f)) },
    cleanup: fn => ctx.onDispose(fn),
    clockStarted(){ report({started:true, frac}) },
    progress(f){ frac = f; report({frac:f}) },
    level(n, f=0){ frac = f; report({level:n, frac:f}) },
    intro(onStart){
      const b = g.button(say("clickStart"), onStart);
      g.show(h("div",{class:"mid"}, say("name")), h("div",{class:"hint"}, say("desc")), b);
      b.focus({preventScroll:true});
    },
    finish(score, rivalScore){
      if (ctx.dead || ended) return;
      const scores = def.duel ? [score, rivalScore] : [score];
      if (!scores.every(validScore)) return fail(new Error(`${id}: 점수는 0 이상의 숫자여야 해요 (받은 값 ${scores.join(", ")})`));
      ended = true; lastDetail = def.duel ? null : detail;
      finish(...scores.map(s => Number(s.toFixed(places(id)))));
    }
  };
  if (def.duel) g.duel = {
    rival: duel.name, seat: duel.seat,
    ready(fn){ duel.ready(safe(fn)) },
    exchange(turn, mine, fn){
      if (!validChoice(mine)) return fail(new Error(`${id}: 선택 값은 -1~999 정수여야 해요 (받은 값 ${mine})`));
      duel.exchange(turn, mine, safe(fn));
    }
  };
  safe(def.play.bind(def))(g);
}

