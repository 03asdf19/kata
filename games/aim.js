/* 에임 테스트: 표적 25개 맞히기. 점수 = 표적 하나당 평균 ms (낮을수록 좋음) */
Arena.addGame({
  id: "aim",
  cat: "physical",
  mini: "M24 10a14 14 0 1 0 0 28a14 14 0 1 0 0-28z M24 19a5 5 0 1 0 0 10a5 5 0 1 0 0-10z M24 4v6 M24 38v6 M4 24h6 M38 24h6",
  better: "low",
  ai: { easy:[780,60], normal:[590,45], hard:[450,30], duration: s => s*25, steps: 25 },
  text: {
    ko:{name:"표적 25연타", alias:"에임 에임테스트 에임 테스트 aim", desc:"표적 25개를 최대한 빨리 맞혀요. 빗나가면 +150ms", unit:"ms", status:"{hit} / {all} · 빗나감 {miss}", target:"시작"},
    zh:{name:"连击25个靶", alias:"瞄准测试 瞄准", desc:"尽快击中25个靶子。打偏+150ms", unit:"ms", status:"{hit} / {all} · 未命中 {miss}", target:"开始"},
    ja:{name:"的を25連打", alias:"エイムテスト エイム", desc:"25個の的をできるだけ速く撃つ。外すと+150ms", unit:"ms", status:"{hit} / {all} · ミス {miss}", target:"開始"},
    en:{name:"25 Target Rush", alias:"Aim Test aim", desc:"Hit 25 targets as fast as you can. A miss adds 150ms", unit:"ms", status:"{hit} / {all} · Misses {miss}", target:"Start"}
  },
  icon: '<circle cx="75" cy="38" r="30" fill="#ff5a6e"/><circle cx="75" cy="38" r="20" fill="#fff"/><circle cx="75" cy="38" r="10" fill="#ff5a6e"/>',
  css: `
.field-aim{position:absolute;inset:0;cursor:crosshair}
.target{position:absolute;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;border:0;padding:0;cursor:crosshair;background:radial-gradient(circle,#fff 0 7px,var(--target) 8px 16px,#fff 17px 21px,var(--target) 22px)}
.target.start{width:110px;height:110px;margin:-55px 0 0 -55px;background:var(--target);color:#2a050b;font-weight:700;font-size:18px}`,
  play(g){
    const N = 25, spots = [];
    let prev = {x:.5, y:.5};
    while (spots.length < N){
      const p = {x:.06 + g.random()*.88, y:.1 + g.random()*.8};
      if (Math.hypot(p.x-prev.x, (p.y-prev.y)*.55) < .2) continue;
      spots.push(p); prev = p;
    }
    const field = g.el("div",{class:"field-aim"});
    let hit = 0, miss = 0, t0 = 0, tl = 0; const times = [];
    const show = () => g.status(g.t("status",{hit, all:N, miss}));
    function spawn(){
      const el = g.el("button",{type:"button",class:"target","aria-label":"target"});
      el.style.left = spots[hit].x*100 + "%"; el.style.top = spots[hit].y*100 + "%";
      g.press(el, e => {
        e.stopPropagation(); if (!g.alive) return;
        const now = performance.now(); times.push(now - tl); tl = now;
        g.hit(e, {sound:false}); hit++; el.remove(); show(); g.progress(hit/N);
        if (hit === N){
          g.detail([{k:"acc", v:N/(N + miss)}, {k:"miss", v:miss}, {k:"avg", v:(now - t0)/N}, {k:"best", v:Math.min(...times)}, {k:"worst", v:Math.max(...times)}],
            {values:times.map(Math.round), unit:"ms", better:"low"});
          g.finish((now - t0 + miss*150) / N);
        } else spawn();
      });
      field.replaceChildren(el);
    }
    const first = g.el("button",{type:"button",class:"target start"}, g.t("target"));
    first.style.left = "50%"; first.style.top = "50%";
    g.press(first, e => { e.stopPropagation(); t0 = tl = performance.now(); g.clockStarted(); show(); spawn() });
    g.press(field, e => { if (t0 && hit < N){ miss++; g.miss(e, {still:true}); show() } });
    field.append(first); g.show(field); show();
  }
});
