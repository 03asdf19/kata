/* 단어 타자: 영어 5글자 단어 12개(60타)를 한 글자씩 입력한다. 점수 = 걸린 초 + 틀린 횟수 x 0.5초 (낮을수록 좋음).
   틀리면 맞는 글자를 칠 때까지 그 자리에서 멈춘다. 글자는 키 위치(e.code)로 읽으므로 한글/일본어/중국어 입력 상태여도 된다.
   단어는 g.random()으로 미리 정해서 같은 판이면 모두 같은 단어를 받는다. */
(() => {
const WORDS = ("apple beach brain bread brick candy chair cloud dance dream eagle earth field flame fruit ghost glass grape green heart horse house image juice knife laugh lemon light magic maple money mouse music night nurse ocean olive paint panda paper party piano pilot plant queen quick quiet radio river robot round salad shark sheep shirt skate sleep smile snake space spoon storm sugar table tiger toast tower train uncle unity video voice watch water whale wheel world young zebra brave clock crown dairy flute giant happy jelly lucky mango ninja plane speed").split(" ");
const TOTAL = 12, LEN = 5, PEN = 0.5;

Arena.addGame({
  id: "typing",
  cat: "physical",
  mini: "M3 13h42v22H3z M9 20h2 M15 20h2 M21 20h2 M27 20h2 M33 20h2 M39 20h2 M12 27h2 M18 27h2 M24 27h2 M30 27h2 M36 27h2 M15 31h18",
  better: "low",
  decimals: 2,
  ai: { easy:[24,3], normal:[14,1.6], hard:[9,1], duration: s => s * 1000, steps: TOTAL },
  text: {
    ko:{name:"단어 타자", alias:"타자 속도 타자속도 타수 키보드 타이핑 영타 typing", desc:"영어 단어 12개를 한 글자씩 입력해요. 틀리면 +0.5초, 한글 입력 상태여도 돼요", unit:"초", status:"{n} / 12 · 실수 {m}", hint:"보이는 영어 글자를 그대로 눌러요", cpm:"분당 {n}타", dKey:"키당 평균", dKpm:"분당 타수"},
    zh:{name:"单词打字", alias:"打字速度 打字 键盘", desc:"逐个字母输入12个英文单词。打错+0.5秒，中文输入状态下也可以", unit:"秒", status:"{n} / 12 · 失误 {m}", hint:"按下屏幕上显示的英文字母", cpm:"每分钟 {n} 键", dKey:"每键平均", dKpm:"每分钟击键"},
    ja:{name:"単語タイピング", alias:"タイピング速度 タイピング キーボード", desc:"英単語12個を1文字ずつ入力。ミスすると+0.5秒、日本語入力のままでもOK", unit:"秒", status:"{n} / 12 · ミス {m}", hint:"表示された英字をそのまま押す", cpm:"毎分 {n} 打", dKey:"1キーあたり", dKpm:"毎分打数"},
    en:{name:"Word Typing", alias:"Typing Speed typing keyboard", desc:"Type 12 English words one letter at a time. A mistake adds 0.5s, and any input language works", unit:"s", status:"{n} / 12 · Mistakes {m}", hint:"Press the letters you see", cpm:"{n} CPM", dKey:"Per key", dKpm:"Keys/min"}
  },
  icon: (() => {
    const key = (x, y, w, hot) => `<rect x="${x}" y="${y}" width="${w}" height="10" rx="2.5" fill="${hot ? "#7d9bff" : "#2c3763"}"/>`;
    let s = `<rect x="10" y="10" width="130" height="56" rx="8" fill="#161d3a" stroke="#2c3763" stroke-width="2"/>`;
    for (let i = 0; i < 7; i++) s += key(18 + i * 17, 17, 13, i === 3);
    for (let i = 0; i < 6; i++) s += key(26 + i * 17, 31, 13, false);
    return s + key(44, 45, 62, false);
  })(),
  css: `
.typ{display:flex;flex-direction:column;align-items:center;gap:22px}
.typ-row{display:flex;gap:10px;justify-content:center;min-height:44px}
.typ-key{display:grid;place-items:center;width:76px;height:76px;border-radius:8px;background:var(--arena2);color:var(--arena-ink);font:700 42px/1 var(--f-display),sans-serif;text-transform:uppercase}
.typ-key.done{background:var(--go);color:#fff}
.typ-key.cur{outline:3px solid var(--lit);outline-offset:2px}
.typ-row.bad .typ-key{background:var(--stop);color:#fff}
.typ-row.nxt{opacity:.5}
.typ-row.nxt .typ-key{width:44px;height:44px;font-size:24px}
@media (max-width:620px){.typ-key{width:48px;height:48px;font-size:28px}.typ-row.nxt .typ-key{width:34px;height:34px;font-size:20px}}`,
  words: WORDS,
  play(g){
    const pool = WORDS.slice();
    for (let i = pool.length - 1; i > 0; i--){ const j = Math.floor(g.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]] }
    const words = pool.slice(0, TOTAL);
    g.intro(() => {
      let i = 0, pos = 0, miss = 0, over = false;
      const t0 = performance.now(); g.clockStarted();
      let tw = t0; const per = [];
      const clock = g.el("div",{class:"mid num"}), now = g.el("div",{class:"typ-row now"}), nxt = g.el("div",{class:"typ-row nxt"});
      const cap = (ch, cls) => g.el("span",{class:"typ-key" + (cls ? " " + cls : ""),"aria-hidden":"true"}, ch);
      const elapsed = () => (performance.now() - t0) / 1000 + miss * PEN;
      const status = () => g.status(g.t("status",{n:i, m:miss}));
      function render(){
        now.replaceChildren(...[...words[i]].map((ch, j) => cap(ch, j < pos ? "done" : j === pos ? "cur" : "")));
        nxt.replaceChildren(...[...(words[i + 1] || "")].map(ch => cap(ch)));
        g.progress((i + pos / LEN) / TOTAL);
      }
      g.on(window, "keydown", e => {
        if (!g.alive || over || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        const m = /^Key([A-Z])$/.exec(e.code); if (!m) return;
        e.preventDefault();
        if (m[1].toLowerCase() !== words[i][pos]){
          miss++; status(); g.miss();
          now.classList.add("bad"); g.later(() => now.classList.remove("bad"), 180); return;
        }
        pos++; g.sfx("tick", (i + pos / LEN) / TOTAL);
        if (pos === LEN){
          const nowT = performance.now(); per.push(nowT - tw); tw = nowT;
          i++; pos = 0; status(); g.hit(null, {sound:"good"});
          if (i === TOTAL){
            over = true; const score = elapsed(); g.progress(1);
            g.detail([{k:"acc", v:TOTAL * LEN / (TOTAL * LEN + miss)}, {k:"miss", v:miss}, {label:g.t("dKey"), value:Math.round((nowT - t0) / (TOTAL * LEN)) + "ms"}, {label:g.t("dKpm"), value:String(Math.round(TOTAL * LEN * 60 / score))}], {values:per.map(Math.round), unit:"ms", better:"low"});
            clock.textContent = score.toFixed(2) + g.t("unit") + " · " + g.t("cpm", {n:Math.round(TOTAL * LEN * 60 / score)});
            now.replaceChildren(); nxt.replaceChildren();
            return g.later(() => g.finish(score), 800);
          }
        }
        render();
      });
      g.every(() => { if (!over) clock.textContent = elapsed().toFixed(1) + g.t("unit") }, 100);
      g.show(g.el("div",{class:"hint"}, g.t("hint")), g.el("div",{class:"typ"}, clock, now, nxt));
      render(); status();
    });
  }
});
})();
