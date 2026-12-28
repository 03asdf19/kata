/* 빠른 암산: 계산 10문제를 숫자 키로 푼다. 답을 다 치면 바로 채점하고, 틀리면 +1초(같은 문제를 다시 푼다).
   점수 = 걸린 초 + 틀린 횟수 x 1초 (낮을수록 좋음). 뒤로 갈수록 어려워진다(덧셈 -> 뺄셈 -> 곱셈 -> 섞어서).
   문제는 g.random()으로 미리 정해서 같은 판이면 모두 같은 문제를 받는다. 답은 항상 1~999의 정수다. */
(() => {
const TOTAL = 10, PEN = 1;
const MINUS = "−", TIMES = "×";

/* rnd로 문제 10개를 만든다: [{q:"47 + 38", a:85}, ...] */
function make(rnd){
  const R = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
  const KINDS = [
    ...[0, 0, 0].map(() => () => { const a = R(11, 89), b = R(11, 89); return {q:`${a} + ${b}`, a:a + b} }),
    ...[0, 0].map(() => () => { const a = R(40, 99), b = R(11, a - 5); return {q:`${a} ${MINUS} ${b}`, a:a - b} }),
    ...[0, 0].map(() => () => { const a = R(6, 9), b = R(12, 19); return {q:`${a} ${TIMES} ${b}`, a:a * b} }),
    () => { const a = R(30, 80), b = R(20, 60), c = R(10, a + b - 10); return {q:`${a} + ${b} ${MINUS} ${c}`, a:a + b - c} },
    () => { const a = R(11, 15), b = R(11, 15); return {q:`${a} ${TIMES} ${b}`, a:a * b} },
    () => { const a = R(4, 9), b = R(4, 9), c = R(10, 49); return {q:`${a} ${TIMES} ${b} + ${c}`, a:a * b + c} }
  ];
  const P = [], seen = new Set();
  for (const gen of KINDS){                       /* 같은 문제가 두 번 나오지 않게 다시 뽑는다 */
    let p = gen(); for (let k = 0; k < 20 && seen.has(p.q); k++) p = gen();
    seen.add(p.q); P.push(p);
  }
  return P;
}

Arena.addGame({
  id: "math_quick",
  cat: "physical",
  mini: "M10 6h28v36H10z M14 12h20v8H14z M15 27h4 M22 27h4 M29 27h4 M15 34h4 M22 34h4 M29 34h4",
  better: "low",
  decimals: 2,
  ai: { easy:[38,5], normal:[26,3], hard:[17,2], duration: s => s * 1000, steps: TOTAL },
  text: {
    ko:{name:"빠른 암산", alias:"암산 계산 수학 산수 두뇌 math calc", desc:"계산 10문제를 숫자 키로 풀어요. 답을 다 치면 바로 채점하고, 틀리면 +1초", unit:"초", status:"{n} / 10 · 실수 {m}", hint:"숫자 키로 답을 입력해요 (Backspace로 지우기, Enter로 제출)"},
    zh:{name:"速算", alias:"心算 计算 数学 脑力", desc:"用数字键计算10道题。输入完答案立即判定，答错+1秒", unit:"秒", status:"{n} / 10 · 失误 {m}", hint:"用数字键输入答案（Backspace删除，Enter提交）"},
    ja:{name:"暗算スピード", alias:"暗算 計算 算数 頭脳", desc:"計算10問を数字キーで解く。答えを入力し終えるとすぐ判定、ミスすると+1秒", unit:"秒", status:"{n} / 10 · ミス {m}", hint:"数字キーで答えを入力（Backspaceで削除、Enterで送信）"},
    en:{name:"Quick Math", alias:"mental math arithmetic calculation brain", desc:"Solve 10 calculations with the number keys. Answers are checked as soon as you finish typing, and a mistake adds 1s", unit:"s", status:"{n} / 10 · Mistakes {m}", hint:"Type the answer with the number keys (Backspace to erase, Enter to submit)"}
  },
  icon: (() => {
    let s = `<rect x="46" y="6" width="58" height="64" rx="8" fill="#161d3a" stroke="#2c3763" stroke-width="2"/><rect x="53" y="13" width="44" height="15" rx="3" fill="#7d9bff"/>`;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) s += `<rect x="${54 + c * 15}" y="${35 + r * 11}" width="11" height="7" rx="2" fill="${r === 2 && c === 2 ? "#ffca52" : "#2c3763"}"/>`;
    return s;
  })(),
  css: `
.mth{display:flex;flex-direction:column;align-items:center;gap:22px}
.mth-q{font:700 72px/1 var(--f-display),sans-serif;color:var(--arena-ink);letter-spacing:.02em;font-variant-numeric:tabular-nums;white-space:nowrap}
.mth-in{min-width:5ch;padding:6px 18px;border-bottom:4px solid var(--lit);font:700 56px/1.1 var(--f-display),sans-serif;text-align:center;color:#9db1ff;font-variant-numeric:tabular-nums;transition:background .12s,color .12s}
.mth-in.empty::after{content:"?";color:var(--arena-muted)}
.mth-in.bad{background:var(--stop);color:#fff;border-color:var(--stop)}
.mth-in.good{background:var(--go);color:#fff;border-color:var(--go)}
@media (max-width:620px){.mth-q{font-size:44px}.mth-in{font-size:40px}}`,
  make,
  play(g){
    const P = make(g.random);
    g.intro(() => {
      let i = 0, typed = "", miss = 0, over = false, lock = false;
      const t0 = performance.now(); g.clockStarted();
      let tp = t0; const per = [];
      const clock = g.el("div", {class:"mid num"}), q = g.el("div", {class:"mth-q"}), inp = g.el("div", {class:"mth-in empty", "aria-live":"polite"});
      const elapsed = () => (performance.now() - t0) / 1000 + miss * PEN;
      const status = () => g.status(g.t("status", {n:i, m:miss}));
      function paint(){ q.textContent = P[i].q + " ="; inp.textContent = typed; inp.className = "mth-in" + (typed ? "" : " empty"); g.progress(i / TOTAL) }
      function flash(cls){ inp.classList.add(cls); g.later(() => inp.classList.remove(cls), 160) }
      function submit(){
        if (!typed || lock) return;
        if (Number(typed) !== P[i].a){
          miss++; status(); g.miss(null, {big:true}); typed = ""; lock = true; inp.classList.add("bad"); inp.textContent = "";
          return g.later(() => { lock = false; paint() }, 220);
        }
        const nowT = performance.now(); per.push(nowT - tp); tp = nowT;
        i++; typed = ""; status(); g.hit(null, {sound:"good"});
        if (i === TOTAL){
          over = true; const score = elapsed(); g.progress(1);
          g.detail([{k:"acc", v:TOTAL / (TOTAL + miss)}, {k:"miss", v:miss}, {k:"avg", v:(nowT - t0) / TOTAL}], {values:per.map(Math.round), unit:"ms", better:"low"});
          clock.textContent = score.toFixed(2) + g.t("unit"); q.textContent = ""; inp.className = "mth-in good"; inp.textContent = "✓";
          return g.later(() => g.finish(score), 800);
        }
        lock = true; inp.classList.add("good"); g.later(() => { lock = false; paint() }, 120);
      }
      g.on(window, "keydown", e => {
        if (!g.alive || over || lock || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.code === "Backspace"){ e.preventDefault(); typed = typed.slice(0, -1); return paint() }
        if (e.code === "Enter" || e.code === "NumpadEnter"){ e.preventDefault(); return e.repeat ? undefined : submit() }
        const m = /^(?:Digit|Numpad)([0-9])$/.exec(e.code); if (!m || e.repeat) return;
        e.preventDefault();
        if (typed.length >= 3) return;
        typed += m[1]; g.sfx("tick", i / TOTAL); paint();
        if (typed.length === String(P[i].a).length) submit();
      });
      g.every(() => { if (!over) clock.textContent = elapsed().toFixed(1) + g.t("unit") }, 100);
      g.show(g.el("div", {class:"hint"}, g.t("hint")), g.el("div", {class:"mth"}, clock, q, inp));
      paint(); status();
    });
  }
});
})();
