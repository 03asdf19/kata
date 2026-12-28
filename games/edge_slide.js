/* 테이블 끝 밀기 (1대1 대결, 긴장감)
   번갈아 컵을 테이블 끝 쪽으로 민다. 움직이는 게이지를 눌러 힘을 정하면 컵이 미끄러지는데, 마찰이 매번 조금씩 달라서(판마다 같은 값)
   생각한 만큼 정확히 가지 않는다. 컵이 테이블 끝을 넘어 떨어지면 민 사람이 진다.
   위치는 정수(1/10칸)로만 계산해서 두 사람 화면에서 항상 같은 결과가 나온다. */
(() => {
const EDGE = 1000, S0 = 200, WAIT = 8, SWEEP = 1100;      /* 테이블 끝, 처음 위치(1/10칸), 고르는 시간(초), 게이지가 0에서 100까지 가는 ms */
const DOOM = 34;                                          /* 남은 거리가 이 이하면 가장 약하게 밀어도 떨어진다 (가장 약한 밀기 = 3.5칸) */
const X0 = 30, W = 260, FLOOR = 300, TABLE = 200;
const NS = "http://www.w3.org/2000/svg";
const okP = v => Number.isInteger(v) && v >= 0 && v <= 100 ? v : 0;       /* 시간 초과(-1)나 이상한 값은 가장 약하게 */
const base = p => 40 + Math.floor(p * p * 26 / 1000);                     /* 힘 p(0~100)로 미는 기본 거리(1/10칸) */
const reach = (p, m) => Math.round(base(p) * m / 100);                    /* m: 마찰 88~112% */
const px = pos => X0 + pos * W / 1000;
const lerp = (a, b, t) => a + (b - a) * t;

/* AI가 판의 마찰 값을 계산하려고 코어의 g.randomFor와 같은 식을 쓴다 (그 판에서 이미 일어난 일을 따라가는 용도) */
const rngC = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296 } };
const frictionOf = (seed, turn) => 88 + Math.floor(rngC(seed ^ Math.imul(turn, 2654435761))() * 25);

let AIMEM = {pos: S0};
const SIGMA = {easy:14, normal:8, hard:4};                 /* AI 손 떨림 (힘 단위) */
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
/* 한 번 밀었을 때의 가치: 떨어지면 0, 상대가 어떻게 밀어도 떨어지면 1, 그 사이는 상대가 정확히 맞출 확률이 낮을수록 좋다 */
const valueOf = (gap, diff) => {
  if (gap < 0) return 0;
  if (gap <= DOOM) return 1;
  const hit = gap <= 150 ? .55 : Math.max(.2, .55 - (gap - 150) * .35 / 250);
  return 1 - hit;
};
const aiPick = (diff, pos, random) => {
  const gap = EDGE - pos, sigma = SIGMA[diff];
  if (diff === "easy") return Math.max(0, Math.min(100, Math.round(25 + random() * 45)));     /* 위험을 안 따지고 아무렇게나 */
  let bestP = 0, bestV = -1;
  for (let p = 0; p <= 100; p += 2){
    let v = 0;
    for (let e = -2; e <= 2; e++){
      const pe = Math.max(0, Math.min(100, p + e * sigma * .6));
      for (let m = 88; m <= 112; m += 4) v += valueOf(gap - reach(pe, m), diff);
    }
    v /= 5 * 7;
    if (v > bestV + 1e-9){ bestV = v; bestP = p }
  }
  const p = diff === "normal" && random() < .35 ? Math.round(20 + random() * 50) : bestP;
  return Math.max(0, Math.min(100, Math.round(p + gauss(random) * sigma)));
};

const SCENE = `<svg viewBox="20 140 360 180" aria-hidden="true">
<path d="M0 ${FLOOR}H400" stroke="#3a4575" stroke-width="2"/>
<rect x="${X0 + 20}" y="${TABLE + 14}" width="12" height="${FLOOR - TABLE - 14}" fill="#6b5238"/>
<rect x="${X0 + W - 32}" y="${TABLE + 14}" width="12" height="${FLOOR - TABLE - 14}" fill="#6b5238"/>
<rect x="${X0}" y="${TABLE}" width="${W}" height="14" rx="3" fill="#a07a52"/>
<g stroke="#fff" stroke-opacity=".3" stroke-width="1.5">${Array.from({length:9}, (_, i) => `<path d="M${(X0 + W * (i + 1) / 10).toFixed(1)} ${TABLE + 3}V${TABLE + 9}"/>`).join("")}</g>
<path d="M${X0 + W - 7} ${TABLE}h7v14h-7z" fill="#ff5a6e"/>
<path d="M${X0 + W + 4} ${TABLE - 34}V${TABLE + 40}" stroke="#ff5a6e" stroke-width="2" stroke-dasharray="4 5" opacity=".75"/>
<g class="es-lines" stroke="#fff" stroke-linecap="round" stroke-width="2" opacity="0"><path d="M-30 -8h-22M-34 -16h-16M-30 -24h-22"/></g>
<g class="es-mug" transform="translate(${px(S0)} ${TABLE})">
<path d="M13 -20q11 0 11 9t-11 9" fill="none" stroke="#ffca52" stroke-width="4" stroke-linecap="round"/>
<path d="M-13 -26L-11 0H11L13 -26Z" fill="#ffca52"/>
<ellipse cx="0" cy="-26" rx="13" ry="3.2" fill="#e0a92e"/>
<rect x="-9" y="-19" width="4" height="14" rx="2" fill="#fff" opacity=".4"/>
</g>
<g class="es-bits"></g>
<text class="es-crash" x="${X0 + W + 28}" y="${FLOOR - 18}" text-anchor="middle" font-family="Barlow Condensed, sans-serif" font-size="40" font-weight="700" fill="#ff93a2" stroke="#151c3b" stroke-width="5" paint-order="stroke" opacity="0">CRASH!</text>
</svg>`;

Arena.addGame({
  id: "edge_slide",
  cat: "tension",
  mini: "M4 36h28v8 M24 8l14 3-4 22-12-3z",
  duel: true,
  better: "high",
  ai: {
    choose({turn, mine, diff, seed, random}){
      if (turn === 0) AIMEM = {pos: S0};
      const aiActive = (((seed & 1) + turn) & 1) === 1;      /* 연습·AI대전에서 AI는 1번 자리 */
      const p = aiActive ? aiPick(diff, AIMEM.pos, random) : okP(mine);
      AIMEM.pos += reach(p, frictionOf(seed, turn));            /* 미는 쪽이 누구든 판의 위치를 따라간다 */
      return aiActive ? p : 0;
    }
  },
  text: {
    ko:{name:"벼랑 끝 컵", alias:"테이블 끝 밀기 컵 밀기 테이블 edge", desc:"번갈아 컵을 테이블 끝 쪽으로 밀어요. 게이지를 눌러 힘을 정하는데 마찰이 매번 달라서 딱 맞추기 어려워요. 컵을 떨어뜨린 사람이 져요", unit:"승",
      stop:"지금! 힘 정하기", yourTurn:"네 차례! 게이지를 눌러 힘을 정해요", rivalTurn:"상대가 힘을 고르는 중…", keys:"버튼이나 스페이스바로 게이지를 멈춰요",
      clock:"{s}초 안에 안 누르면 그 순간 힘으로 밀어요", close:"아슬아슬! 끝에 걸쳤어요", doomed:"더 이상 안전하게 밀 수 없어요! 아무리 약하게 밀어도 떨어져요", overMe:"떨어졌다! 네가 졌어요", overRival:"상대가 떨어뜨렸어요! 이겼어요", turnN:"{i}번째 밀기"},
    zh:{name:"悬崖边的杯子", alias:"推到桌边 杯子", desc:"轮流把杯子往桌边推。按下仪表停止来决定力度，但每次摩擦都不同，很难刚好停住。杯子掉下去的人输", unit:"胜",
      stop:"现在！定力度", yourTurn:"轮到你了！按下仪表来决定力度", rivalTurn:"对手正在选择力度…", keys:"点按钮或按空格键停止仪表",
      clock:"{s}秒内不按会按当时的力度推出", close:"好险！杯子挂在桌边", doomed:"已经不能安全地推了！再轻也会掉下去", overMe:"掉下去了！你输了", overRival:"对手把杯子推下去了！你赢了", turnN:"第 {i} 次推"},
    ja:{name:"崖っぷちのコップ", alias:"テーブルの端まで コップ", desc:"交代でコップをテーブルの端に向けて押します。ゲージを止めて力を決めますが、摩擦が毎回違うのでぴったりには止まりません。コップを落とした人の負け", unit:"勝",
      stop:"今！力を決める", yourTurn:"あなたの番！ゲージを止めて力を決めよう", rivalTurn:"相手が力を選んでいます…", keys:"ボタンかスペースキーでゲージを止めます",
      clock:"{s}秒以内に押さないとその時の力で押します", close:"ギリギリ！端に引っかかった", doomed:"もう安全には押せない！どんなに弱くても落ちます", overMe:"落ちた！あなたの負け", overRival:"相手が落とした！あなたの勝ち", turnN:"{i}回目"},
    en:{name:"Cup on the Edge", alias:"Edge Slide cup", desc:"Take turns sliding the mug toward the table edge. Stop the gauge to set your power, but friction changes every time. Whoever knocks it off loses", unit:" win",
      stop:"Now! Set power", yourTurn:"Your turn! Stop the gauge to set your power", rivalTurn:"Opponent is picking power…", keys:"Stop the gauge with the button or Space",
      clock:"Pushes with the current power in {s}s", close:"So close! It's hanging on the edge", doomed:"No safe push left! Even the softest one goes over", overMe:"It fell! You lose", overRival:"They knocked it off! You win", turnN:"Push {i}"}
  },
  icon: '<rect x="14" y="44" width="92" height="9" rx="3" fill="#a07a52"/><rect x="24" y="53" width="8" height="18" fill="#6b5238"/><path d="M82 40L84 20H100L102 40Z" fill="#ffca52" transform="rotate(14 96 40)"/><path d="M104 28q8 0 8 7t-8 7" fill="none" stroke="#ffca52" stroke-width="3" transform="rotate(14 96 40)"/><path d="M118 20V66" stroke="#ff5a6e" stroke-width="2" stroke-dasharray="3 4"/><path d="M40 30h18M46 22h12" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".6"/>',
  css: `
.es{display:flex;flex-direction:column;align-items:center;gap:8px;width:min(560px,100%)}
.es-msg{font-size:20px;font-weight:700;min-height:1.5em}
.es-msg.good{color:#6fe0a8} .es-msg.bad{color:#ff93a2}
.es-tens{min-height:1.3em;font-size:14px;font-weight:700;color:#ffca52}
.es-scene{width:min(340px,100%)}
.es-scene svg{display:block;width:100%;height:auto;overflow:visible}
.es-meter{position:relative;width:min(280px,100%);height:14px;border-radius:7px;background:linear-gradient(90deg,#3fbf86,#ffca52 60%,#ff5a6e);opacity:.5}
.es-meter.live{opacity:1}
.es-mark{position:absolute;top:-4px;bottom:-4px;width:4px;margin-left:-2px;border-radius:2px;background:#fff;box-shadow:0 0 0 2px #151c3b}
.arena .es-stop{min-width:min(240px,100%)}
.es .hint{font-size:13px;min-height:1.3em}`,
  play(g){
    const me = g.duel.seat, first = g.seed & 1;
    let pos = S0, turn = 0, tk = 0, done = false, mineTurn = false, locked = true, metT0 = 0, clockTimer = 0;
    let S = null, F = null, rock = null, crashAt = 0, lastByMe = false;                 /* S: 미끄러지는 중, F: 떨어지는 중, rock: 끝에서 흔들리는 중 */
    const bits = [];

    const scene = g.el("div", {class:"es-scene"}); scene.innerHTML = SCENE;
    const $ = s => scene.querySelector(s);
    const mug = $(".es-mug"), lines = $(".es-lines"), bitsG = $(".es-bits"), crash = $(".es-crash");
    const msg = g.el("div", {class:"es-msg", "aria-live":"polite"}), tens = g.el("div", {class:"es-tens"}), hint = g.el("div", {class:"hint"}, g.t("keys"));
    const mark = g.el("i", {class:"es-mark"}), meter = g.el("div", {class:"es-meter"}, mark);
    const stopBtn = g.el("button", {type:"button", class:"btn big es-stop"}, g.t("stop"));
    const say = (text, mood = "") => { msg.textContent = text; msg.className = "es-msg " + mood };
    const meterP = now => { const ph = ((now - metT0) % (2 * SWEEP)) / SWEEP, v = ph < 1 ? ph : 2 - ph; return Math.max(0, Math.min(100, Math.round(v * 100))) };

    /* ---------- 그리기 (연출) ---------- */
    const tilt = pos => Math.max(0, Math.min(1, (pos - 930) / 70)) * 11;            /* 끝에 걸칠수록 기울어진다 */
    function draw(now){
      if (!locked) mark.style.left = meterP(now) + "%";
      if (S){
        const k = Math.min(1, (now - S.t0) / S.dur), e = 1 - Math.pow(1 - k, 3), at = lerp(S.from, S.to, e);
        if (S.falls && at > EDGE && !F){
          const vel = (S.to - S.from) * 3 * Math.pow(1 - k, 2) / S.dur * W / 1000 * 16.7;        /* 가장자리를 넘는 순간의 속도(px/프레임) */
          F = {x:px(EDGE), y:TABLE, vx:Math.max(.9, vel), vy:0, rot:tilt(EDGE), vr:1.2};
          S = null; lines.setAttribute("opacity", "0");
        } else {
          mug.setAttribute("transform", `translate(${px(at).toFixed(1)} ${TABLE}) rotate(${tilt(at).toFixed(1)})`);
          lines.setAttribute("opacity", (Math.pow(1 - k, 1.5) * .8).toFixed(2));
          if (k >= 1){ S = null; lines.setAttribute("opacity", "0"); landed() }
        }
      } else if (rock){
        const t = now - rock.t0, a = rock.base + Math.sin(t / 85) * rock.base * .22 * Math.exp(-t / 900);
        mug.setAttribute("transform", `translate(${px(pos).toFixed(1)} ${TABLE}) rotate(${a.toFixed(2)})`);
      }
      if (F){
        F.vy += .55; F.vr += .35; F.x += F.vx; F.y += F.vy; F.rot += F.vr;
        mug.setAttribute("transform", `translate(${F.x.toFixed(1)} ${F.y.toFixed(1)}) rotate(${F.rot.toFixed(1)})`);
        if (F.y >= FLOOR){ const x = F.x; F = null; mug.setAttribute("opacity", "0"); smash(x); over(lastByMe) }
      }
      if (crashAt){
        const e = Math.min(1, (now - crashAt) / 260);
        crash.setAttribute("opacity", Math.min(1, e * 2).toFixed(2)); crash.setAttribute("transform", `translate(0 ${(-14 * e).toFixed(1)})`);
      }
      for (let i = bits.length - 1; i >= 0; i--){
        const b = bits[i]; b.vy += .35; b.x += b.vx; b.y += b.vy; b.rot += b.vr; b.life -= .014;
        if (b.y > FLOOR){ b.y = FLOOR; b.vy *= -.35; b.vx *= .7 }
        b.el.setAttribute("transform", `translate(${b.x.toFixed(1)} ${b.y.toFixed(1)}) rotate(${b.rot.toFixed(0)})`); b.el.setAttribute("opacity", Math.max(0, Math.min(1, b.life)).toFixed(2));
        if (b.life <= 0){ b.el.remove(); bits.splice(i, 1) }
      }
    }
    function smash(x){
      crashAt = performance.now();
      for (let i = 0; i < 16; i++){
        const el = document.createElementNS(NS, "path"); el.setAttribute("d", "M-5 -3L5 -5L3 4Z"); el.setAttribute("fill", i % 3 === 0 ? "#fff" : "#ffca52"); bitsG.append(el);
        bits.push({el, x, y:FLOOR - 4, vx:(Math.random() - .3) * 6, vy:-2 - Math.random() * 5, rot:Math.random() * 360, vr:(Math.random() - .5) * 30, life:1.3});
      }
    }

    /* ---------- 진행 ---------- */
    function push(p, byMe){
      const t = tk, m = 88 + Math.floor(g.randomFor(turn)() * 25), eff = reach(p, m), from = pos, to = pos + eff;
      pos = to; rock = null; stopBtn.disabled = true; meter.classList.remove("live"); locked = true; g.status("");
      say(g.t("turnN", {i:turn + 1})); tens.textContent = "";
      S = {t0:performance.now(), from, to, dur:480 + eff * 1.8, byMe, falls:to > EDGE};
      lastByMe = byMe;
      if (to > EDGE) g.later(() => { if (tk === t) over(byMe) }, S.dur + 2500);       /* 화면이 멈춰 있어도 결과는 나온다 */
    }
    function landed(){                                              /* 멈춘 뒤 */
      const t = tk, gap = EDGE - pos;
      if (gap <= 60) rock = {t0:performance.now(), base:tilt(pos)};
      if (gap <= 60 && gap >= 0) tens.textContent = g.t("close");
      g.progress(Math.min(1, (pos - S0) / (EDGE - S0)));
      turn++; g.later(() => { if (tk === t) startTurn() }, 1100);
    }
    function over(byMe){
      if (done) return;
      done = true; locked = true; stopBtn.disabled = true; meter.classList.remove("live"); hint.textContent = ""; tens.textContent = ""; g.status("");
      say(g.t(byMe ? "overMe" : "overRival"), byMe ? "bad" : "good");
      g.later(() => g.finish(byMe ? 0 : 1, byMe ? 1 : 0), 1800);
    }
    function rivalGone(){
      if (done) return;
      done = true; locked = true; stopBtn.disabled = true; hint.textContent = ""; g.status(""); say(g.t("rivalLeft"));
      g.later(() => g.finish(1, 0), 1700);
    }
    function clock(t, until){
      if (tk !== t || done || locked) return;
      g.status(g.t("clock", {s:Math.max(0, Math.ceil((until - performance.now()) / 1000))}));
    }
    function startTurn(){
      if (done) return;
      const t = ++tk; mineTurn = ((first + turn) & 1) === me; metT0 = performance.now();
      tens.textContent = EDGE - pos <= DOOM ? g.t("doomed") : "";
      if (mineTurn){
        say(g.t("yourTurn")); locked = false; stopBtn.disabled = false; meter.classList.add("live");
        const until = performance.now() + WAIT * 1000;
        clock(t, until); clearInterval(clockTimer); clockTimer = g.every(() => clock(t, until), 250);
        g.later(() => { if (tk === t && !locked) lock() }, WAIT * 1000);
        stopBtn.focus({preventScroll:true});
      } else {
        say(g.t("rivalTurn")); locked = true; stopBtn.disabled = true; meter.classList.remove("live"); mark.style.left = "0%"; g.status(g.t("turnN", {i:turn + 1}));
        g.duel.exchange(turn, 0, r => { if (tk !== t || done) return; if (r == null) return rivalGone(); push(okP(r), false) });
      }
    }
    function lock(){
      if (locked || !mineTurn || done || !g.alive) return;
      const t = tk, p = meterP(performance.now()); locked = true;
      g.duel.exchange(turn, p, r => { if (r == null && tk === t) rivalGone() });
      push(p, true);
    }
    g.press(stopBtn, lock);
    g.on(window, "keydown", e => { if (e.code !== "Space") return; e.preventDefault(); if (!e.repeat) lock() });
    function loop(){ draw(performance.now()); g.frame(loop) }

    g.intro(() => {
      g.show(g.el("div", {class:"mid"}, g.t("waitRival")));
      g.duel.ready(ok => {
        if (!ok){ done = true; g.show(g.el("div", {class:"mid"}, g.t("rivalLeft"))); return g.later(() => g.finish(0, 0), 1700) }
        g.show(g.el("div", {class:"es"}, msg, tens, scene, meter, stopBtn, hint));
        g.frame(loop); startTurn();
      });
    });
  }
});
})();
