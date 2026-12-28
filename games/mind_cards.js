/* 눈치 카드 (1대1 대결, 심리전)
   1~7 카드를 한 장씩 동시에 내서 큰 수가 이긴다. 단, 1은 7을 이긴다. 같은 수는 무승부. 카드는 한 번 쓰면 못 쓴다.
   7라운드 동안 이긴 라운드가 많은 쪽이 승리한다. 점수 = 이긴 라운드 수.
   선택은 서로 받을 때까지 보이지 않는다(g.duel.exchange). 시간이 지나면 남은 카드 중 하나가 자동으로 나간다.
   상대가 보낸 값은 믿지 않고, 남아 있는 카드가 아니면 상대의 가장 낮은 남은 카드로 친다. */
(() => {
const N = 7, LIMIT = 10;                                   /* 카드 1~N, 고르는 시간(초) */
const beats = (a, b) => a === 1 && b === N ? true : a === N && b === 1 ? false : a > b;
const left = used => { const r = []; for (let c = 1; c <= N; c++) if (!used.has(c)) r.push(c); return r };

/* AI: READ 확률로 내 카드를 읽고 그걸 가장 싸게 이기는 카드를 낸다(못 이기면 가장 약한 카드를 버린다). 나머지는 남은 카드 중 무작위 */
const READ = {easy:.1, normal:.25, hard:.45};
let mem = {seed:null, used:new Set()};

Arena.addGame({
  id: "mind_cards",
  cat: "tension",
  mini: "M6 17L22 12L27 34L11 39Z M26 12L42 17L37 39L21 34Z",
  duel: true,
  better: "high",
  ai: {
    choose({turn, mine, diff, seed, random}){
      if (turn === 0 || mem.seed !== seed) mem = {seed, used:new Set()};
      const rest = left(mem.used);
      let pick;
      if (mine >= 1 && random() < READ[diff]){
        const win = rest.filter(c => beats(c, mine));
        pick = win.length ? win[0] : rest[0];
      } else pick = rest[Math.floor(random() * rest.length)];
      mem.used.add(pick); return pick;
    }
  },
  text: {
    ko:{name:"눈치 카드", alias:"심리전 대결 심리전 숫자 카드 카드 눈치 눈치싸움 가위바위보 mind cards", desc:"1~7 카드를 동시에 한 장씩 내서 큰 수가 이겨요. 단, 1은 7을 이겨요. 7라운드 중 더 많이 이긴 쪽이 승리", unit:"승",
      me:"나", pick:"카드를 골라요 (키보드 1~7)", sent:"카드를 냈어요. 상대를 기다려요…", auto:"시간 초과! 카드를 대신 냈어요", clock:"라운드 {i}/{n} · 남은 시간 {s}초",
      win:"이겼다!", lose:"졌다…", draw:"무승부", upsetWin:"1이 7을 잡았다!", upsetLose:"7이 1에게 잡혔다…", mWin:"승리!", mLose:"패배…", mDraw:"무승부",
      hint:"1은 7을 이겨요 · 같은 수는 무승부 · 한 번 쓴 카드는 다시 못 써요", rvCards:"상대 카드"},
    zh:{name:"心理卡牌", alias:"心理战 对决 数字卡牌 卡牌", desc:"双方同时各出一张1~7的卡牌，数字大者获胜；但1能战胜7。共7回合，赢得回合多者获胜", unit:"胜",
      me:"我", pick:"选一张卡牌（键盘1~7）", sent:"已出牌，等待对手…", auto:"超时！已自动出牌", clock:"第 {i}/{n} 回合 · 剩余 {s} 秒",
      win:"赢了！", lose:"输了…", draw:"平局", upsetWin:"1 战胜了 7！", upsetLose:"7 被 1 击败了…", mWin:"胜利！", mLose:"失败…", mDraw:"平局",
      hint:"1能战胜7 · 相同数字为平局 · 每张卡牌只能用一次", rvCards:"对手的牌"},
    ja:{name:"読み合いカード", alias:"心理戦 対戦 数字カード カード", desc:"1〜7のカードを同時に1枚ずつ出し、大きい数が勝ち。ただし1は7に勝つ。7ラウンドで勝ち数が多いほうの勝利", unit:"勝",
      me:"自分", pick:"カードを選んでください（キーボード1〜7）", sent:"カードを出しました。相手を待っています…", auto:"時間切れ！カードを自動で出しました", clock:"ラウンド {i}/{n} · 残り{s}秒",
      win:"勝ち！", lose:"負け…", draw:"引き分け", upsetWin:"1が7を倒した！", upsetLose:"7が1に倒された…", mWin:"勝利！", mLose:"敗北…", mDraw:"引き分け",
      hint:"1は7に勝つ · 同じ数は引き分け · 一度出したカードは使えない", rvCards:"相手のカード"},
    en:{name:"Mind Cards", alias:"Mind Games psychological duel number cards rock paper scissors", desc:"Both play a card from 1–7 at the same time and the higher one wins, except that 1 beats 7. Win more of the 7 rounds to win", unit:" wins",
      me:"Me", pick:"Pick a card (keys 1–7)", sent:"Card played. Waiting for your opponent…", auto:"Time's up! A card was played for you", clock:"Round {i}/{n} · {s}s left",
      win:"You win the round!", lose:"You lose the round…", draw:"Draw", upsetWin:"The 1 took down the 7!", upsetLose:"Your 7 fell to a 1…", mWin:"You win!", mLose:"You lose…", mDraw:"Draw",
      hint:"1 beats 7 · Same number is a draw · Each card is used once", rvCards:"Their cards"}
  },
  icon: '<g transform="rotate(-9 50 40)"><rect x="28" y="9" width="44" height="58" rx="6" fill="#2c3763" stroke="#7d9bff" stroke-width="2.5"/><text x="50" y="49" text-anchor="middle" font-size="30" font-weight="700" fill="#eef1ff">7</text></g><g transform="rotate(9 100 40)"><rect x="78" y="9" width="44" height="58" rx="6" fill="#2c3763" stroke="#ff93a2" stroke-width="2.5"/><text x="100" y="49" text-anchor="middle" font-size="30" font-weight="700" fill="#eef1ff">1</text></g>',
  css: `
.mc{display:flex;flex-direction:column;align-items:center;gap:10px;width:min(620px,100%)}
.mc-score{display:flex;align-items:baseline;justify-content:center;gap:16px;font-weight:700;color:var(--arena-muted)}
.mc-score b{font-family:var(--f-display);font-size:40px;line-height:1;color:var(--arena-ink)}
.mc-score .me b{color:#9db1ff} .mc-score .rv b{color:#ff93a2}
.mc-score span{font-size:13px}
.mc-rvrow{display:flex;gap:6px;align-items:center;font-size:12px;font-weight:700;color:var(--arena-muted)}
.mc-chip{width:24px;height:30px;border-radius:5px;display:grid;place-items:center;font:700 15px/1 var(--f-display);background:var(--arena2);color:var(--arena-ink)}
.mc-chip.used{opacity:.3;text-decoration:line-through}
.mc-table{display:flex;align-items:center;justify-content:center;gap:26px;padding:4px 0}
.mc-vs{font:700 20px var(--f-display);color:var(--arena-muted)}
.mc-slot{width:76px;height:106px;border-radius:10px;display:grid;place-items:center;font:700 46px/1 var(--f-display);border:2px dashed var(--arena-muted);color:var(--arena-muted);transition:opacity .25s,outline-color .25s}
.mc-slot.back{border-style:solid;border-color:#3a4575;background:repeating-linear-gradient(45deg,#2c3763 0 6px,#232c52 6px 12px);color:transparent}
.mc-slot.up{border-style:solid;background:var(--arena2);color:var(--arena-ink)}
.mc-slot.me.up{border-color:#7d9bff} .mc-slot.rv.up{border-color:#ff93a2}
.mc-slot.win{outline:3px solid var(--go);outline-offset:2px}
.mc-slot.lose{opacity:.5}
.mc-msg{font-size:20px;font-weight:700;min-height:1.6em}
.mc-msg.good{color:#6fe0a8} .mc-msg.bad{color:#ff93a2}
.mc-hand{display:flex;gap:10px;justify-content:center}
.mc-card{width:60px;height:86px;border-radius:9px;border:2px solid #7d9bff;background:var(--arena2);color:var(--arena-ink);font:700 34px/1 var(--f-display);cursor:pointer;padding:0;transition:transform .12s,opacity .2s}
.mc-card:hover:not(:disabled){transform:translateY(-6px)}
.mc-card:disabled{cursor:default;opacity:.25;border-color:var(--arena-muted)}
.mc-card.pick{opacity:1;border-color:var(--lit);outline:3px solid var(--lit);outline-offset:2px}
.mc .hint{font-size:13px;text-align:center}
@media (max-width:620px){.mc-card{width:40px;height:60px;font-size:24px}.mc-slot{width:60px;height:84px;font-size:36px}}
@media (prefers-reduced-motion:reduce){.mc-card,.mc-slot{transition:none}}`,
  play(g){
    const mine = new Set(), rival = new Set();
    let turn = 0, wins = 0, losses = 0, acted = true, ended = false, deadline = 0;
    const meNum = g.el("b", {}, "0"), rvNum = g.el("b", {}, "0");
    const score = g.el("div", {class:"mc-score"}, g.el("div", {class:"me"}, g.el("span", {}, g.t("me") + " "), meNum), g.el("div", {class:"rv"}, rvNum, g.el("span", {}, " " + g.duel.rival)));
    const mySlot = g.el("div", {class:"mc-slot me"}), rvSlot = g.el("div", {class:"mc-slot rv"});
    const slot = (el, mode, n) => { el.className = "mc-slot " + (el === mySlot ? "me" : "rv") + (mode ? " " + mode : ""); el.textContent = n == null ? "" : String(n) };
    const chips = [...Array(N)].map((_, i) => g.el("span", {class:"mc-chip"}, String(i + 1)));
    const paintRival = () => chips.forEach((c, i) => c.classList.toggle("used", rival.has(i + 1)));
    const hand = [...Array(N)].map((_, i) => g.el("button", {type:"button", class:"mc-card", "aria-label":String(i + 1), onclick:() => act(i + 1)}, String(i + 1)));
    const msg = g.el("div", {class:"mc-msg", "aria-live":"polite"});
    const say = (text, mood = "") => { msg.textContent = text; msg.className = "mc-msg " + mood };

    function begin(){
      acted = false; slot(mySlot, ""); slot(rvSlot, "");
      hand.forEach((b, i) => { b.disabled = mine.has(i + 1); b.classList.remove("pick") });
      say(g.t("pick")); deadline = Date.now() + LIMIT * 1000;
      g.status(g.t("clock", {i:turn + 1, n:N, s:LIMIT}));
      const first = hand.find(b => !b.disabled); if (first) first.focus({preventScroll:true});
      const t = turn;
      g.later(() => { if (turn === t && !acted && !ended){ const r = left(mine); act(r[Math.floor(Math.random() * r.length)], true) } }, LIMIT * 1000);
    }
    function act(card, auto){
      if (acted || ended || !Number.isInteger(card) || card < 1 || card > N || mine.has(card)) return;
      acted = true; mine.add(card);
      hand.forEach((b, i) => { b.disabled = true; b.classList.toggle("pick", i + 1 === card) });
      slot(mySlot, "up", card); slot(rvSlot, "back");
      g.status(g.t("round", {i:turn + 1, n:N})); say(g.t(auto ? "auto" : "sent"));
      const t = turn;
      g.duel.exchange(t, card, v => { if (t !== turn || ended) return; if (v === null) return gone(); reveal(card, v) });
    }
    function reveal(card, v){
      const rest = left(rival), rc = Number.isInteger(v) && v >= 1 && v <= N && !rival.has(v) ? v : rest[0];
      rival.add(rc); paintRival(); slot(rvSlot, "up", rc);
      const draw = card === rc, win = !draw && beats(card, rc);
      if (win) wins++; else if (!draw) losses++;
      meNum.textContent = wins; rvNum.textContent = losses;
      if (!draw){ mySlot.classList.add(win ? "win" : "lose"); rvSlot.classList.add(win ? "lose" : "win") }
      const upset = !draw && (win ? card === 1 && rc === N : card === N && rc === 1);
      say(g.t(draw ? "draw" : win ? (upset ? "upsetWin" : "win") : (upset ? "upsetLose" : "lose")), draw ? "" : win ? "good" : "bad");
      if (draw) g.sfx("tick"); else if (win) g.hit(null, {sound:"good"}); else g.miss(null, {big:true});
      turn++; g.progress(turn / N);
      if (turn < N) return g.later(begin, 2000);
      ended = true; g.status("");
      g.later(() => say(g.t(wins > losses ? "mWin" : wins < losses ? "mLose" : "mDraw"), wins > losses ? "good" : wins < losses ? "bad" : ""), 1600);
      g.later(() => g.finish(wins, losses), 3800);
    }
    function gone(){
      if (ended) return;
      ended = true; g.status(""); say(g.t("rivalLeft"));
      g.later(() => g.finish(wins, losses), 1800);
    }
    g.intro(() => {
      g.show(g.el("div", {class:"mid"}, g.t("waitRival")));
      g.duel.ready(ok => {
        if (!ok){ ended = true; g.show(g.el("div", {class:"mid"}, g.t("rivalLeft"))); return g.later(() => g.finish(0, 0), 1800) }
        g.show(g.el("div", {class:"mc"}, score,
          g.el("div", {class:"mc-rvrow"}, g.el("span", {}, g.t("rvCards")), ...chips),
          g.el("div", {class:"mc-table"}, mySlot, g.el("span", {class:"mc-vs"}, "VS"), rvSlot), msg,
          g.el("div", {class:"mc-hand"}, hand), g.el("div", {class:"hint"}, g.t("hint"))));
        g.on(window, "keydown", e => {
          if (!g.alive || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
          const m = /^(?:Digit|Numpad)([1-7])$/.exec(e.code); if (!m) return;
          e.preventDefault(); act(+m[1]);
        });
        g.every(() => { if (!ended && !acted) g.status(g.t("clock", {i:turn + 1, n:N, s:Math.max(0, Math.ceil((deadline - Date.now()) / 1000))})) }, 250);
        begin();
      });
    });
  }
});
})();
