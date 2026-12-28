/* 벽에 닿지 마: 구불구불한 좁은 길을 마우스로 끝까지 간다. 길 밖으로 나가면(벽에 닿으면) 닿은 횟수마다 +1초.
   점수 = 걸린 초 + 닿은 횟수 x 1초 (낮을수록 좋음). 길은 갈수록 좁아진다.
   길 모양은 g.random()으로 정해서 같은 판이면 모두 같은 길이다. 길은 "직선 + 반지름 44 이상의 호"로만 이어 만들어서
   길 폭(최대 52)보다 훨씬 완만하고, 앞으로만(오른쪽으로) 나아가서 길이 서로 겹치거나 붙지 않는다. */
(() => {
const W = 880, H = 400, DS = 4;                 /* 그림판 크기(논리 좌표), 길 위의 점 간격 */
const HW0 = 26, HW1 = 18, PEN = 1;              /* 시작/끝의 길 반폭, 닿을 때 벌점(초) */
const YMIN = 46, YMAX = H - 46, XEND = W - 56, RAD = Math.PI / 180;

/* 길을 만든다. [{x,y}...]를 DS 간격으로 돌려준다. rnd는 0~1 난수 함수 */
const walk = (s, len, k) => {                   /* 현재 자리에서 len만큼 간다. k는 휘는 정도(1/반지름), 0이면 직선 */
  const n = Math.max(1, Math.round(len / DS)), ds = len / n, pts = [];
  let {x, y, th} = s;
  for (let j = 0; j < n; j++){ th += k * ds / 2; x += Math.cos(th) * ds; y += Math.sin(th) * ds; th += k * ds / 2; pts.push({x, y}) }
  return {pts, s:{x, y, th}};
};
const fits = pts => pts.every(p => p.y > YMIN && p.y < YMAX && p.x < W - 20);
/* 조각이 끝난 자리에서 반지름 44 호로 수평까지 돌아 나올 수 있는지(벽에 몰려 빠져나갈 길이 없어지지 않게) */
const canTurn = s => fits(walk(s, Math.abs(s.th) * 44, s.th > 0 ? -1 / 44 : 1 / 44).pts);
function make(rnd){
  let s = {x:72, y:150 + rnd() * 100, th:0};
  const P = [{x:s.x, y:s.y}], add = r => { for (const p of r.pts) P.push(p); s = r.s };
  add(walk(s, 48, 0));
  for (let guard = 0; s.x < XEND && guard < 40; guard++){
    let done = false;
    for (let tries = 0; tries < 60 && !done; tries++){
      /* 위나 아래 끝에 가까우면 가운데 쪽으로 꺾는 쪽을 더 자주 고른다 */
      const toward = s.y < 150 ? 1 : s.y > H - 150 ? -1 : 0, up = toward ? (rnd() < .8 ? toward : -toward) : (rnd() < .5 ? -1 : 1);
      const tgt = up * (22 + rnd() * 46) * RAD, R = 44 + rnd() * 14, d = tgt - s.th, run = 36 + rnd() * 80;
      if (Math.abs(d) < 32 * RAD) continue;
      const a = walk(s, Math.abs(d) * R, d > 0 ? 1 / R : -1 / R), b = walk(a.s, run, 0);
      if (fits(a.pts) && fits(b.pts) && canTurn(b.s)){ add(a); add(b); done = true }
    }
    if (!done){                                  /* 맞는 조각을 못 찾으면 가운데 쪽으로 완만하게 */
      const d = (s.y > H / 2 ? -30 : 30) * RAD - s.th, R = 56, a = walk(s, Math.abs(d) * R, d > 0 ? 1 / R : -1 / R);
      add(a); add(walk(s, 24, 0));
    }
  }
  const cut = P.findIndex(p => p.x >= XEND);     /* 끝 선까지만 */
  const core = cut > 0 ? P.slice(0, cut + 1) : P, M = core.length;
  /* 시작과 끝 원이 길 안에 온전히 들어오도록 양 끝에 반지름만큼 곧은 길을 더 낸다 */
  const E = Math.ceil(HW0 / DS), a0 = core[0], a1 = core[1], b0 = core[M - 2], b1 = core[M - 1];
  const unit = (p, q) => { const k = Math.hypot(q.x - p.x, q.y - p.y) || 1; return {x:(q.x - p.x) / k * DS, y:(q.y - p.y) / k * DS} };
  const u0 = unit(a1, a0), u1 = unit(b0, b1), pts = [];
  for (let j = E; j >= 1; j--) pts.push({x:a0.x + u0.x * j, y:a0.y + u0.y * j});
  for (const p of core) pts.push(p);
  for (let j = 1; j <= E; j++) pts.push({x:b1.x + u1.x * j, y:b1.y + u1.y * j});
  const si = E, ei = E + M - 1;                  /* 시작 원, 끝 원이 놓이는 점 */
  return {P:pts, si, ei, HW:pts.map((_, i) => HW0 + (HW1 - HW0) * Math.min(1, Math.max(0, (i - si) / (ei - si))))};
}

Arena.addGame({
  id: "corridor",
  cat: "physical",
  mini: "M4 14C14 14 14 30 24 30S34 14 44 14 M4 25C14 25 14 41 24 41S34 25 44 25",
  better: "low",
  decimals: 2,
  ai: { easy:[13,2], normal:[8.5,1.3], hard:[5.5,0.8], duration: s => s * 1000 },
  text: {
    ko:{name:"벽에 닿지 마", alias:"정밀 조작 정밀조작 미로 터널 통로 외길 좁은길 스테디핸드 steady hand maze", desc:"좁은 길을 벽에 닿지 않고 끝까지 가요. 닿을 때마다 +1초, 길은 갈수록 좁아져요", unit:"초", start:"시작", end:"끝", hint:"초록 원을 누르면 시작해요. 벽에 닿으면 +1초", status:"{s} · 닿음 {n}"},
    zh:{name:"别碰墙", alias:"精准操作 迷宫 通道", desc:"沿着狭窄的通道走到终点，不要碰到墙壁。每碰一次+1秒，通道越走越窄", unit:"秒", start:"开始", end:"终点", hint:"点击绿色圆圈开始。碰墙+1秒", status:"{s} · 碰墙 {n}"},
    ja:{name:"壁に触れるな", alias:"精密操作 迷路 通路", desc:"狭い通路を壁に触れずにゴールまで進む。触れるたびに+1秒、通路は奥ほど狭くなる", unit:"秒", start:"開始", end:"ゴール", hint:"緑の円を押すと開始。壁に触れると+1秒", status:"{s} · 接触 {n}"},
    en:{name:"Mind the Walls", alias:"Steady Hand maze corridor precision", desc:"Guide your cursor through a narrow corridor without touching the walls. Each touch adds 1s, and it narrows as you go", unit:"s", start:"Start", end:"End", hint:"Click the green circle to start. A wall touch adds 1s", status:"{s} · Touches {n}"}
  },
  icon: '<path d="M10 58C38 58 38 20 75 20S112 58 140 58" fill="none" stroke="#2c3763" stroke-width="22" stroke-linecap="round"/><path d="M10 58C38 58 38 20 75 20S112 58 140 58" fill="none" stroke="#7d9bff" stroke-width="3" stroke-dasharray="1 7" stroke-linecap="round"/><circle cx="10" cy="58" r="7" fill="#10874f"/>',
  css: `
.cor-svg{width:min(100%,880px);aspect-ratio:880/400;max-height:100%;touch-action:none;cursor:crosshair;display:block}
.cor-floor{fill:var(--arena2);transition:fill .12s}
.cor-svg.hit .cor-floor{fill:#5a1d2a}
.cor-edge{fill:none;stroke:var(--lit);stroke-width:2;stroke-linejoin:round;opacity:.7}
.cor-svg.hit .cor-edge{stroke:var(--target);opacity:1}
.cor-trail{fill:none;stroke:var(--go);stroke-width:5;stroke-linecap:round;stroke-linejoin:round}
.cor-start{fill:var(--go);cursor:crosshair}
.cor-end{fill:#7d9bff33;stroke:var(--lit);stroke-width:2;stroke-dasharray:5 4}
.cor-label{fill:#fff;font:700 15px var(--f-ui),sans-serif;text-anchor:middle;pointer-events:none}
.cor-burst{fill:none;stroke:var(--target);stroke-width:3;transform-box:fill-box;transform-origin:center;animation:cor-pop .45s ease-out forwards;pointer-events:none}
@keyframes cor-pop{from{opacity:1;transform:scale(.4)}to{opacity:0;transform:scale(2.6)}}
.cor-done{fill:var(--arena-ink);font:700 64px var(--f-display),sans-serif;text-anchor:middle;pointer-events:none;paint-order:stroke;stroke:#070a17;stroke-width:8px}`,
  make,
  play(g){
    const {P, HW, si, ei} = make(g.random), N = P.length;
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    const mk = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e };
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "cor-svg");

    /* 길 바닥(폭이 변하는 띠)과 양쪽 벽선 */
    const L = [], R = [];
    P.forEach((p, i) => {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)], tx = b.x - a.x, ty = b.y - a.y, k = Math.hypot(tx, ty) || 1, nx = -ty / k, ny = tx / k;
      L.push([p.x + nx * HW[i], p.y + ny * HW[i]]); R.push([p.x - nx * HW[i], p.y - ny * HW[i]]);
    });
    const pl = a => a.map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1)).join("");
    const mid = "M" + P.slice(si, ei + 1).map(p => p.x.toFixed(1) + " " + p.y.toFixed(1)).join("L");
    svg.append(
      mk("path", {class:"cor-floor", d: pl(L) + pl(R.slice().reverse()).replace("M", "L") + "Z"}),
      mk("path", {class:"cor-edge", d: pl(L)}), mk("path", {class:"cor-edge", d: pl(R)})
    );
    const trail = mk("path", {class:"cor-trail", d:mid, pathLength:"1000", "stroke-dasharray":"1000 1000", "stroke-dashoffset":"1000"});
    const endC = mk("g", {}, null);
    endC.append(mk("circle", {class:"cor-end", cx:P[ei].x, cy:P[ei].y, r:HW[ei]}), mk("text", {class:"cor-label", x:P[ei].x, y:P[ei].y + 5}, g.t("end")));
    const startC = mk("g", {});
    startC.append(mk("circle", {class:"cor-start", cx:P[si].x, cy:P[si].y, r:HW[si]}), mk("text", {class:"cor-label", x:P[si].x, y:P[si].y + 5}, g.t("start")));
    svg.append(trail, endC, startC);

    /* 판정: 가장 가까운 길 위의 점이 반폭 안이면 길 안. 앞으로 나아간 만큼(ci)만 진행으로 친다.
       길 안 점은 지금 진행한 곳 근처(뒤 20칸, 앞 14칸 = 56px)만 보므로, 벽을 넘어 질러가도 많이 건너뛰지 못하고 벌점만 받는다 */
    let ci = si, inside = true, touches = 0, started = false, over = false, t0 = 0, lx = null, ly = null;
    const elapsed = () => (performance.now() - t0) / 1000 + touches * PEN;
    const probe = (x, y) => {
      let best = -1, bd = 1e12;
      for (let i = Math.max(0, ci - 20), hi = Math.min(N - 1, ci + 14); i <= hi; i++){ const d = (x - P[i].x) ** 2 + (y - P[i].y) ** 2; if (d < bd){ bd = d; best = i } }
      if (Math.sqrt(bd) <= HW[best]){
        inside = true; if (best > ci){ ci = best; const f = (ci - si) / (ei - si); trail.setAttribute("stroke-dashoffset", String(1000 - 1000 * f)); g.progress(f) }
      } else if (inside){
        inside = false; touches++; g.miss(null, {still:true, big:true}); hud();
        svg.classList.add("hit"); g.later(() => svg.classList.remove("hit"), 180);
        const b = mk("circle", {class:"cor-burst", cx:x.toFixed(1), cy:y.toFixed(1), r:10}); svg.append(b); g.later(() => b.remove(), 480);
      }
    };
    const hud = () => g.status(g.t("status", {s:elapsed().toFixed(1) + g.t("unit"), n:touches}));
    const finish = () => {
      over = true; const score = elapsed(); g.progress(1);
      g.hit(null, {big:true}); g.detail([{k:"time", v:(performance.now() - t0) / 1000}, {k:"miss", v:touches}]);
      svg.append(mk("text", {class:"cor-done", x:W/2, y:H/2 + 22}, score.toFixed(2) + g.t("unit")));
      g.status(g.t("status", {s:score.toFixed(2) + g.t("unit"), n:touches}));
      g.later(() => g.finish(score), 800);
    };
    g.on(window, "pointermove", e => {
      if (!started || over || !g.alive) return;
      const m = svg.getScreenCTM(); if (!m) return;
      const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      const dx = q.x - lx, dy = q.y - ly, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 5));      /* 빠르게 휘둘러도 중간을 빼먹지 않게 5px마다 본다 */
      for (let j = 1; j <= n && !over; j++){ probe(lx + dx * j / n, ly + dy * j / n); if (ci >= ei - 2 && inside) finish() }
      lx = q.x; ly = q.y;
    });
    g.press(startC, e => {
      if (started || !g.alive) return;
      const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      started = true; lx = q.x; ly = q.y; t0 = performance.now(); startC.setAttribute("opacity", ".35"); g.clockStarted(); hud();
    });
    g.every(() => { if (started && !over) hud() }, 100);
    g.show(svg); g.status(g.t("hint"));
  }
});
})();
