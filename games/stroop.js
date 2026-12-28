/* 스트룹: 글자의 뜻이 아니라 글자 색을 누르기. 20개, 틀리면 +1초. 점수 = 걸린 초 (낮을수록 좋음) */
Arena.addGame({
  id: "stroop",
  cat: "physical",
  mini: "M18 14a10 10 0 1 0 0 20a10 10 0 1 0 0-20z M30 14a10 10 0 1 0 0 20a10 10 0 1 0 0-20z",
  better: "low",
  decimals: 2,
  ai: { easy:[32,3], normal:[23,2], hard:[16,1.2], duration: s => s*1000, steps: 20 },
  text: {
    ko:{name:"색깔만 봐", alias:"스트룹 stroop 색깔", desc:"글자의 뜻이 아니라 글자 색을 눌러요. 20개, 틀리면 +1초", unit:"초", status:"{n} / 20 · 실수 {m}", hint:"글자 색을 누르세요 (1~4 키도 돼요)", c0:"빨강", c1:"파랑", c2:"초록", c3:"노랑"},
    zh:{name:"只看颜色", alias:"斯特鲁普", desc:"点击字的颜色，而不是字的意思。共20个，错一个+1秒", unit:"秒", status:"{n} / 20 · 失误 {m}", hint:"点击字体颜色（也可按1~4键）", c0:"红", c1:"蓝", c2:"绿", c3:"黄"},
    ja:{name:"色だけを見ろ", alias:"ストループ", desc:"文字の意味ではなく、文字の色を押す。20問、ミスは+1秒", unit:"秒", status:"{n} / 20 · ミス {m}", hint:"文字の色を押してください（1〜4キーも可）", c0:"赤", c1:"青", c2:"緑", c3:"黄"},
    en:{name:"Just the Color", alias:"Stroop color", desc:"Press the ink color, not the word. 20 words, a mistake adds 1s", unit:"s", status:"{n} / 20 · Mistakes {m}", hint:"Press the ink color (keys 1–4 work too)", c0:"RED", c1:"BLUE", c2:"GREEN", c3:"YELLOW"}
  },
  icon: '<text x="75" y="53" text-anchor="middle" font-size="42" font-weight="700" fill="#4da3ff">RED</text>',
  css: `
.str{display:flex;flex-direction:column;align-items:center;gap:22px}
.str-word{font-size:92px;line-height:1.1;font-weight:900;letter-spacing:.04em;min-height:110px}
.str-btns{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.str-btn{min-width:122px;display:inline-flex;gap:10px;align-items:center;justify-content:center}
.str-btn .k{font-family:var(--f-display);font-size:13px;opacity:.6}
.arena .str-btn.ok{background:var(--go);color:#fff}
.arena .str-btn.bad{background:var(--stop);color:#fff}
@media (max-width:620px){.str-word{font-size:56px;min-height:70px}.str-btn{min-width:72px}}`,
  play(g){
    const INK = ["#ff4d5e", "#4da3ff", "#3fe08a", "#ffd23f"], TOTAL = 20, PEN = 1;       /* 빨강 파랑 초록 노랑, 문제 수, 오답 벌점(초) */
    /* 모든 사람이 같은 문제를 받도록 g.random()으로 미리 정한다. 글자와 색이 다른 문제가 대부분 */
    const trials = [];
    while (trials.length < TOTAL){
      const word = Math.floor(g.random()*4), ink = g.random() < .2 ? word : (word + 1 + Math.floor(g.random()*3)) % 4, prev = trials[trials.length-1];
      if (prev && prev.word === word && prev.ink === ink) continue;
      trials.push({word, ink});
    }
    g.intro(() => {
      let i = 0, miss = 0, over = false;
      const t0 = performance.now(); g.clockStarted();
      let tl = t0; const times = [];
      const clock = g.el("div",{class:"mid num"}), word = g.el("div",{class:"str-word"});
      const score = () => (performance.now() - t0)/1000 + miss*PEN;
      const status = () => g.status(g.t("status",{n:i, m:miss}));
      const btns = [0,1,2,3].map(c => {
        const b = g.el("button",{type:"button",class:"btn str-btn","aria-label":g.t("c" + c)}, g.el("span",{class:"k"}, String(c + 1)), g.t("c" + c));
        g.press(b, () => answer(c, b));
        return b;
      });
      function render(){ const x = trials[i]; word.textContent = g.t("c" + x.word); word.style.color = INK[x.ink] }
      function answer(c, b){
        if (!g.alive || over) return;
        const right = c === trials[i].ink;
        const nowT = performance.now(); times.push(nowT - tl); tl = nowT;
        if (!right){ miss++; g.miss(btns[c]) } else g.hit(btns[c], {sound:false});
        const el = btns[c]; el.classList.add(right ? "ok" : "bad"); g.later(() => el.classList.remove("ok", "bad"), 160);
        i++; g.progress(i/TOTAL); status();
        if (i === TOTAL){
          over = true; const s = score();
          g.detail([{k:"acc", v:(TOTAL - miss) / TOTAL}, {k:"miss", v:miss}, {k:"avg", v:(nowT - t0) / TOTAL}], {values:times.map(Math.round), unit:"ms", better:"low"});
          clock.textContent = s.toFixed(2) + g.t("unit"); word.textContent = "";
          return g.later(() => g.finish(s), 600);
        }
        render();
      }
      g.on(window, "keydown", e => {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        const m = /^(?:Digit|Numpad)([1-4])$/.exec(e.code); if (!m) return;
        e.preventDefault(); const c = Number(m[1]) - 1; g.sfx("tick", i/TOTAL); answer(c, btns[c]);
      });
      g.every(() => { if (!over) clock.textContent = score().toFixed(1) + g.t("unit") }, 100);
      g.show(g.el("div",{class:"hint"}, g.t("hint")), g.el("div",{class:"str"}, clock, word, g.el("div",{class:"str-btns"}, btns)));
      render(); status();
    });
  }
});
