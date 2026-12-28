/* 물컵 채우기 (1대1 대결, 긴장감)
   번갈아 물병을 꾹 눌러 컵에 물을 따른다. 컵 가장자리를 넘어도 표면장력 때문에 물이 볼록하게 버티지만,
   숨겨진 한계를 넘기는 순간 쏟아지고, 쏟은 사람이 진다.
   넘침 판정은 두 사람 모두 같은 값(g.random으로 정한 한계 + 서로 주고받은 따른 시간)으로만 계산한다.
   출렁이는 물결, 볼록한 돔, 떨림은 눈에 보이는 연출일 뿐이라 사람마다 조금 달라도 결과에는 영향이 없다. */
(() => {
/* 단위: 물의 양은 0.01ml, 따른 시간은 1/100초. 물은 초당 10ml(= 1/100초에 0.1ml)씩 나온다 */
const C = 10000, S0 = 3500, RATE = 10;      /* 컵 가득 100ml, 처음 35ml */
const MIN = 30, MAX = 250, IDLE = 10;       /* 한 번에 0.3~2.5초, 안 누르면 10초 뒤 자동 */
const TOP = 118, BOT = 290, LT = 120, RT = 280, LB = 138, RB = 262, N = 48, CX = 200, MOUTH = 56;
const PXU = (BOT - TOP) / C, DOMEU = 0.021;
const clampCs = v => Math.max(MIN, Math.min(MAX, Math.round(Number.isFinite(v) ? v : MIN)));
const wl = y => LT + (LB - LT) * (Math.max(y, TOP) - TOP) / (BOT - TOP);
const wr = y => RT + (RB - RT) * (Math.max(y, TOP) - TOP) / (BOT - TOP);
const lerp = (a, b, t) => a + (b - a) * t;
const NS = "http://www.w3.org/2000/svg";

/* AI는 한계의 정확한 값을 모른다. 컵 가득 + 6~16ml 어딘가라는 것만 안다.
   어려움: 그 범위만 가지고 "내가 안 쏟고 상대가 쏟을 확률"이 가장 큰 양을 미리 계산해 두고 고른다 (한 번만 계산) */
let AIMEM = {lvl: S0}, PLAN = null;
const plan = () => {
  if (PLAN) return PLAN;
  const A = C + 600, Bm = C + 1600, st = 50, step = 5, top = Math.ceil((Bm + MAX * RATE) / st) + 2;
  const alive = x => x <= A ? 1 : x >= Bm ? 0 : (Bm - x) / (Bm - A);          /* 한계가 x보다 클 확률 */
  const F = new Float64Array(top + 1), best = new Array(top + 1).fill(MIN);    /* F: 지금 따를 차례인 쪽이 이길 확률 */
  for (let i = top; i >= 0; i--){
    const l = i * st, a0 = alive(l); if (a0 <= 0){ F[i] = 0; continue }
    let bv = -1; best[i] = [];
    for (let cs = MIN; cs <= MAX; cs += step){
      const j = Math.min(top, Math.round((l + cs * RATE) / st)), val = alive(l + cs * RATE) / a0 * (1 - F[j]);
      if (val > bv + 1e-9){ bv = val; best[i] = [cs] } else if (val > bv - .02) best[i].push(cs);
    }
    F[i] = bv;
  }
  return PLAN = {st, top, best};
};
const aiPick = (diff, lvl, random) => {
  if (diff === "easy") return clampCs(MIN + random() * (160 - MIN));        /* 위험을 안 따지고 아무렇게나 */
  if (diff === "hard"){
    const P = plan(), i = Math.max(0, Math.min(P.top, Math.round(lvl / P.st))), opts = P.best[i];
    return Array.isArray(opts) && opts.length ? clampCs(opts[Math.floor(random() * opts.length)]) : MIN;
  }
  const room = (C + 450 - lvl) / RATE;                                       /* 보통: 마음속 목표선(컵 가득 + 4.5ml)까지 */
  if (room <= MIN) return MIN;
  return clampCs(MIN + random() * (Math.min(MAX, room) - MIN));
};

const GLASS = `M${LT} ${TOP}L${LB} ${BOT - 9}Q${LB + 1} ${BOT} ${LB + 10} ${BOT}H${RB - 10}Q${RB - 1} ${BOT} ${RB} ${BOT - 9}L${RT} ${TOP}`;
const SCENE = `<svg viewBox="0 0 400 320" aria-hidden="true">
<defs>
<linearGradient id="wg-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#86ccff"/><stop offset="1" stop-color="#3a7fe0"/></linearGradient>
<clipPath id="wg-clip"><path d="M${LT} 0H${RT}V${TOP}L${RB} ${BOT - 9}Q${RB - 1} ${BOT} ${RB - 10} ${BOT}H${LB + 10}Q${LB + 1} ${BOT} ${LB} ${BOT - 9}L${LT} ${TOP}Z"/></clipPath>
</defs>
<path d="M24 ${BOT + 2}H376" stroke="#3a4575" stroke-width="2"/>
<ellipse cx="200" cy="${BOT + 3}" rx="84" ry="4" fill="#0b1030" opacity=".45"/>
<ellipse class="wg-puddle" cx="200" cy="${BOT + 8}" rx="0" ry="0" fill="#5aa9f0" opacity=".8"/>
<path d="${GLASS}Z" fill="#fff" fill-opacity=".05"/>
<g clip-path="url(#wg-clip)"><path class="wg-water" fill="url(#wg-grad)" fill-opacity=".93"/></g>
<polyline class="wg-line" fill="none" stroke="#dff1ff" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
<path d="${GLASS}" fill="none" stroke="#eef1ff" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" opacity=".92"/>
<path d="M131 150L142 268" stroke="#fff" stroke-opacity=".16" stroke-width="6" stroke-linecap="round"/>
<circle class="wg-rim" cx="${LT}" cy="${TOP}" r="3.4" fill="#fff"/><circle class="wg-rim" cx="${RT}" cy="${TOP}" r="3.4" fill="#fff"/>
<path class="wg-sl" pathLength="1" fill="none" stroke="#86ccff" stroke-linecap="round" stroke-width="0" d="M${LT + 3} ${TOP - 1}Q${LT - 12} ${TOP - 5} ${LT - 14} ${TOP + 22}L${LT - 14} ${BOT + 3}"/>
<path class="wg-sr" pathLength="1" fill="none" stroke="#86ccff" stroke-linecap="round" stroke-width="0" d="M${RT - 3} ${TOP - 1}Q${RT + 12} ${TOP - 5} ${RT + 14} ${TOP + 22}L${RT + 14} ${BOT + 3}"/>
<g class="wg-drops" fill="#a6dbff"></g>
<path class="wg-stream" fill="#8fd0ff" visibility="hidden"/>
<line class="wg-flow" x1="${CX}" x2="${CX}" y1="${MOUTH}" y2="${MOUTH}" stroke="#fff" stroke-opacity=".55" stroke-width="1.4" stroke-dasharray="4 6" visibility="hidden"/>
<g class="wg-bottle" style="color:#7590ff">
<rect x="-17" y="-26" width="34" height="40" rx="10" fill="currentColor"/>
<path d="M-17 6Q-17 22 -7 26V30H7V26Q17 22 17 6Z" fill="currentColor"/>
<rect x="-17" y="-8" width="34" height="14" fill="#fff" opacity=".22"/>
<rect x="-11" y="-20" width="5" height="28" rx="2.5" fill="#fff" opacity=".3"/>
</g>
</svg>`;

Arena.addGame({
  id: "water_glass",
  cat: "tension",
  mini: "M12 7h24l-3 33H15z M14 22c4-3 6 3 10 0s6 3 10 0",
  duel: true,
  better: "high",
  ai: {
    choose({turn, mine, diff, seed, random}){
      if (turn === 0) AIMEM = {lvl: S0};
      const aiActive = (((seed & 1) + (turn >> 1)) & 1) === 1;     /* 연습·AI대전에서 AI는 1번 자리 */
      if (turn % 2 === 0) return aiActive ? 1 : 0;                  /* 짝수 차례: 따르기 시작 신호 */
      const cs = aiActive ? aiPick(diff, AIMEM.lvl, random) : clampCs(mine);
      AIMEM.lvl += cs * RATE;                                       /* 끝 차례: 따른 시간. 양쪽 합을 따라가며 센다 */
      return aiActive ? cs : 0;
    }
  },
  text: {
    ko:{name:"한 방울만 더", alias:"물컵 채우기 물컵 물 water", desc:"번갈아 물병을 꾹 눌러 컵에 물을 따라요. 컵 위로 표면장력 때문에 볼록 솟아도 한계를 넘으면 쏟아지고, 쏟은 사람이 져요", unit:"승",
      hold:"꾹 눌러서 따르기", holding:"따르는 중…", yourTurn:"네 차례! 원하는 만큼 따라요", rivalTurn:"상대가 따르는 중…",
      hint:"누르는 동안 물이 나와요. 최소 0.3초는 따라야 해요 (스페이스바도 돼요)", idle:"{s}초 안에 안 누르면 자동으로 따라져요",
      bulge:"물이 컵 위로 볼록 솟았어요! 표면이 떨릴수록 한계가 가까워요", overMe:"넘쳤다! 네가 졌어요", overRival:"상대가 넘쳤어요! 네가 이겼어요", turnN:"{i}번째 따르기", poured:"{ml}ml 따랐어요", rivalPoured:"상대가 {ml}ml 따랐어요"},
    zh:{name:"再来一滴", alias:"倒水挑战 倒水", desc:"轮流按住水瓶往杯里倒水。水面超过杯沿后会因表面张力鼓起来，但一旦超过极限就会溢出，溢出的人输", unit:"胜",
      hold:"按住倒水", holding:"倒水中…", yourTurn:"轮到你了！想倒多少就倒多少", rivalTurn:"对手正在倒水…",
      hint:"按住时水会流出，至少要倒0.3秒（也可以按空格键）", idle:"{s}秒内不按会自动倒水",
      bulge:"水面已经鼓出杯口！水面抖得越厉害，离极限越近", overMe:"溢出来了！你输了", overRival:"对手溢出来了！你赢了", turnN:"第 {i} 次倒水", poured:"倒了 {ml}ml", rivalPoured:"对手倒了 {ml}ml"},
    ja:{name:"あと一滴", alias:"コップに水を注ぐ 水", desc:"交代でボトルを押し続けてコップに水を注ぎます。縁を越えても表面張力で盛り上がりますが、限界を超えるとこぼれて、こぼした人の負け", unit:"勝",
      hold:"押し続けて注ぐ", holding:"注いでいます…", yourTurn:"あなたの番！好きなだけ注ごう", rivalTurn:"相手が注いでいます…",
      hint:"押している間、水が出ます。最低0.3秒は注ぎます（スペースキーも使えます）", idle:"{s}秒以内に押さないと自動で注がれます",
      bulge:"水がコップの縁から盛り上がった！表面が震えるほど限界が近い", overMe:"こぼれた！あなたの負け", overRival:"相手がこぼした！あなたの勝ち", turnN:"{i}回目", poured:"{ml}ml 注ぎました", rivalPoured:"相手が{ml}ml 注ぎました"},
    en:{name:"One More Drop", alias:"Water Glass water", desc:"Take turns holding the bottle to pour into the glass. Surface tension lets the water bulge over the rim, but pass the limit and it spills. Whoever spills loses", unit:" win",
      hold:"Hold to pour", holding:"Pouring…", yourTurn:"Your turn! Pour as much as you dare", rivalTurn:"Opponent is pouring…",
      hint:"Water flows while you hold. You must pour at least 0.3s (Space works too)", idle:"Pours by itself in {s}s if you don't press",
      bulge:"The water bulges over the rim! The more it trembles, the closer the limit", overMe:"It spilled! You lose", overRival:"They spilled! You win", turnN:"Pour {i}", poured:"Poured {ml} ml", rivalPoured:"They poured {ml} ml"}
  },
  icon: '<path d="M51 28L57 68Q58 71 63 71H87Q92 71 93 68L99 28Q75 8 51 28Z" fill="#6fb6ff"/><path d="M50 28L57 68Q58 71 63 71H87Q92 71 93 68L100 28" fill="none" stroke="#eef1ff" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"/><path d="M75 0V12" stroke="#6fb6ff" stroke-width="3.5" stroke-linecap="round"/><circle cx="116" cy="22" r="4" fill="#6fb6ff"/><circle cx="34" cy="40" r="3" fill="#6fb6ff"/>',
  css: `
.wg{display:flex;flex-direction:column;align-items:center;gap:8px;width:min(560px,100%)}
.wg-msg{font-size:20px;font-weight:700;min-height:1.5em}
.wg-msg.good{color:#6fe0a8} .wg-msg.bad{color:#ff93a2}
.wg-tens{min-height:1.3em;font-size:14px;font-weight:700;color:#ffca52}
.wg-scene{width:min(280px,100%)}
.wg-scene svg{display:block;width:100%;height:auto;overflow:visible}
.wg-flow{animation:wgflow .3s linear infinite}
@keyframes wgflow{to{stroke-dashoffset:-10}}
.wg-gauge{display:flex;align-items:center;gap:10px;width:min(280px,100%)}
.wg-bar{position:relative;flex:1;height:10px;border-radius:5px;background:var(--arena2);overflow:hidden}
.wg-bar i{position:absolute;inset:0 auto 0 0;width:0;background:#7cc4ff}
.wg-bar b{position:absolute;top:0;bottom:0;left:${(MIN / MAX * 100).toFixed(1)}%;width:2px;background:#ffca52}
.wg-amt{min-width:62px;text-align:right;font-weight:700;font-size:14px;font-variant-numeric:tabular-nums}
.arena .wg-hold{min-width:min(260px,100%);touch-action:none}
.arena .wg-hold.on{background:#7cc4ff}
.arena .wg-hold:disabled{opacity:.45}
.wg .hint{font-size:13px;min-height:1.3em}
@media (prefers-reduced-motion:reduce){.wg-flow{animation:none}}`,
  play(g){
    const me = g.duel.seat, first = g.seed & 1;
    const LIMIT = C + 600 + Math.floor(g.random() * 1001);        /* 숨겨진 한계: 컵 가득 + 6~16ml. 두 사람이 같은 값 */
    let level = S0, k = 0, tk = 0, done = false, cur = null, P = null, B = null, shown = 0, lastShown = 0, streamUntil = 0;
    let lvNow = S0, idleTimer = 0;

    /* ---------- 화면 ---------- */
    const scene = g.el("div", {class:"wg-scene"}); scene.innerHTML = SCENE;
    const $ = s => scene.querySelector(s);
    const water = $(".wg-water"), line = $(".wg-line"), stream = $(".wg-stream"), flow = $(".wg-flow"), bottle = $(".wg-bottle");
    const sl = $(".wg-sl"), sr = $(".wg-sr"), puddle = $(".wg-puddle"), dropsG = $(".wg-drops"), rims = scene.querySelectorAll(".wg-rim");
    const msg = g.el("div", {class:"wg-msg", "aria-live":"polite"}), tens = g.el("div", {class:"wg-tens"}), hint = g.el("div", {class:"hint"}, g.t("hint"));
    const fill = g.el("i"), amt = g.el("span", {class:"wg-amt"}, "0.0 ml");
    const hold = g.el("button", {type:"button", class:"btn big wg-hold"}, g.t("hold"));
    const say = (text, mood = "") => { msg.textContent = text; msg.className = "wg-msg " + mood };

    /* ---------- 물리 (눈에 보이는 연출) ---------- */
    const w = new Float32Array(N + 1), v = new Float32Array(N + 1);
    let dome = 0, dv = 0, tilt = 0, tv = 0;
    const drops = [];
    const kick = (t, d) => { tv += t; dv += d };
    function spawn(x, y, vx, vy, r){
      if (drops.length > 40) return;
      const el = document.createElementNS(NS, "circle"); el.setAttribute("r", r); dropsG.append(el);
      drops.push({x, y, vx, vy, el});
    }
    function physics(){
      const lv = lvNow, pinned = lv >= C, ratio = Math.max(0, Math.min(1, (lv - C) / (LIMIT - C)));
      /* 물결: 이웃과 평평해지려는 힘. 컵 위로 솟았을 때는 양 끝이 컵 가장자리에 붙어 있고(표면장력), 아래에서는 벽에서 되튄다 */
      for (let i = 0; i <= N; i++){
        const l = i > 0 ? w[i - 1] : (pinned ? 0 : w[1]), r = i < N ? w[i + 1] : (pinned ? 0 : w[N - 1]);
        v[i] += (l + r - 2 * w[i]) * 0.32;
      }
      for (let i = 0; i <= N; i++){ v[i] *= 0.985; w[i] += v[i] }
      if (pinned){ w[0] = w[N] = 0; v[0] = v[N] = 0 }
      if (stream.getAttribute("visibility") !== "hidden"){            /* 물줄기가 떨어지는 자리가 살짝 파이고 튄다 */
        const c = N >> 1;
        for (let d = -2; d <= 2; d++) w[c + d] += (-1.8 * (1 - Math.abs(d) / 3) - w[c + d]) * .08;
        v[c - 1 + ((Math.random() * 3) | 0)] += (Math.random() - .5) * .7;
        if (Math.random() < .5) spawn(CX + (Math.random() - .5) * 10, surfY(c), (Math.random() - .5) * 2.2, -1.6 - Math.random() * 1.6, 1 + Math.random() * 1.2);
      }
      if (ratio > 0){                                                  /* 한계가 가까울수록 파르르 떤다 */
        const q = ratio * ratio;
        for (let i = 1; i < N; i++) v[i] += (Math.random() - .5) * .22 * q;
        dv += (Math.random() - .5) * .5 * q; tv += (Math.random() - .5) * .1 * q;
      }
      const domeT = Math.max(0, lv - C) * DOMEU;                       /* 솟은 물은 스프링처럼 따라가며 출렁인다 */
      dv += (domeT - dome) * .10; dv *= .88; dome += dv;
      tv -= .024 * tilt; tv *= .988; tilt += tv;
      for (let i = drops.length - 1; i >= 0; i--){
        const d = drops[i]; d.vy += .2; d.x += d.vx; d.y += d.vy;
        d.el.setAttribute("cx", d.x.toFixed(1)); d.el.setAttribute("cy", d.y.toFixed(1));
        if (d.y > (d.spill ? BOT + 2 : surfY(N >> 1)) && d.vy > 0){ d.el.remove(); drops.splice(i, 1) }
      }
    }
    let surf = new Array(N + 1).fill(BOT);
    const surfY = i => surf[i];
    function render(now){
      const lv = lvNow, pinned = lv >= C, yw = BOT - Math.min(lv, C) * PXU, men = Math.max(0, Math.min(1, (C - lv) / 300));
      const ys = [];
      for (let i = 0; i <= N; i++){
        const u = 2 * i / N - 1, a = Math.abs(u);
        const mn = men * 2.6 * (Math.exp(-i / 1.5) + Math.exp(-(N - i) / 1.5));
        let y = yw + w[i] - dome * (1 - Math.pow(a, 2.6)) + tilt * (pinned ? u * (1 - u * u) * 1.6 : u) - mn;
        ys.push(Math.min(BOT - 2, Math.max(TOP - 70, y)));
      }
      surf = ys;
      const x0 = wl(ys[0]), xN = wr(ys[N]); let pts = "";
      for (let i = 0; i <= N; i++) pts += (lerp(x0, xN, i / N)).toFixed(1) + "," + ys[i].toFixed(1) + " ";
      line.setAttribute("points", pts);
      water.setAttribute("d", "M" + pts.trim().replace(/ /g, "L").replace(/,/g, " ") + `L${RB} ${BOT}L${LB} ${BOT}Z`);
      const ratio = Math.max(0, Math.min(1, (lv - C) / (LIMIT - C)));
      line.setAttribute("stroke", `rgb(${Math.round(lerp(223, 255, ratio))},${Math.round(lerp(241, 170, ratio))},${Math.round(lerp(255, 110, ratio))})`);
      rims.forEach(r => r.setAttribute("fill", ratio > 0 ? `rgb(255,${Math.round(lerp(236, 140, ratio))},${Math.round(lerp(190, 90, ratio))})` : "#fff"));
      /* 물줄기 */
      const pouring = (P && !P.stopped && P.live) || now < streamUntil;
      if (pouring){
        const yc = ys[N >> 1] + 1, jx = (Math.random() - .5) * .8;
        stream.setAttribute("d", `M${CX - 2.6 + jx} ${MOUTH}L${CX + 2.6 + jx} ${MOUTH}L${CX + 1.6} ${yc}L${CX - 1.6} ${yc}Z`);
        flow.setAttribute("y2", yc); stream.setAttribute("visibility", "visible"); flow.setAttribute("visibility", "visible");
        bottle.setAttribute("transform", `translate(${CX + jx} ${26 + Math.random() * .8})`);
      } else {
        stream.setAttribute("visibility", "hidden"); flow.setAttribute("visibility", "hidden");
        bottle.setAttribute("transform", `translate(${CX} 26)`);
      }
      /* 넘침 */
      if (B){
        const sp = Math.max(0, Math.min(1, (now - B.t) / 1700)), grow = Math.min(1, sp * 3.2);
        const sw = 10 * Math.sin(Math.min(1, sp * 1.2) * Math.PI / 2) * (1 - Math.max(0, sp - .55) / .45 * .85);
        sl.setAttribute("stroke-width", (sw * (B.side < 0 ? 1 : .55)).toFixed(2)); sr.setAttribute("stroke-width", (sw * (B.side > 0 ? 1 : .55)).toFixed(2));
        sl.setAttribute("stroke-dasharray", `${grow} 2`); sr.setAttribute("stroke-dasharray", `${grow} 2`);
        const e = 1 - Math.pow(1 - sp, 3);
        puddle.setAttribute("rx", (122 * e).toFixed(1)); puddle.setAttribute("ry", (9 * e).toFixed(1));
        if (sp < .6) for (let n = 0; n < 2; n++){ const s = Math.random() < (B.side < 0 ? .65 : .35) ? -1 : 1; spawn(s < 0 ? LT : RT, TOP, s * (.8 + Math.random() * 2), -1.5 - Math.random() * 2.5, 1.2 + Math.random() * 1.5); drops[drops.length - 1] && (drops[drops.length - 1].spill = true) }
      }
    }

    /* ---------- 한 번 따르기 ---------- */
    function setLevel(now){
      if (B){
        const sp = Math.max(0, Math.min(1, (now - B.t) / 1700)), e = 1 - Math.pow(1 - Math.min(1, sp * 1.4), 3);
        lvNow = lerp(B.from, C - 250, e);
      } else lvNow = level + shown * RATE;
    }
    function think(now){
      if (!P || P.stopped || B) return;
      const el = (now - P.t0) / 10;
      if (P.mine){
        if (P.sent) return;
        shown = Math.min(el, MAX);
        if (el >= MAX) return stopMine(MAX);
        if (level + el * RATE > LIMIT) return stopMine(clampCs(Math.ceil(el)));      /* 컵이 한계를 넘는 순간 */
        return;
      }
      const cs = cur.cs;
      if (cs == null){ shown = Math.min(el, MAX, Math.max(0, (LIMIT - level) / RATE - .05)); return }    /* 아직 양을 모르면 한계 바로 앞에서 기다린다 */
      if (level + cs * RATE > LIMIT){
        const ex = (LIMIT - level) / RATE;
        if (el > ex){ shown = ex; return burst(false) }
        shown = el;
      } else if (el >= cs){ shown = cs; commit(cs) }
      else shown = el;
    }
    function stopMine(cs){
      const t = tk; cs = clampCs(cs); P.sent = true; P.live = false; shown = Math.min(shown, cs); cur.cs = cs;
      g.duel.exchange(2 * k + 1, cs, r => { if (r == null && tk === t) rivalGone() });
      hold.classList.remove("on"); hold.disabled = true; hold.textContent = g.t("hold");
      if (level + cs * RATE > LIMIT) return burst(true);
      shown = cs; commit(cs);
    }
    function commit(cs){
      P.stopped = true; P.live = false; level += cs * RATE; lastShown = cs; shown = 0; k++; kick(-.45 + Math.random() * .15, -.35);
      g.progress(Math.min(1, level / C)); say(g.t(P.mine ? "poured" : "rivalPoured", {ml:(cs / 10).toFixed(1)}));
      const t = tk; g.later(() => { if (tk === t) startTurn() }, 1100);
    }
    function burst(byMe){
      if (done) return;
      done = true; B = {t: performance.now(), from: Math.min(lvNow, LIMIT), me: byMe, side: Math.random() < .5 ? -1 : 1};
      if (P) { P.stopped = true; P.live = false } streamUntil = B.t + 450;
      lastShown = shown; hold.disabled = true; hold.classList.remove("on");
      kick(B.side * 1.5, 1.6);
      say(g.t(byMe ? "overMe" : "overRival"), byMe ? "bad" : "good"); tens.textContent = ""; hint.textContent = ""; g.status("");
      for (let n = 0; n < 26; n++){ const s = Math.random() < .5 ? -1 : 1; spawn(s < 0 ? LT : RT, TOP - 4, s * (1 + Math.random() * 3), -2 - Math.random() * 4, 1.4 + Math.random() * 1.8); drops[drops.length - 1].spill = true }
      g.later(() => g.finish(byMe ? 0 : 1, byMe ? 1 : 0), 2700);
    }
    function rivalGone(){
      if (done) return;
      done = true; P && (P.stopped = true); shown = 0; hold.disabled = true; hint.textContent = ""; g.status(""); say(g.t("rivalLeft"));
      g.later(() => g.finish(1, 0), 1700);
    }

    /* 내가 누르고 있는 쪽 */
    function startPour(){
      if (done || !cur || !cur.mine || cur.started) return;
      cur.started = true; hint.textContent = ""; hold.classList.add("on"); hold.textContent = g.t("holding");
      P = {mine:true, t0:performance.now(), live:true, sent:false, stopped:false};
      const t = tk; g.duel.exchange(2 * k, 1, r => { if (r == null && tk === t) rivalGone() });
      kick(.25, -.2);
    }
    function release(){
      if (done || !cur || !cur.mine || !P || !P.mine || P.sent || P.stopped) return;
      stopMine(clampCs(Math.floor((performance.now() - P.t0) / 10)));
    }
    /* 상대가 따르는 걸 지켜보는 쪽 */
    function beginReplay(){
      if (P) return;
      P = {mine:false, t0:performance.now(), live:true, stopped:false}; kick(-.25, -.2);
    }

    function startTurn(){
      if (done) return;
      const t = ++tk, mine = ((first + k) & 1) === me;
      cur = {mine, started:false, cs:null}; P = null; shown = 0; lastShown = 0;
      bottle.style.color = mine ? "#7590ff" : "#ff6d80";
      say(g.t(mine ? "yourTurn" : "rivalTurn")); g.status(g.t("turnN", {i:k + 1}));
      hold.textContent = g.t("hold"); hold.disabled = !mine; hold.classList.remove("on");
      if (mine){
        const t0 = performance.now();
        hint.textContent = g.t("hint");
        clearInterval(idleTimer);
        idleTimer = g.every(() => { if (tk === t && !cur.started && !done) hint.textContent = g.t("idle", {s:Math.max(0, Math.ceil(IDLE - (performance.now() - t0) / 1000))}) }, 500);
        g.later(() => { if (tk === t && !cur.started && !done){ startPour(); g.later(() => { if (tk === t) release() }, MIN * 10) } }, IDLE * 1000);
      } else {
        hint.textContent = "";
        g.duel.exchange(2 * k, 0, r => { if (tk !== t || done) return; if (r == null) return rivalGone(); beginReplay() });
        g.duel.exchange(2 * k + 1, 0, r => {
          if (tk !== t || done) return; if (r == null) return rivalGone();
          cur.cs = clampCs(r); beginReplay();
        });
      }
    }

    /* ---------- 시작 ---------- */
    const loopState = {last: performance.now(), acc: 0};
    function loop(){
      const now = performance.now();
      loopState.acc = Math.min(loopState.acc + now - loopState.last, 100); loopState.last = now;
      think(now); setLevel(now);
      while (loopState.acc >= 16.67){ loopState.acc -= 16.67; setLevel(now); physics() }
      render(now);
      const s = P && !P.stopped ? shown : lastShown;
      fill.style.width = Math.min(100, s / MAX * 100).toFixed(1) + "%"; amt.textContent = (s / 10).toFixed(1) + " ml";
      if (!done) tens.textContent = lvNow >= C ? g.t("bulge") : "";
      g.frame(loop);
    }
    g.press(hold, startPour);
    g.on(window, "pointerup", release); g.on(window, "pointercancel", release); g.on(window, "blur", release);
    g.on(window, "keydown", e => { if (e.code !== "Space") return; e.preventDefault(); if (!e.repeat) startPour() });
    g.on(window, "keyup", e => { if (e.code === "Space") release() });

    g.intro(() => {
      g.show(g.el("div", {class:"mid"}, g.t("waitRival")));
      g.duel.ready(ok => {
        if (!ok){ done = true; g.show(g.el("div", {class:"mid"}, g.t("rivalLeft"))); return g.later(() => g.finish(0, 0), 1700) }
        g.show(g.el("div", {class:"wg"}, msg, tens, scene, g.el("div", {class:"wg-gauge"}, g.el("div", {class:"wg-bar"}, fill, g.el("b")), amt), hold, hint));
        loopState.last = performance.now(); g.frame(loop); startTurn();
      });
    });
  }
});
})();
