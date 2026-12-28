/* 트래킹 에임: 움직이는 표적 위에 커서를 15초 동안 올려 두기. 점수 = 표적 위에 있던 시간의 % (높을수록 좋음) */
Arena.addGame({
  id: "tracking",
  cat: "physical",
  mini: "M6 36C14 36 14 14 24 14S34 34 42 34 M24 9a5 5 0 1 0 0 10a5 5 0 1 0 0-10z",
  better: "high",
  decimals: 1,
  ai: { easy:[30,6], normal:[45,6], hard:[62,6], duration: () => 15000, steps: 15 },   /* 표적을 키우고 느리게 한 뒤(12/28)의 추정치. 실제 기록이 쌓이면 다시 맞춘다 */
  text: {
    ko:{name:"끝까지 따라붙기", alias:"트래킹 에임 트래킹 에임 aim tracking", desc:"움직이는 표적 위에 커서를 15초 동안 올려 둬요", unit:"%", start:"시작", hint:"시작 표적을 클릭하면 움직이기 시작해요", status:"표적 위 {pct}% · 남은 {s}초", dWin:"3초 구간별 유지율"},
    zh:{name:"紧追不放", alias:"追踪瞄准 追踪", desc:"15秒内让光标一直停在移动的靶子上", unit:"%", start:"开始", hint:"点击起始靶子后开始移动", status:"命中 {pct}% · 剩余 {s}秒", dWin:"每3秒的命中率"},
    ja:{name:"最後まで食らいつけ", alias:"トラッキングエイム トラッキング", desc:"動く的の上にカーソルを15秒間乗せ続ける", unit:"%", start:"開始", hint:"開始の的をクリックすると動き出します", status:"的の上 {pct}% · 残り {s}秒", dWin:"3秒ごとのキープ率"},
    en:{name:"Stay on Target", alias:"Tracking Aim tracking aim", desc:"Keep your cursor on a moving target for 15 seconds", unit:"%", start:"Start", hint:"Click the start target and it begins to move", status:"On target {pct}% · {s}s left", dWin:"On target per 3 s"}
  },
  icon: '<path d="M14 58C40 8 70 70 100 30S126 22 136 14" fill="none" stroke="#7d9bff" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round"/><circle cx="104" cy="27" r="15" fill="#ff5a6e"/><circle cx="104" cy="27" r="7" fill="#fff"/>',
  css: `
.trk{position:relative;width:min(100%,880px);height:100%;border:1px solid var(--arena2);background:radial-gradient(#ffffff14 1.2px,transparent 1.7px) 0 0/22px 22px;cursor:crosshair;overflow:hidden}
.trk-t{position:absolute;left:0;top:0;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;pointer-events:none;will-change:transform;
  background:radial-gradient(circle,#fff 0 4px,var(--target) 5px 10px,#fff 12px 16px,var(--target) 17px);box-shadow:0 0 0 2px transparent}
.trk-t.on{box-shadow:0 0 0 3px var(--lit),0 0 14px 3px var(--lit)}
.trk-start{position:absolute;width:80px;height:80px;margin:-40px 0 0 -40px;border:0;border-radius:50%;background:var(--target);color:#2a050b;font-weight:700;font-size:16px;cursor:crosshair}`,
  play(g){
    const TOTAL = 15000, R = 22, SEG = .975, N = 26;      /* 15초, 표적 반지름 px(지름 44), 구간 길이(초), 경유점 수 (N × SEG ≥ 15초). 처음엔 R 17 / SEG .65 였는데 너무 어려워서 크기 ×1.3, 속도 ×2/3 */
    /* 경유점: 모든 사람이 같은 길을 보도록 g.random()으로 미리 정한다 (칸 크기에 대한 비율) */
    const pts = [{x:.5, y:.5}, {x:.5, y:.5}];
    while (pts.length < N + 2){
      const last = pts[pts.length-1]; let p;
      for (let tries = 0; tries < 60; tries++){
        p = {x:.07 + g.random()*.86, y:.12 + g.random()*.76};
        const d = Math.hypot(p.x - last.x, (p.y - last.y)*.5);
        if (d >= .2 && d <= .45) break;
      }
      pts.push(p);
    }
    /* 경유점을 부드럽게 이은 곡선 (Catmull-Rom). ms 시점의 표적 위치 */
    const cr = (a, b, c, d, u) => .5*((2*b) + (-a + c)*u + (2*a - 5*b + 4*c - d)*u*u + (-a + 3*b - 3*c + d)*u*u*u);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    function at(ms){
      const f = clamp(ms/1000/SEG, 0, N - 1.001), k = Math.floor(f), u = f - k, [a, b, c, d] = [pts[k], pts[k+1], pts[k+2], pts[k+3]];
      return {x:clamp(cr(a.x, b.x, c.x, d.x, u), .04, .96), y:clamp(cr(a.y, b.y, c.y, d.y, u), .07, .93)};
    }
    const field = g.el("div",{class:"trk"}), dot = g.el("div",{class:"trk-t"});
    let px = null, py = null, on = false, onMs = 0, t0 = 0, last = 0, lastHud = 0, over = false, run = 0, bestRun = 0; const win = [0, 0, 0, 0, 0];
    const place = (ms) => {
      const r = field.getBoundingClientRect(), p = at(ms), cx = p.x*r.width, cy = p.y*r.height;
      dot.style.transform = `translate(${cx.toFixed(1)}px,${cy.toFixed(1)}px)`;
      return {x:r.left + cx, y:r.top + cy};
    };
    const pct = () => Math.min(100, onMs/Math.max(1, Math.min(performance.now() - t0, TOTAL))*100);
    function step(){
      if (over || !g.alive) return;
      const now = performance.now(), el = Math.min(now - t0, TOTAL), c = place(el);
      const hit = px != null && Math.hypot(px - c.x, py - c.y) <= R;
      const dt = Math.min(Math.max(0, Math.min(now, t0 + TOTAL) - last), 50);   /* 프레임이 크게 끊긴 구간은 인정하지 않는다 */
      if (hit){ onMs += dt; run += dt; if (run > bestRun) bestRun = run; win[Math.min(4, Math.floor(el/3000))] += dt } else run = 0;
      last = Math.min(now, t0 + TOTAL);
      if (hit !== on){ on = hit; dot.classList.toggle("on", on) }
      if (now - lastHud > 100){ lastHud = now; g.progress(el/TOTAL); g.status(g.t("status",{pct:pct().toFixed(0), s:Math.max(0, Math.ceil((TOTAL - el)/1000))})) }
      if (now - t0 >= TOTAL){
        over = true; const score = onMs/TOTAL*100;
        g.detail([{k:"hold", v:bestRun/1000}], {values:win.map(v => Math.round(v/30*10)/10), unit:"%", better:"high", label:g.t("dWin")});
        g.progress(1); g.status(g.t("status",{pct:score.toFixed(0), s:0}));
        g.show(g.el("div",{class:"huge"}, score.toFixed(1) + g.t("unit")));
        return g.later(() => g.finish(score), 800);
      }
      g.frame(step);
    }
    g.on(window, "pointermove", e => { px = e.clientX; py = e.clientY });
    const first = g.el("button",{type:"button",class:"trk-start"}, g.t("start"));
    first.style.left = "50%"; first.style.top = "50%";
    g.press(first, e => {
      px = e.clientX; py = e.clientY;
      field.replaceChildren(dot); t0 = last = performance.now(); g.clockStarted(); place(0); g.frame(step);
    });
    field.append(first);
    g.show(field); g.status(g.t("hint"));
  }
});
