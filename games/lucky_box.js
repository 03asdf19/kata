/* 럭키 박스 (1대1 대결, 100% 운)
   매 라운드 상자 3개 중 하나를 열고, 안에 든 점수(꽝, 1, 2, 3, 5, 대박 10)를 3라운드 동안 더해 큰 쪽이 이긴다.
   어느 상자를 골라도 확률은 같다. 굴림은 각자 Math.random이다 (상대와 같은 점수가 나오면 안 되므로 g.random은 쓰지 않는다). */
(() => {
const ROUNDS = 3, WAIT = 8;   /* 라운드 수, 안 고르면 자동으로 열리는 초 */
const PRIZES = [0, 1, 2, 3, 5, 10];
const okPrize = v => PRIZES.includes(v) ? v : 0;   /* 상대가 보낸 값은 믿지 않고 확인 */
const BOX = '<svg viewBox="0 0 80 70" aria-hidden="true"><rect x="8" y="28" width="64" height="38" rx="6" fill="#b9732f"/><g class="lb-lid"><rect x="4" y="14" width="72" height="18" rx="6" fill="#e0953d"/></g><rect x="34" y="27" width="12" height="14" rx="2" fill="#ffca52"/></svg>';

Arena.addGame({
  id: "lucky_box",
  cat: "luck",
  mini: "M24 5L41 14v20L24 43 7 34V14z M7 14l17 9 17-9 M24 23v20",
  duel: true,
  better: "high",
  ai: { choose: ({random}) => PRIZES[Math.floor(random() * PRIZES.length)] },
  text: {
    ko:{name:"상자 세 개", alias:"럭키 박스 럭키박스 상자 box", desc:"상자를 하나씩 3번 열어요. 안에 든 점수(꽝~10)의 합이 큰 쪽이 이겨요. 100% 운", unit:"점", pick:"상자를 하나 골라요", opening:"여는 중…", empty:"꽝", boxN:"상자 {n}", rivalBox:"상대의 상자", boxOf:"라운드 {i}/{n}", total:"합계", lead:"{n}점 앞서고 있어요", behind:"{n}점 뒤지고 있어요", tie:"동점이에요", auto:"{s}초 안에 안 고르면 자동으로 열려요"},
    zh:{name:"三个盒子", alias:"幸运盒子 盒子", desc:"每轮打开一个盒子，共3轮。盒内分数（空~10）总和更高者获胜。纯靠运气", unit:"分", pick:"选一个盒子", opening:"打开中…", empty:"空", boxN:"盒子{n}", rivalBox:"对手的盒子", boxOf:"第 {i}/{n} 轮", total:"合计", lead:"领先{n}分", behind:"落后{n}分", tie:"平分", auto:"{s}秒内不选会自动打开"},
    ja:{name:"箱を3つ", alias:"ラッキーボックス 箱", desc:"箱を1つずつ3回開ける。中の点数（ハズレ〜10）の合計が大きいほうが勝ち。完全な運勝負", unit:"点", pick:"箱を1つ選んでください", opening:"開けています…", empty:"ハズレ", boxN:"箱{n}", rivalBox:"相手の箱", boxOf:"ラウンド {i}/{n}", total:"合計", lead:"{n}点リード", behind:"{n}点ビハインド", tie:"同点", auto:"{s}秒以内に選ばないと自動で開きます"},
    en:{name:"Three Boxes", alias:"Lucky Box box", desc:"Open one box a round for 3 rounds. The higher total of points inside (blank to 10) wins. Pure luck", unit:" pts", pick:"Pick a box", opening:"Opening…", empty:"Empty", boxN:"Box {n}", rivalBox:"Their box", boxOf:"Round {i}/{n}", total:"Total", lead:"You lead by {n}", behind:"You trail by {n}", tie:"All tied up", auto:"Opens automatically in {s}s"}
  },
  icon: '<g transform="translate(14 8) scale(.85)"><rect x="8" y="28" width="64" height="38" rx="6" fill="#b9732f"/><rect x="4" y="14" width="72" height="18" rx="6" fill="#e0953d"/><rect x="34" y="27" width="12" height="14" rx="2" fill="#ffca52"/></g><g transform="translate(76 8) scale(.85)"><rect x="8" y="28" width="64" height="38" rx="6" fill="#b9732f"/><rect x="4" y="2" width="72" height="18" rx="6" fill="#e0953d" transform="rotate(-24 8 20)"/></g><text x="104" y="22" text-anchor="middle" font-size="26" font-weight="700" fill="#ffca52" font-family="Barlow Condensed,Arial,sans-serif">10</text>',
  css: `
.lb{display:flex;flex-direction:column;align-items:center;gap:10px;width:min(560px,100%)}
.lb-score{display:flex;align-items:baseline;justify-content:center;gap:16px;font-weight:700;color:var(--arena-muted)}
.lb-score b{font-family:var(--f-display);font-size:44px;line-height:1;color:var(--arena-ink)}
.lb-score .me b{color:#9db1ff} .lb-score .rv b{color:#ff93a2}
.lb-score span{font-size:13px}
.lb-boxes{display:flex;gap:clamp(10px,3vw,22px);justify-content:center;padding-top:26px}
.lb-box{position:relative;width:clamp(78px,22vw,108px);background:none;border:0;padding:0;color:inherit;display:flex;flex-direction:column;align-items:center;gap:2px;transition:transform .15s,opacity .25s}
button.lb-box{cursor:pointer}
button.lb-box:disabled{cursor:default;opacity:1}
button.lb-box:hover:not(:disabled){transform:translateY(-4px)}
.lb-box svg{width:100%;height:auto;overflow:visible}
.lb-lid{transform-origin:8px 28px;transition:transform .35s}
.lb-box.open .lb-lid{transform:rotate(-30deg) translateY(-4px)}
.lb-box.dim{opacity:.35}
.lb-box.shake svg{animation:lbshake .16s linear infinite}
@keyframes lbshake{0%{transform:rotate(-5deg)}50%{transform:rotate(5deg) translateY(-3px)}100%{transform:rotate(-5deg)}}
.lb-prize{position:absolute;top:-4px;left:0;right:0;font-family:var(--f-display);font-size:30px;font-weight:700;line-height:1;opacity:0;transform:translateY(10px);transition:opacity .3s,transform .3s;pointer-events:none}
.lb-box.open .lb-prize{opacity:1;transform:translateY(-14px)}
.lb-prize.big{color:#ffca52;font-size:36px}
.lb-label{font-size:12px;font-weight:700;color:var(--arena-muted)}
.lb-rival{display:flex;flex-direction:column;align-items:center;gap:0;padding-top:20px}
.lb-rival .lb-box{width:clamp(60px,16vw,80px)}
.lb-msg{font-size:20px;font-weight:700;min-height:1.6em}
.lb-msg.good{color:#6fe0a8} .lb-msg.bad{color:#ff93a2}
.lb .hint{font-size:13px;min-height:1.4em}
@media (prefers-reduced-motion:reduce){.lb-box.shake svg{animation:none}.lb-lid,.lb-prize{transition:none}}`,
  play(g){
    let mineTotal = 0, theirTotal = 0, turn = 0, acted = false, ended = false;
    const prizeText = v => v === 0 ? g.t("empty") : String(v);
    const meNum = g.el("b", {}, "0"), rvNum = g.el("b", {}, "0");
    const score = g.el("div", {class:"lb-score"}, g.el("div", {class:"me"}, g.el("span", {}, g.t("me") + " "), meNum), g.el("div", {class:"rv"}, rvNum, g.el("span", {}, " " + g.duel.rival)));
    const prizeEl = () => g.el("span", {class:"lb-prize"});
    const boxes = [0, 1, 2].map(i => { const b = g.el("button", {type:"button", class:"lb-box", "aria-label":g.t("boxN", {n:i + 1})}, g.el("span", {class:"lb-prize"}), g.el("span", {class:"lb-label"}, g.t("boxN", {n:i + 1}))); b.insertAdjacentHTML("afterbegin", BOX); g.press(b, () => act(i)); return b });
    const rivalBox = g.el("div", {class:"lb-box"}, g.el("span", {class:"lb-prize"}), g.el("span", {class:"lb-label"}, g.t("rivalBox"))); rivalBox.insertAdjacentHTML("afterbegin", BOX);
    const msg = g.el("div", {class:"lb-msg", "aria-live":"polite"}), hint = g.el("div", {class:"hint"});
    const say = (text, mood = "") => { msg.textContent = text; msg.className = "lb-msg " + mood };
    const reset = el => { el.classList.remove("open", "shake", "dim"); const p = el.querySelector(".lb-prize"); p.textContent = ""; p.classList.remove("big") };
    /* 상자가 흔들리다가 열려서 prize를 보여 준다 */
    function open(el, prize, done){
      el.classList.add("shake");
      g.later(() => {
        el.classList.remove("shake"); const p = el.querySelector(".lb-prize");
        p.textContent = prizeText(prize); p.classList.toggle("big", prize === 10); el.classList.add("open"); done()
      }, 800);
    }
    function begin(){
      acted = false; [...boxes, rivalBox].forEach(reset); boxes.forEach(b => { b.disabled = false });
      say(g.t("pick")); hint.textContent = g.t("auto", {s:WAIT});
      g.status(g.t("boxOf", {i:turn + 1, n:ROUNDS}));
      boxes[1].focus({preventScroll:true});
      const t = turn; g.later(() => { if (turn === t) act(Math.floor(Math.random() * 3)) }, WAIT * 1000);
    }
    function act(i){
      if (acted || ended) return;
      acted = true; boxes.forEach((b, k) => { b.disabled = true; b.classList.toggle("dim", k !== i) }); hint.textContent = ""; say(g.t("opening"));
      const t = turn, prize = PRIZES[Math.floor(Math.random() * PRIZES.length)]; let landed = false, got;
      const check = () => { if (!landed || got === undefined) return; if (got === null) return left(); reveal(okPrize(got)) };
      open(boxes[i], prize, () => { mineTotal += prize; meNum.textContent = mineTotal; landed = true; if (got === undefined) say(g.t("waitRival")); check() });
      g.duel.exchange(t, prize, v => { got = v; check() });
    }
    function reveal(prize){
      say(g.t("opening"));
      open(rivalBox, prize, () => { theirTotal += prize; rvNum.textContent = theirTotal; settle() });
    }
    function settle(){
      const d = mineTotal - theirTotal, mood = d > 0 ? "good" : d < 0 ? "bad" : "";
      if (turn + 1 >= ROUNDS){
        ended = true; g.status("");
        say(g.t(d > 0 ? "mWin" : d < 0 ? "mLose" : "mDraw"), mood);
        return g.later(() => g.finish(mineTotal, theirTotal), 2200);
      }
      say(g.t(d > 0 ? "lead" : d < 0 ? "behind" : "tie", {n:Math.abs(d)}), mood);
      turn++; g.later(begin, 2000);
    }
    function left(){
      if (ended) return;
      ended = true; hint.textContent = ""; g.status(""); say(g.t("rivalLeft"));
      g.later(() => g.finish(mineTotal, theirTotal), 1800);
    }
    g.intro(() => {
      g.show(g.el("div", {class:"mid"}, g.t("waitRival")));
      g.duel.ready(ok => {
        if (!ok){ ended = true; g.show(g.el("div", {class:"mid"}, g.t("rivalLeft"))); return g.later(() => g.finish(0, 0), 1800) }
        g.show(g.el("div", {class:"lb"}, score, g.el("div", {class:"lb-boxes"}, boxes), g.el("div", {class:"lb-rival"}, rivalBox), msg, hint));
        begin();
      });
    });
  }
});
})();
