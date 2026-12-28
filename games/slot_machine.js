/* 슬롯머신 (1대1 대결, 100% 운)
   레버를 3번 당긴다. 한 번에 그림 3개: 그림 점수(1~6)를 더하고, 같은 그림이 2개면 +2, 3개면 +10. 합계가 큰 쪽이 이긴다.
   굴림은 각자 Math.random이다 (상대와 같은 그림이 나오면 안 되므로 g.random은 쓰지 않는다). */
(() => {
const SPINS = 3, WAIT = 8;    /* 레버 횟수, 안 당기면 자동으로 당겨지는 초 */
const SYM = {
  1:'<circle cx="20" cy="25" r="10" fill="#ff5a6e"/><path d="M20 15C20 9 24 6 30 5" stroke="#5bd18b" stroke-width="3" fill="none" stroke-linecap="round"/>',
  2:'<ellipse cx="20" cy="21" rx="14" ry="9" fill="#ffd84d"/><path d="M34 21L38 19" stroke="#ffd84d" stroke-width="3" stroke-linecap="round"/>',
  3:'<g fill="#5bd18b"><circle cx="14" cy="14" r="7"/><circle cx="26" cy="14" r="7"/><circle cx="14" cy="26" r="7"/><circle cx="26" cy="26" r="7"/></g>',
  4:'<path d="M8 29C10 27 11 23 11 18A9 9 0 0 1 29 18C29 23 30 27 32 29Z" fill="#ffca52"/><circle cx="20" cy="32" r="3" fill="#ffca52"/>',
  5:'<path d="M20 5L34 16L20 35L6 16Z" fill="#7de0ff"/><path d="M6 16H34" stroke="#0a0f24" stroke-opacity=".25" stroke-width="2"/>',
  6:'<text x="20" y="32" text-anchor="middle" font-size="36" font-weight="700" fill="#ff5a6e" font-family="Barlow Condensed,Arial,sans-serif">7</text>'
};
const symbol = v => `<svg viewBox="0 0 40 40" aria-hidden="true">${SYM[v]}</svg>`;
const bonus = r => r[0] === r[1] && r[1] === r[2] ? 10 : (r[0] === r[1] || r[1] === r[2] || r[0] === r[2]) ? 2 : 0;
const points = r => r[0] + r[1] + r[2] + bonus(r);
const pack = r => r[0] * 100 + r[1] * 10 + r[2];     /* 그림 3개를 숫자 하나로 (111~666) */
const unpack = v => [Math.floor(v / 100) % 10, Math.floor(v / 10) % 10, v % 10].map(x => x >= 1 && x <= 6 ? x : 1);   /* 상대가 보낸 값은 믿지 않고 확인 */

Arena.addGame({
  id: "slot_machine",
  cat: "luck",
  mini: "M8 12h30v28H8z M18 12v28 M28 12v28 M38 20h4v10 M8 24h30",
  duel: true,
  better: "high",
  ai: { choose: ({random}) => pack(Array.from({length:3}, () => 1 + Math.floor(random() * 6))) },
  text: {
    ko:{name:"레버 세 번", alias:"슬롯머신 슬롯 잭팟 slot", desc:"레버를 3번 당겨요. 그림 점수(1~6)를 더하고 같은 그림이 2개면 +2, 3개면 +10. 합계가 높은 쪽이 이겨요. 100% 운", unit:"점", pull:"레버 당기기", luck:"행운을 빌어요!", spinOf:"스핀 {i}/{n}", spinning:"돌아가는 중…", total:"합계", triple:"세 개 일치 +10", pair:"두 개 일치 +2", lead:"{n}점 앞서고 있어요", behind:"{n}점 뒤지고 있어요", tie:"동점이에요", auto:"{s}초 안에 안 당기면 자동으로 당겨져요"},
    zh:{name:"三次拉杆", alias:"老虎机 拉杆", desc:"拉3次拉杆。图案分数（1~6）相加，两个相同+2，三个相同+10，总分高者获胜。纯靠运气", unit:"分", pull:"拉动拉杆", luck:"祝你好运！", spinOf:"第 {i}/{n} 次", spinning:"转动中…", total:"合计", triple:"三个相同 +10", pair:"两个相同 +2", lead:"领先{n}分", behind:"落后{n}分", tie:"平分", auto:"{s}秒内不拉会自动拉动"},
    ja:{name:"レバー3回", alias:"スロットマシン スロット", desc:"レバーを3回引く。絵柄の点（1〜6）を足し、同じ絵柄が2つで+2、3つで+10。合計が高いほうが勝ち。完全な運勝負", unit:"点", pull:"レバーを引く", luck:"幸運を祈ります！", spinOf:"{i}/{n}回目", spinning:"回転中…", total:"合計", triple:"3つ揃い +10", pair:"2つ揃い +2", lead:"{n}点リード", behind:"{n}点ビハインド", tie:"同点", auto:"{s}秒以内に引かないと自動で引かれます"},
    en:{name:"Three Pulls", alias:"Slot Machine slots jackpot", desc:"Pull the lever 3 times. Add the symbol points (1–6), +2 for a pair, +10 for three of a kind. The higher total wins. Pure luck", unit:" pts", pull:"Pull the lever", luck:"Good luck!", spinOf:"Spin {i}/{n}", spinning:"Spinning…", total:"Total", triple:"Three of a kind +10", pair:"Pair +2", lead:"You lead by {n}", behind:"You trail by {n}", tie:"All tied up", auto:"Pulls automatically in {s}s"}
  },
  icon: '<rect x="14" y="14" width="122" height="52" rx="10" fill="#222c57" stroke="#eef1ff" stroke-width="3"/><g transform="translate(22 22) scale(.9)">' + SYM[6] + '</g><g transform="translate(57 22) scale(.9)">' + SYM[6] + '</g><g transform="translate(92 22) scale(.9)">' + SYM[6] + '</g>',
  css: `
.sl{display:flex;flex-direction:column;align-items:center;gap:12px;width:min(560px,100%)}
.sl-side{width:100%;display:flex;flex-direction:column;gap:6px;padding:10px 14px;border-radius:10px;background:var(--arena2)}
.sl-side.me{box-shadow:inset 4px 0 0 #7590ff}
.sl-side.rv{box-shadow:inset 4px 0 0 #ff6d80}
.sl-name{font-weight:700;font-size:14px;text-align:left;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.sl-row{display:flex;align-items:center;justify-content:space-between;gap:12px}
.sl-reels{display:flex;gap:8px}
.sl-reel{width:clamp(48px,13vw,64px);aspect-ratio:1;background:#fff;border-radius:10px;display:flex;align-items:center;justify-content:center;padding:6px;box-shadow:0 3px 0 #b8c0e0;overflow:hidden}
.sl-reel svg{width:100%;height:100%}
.sl-reel.empty{background:var(--arena);box-shadow:inset 0 0 0 2px var(--arena-muted);opacity:.7}
.sl-reel.spinning{filter:blur(1.2px);animation:slbob .14s linear infinite}
@keyframes slbob{0%{transform:translateY(-2px)}50%{transform:translateY(3px)}100%{transform:translateY(-2px)}}
.sl-score{display:flex;flex-direction:column;align-items:flex-end;color:var(--arena-muted);font-size:12px;font-weight:700;line-height:1.2}
.sl-total{font-size:40px;line-height:1;color:var(--arena-ink)}
.sl-line{text-align:left;font-size:13px;font-weight:700;color:var(--arena-muted);min-height:1.4em}
.sl-line.hit{color:#ffca52}
.sl-msg{font-size:20px;font-weight:700;min-height:1.6em}
.sl-msg.good{color:#6fe0a8} .sl-msg.bad{color:#ff93a2}
.sl .hint{font-size:13px;min-height:1.4em}
@media (prefers-reduced-motion:reduce){.sl-reel.spinning{animation:none}}`,
  play(g){
    let mineTotal = 0, theirTotal = 0, turn = 0, acted = false, ended = false;
    const setSym = (el, v) => { el.classList.toggle("empty", !v); el.innerHTML = v ? symbol(v) : "" };
    const side = (name, cls) => {
      const reels = Array.from({length:3}, () => g.el("div", {class:"sl-reel empty"})), line = g.el("div", {class:"sl-line"}), total = g.el("div", {class:"sl-total num"}, "–");
      return {reels, line, total, el:g.el("div", {class:"sl-side " + cls}, g.el("div", {class:"sl-name"}, name), g.el("div", {class:"sl-row"}, g.el("div", {class:"sl-reels"}, reels), g.el("div", {class:"sl-score"}, g.el("span", {}, g.t("total")), total)), line)};
    };
    const A = side(g.t("me"), "me"), B = side(g.duel.rival, "rv");
    const msg = g.el("div", {class:"sl-msg", "aria-live":"polite"}), hint = g.el("div", {class:"hint"});
    const pullBtn = g.button(g.t("pull"), () => act());
    const say = (text, mood = "") => { msg.textContent = text; msg.className = "sl-msg " + mood };
    const showLine = (S, r) => { const b = bonus(r); S.line.textContent = "+" + points(r) + (b ? " · " + g.t(b === 10 ? "triple" : "pair") : ""); S.line.className = "sl-line" + (b ? " hit" : "") };

    /* 릴 3개가 차례로 멈춘다 */
    function spin(S, final, done){
      S.reels.forEach(r => r.classList.add("spinning")); let n = 0;
      const id = g.every(() => { n++; S.reels.forEach((r, k) => { if (r.classList.contains("spinning")) setSym(r, 1 + (n * 3 + k * 2) % 6) }) }, 70);
      S.reels.forEach((r, k) => g.later(() => { r.classList.remove("spinning"); setSym(r, final[k]); if (k === 2){ clearInterval(id); done() } }, 450 + k * 400));
    }
    function begin(){
      acted = false; pullBtn.disabled = false; pullBtn.hidden = false;
      [...A.reels, ...B.reels].forEach(r => setSym(r, 0)); A.line.textContent = B.line.textContent = "";
      say(g.t("luck")); hint.textContent = g.t("auto", {s:WAIT});
      g.status(g.t("spinOf", {i:turn + 1, n:SPINS}));
      pullBtn.focus({preventScroll:true});
      const t = turn; g.later(() => { if (turn === t) act() }, WAIT * 1000);
    }
    function act(){
      if (acted || ended) return;
      acted = true; pullBtn.disabled = true; hint.textContent = ""; say(g.t("spinning"));
      const t = turn, r = Array.from({length:3}, () => 1 + Math.floor(Math.random() * 6)); let landed = false, got;
      const check = () => { if (!landed || got === undefined) return; if (got === null) return left(); reveal(unpack(got)) };
      spin(A, r, () => { mineTotal += points(r); A.total.textContent = mineTotal; showLine(A, r); landed = true; if (got === undefined) say(g.t("waitRival")); check() });
      g.duel.exchange(t, pack(r), v => { got = v; check() });
    }
    function reveal(r){
      say(g.t("spinning"));
      spin(B, r, () => { theirTotal += points(r); B.total.textContent = theirTotal; showLine(B, r); settle() });
    }
    function settle(){
      const d = mineTotal - theirTotal, mood = d > 0 ? "good" : d < 0 ? "bad" : "";
      if (turn + 1 >= SPINS){
        ended = true; pullBtn.hidden = true; g.status("");
        say(g.t(d > 0 ? "mWin" : d < 0 ? "mLose" : "mDraw"), mood);
        return g.later(() => g.finish(mineTotal, theirTotal), 2300);
      }
      say(g.t(d > 0 ? "lead" : d < 0 ? "behind" : "tie", {n:Math.abs(d)}), mood);
      turn++; g.later(begin, 2200);
    }
    function left(){
      if (ended) return;
      ended = true; pullBtn.hidden = true; hint.textContent = ""; g.status(""); say(g.t("rivalLeft"));
      g.later(() => g.finish(mineTotal, theirTotal), 1800);
    }
    g.intro(() => {
      g.show(g.el("div", {class:"mid"}, g.t("waitRival")));
      g.duel.ready(ok => {
        if (!ok){ ended = true; g.show(g.el("div", {class:"mid"}, g.t("rivalLeft"))); return g.later(() => g.finish(0, 0), 1800) }
        g.show(g.el("div", {class:"sl"}, A.el, B.el, msg, pullBtn, hint));
        begin();
      });
    });
  }
});
})();
