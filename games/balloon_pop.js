/* 풍선 터뜨리기 (1대1 대결, 긴장감)
   번갈아 풍선에 바람을 1~3번 넣는다. 풍선은 10~22번째 바람 사이 어딘가에서 터지고(판마다 숨겨진 값, g.random으로 둘이 같음),
   터뜨린 사람이 진다. 부푼 모양과 떨림은 연출일 뿐이고 판정은 "누적 바람 횟수"로만 한다. */
(() => {
const LOW = 10, HIGH = 22, WAIT = 8, STEP = 520;     /* 터질 수 있는 범위, 고르는 시간(초), 바람 한 번 넣는 간격(ms) */
const NS = "http://www.w3.org/2000/svg";
const okN = v => Number.isInteger(v) && v >= 1 && v <= 3 ? v : 1;      /* 상대가 보낸 값(시간 초과 -1 포함)은 믿지 않고 확인 */
const lerp = (a, b, t) => a + (b - a) * t;

/* AI: 풍선이 LOW~HIGH 사이 어딘가에서 터진다는 것만 안다 */
let AIMEM = {total: 0}, PLAN = null;
const alive = x => x < LOW ? 1 : x >= HIGH ? 0 : (HIGH - x) / (HIGH - LOW + 1);    /* x번을 불어도 안 터질 확률 */
const plan = () => {
  if (PLAN) return PLAN;
  const F = new Array(HIGH + 4).fill(0), best = new Array(HIGH + 4).fill([1]);      /* F[l]: l번 분 상태에서 내 차례인 쪽이 이길 확률 */
  for (let l = HIGH + 2; l >= 0; l--){
    const a0 = alive(l); if (a0 <= 0) continue;
    let bv = -1; best[l] = [];
    for (let n = 1; n <= 3; n++){
      const val = alive(l + n) / a0 * (1 - (F[l + n] || 0));
      if (val > bv + 1e-9){ bv = val; best[l] = [n] } else if (val > bv - .03) best[l].push(n);
    }
    F[l] = bv;
  }
  return PLAN = {best};
};
const aiPick = (diff, total, random) => {
  if (diff === "hard"){ const o = plan().best[Math.min(total, HIGH + 2)]; return o && o.length ? o[Math.floor(random() * o.length)] : 1 }
  if (diff === "normal" && total + 3 < LOW){ return 1 + Math.floor(random() * 3) }     /* 안전한 구간에서는 마음껏 */
  if (diff === "normal"){ return random() < .6 ? 1 : 1 + Math.floor(random() * 3) }   /* 위험해지면 조심조심 */
  return 1 + Math.floor(random() * 3);
};

const SCENE = `<svg viewBox="0 0 400 320" aria-hidden="true">
<ellipse cx="200" cy="312" rx="90" ry="5" fill="#0b1030" opacity=".4"/>
<rect x="150" y="304" width="100" height="10" rx="5" fill="#3a4575"/>
<rect x="186" y="282" width="28" height="22" rx="5" fill="#5a6aa8"/>
<rect class="bp-rod" x="196" y="268" width="8" height="18" fill="#9ea8d4"/>
<rect class="bp-handle" x="174" y="260" width="52" height="9" rx="4.5" fill="#eef1ff"/>
<rect x="195" y="250" width="10" height="14" fill="#7a86bd"/>
<g class="bp-shards"></g>
<g class="bp-balloon" transform="translate(200 250)">
<path class="bp-string" fill="none" stroke="#cfd6f5" stroke-width="2" stroke-linecap="round"/>
<ellipse class="bp-body" cx="0" cy="-40" rx="30" ry="34" fill="#ff5a6e"/>
<path class="bp-knot" d="M-5 4L5 4L0 -6Z" fill="#ff5a6e"/>
<ellipse class="bp-shine" cx="-10" cy="-52" rx="6" ry="11" fill="#fff" opacity=".35" transform="rotate(25 -10 -52)"/>
</g>
<circle class="bp-flash" cx="200" cy="150" r="0" fill="#fff" opacity="0"/>
<text class="bp-pop" x="200" y="160" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-size="64" font-weight="700" fill="#ffca52" stroke="#151c3b" stroke-width="6" paint-order="stroke" opacity="0" transform="scale(1)">POP!</text>
</svg>`;

Arena.addGame({
  id: "balloon_pop",
  cat: "tension",
  mini: "M24 5a11 14 0 1 0 0 28a11 14 0 1 0 0-28z M24 33l-3 4h6z M24 37c-3 3 3 5 0 9",
  duel: true,
  better: "high",
  ai: {
    choose({turn, mine, diff, seed, random}){
      if (turn === 0) AIMEM = {total: 0};
      const aiActive = (((seed & 1) + turn) & 1) === 1;      /* 연습·AI대전에서 AI는 1번 자리 */
      if (!aiActive){ AIMEM.total += okN(mine); return 0 }
      const n = aiPick(diff, AIMEM.total, random); AIMEM.total += n; return n;
    }
  },
  text: {
    ko:{name:"터지기 전에", alias:"풍선 터뜨리기 풍선 balloon", desc:"번갈아 풍선에 바람을 1~3번씩 넣어요. 10~22번째 사이 어딘가에서 터지고, 터뜨린 사람이 져요", unit:"승",
      n1:"1번 불기", n2:"2번 불기", n3:"3번 불기", yourTurn:"네 차례! 몇 번 불까?", rivalTurn:"상대가 고르는 중…", count:"지금까지 {n}번 · {lo}~{hi}번째 사이에 터져요",
      keys:"1·2·3 키로도 고를 수 있어요", clock:"{s}초 안에 안 고르면 1번 불어요", overMe:"펑! 네가 터뜨렸어요… 졌어요", overRival:"펑! 상대가 터뜨렸어요! 이겼어요", turnN:"{i}번째 차례", rivalPick:"상대가 {n}번 불어요", minePick:"{n}번 불어요!"},
    zh:{name:"爆炸之前", alias:"吹爆气球 气球", desc:"轮流给气球打气，每次1~3下。气球会在第10~22下之间的某一下爆掉，弄爆的人输", unit:"胜",
      n1:"打1下", n2:"打2下", n3:"打3下", yourTurn:"轮到你了！打几下？", rivalTurn:"对手正在选择…", count:"已打{n}下 · 会在第{lo}~{hi}下之间爆",
      keys:"也可以按 1·2·3 键选择", clock:"{s}秒内不选会自动打1下", overMe:"砰！你把它弄爆了…你输了", overRival:"砰！对手弄爆了！你赢了", turnN:"第 {i} 轮", rivalPick:"对手打{n}下", minePick:"打{n}下！"},
    ja:{name:"割れる前に", alias:"風船を割るな 風船", desc:"交代で風船に空気を1〜3回ずつ入れます。10〜22回目のどこかで割れて、割った人の負け", unit:"勝",
      n1:"1回入れる", n2:"2回入れる", n3:"3回入れる", yourTurn:"あなたの番！何回入れる？", rivalTurn:"相手が選んでいます…", count:"ここまで{n}回 · {lo}〜{hi}回目のどこかで割れる",
      keys:"1・2・3キーでも選べます", clock:"{s}秒以内に選ばないと1回入れます", overMe:"パン！あなたが割りました…負け", overRival:"パン！相手が割りました！勝ち", turnN:"{i}ターン目", rivalPick:"相手が{n}回入れます", minePick:"{n}回入れます！"},
    en:{name:"Before It Pops", alias:"Balloon Pop balloon", desc:"Take turns pumping the balloon 1 to 3 times. It bursts somewhere between pump 10 and 22, and whoever pops it loses", unit:" win",
      n1:"Pump 1", n2:"Pump 2", n3:"Pump 3", yourTurn:"Your turn! How many pumps?", rivalTurn:"Opponent is choosing…", count:"{n} pumps so far · bursts between pump {lo} and {hi}",
      keys:"You can also press 1, 2 or 3", clock:"Pumps once in {s}s if you don't choose", overMe:"Pop! You burst it… you lose", overRival:"Pop! They burst it! You win", turnN:"Turn {i}", rivalPick:"They pump {n}", minePick:"Pumping {n}!"}
  },
  icon: '<ellipse cx="75" cy="30" rx="22" ry="25" fill="#ff5a6e"/><ellipse cx="66" cy="20" rx="4" ry="8" fill="#fff" opacity=".4" transform="rotate(25 66 20)"/><path d="M71 54L79 54L75 49Z" fill="#ff5a6e"/><path d="M75 54Q70 62 76 68" fill="none" stroke="#cfd6f5" stroke-width="2"/><path d="M110 16l5 7M122 30l8-1M112 44l7 5" stroke="#ffca52" stroke-width="3" stroke-linecap="round"/>',
  css: `
.bp{display:flex;flex-direction:column;align-items:center;gap:8px;width:min(560px,100%)}
.bp-msg{font-size:20px;font-weight:700;min-height:1.5em}
.bp-msg.good{color:#6fe0a8} .bp-msg.bad{color:#ff93a2}
.bp-tens{min-height:1.3em;font-size:14px;font-weight:700;color:#ffca52}
.bp-scene{width:min(256px,100%)}
.bp-scene svg{display:block;width:100%;height:auto;overflow:visible}
.bp-time{width:100%;height:6px;display:flex;justify-content:center}
.bp-picks{display:flex;gap:10px}
.bp-picks{width:min(340px,100%)}
.arena .bp-picks .btn{flex:1 1 0;min-width:0;padding:13px 8px;white-space:nowrap}
.arena .bp-picks .btn.sel{background:#ffca52;opacity:1}
.bp .hint{font-size:13px;min-height:1.3em}`,
  play(g){
    const me = g.duel.seat, first = g.seed & 1;
    const POP = LOW + Math.floor(g.random() * (HIGH - LOW + 1));       /* 숨겨진 터지는 횟수: 둘이 같은 값 */
    let clockTimer = 0, total = 0, turn = 0, tk = 0, done = false, mineTurn = false, picking = false, popAt = 0, bounce = 0, hose = 0;

    const scene = g.el("div", {class:"bp-scene"}); scene.innerHTML = SCENE;
    const $ = s => scene.querySelector(s);
    const balloon = $(".bp-balloon"), body = $(".bp-body"), knot = $(".bp-knot"), shine = $(".bp-shine"), str = $(".bp-string");
    const rod = $(".bp-rod"), handle = $(".bp-handle"), shardsG = $(".bp-shards"), flash = $(".bp-flash"), popTxt = $(".bp-pop");
    const msg = g.el("div", {class:"bp-msg", "aria-live":"polite"}), tens = g.el("div", {class:"bp-tens"}), time = g.el("div", {class:"bp-time"});
    const hint = g.el("div", {class:"hint"}, g.t("keys"));
    const picks = [1, 2, 3].map(n => g.button(g.t("n" + n), () => choose(n), "big"));
    const say = (text, mood = "") => { msg.textContent = text; msg.className = "bp-msg " + mood };
    const showCount = () => { tens.textContent = g.t("count", {n:total, lo:LOW, hi:HIGH}) };

    /* ---------- 풍선 그리기 (연출) ---------- */
    const shards = [];
    let spin = 0;
    function draw(now){
      const ratio = Math.min(1, total / POP), q = ratio * ratio;
      if (!popAt){
        const r = 22 + total * 3.4 + bounce * 6, ry = r * 1.12;
        const wob = Math.sin(now / 38) * q * .03 + Math.sin(now / 91) * q * .02;       /* 터질 때가 가까울수록 파르르 떤다 */
        balloon.setAttribute("transform", `translate(${200 + Math.sin(now / 53) * q * 1.6} 250) rotate(${wob * 40}) scale(${1 + wob} ${1 - wob * .6})`);
        body.setAttribute("rx", r.toFixed(1)); body.setAttribute("ry", ry.toFixed(1)); body.setAttribute("cy", (-ry - 6).toFixed(1));
        shine.setAttribute("cx", (-r * .36).toFixed(1)); shine.setAttribute("cy", (-ry * 1.35).toFixed(1)); shine.setAttribute("rx", (r * .13).toFixed(1)); shine.setAttribute("ry", (ry * .22).toFixed(1));
        shine.setAttribute("transform", `rotate(25 ${(-r * .36).toFixed(1)} ${(-ry * 1.35).toFixed(1)})`);
        const col = `rgb(255,${Math.round(lerp(90, 176, ratio))},${Math.round(lerp(110, 168, ratio))})`;      /* 늘어날수록 얇고 옅어진다 */
        body.setAttribute("fill", col); knot.setAttribute("fill", col);
        str.setAttribute("d", `M0 4Q${Math.sin(now / 400) * 5} 12 ${Math.sin(now / 300 + 1) * 4} 20`);
      }
      bounce *= .86;
      const dy = hose > 0 ? (1 - Math.abs(hose - .5) * 2) * 14 : 0;              /* 펌프 손잡이가 눌렸다 올라온다 */
      handle.setAttribute("y", 260 + dy); rod.setAttribute("y", 268 + dy); rod.setAttribute("height", 18 - dy);
      if (hose > 0) hose = Math.max(0, hose - 16 / 300);
      /* 터진 조각 */
      for (let i = shards.length - 1; i >= 0; i--){
        const s = shards[i]; s.vy += .22; s.x += s.vx; s.y += s.vy; s.rot += s.vr; s.life -= .012;
        s.el.setAttribute("transform", `translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${s.rot.toFixed(0)})`); s.el.setAttribute("opacity", Math.max(0, Math.min(1, s.life)).toFixed(2));
        if (s.life <= 0){ s.el.remove(); shards.splice(i, 1) }
      }
      if (popAt){
        const e = Math.min(1, (now - popAt) / 500);
        flash.setAttribute("r", (20 + e * 130).toFixed(0)); flash.setAttribute("opacity", (.7 * (1 - e)).toFixed(2));
        const k = Math.min(1, (now - popAt) / 220);
        popTxt.setAttribute("opacity", Math.min(1, k * 2).toFixed(2)); popTxt.setAttribute("transform", `translate(${200 - 200 * (.6 + .4 * k)} ${160 - 160 * (.6 + .4 * k)}) scale(${.6 + .4 * k})`);
      }
    }
    function explode(){
      const r = 22 + total * 3.4, ry = r * 1.12, cy = 250 - ry - 6;
      balloon.setAttribute("opacity", "0"); popAt = performance.now();
      const col = "#ff5a6e";
      for (let i = 0; i < 22; i++){
        const a = i / 22 * Math.PI * 2 + Math.random() * .3, sp = 2 + Math.random() * 5;
        const el = document.createElementNS(NS, "path"); el.setAttribute("d", "M0 -7L5 0L0 8L-5 0Z"); el.setAttribute("fill", i % 5 === 0 ? "#ffca52" : col);
        shardsG.append(el); shards.push({el, x:200 + Math.cos(a) * r * .5, y:cy + Math.sin(a) * ry * .5, vx:Math.cos(a) * sp, vy:Math.sin(a) * sp - 1.5, rot:Math.random() * 360, vr:(Math.random() - .5) * 18, life:1.4});
      }
    }

    /* ---------- 진행 ---------- */
    function inflate(){ total++; bounce = 1; hose = 1; g.progress(Math.min(1, total / HIGH)); showCount(); return total >= POP }
    function pumps(n, byMe){
      let i = 0; const t = tk;
      say(g.t(byMe ? "minePick" : "rivalPick", {n}));
      const one = () => {
        if (tk !== t || done) return;
        if (inflate()) return pop(byMe);
        if (++i < n) g.later(one, STEP);
        else { turn++; g.later(() => { if (tk === t) startTurn() }, 1000) }
      };
      g.later(one, 250);
    }
    function pop(byMe){
      if (done) return;
      done = true; explode(); picking = false; time.replaceChildren(); picks.forEach(b => b.disabled = true); hint.textContent = ""; g.status("");
      say(g.t(byMe ? "overMe" : "overRival"), byMe ? "bad" : "good");
      g.later(() => g.finish(byMe ? 0 : 1, byMe ? 1 : 0), 2500);
    }
    function rivalGone(){
      if (done) return;
      done = true; picking = false; time.replaceChildren(); picks.forEach(b => b.disabled = true); hint.textContent = ""; g.status(""); say(g.t("rivalLeft"));
      g.later(() => g.finish(1, 0), 1700);
    }
    function clock(t, until){
      if (tk !== t || done || !picking) return;
      g.status(g.t("clock", {s:Math.max(0, Math.ceil((until - performance.now()) / 1000))}));
    }
    function startTurn(){
      if (done) return;
      const t = ++tk; mineTurn = ((first + turn) & 1) === me; picking = false;
      picks.forEach(b => { b.disabled = true; b.classList.remove("sel") }); time.replaceChildren(); showCount();
      if (mineTurn){
        say(g.t("yourTurn")); picking = true; picks.forEach(b => b.disabled = false);
        const until = performance.now() + WAIT * 1000;
        time.replaceChildren(g.el("div", {class:"timebar"}, g.el("i", {style:`animation-duration:${WAIT * 1000}ms`})));
        clock(t, until); clearInterval(clockTimer); clockTimer = g.every(() => clock(t, until), 250);
        g.later(() => { if (tk === t && picking) choose(-1) }, WAIT * 1000);
        picks[0].focus({preventScroll:true});
      } else {
        say(g.t("rivalTurn")); g.status(g.t("turnN", {i:turn + 1}));
        g.duel.exchange(turn, 0, r => { if (tk !== t || done) return; if (r == null) return rivalGone(); pumps(okN(r), false) });
      }
    }
    function choose(n){
      if (!picking || done || !g.alive) return;
      picking = false; time.replaceChildren(); g.status("");
      picks.forEach((b, i) => { b.disabled = true; b.classList.toggle("sel", i + 1 === n) });
      const t = tk, k = okN(n);
      g.duel.exchange(turn, n, r => { if (r == null && tk === t) rivalGone() });
      pumps(k, true);
    }
    g.on(window, "keydown", e => {
      const n = {Digit1:1, Digit2:2, Digit3:3, Numpad1:1, Numpad2:2, Numpad3:3}[e.code];
      if (!n || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      e.preventDefault(); choose(n);
    });
    function loop(){ draw(performance.now()); g.frame(loop) }

    g.intro(() => {
      g.show(g.el("div", {class:"mid"}, g.t("waitRival")));
      g.duel.ready(ok => {
        if (!ok){ done = true; g.show(g.el("div", {class:"mid"}, g.t("rivalLeft"))); return g.later(() => g.finish(0, 0), 1700) }
        g.show(g.el("div", {class:"bp"}, msg, tens, scene, time, g.el("div", {class:"bp-picks"}, picks), hint));
        g.frame(loop); startTurn();
      });
    });
  }
});
})();
