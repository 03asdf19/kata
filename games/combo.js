/* 콤보 입력: 화살표 콤보 10개를 방향키(또는 WASD)로 입력. 틀리면 그 콤보를 처음부터. 점수 = 걸린 초 (낮을수록 좋음) */
Arena.addGame({
  id: "combo",
  cat: "physical",
  mini: "M17 6h14v14H17z M2 24h14v14H2z M17 24h14v14H17z M32 24h14v14H32z",
  better: "low",
  decimals: 2,
  ai: { easy:[32,3], normal:[22,2], hard:[15,1.2], duration: s => s*1000, steps: 10 },
  text: {
    ko:{name:"화살표 콤보", alias:"콤보 입력 콤보 커맨드 combo", desc:"화살표 콤보 10개를 방향키(또는 WASD)로 입력해요. 틀리면 그 콤보를 처음부터", unit:"초", status:"{n} / 10 · 실수 {m}", hint:"방향키 또는 WASD", dKey:"키당 평균"},
    zh:{name:"箭头连招", alias:"连招输入 连招", desc:"用方向键（或WASD）输入10组方向连招。按错则该组重新开始", unit:"秒", status:"{n} / 10 · 失误 {m}", hint:"方向键或WASD", dKey:"每键平均"},
    ja:{name:"矢印コンボ", alias:"コンボ入力 コンボ", desc:"矢印コンボ10個を方向キー（またはWASD）で入力。ミスするとそのコンボを最初から", unit:"秒", status:"{n} / 10 · ミス {m}", hint:"方向キーまたはWASD", dKey:"1キーあたり"},
    en:{name:"Arrow Combo", alias:"Combo Input combo", desc:"Enter 10 arrow combos with the arrow keys (or WASD). A mistake restarts that combo", unit:"s", status:"{n} / 10 · Mistakes {m}", hint:"Arrow keys or WASD", dKey:"Per key"}
  },
  icon: ["←","↑","↓","→"].map((a, i) => `<rect x="${12 + i*34}" y="24" width="28" height="28" rx="5" fill="#2c3763"/><text x="${26 + i*34}" y="45" text-anchor="middle" font-size="20" font-weight="700" fill="#eef1ff">${a}</text>`).join(""),
  css: `
.cmb{display:flex;flex-direction:column;align-items:center;gap:22px}
.cmb-row{display:flex;gap:10px;justify-content:center;min-height:44px}
.cmb-key{display:grid;place-items:center;width:72px;height:72px;border-radius:8px;background:var(--arena2);color:var(--arena-ink);font-size:40px;font-weight:700;line-height:1}
.cmb-key.done{background:var(--go);color:#fff}
.cmb-key.cur{outline:3px solid var(--lit);outline-offset:2px}
.cmb-row.bad .cmb-key{background:var(--stop);color:#fff}
.cmb-row.nxt{opacity:.5}
.cmb-row.nxt .cmb-key{width:44px;height:44px;font-size:24px}
@media (max-width:620px){.cmb-key{width:48px;height:48px;font-size:28px}.cmb-row.nxt .cmb-key{width:34px;height:34px;font-size:20px}}`,
  play(g){
    const KEYS = [{ch:"↑", codes:["ArrowUp","KeyW"]}, {ch:"↓", codes:["ArrowDown","KeyS"]}, {ch:"←", codes:["ArrowLeft","KeyA"]}, {ch:"→", codes:["ArrowRight","KeyD"]}];
    const OF = {}; KEYS.forEach((k, i) => k.codes.forEach(c => OF[c] = i));
    const LENS = [4,4,4,5,5,5,6,6,7,7], TOTAL = LENS.length;      /* 뒤로 갈수록 길어진다 (모두 53칸) */
    /* 모든 사람이 같은 콤보를 받도록 g.random()으로 미리 정한다. 같은 방향이 세 번 이어지지는 않게 */
    const combos = LENS.map(len => {
      const seq = [];
      while (seq.length < len){
        const k = Math.floor(g.random()*4);
        if (seq.length >= 2 && seq[seq.length-1] === k && seq[seq.length-2] === k) continue;
        seq.push(k);
      }
      return seq;
    });
    g.intro(() => {
      let i = 0, pos = 0, miss = 0, over = false;
      const t0 = performance.now(); g.clockStarted();
      let tc = t0; const per = [];
      const clock = g.el("div",{class:"mid num"}), now = g.el("div",{class:"cmb-row now"}), nxt = g.el("div",{class:"cmb-row nxt"});
      const cap = (k, cls) => g.el("span",{class:"cmb-key" + (cls ? " " + cls : ""),"aria-hidden":"true"}, KEYS[k].ch);
      const elapsed = () => (performance.now() - t0)/1000;
      const status = () => g.status(g.t("status",{n:i, m:miss}));
      function render(){
        now.replaceChildren(...combos[i].map((k, j) => cap(k, j < pos ? "done" : j === pos ? "cur" : "")));
        nxt.replaceChildren(...(combos[i+1] || []).map(k => cap(k)));
        g.progress((i + pos/combos[i].length)/TOTAL);
      }
      g.on(window, "keydown", e => {
        if (!g.alive || over || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        const k = OF[e.code]; if (k == null) return;
        e.preventDefault();
        if (k !== combos[i][pos]){
          miss++; pos = 0; status(); g.miss();
          now.classList.add("bad"); g.later(() => now.classList.remove("bad"), 180); return render();
        }
        pos++; g.sfx("tick", (i + pos/combos[i].length)/TOTAL);
        if (pos === combos[i].length){
          const nowT = performance.now(); per.push((nowT - tc) / combos[i].length); tc = nowT;
          i++; pos = 0; status(); g.hit(null, {sound:"good"});
          if (i === TOTAL){
            over = true; const score = elapsed(); g.progress(1);
            g.detail([{k:"miss", v:miss}, {label:g.t("dKey"), value:Math.round((nowT - t0) / LENS.reduce((a, b) => a + b, 0)) + "ms"}], {values:per.map(Math.round), unit:"ms", better:"low"});
            clock.textContent = score.toFixed(2) + g.t("unit"); now.replaceChildren(); nxt.replaceChildren();
            return g.later(() => g.finish(score), 600);
          }
        }
        render();
      });
      g.every(() => { if (!over) clock.textContent = elapsed().toFixed(1) + g.t("unit") }, 100);
      g.show(g.el("div",{class:"hint"}, g.t("hint")), g.el("div",{class:"cmb"}, clock, now, nxt));
      render(); status();
    });
  }
});
