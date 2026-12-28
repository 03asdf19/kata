/* 주사위 합계 (1대1 대결, 100% 운)
   주사위를 한 개씩 두 번 굴려 합이 큰 쪽이 이긴다. 첫 주사위는 서로 보여 주고, 둘째 주사위로 판이 뒤집힌다.
   굴림은 각자 Math.random이다. 상대와 같은 숫자가 나오면 안 되므로 판마다 같은 g.random은 쓰지 않는다. */
(() => {
const DICE = 2, WAIT = 8;     /* 주사위 개수, 안 굴리면 자동으로 굴러가는 초 */
const PIPS = [[], [4], [0,8], [0,4,8], [0,2,6,8], [0,2,4,6,8], [0,2,3,5,6,8]];
const okDie = v => Number.isInteger(v) && v >= 1 && v <= 6 ? v : 1;   /* 상대가 보낸 값은 믿지 않고 확인 */

Arena.addGame({
  id: "dice_sum",
  cat: "luck",
  mini: "M12 8h24a4 4 0 0 1 4 4v24a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V12a4 4 0 0 1 4-4z M17 15a2 2 0 1 0 0 4a2 2 0 1 0 0-4z M31 15a2 2 0 1 0 0 4a2 2 0 1 0 0-4z M24 22a2 2 0 1 0 0 4a2 2 0 1 0 0-4z M17 29a2 2 0 1 0 0 4a2 2 0 1 0 0-4z M31 29a2 2 0 1 0 0 4a2 2 0 1 0 0-4z",
  duel: true,
  better: "high",
  ai: { choose: ({random}) => 1 + Math.floor(random() * 6) },
  text: {
    ko:{name:"주사위 두 번", alias:"주사위 합계 주사위 dice", desc:"주사위를 한 개씩 두 번 굴려서 합이 큰 쪽이 이겨요. 100% 운", unit:"점", roll:"주사위 굴리기", first:"첫 번째 주사위!", second:"마지막 주사위! 합계로 승부가 갈려요", rolling:"굴러가는 중…", total:"합계", lead:"{n}점 앞서고 있어요", behind:"{n}점 뒤지고 있어요", tie:"동점이에요", auto:"{s}초 안에 안 굴리면 자동으로 굴러가요", roundOf:"주사위 {i}/{n}"},
    zh:{name:"两次骰子", alias:"骰子点数和 骰子", desc:"各掷一颗骰子，共两次，点数和更大的一方获胜。纯靠运气", unit:"分", roll:"掷骰子", first:"第一颗骰子！", second:"最后一颗！点数和定胜负", rolling:"滚动中…", total:"合计", lead:"领先{n}分", behind:"落后{n}分", tie:"平分", auto:"{s}秒内不掷会自动掷出", roundOf:"骰子 {i}/{n}"},
    ja:{name:"サイコロ2回", alias:"ダイスの合計 サイコロ", desc:"サイコロを1個ずつ2回振って、合計が大きいほうが勝ち。完全な運勝負", unit:"点", roll:"サイコロを振る", first:"1個目のサイコロ！", second:"最後の1個！合計で勝負が決まる", rolling:"転がっています…", total:"合計", lead:"{n}点リード", behind:"{n}点ビハインド", tie:"同点", auto:"{s}秒以内に振らないと自動で振られます", roundOf:"サイコロ {i}/{n}"},
    en:{name:"Two Rolls", alias:"Dice Total dice", desc:"Roll one die at a time, twice. The higher total wins. Pure luck", unit:" pts", roll:"Roll the die", first:"First die!", second:"Last die! The total decides it", rolling:"Rolling…", total:"Total", lead:"You lead by {n}", behind:"You trail by {n}", tie:"All tied up", auto:"Rolls automatically in {s}s", roundOf:"Die {i}/{n}"}
  },
  icon: '<rect x="20" y="16" width="42" height="42" rx="9" fill="#fff" transform="rotate(-10 41 37)"/><g fill="#151c3b" transform="rotate(-10 41 37)"><circle cx="31" cy="26" r="4"/><circle cx="51" cy="26" r="4"/><circle cx="41" cy="37" r="4"/><circle cx="31" cy="48" r="4"/><circle cx="51" cy="48" r="4"/></g><rect x="84" y="20" width="42" height="42" rx="9" fill="#ffca52" transform="rotate(9 105 41)"/><g fill="#151c3b" transform="rotate(9 105 41)"><circle cx="95" cy="30" r="4"/><circle cx="115" cy="30" r="4"/><circle cx="95" cy="41" r="4"/><circle cx="115" cy="41" r="4"/><circle cx="95" cy="52" r="4"/><circle cx="115" cy="52" r="4"/></g>',
  css: `
.dc{display:flex;flex-direction:column;align-items:center;gap:14px;width:min(560px,100%)}
.dc-field{display:flex;align-items:stretch;justify-content:center;gap:clamp(8px,3vw,28px);width:100%}
.dc-side{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;gap:10px;padding:14px 8px;border-radius:10px;background:var(--arena2)}
.dc-side.me{box-shadow:inset 0 3px 0 #7590ff}
.dc-side.rv{box-shadow:inset 0 3px 0 #ff6d80}
.dc-name{font-weight:700;font-size:14px;max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.dc-dice{display:flex;gap:10px}
.dc-die{width:clamp(46px,11vw,64px);aspect-ratio:1;background:#fff;border-radius:12px;display:grid;grid-template:repeat(3,1fr)/repeat(3,1fr);padding:12%;box-shadow:0 3px 0 #b8c0e0}
.dc-die i{border-radius:50%;margin:12%}
.dc-die i.on{background:#151c3b}
.dc-die.empty{background:var(--arena);box-shadow:inset 0 0 0 2px var(--arena-muted);opacity:.7}
.dc-die.rolling{animation:dcshake .18s linear infinite}
@keyframes dcshake{0%{transform:rotate(-9deg) translateY(0)}50%{transform:rotate(9deg) translateY(-5px)}100%{transform:rotate(-9deg) translateY(0)}}
.dc-sumrow{display:flex;align-items:baseline;gap:8px;color:var(--arena-muted);font-size:13px;font-weight:700}
.dc-total{font-size:46px;line-height:1;color:var(--arena-ink)}
.dc-vs{align-self:center;font-family:var(--f-display);font-style:italic;font-size:22px;color:var(--arena-muted)}
.dc-msg{font-size:20px;font-weight:700;min-height:1.6em}
.dc-msg.good{color:#6fe0a8} .dc-msg.bad{color:#ff93a2}
.dc .hint{font-size:13px;min-height:1.4em}
@media (prefers-reduced-motion:reduce){.dc-die.rolling{animation:none}}`,
  play(g){
    const mine = [], theirs = [], sum = a => a.reduce((x, y) => x + y, 0);
    let turn = 0, acted = false, ended = false;
    const makeDie = () => g.el("div", {class:"dc-die empty"}, Array.from({length:9}, () => g.el("i")));
    const setDie = (d, v) => { d.classList.toggle("empty", !v); [...d.children].forEach((p, i) => p.classList.toggle("on", !!v && PIPS[v].includes(i))) };
    const side = (name, cls) => {
      const dice = Array.from({length:DICE}, makeDie), total = g.el("div", {class:"dc-total num"}, "–");
      return {dice, total, el:g.el("div", {class:"dc-side " + cls}, g.el("div", {class:"dc-name"}, name), g.el("div", {class:"dc-dice"}, dice), g.el("div", {class:"dc-sumrow"}, g.el("span", {}, g.t("total")), total))};
    };
    const A = side(g.t("me"), "me"), B = side(g.duel.rival, "rv");
    const msg = g.el("div", {class:"dc-msg", "aria-live":"polite"}), hint = g.el("div", {class:"hint"});
    const rollBtn = g.button(g.t("roll"), () => act());
    const say = (text, mood = "") => { msg.textContent = text; msg.className = "dc-msg " + mood };
    const upd = () => { A.total.textContent = mine.length ? sum(mine) : "–"; B.total.textContent = theirs.length ? sum(theirs) : "–" };

    /* 주사위가 구르다가 value에 멈춘다 */
    function tumble(d, value, done){
      d.classList.add("rolling"); let n = 0;
      const id = g.every(() => setDie(d, 1 + (n++ * 5 + 2) % 6), 80);
      g.later(() => { clearInterval(id); d.classList.remove("rolling"); setDie(d, value); done() }, 850);
    }
    function begin(){
      acted = false; rollBtn.disabled = false; rollBtn.hidden = false;
      say(g.t(turn ? "second" : "first")); hint.textContent = g.t("auto", {s:WAIT});
      g.status(g.t("roundOf", {i:turn + 1, n:DICE}));
      rollBtn.focus({preventScroll:true});
      const t = turn; g.later(() => { if (turn === t) act() }, WAIT * 1000);
    }
    function act(){
      if (acted || ended) return;
      acted = true; rollBtn.disabled = true; hint.textContent = ""; say(g.t("rolling"));
      const t = turn, v = 1 + Math.floor(Math.random() * 6); let landed = false, got;
      const check = () => { if (!landed || got === undefined) return; if (got === null) return left(); reveal(okDie(got)) };
      tumble(A.dice[t], v, () => { mine.push(v); upd(); landed = true; if (got === undefined) say(g.t("waitRival")); check() });
      g.duel.exchange(t, v, r => { got = r; check() });
    }
    function reveal(v){
      say(g.t("rolling"));
      tumble(B.dice[turn], v, () => { theirs.push(v); upd(); settle() });
    }
    function settle(){
      const d = sum(mine) - sum(theirs), mood = d > 0 ? "good" : d < 0 ? "bad" : "";
      if (turn + 1 >= DICE){
        ended = true; rollBtn.hidden = true; g.status("");
        say(g.t(d > 0 ? "mWin" : d < 0 ? "mLose" : "mDraw"), mood);
        return g.later(() => g.finish(sum(mine), sum(theirs)), 2200);
      }
      say(g.t(d > 0 ? "lead" : d < 0 ? "behind" : "tie", {n:Math.abs(d)}), mood);
      turn++; g.later(begin, 2000);
    }
    function left(){
      if (ended) return;
      ended = true; rollBtn.hidden = true; hint.textContent = ""; g.status(""); say(g.t("rivalLeft"));
      g.later(() => g.finish(sum(mine), sum(theirs)), 1800);
    }
    g.intro(() => {
      g.show(g.el("div", {class:"mid"}, g.t("waitRival")));
      g.duel.ready(ok => {
        if (!ok){ ended = true; g.show(g.el("div", {class:"mid"}, g.t("rivalLeft"))); return g.later(() => g.finish(0, 0), 1800) }
        g.show(g.el("div", {class:"dc"}, g.el("div", {class:"dc-field"}, A.el, g.el("div", {class:"dc-vs"}, "VS"), B.el), msg, rollBtn, hint));
        begin();
      });
    });
  }
});
})();
