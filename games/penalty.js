/* 승부차기 (1대1 대결): 5초 안에 왼쪽·가운데·오른쪽을 고른다. 번갈아 차고 막기 3라운드, 넣은 골 수를 겨룬다 */
(() => {
const LIMIT = 5000, ROUNDS = 3, TURNS = ROUNDS * 2;
/* turn번째 킥을 차는 자리(0 또는 1). 선공은 판마다 무작위 */
const kicker = (seed, turn) => ((seed & 1) + turn) % 2;
/* AI 난이도: 상대 선택을 얼마나 잘 읽는지를 확률로 정한다 (보통 = 완전 무작위) */
const SAVE = {easy:.2, normal:1/3, hard:.5};      /* AI 골키퍼가 내 슛 방향을 맞힐 확률 */
const INTO_ME = {easy:.5, normal:1/3, hard:.2};   /* AI 키커가 내 골키퍼 쪽으로 찰 확률 */

const KEEPER_AT = ["translate(125px,112px) rotate(-55deg)", "translate(200px,112px) rotate(0deg)", "translate(275px,112px) rotate(55deg)"];
const KEEPER_IDLE = "translate(200px,116px) rotate(0deg)";
const BALL_AT = ["translate(86px,80px)", "translate(200px,64px)", "translate(314px,80px)"];
const BALL_SAVED = ["translate(60px,150px)", "translate(200px,152px)", "translate(340px,150px)"];
const BALL_SPOT = "translate(200px,184px)";

const SCENE = `<svg viewBox="0 0 400 200" aria-hidden="true">
<path d="M0 160H400" stroke="#3a4575" stroke-width="2"/>
<g stroke="#2f3a68" stroke-width="1" fill="none"><path d="M40 55H360M40 90H360M40 125H360M80 20V160M120 20V160M160 20V160M200 20V160M240 20V160M280 20V160M320 20V160"/></g>
<path d="M40 160V20H360V160" fill="none" stroke="#eef1ff" stroke-width="6" stroke-linejoin="round"/>
<ellipse cx="200" cy="190" rx="14" ry="3" fill="#3a4575"/>
<g class="pk-keeper" style="transform:translate(200px,116px);color:#7590ff">
<g fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round"><path d="M-8 18L-14 42M8 18L14 42M-12 -12L-22 -38M12 -12L22 -38"/></g>
<rect x="-14" y="-18" width="28" height="40" rx="10" fill="currentColor"/>
<circle cx="0" cy="-32" r="11" fill="#ffd9b8"/>
<circle cx="-23" cy="-43" r="7" fill="#ffca52"/><circle cx="23" cy="-43" r="7" fill="#ffca52"/>
</g>
<g class="pk-ball" style="transform:translate(200px,184px)"><circle r="10" fill="#fff"/><path d="M0 -4.5L4.3 -1.4L2.6 3.6H-2.6L-4.3 -1.4Z" fill="#151c3b"/></g>
<rect class="pk-zone" data-z="0" x="40" y="20" width="107" height="140"/>
<rect class="pk-zone" data-z="1" x="147" y="20" width="106" height="140"/>
<rect class="pk-zone" data-z="2" x="253" y="20" width="107" height="140"/>
</svg>`;

Arena.addGame({
  id: "penalty",
  cat: "physical",
  mini: "M6 38V16h36v22 M6 16l5-8h26l5 8 M24 25a5 5 0 1 0 0 10a5 5 0 1 0 0-10z",
  duel: true,
  better: "high",
  ai: {
    choose({turn, mine, diff, seed, random}){
      const other = x => [0,1,2].filter(v => v !== x)[Math.floor(random()*2)];
      if (kicker(seed, turn) === 1){            /* AI가 차고 내가 막는다 */
        const spot = mine < 0 ? 1 : mine;
        return random() < INTO_ME[diff] ? spot : other(spot);
      }
      if (mine < 0) return Math.floor(random()*3);
      return random() < SAVE[diff] ? mine : other(mine);
    }
  },
  text: {
    ko:{name:"한 방 승부차기", alias:"승부차기 페널티 pk penalty", desc:"5초 안에 왼쪽·가운데·오른쪽을 골라요. 번갈아 차고 막기, 3라운드", unit:"골",
      shoot:"네가 키커! 어디로 찰까?", keep:"네가 골키퍼! 어디를 막을까?", left:"왼쪽", center:"가운데", right:"오른쪽", keys:"버튼, 골대, 방향키 ← ↓ → 로 고를 수 있어요",
      goal:"골!", conceded:"실점…", saved:"막았다!", blocked:"막혔다…", late:"시간 초과! 공을 못 찼어요", rivalLate:"상대가 시간 초과! 못 찼어요", clock:"라운드 {i}/{n} · 남은 시간 {s}초", over:"경기 끝"},
    zh:{name:"一脚点球", alias:"点球大战 点球", desc:"5秒内选择左、中、右。轮流射门和扑救，共3轮", unit:"球",
      shoot:"你来主罚！踢向哪边？", keep:"你来守门！扑向哪边？", left:"左", center:"中间", right:"右", keys:"可以点按钮、球门，或按方向键 ← ↓ →",
      goal:"进球！", conceded:"失球…", saved:"扑出去了！", blocked:"被扑出了…", late:"超时！没能射门", rivalLate:"对手超时！没能射门", clock:"第 {i}/{n} 回合 · 剩余 {s} 秒", over:"比赛结束"},
    ja:{name:"一発PK戦", alias:"PK戦 ペナルティ", desc:"5秒以内に左・中央・右を選ぶ。キックとキーパーを交代しながら3ラウンド", unit:"ゴール",
      shoot:"あなたがキッカー！どこに蹴る？", keep:"あなたがキーパー！どこを守る？", left:"左", center:"中央", right:"右", keys:"ボタン、ゴール、矢印キー ← ↓ → で選べます",
      goal:"ゴール！", conceded:"失点…", saved:"止めた！", blocked:"止められた…", late:"時間切れ！蹴れませんでした", rivalLate:"相手が時間切れ！蹴れませんでした", clock:"ラウンド {i}/{n} · 残り{s}秒", over:"試合終了"},
    en:{name:"One-Shot Penalty", alias:"Penalty Shootout pk", desc:"Pick left, center or right within 5 seconds. Take turns shooting and saving for 3 rounds", unit:" scored",
      shoot:"Your kick! Where to?", keep:"You're in goal! Which way?", left:"Left", center:"Center", right:"Right", keys:"Use the buttons, the goal, or the ← ↓ → keys",
      goal:"Goal!", conceded:"They scored…", saved:"Saved it!", blocked:"The keeper got it…", late:"Too slow! No shot", rivalLate:"Opponent ran out of time!", clock:"Round {i}/{n} · {s}s left", over:"Full time"}
  },
  icon: '<path d="M18 70V10H132V70" fill="none" stroke="#eef1ff" stroke-width="5"/><rect x="66" y="34" width="18" height="30" rx="7" fill="#7590ff"/><circle cx="75" cy="26" r="8" fill="#ffd9b8"/><circle cx="112" cy="26" r="9" fill="#fff"/>',
  css: `
.pk{display:flex;flex-direction:column;align-items:center;gap:8px;width:min(560px,100%)}
.pk-board{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:4px 14px;align-items:center;width:min(380px,100%);font-weight:700;font-size:14px}
.pk-name{text-align:left;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.pk-name.me{color:#9db1ff} .pk-name.rv{color:#ff93a2}
.pk-pips{display:flex;gap:6px}
.pk-pip{width:22px;height:22px;border-radius:50%;border:2px solid var(--arena-muted);display:flex;align-items:center;justify-content:center;font-size:12px;line-height:1;color:#fff}
.pk-pip.now{border-color:#ffca52;box-shadow:0 0 0 3px rgba(255,202,82,.35)}
.pk-pip.in{background:var(--go);border-color:var(--go)}
.pk-pip.no{background:var(--stop);border-color:var(--stop)}
.pk-total{font-family:var(--f-display);font-size:24px;line-height:1.1;min-width:20px;font-variant-numeric:tabular-nums}
.pk-msg{font-size:20px;font-weight:700;min-height:1.6em}
.pk-msg.good{color:#6fe0a8} .pk-msg.bad{color:#ff93a2}
.pk-scene{width:min(440px,100%)}
.pk-scene svg{display:block;width:100%;height:auto;overflow:visible}
.pk-keeper,.pk-ball{transition:transform .32s cubic-bezier(.2,.8,.3,1)}
.pk-zone{fill:#fff;fill-opacity:0}
.pk.picking .pk-zone{cursor:pointer}
.pk.picking .pk-zone:hover{fill-opacity:.09}
.pk-time{width:100%;height:6px;display:flex;justify-content:center}
.pk-picks{display:flex;gap:10px}
.arena .pk-picks .btn{min-width:104px}
.arena .pk-picks .btn.sel{background:#ffca52;opacity:1}
.pk .hint{font-size:13px}
@media (prefers-reduced-motion:reduce){.pk-keeper,.pk-ball{transition:none}}`,
  play(g){
    const me = g.duel.seat, kicks = [[], []];   /* 자리별 킥 결과: true = 골 */
    const names = []; names[me] = g.t("me"); names[1-me] = g.duel.rival;
    let turn = 0, open = false, picking = false, done = false, deadline = 0, ui = null;
    const total = seat => kicks[seat].filter(Boolean).length;
    const finish = () => g.finish(total(me), total(1-me));

    function left(){
      if (done) return;
      done = true; picking = false; g.status("");
      g.show(g.el("div",{class:"mid"}, g.t("rivalLeft")), g.el("div",{class:"huge"}, `${total(me)} : ${total(1-me)}`));
      g.later(finish, 1800);
    }
    function build(){
      const scene = g.el("div",{class:"pk-scene"}); scene.innerHTML = SCENE;
      const msg = g.el("div",{class:"pk-msg","aria-live":"polite"}), time = g.el("div",{class:"pk-time"});
      const rows = [me, 1-me].map(seat => {
        const pips = Array.from({length:ROUNDS}, () => g.el("span",{class:"pk-pip"})), sum = g.el("span",{class:"pk-total"}, "0");
        return {seat, pips, sum, nodes:[g.el("span",{class:"pk-name " + (seat === me ? "me" : "rv")}, names[seat]), g.el("span",{class:"pk-pips"}, pips), sum]};
      });
      const picks = ["left","center","right"].map((k,i) => g.button(g.t(k), () => choose(i), "big"));
      const root = g.el("div",{class:"pk"}, g.el("div",{class:"pk-board"}, rows.map(r => r.nodes)), msg, scene, time,
        g.el("div",{class:"pk-picks"}, picks), g.el("div",{class:"hint"}, g.t("keys")));
      ui = {root, msg, time, rows, picks, keeper:scene.querySelector(".pk-keeper"), ball:scene.querySelector(".pk-ball")};
      scene.querySelectorAll(".pk-zone").forEach(z => g.press(z, () => choose(Number(z.dataset.z))));
      g.on(window, "keydown", e => {
        const c = {ArrowLeft:0, ArrowDown:1, ArrowUp:1, ArrowRight:2, KeyA:0, KeyS:1, KeyD:2}[e.code];
        if (c == null || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault(); if (!e.repeat) choose(c);
      });
      g.show(root);
      g.every(clock, 100);
    }
    function board(){
      ui.rows.forEach(r => {
        r.pips.forEach((p,i) => {
          const v = kicks[r.seat][i], now = !done && turn < TURNS && kicker(g.seed, turn) === r.seat && Math.floor(turn/2) === i && v == null;
          p.className = "pk-pip" + (v === true ? " in" : v === false ? " no" : "") + (now ? " now" : "");
          p.textContent = v === true ? "●" : v === false ? "✕" : "";
        });
        r.sum.textContent = total(r.seat);
      });
    }
    const say = (text, mood="") => { ui.msg.textContent = text; ui.msg.className = "pk-msg " + mood };
    function clock(){
      if (!open || done) return;                        /* 결과를 보여 주는 동안에는 멈춘다 */
      const s = Math.max(0, Math.ceil((deadline - performance.now())/1000));
      g.status(g.t("clock", {i:Math.floor(turn/2)+1, n:ROUNDS, s}));
    }
    function nextTurn(){
      if (turn >= TURNS) return end();
      const shooting = kicker(g.seed, turn) === me;
      ui.keeper.style.transform = KEEPER_IDLE; ui.ball.style.transform = BALL_SPOT;
      ui.keeper.style.color = shooting ? "#ff6d80" : "#7590ff";     /* 골키퍼 색: 상대는 빨강, 나는 파랑 */
      say(g.t(shooting ? "shoot" : "keep"));
      ui.picks.forEach(b => { b.disabled = false; b.classList.remove("sel") });
      ui.time.replaceChildren(g.el("div",{class:"timebar"}, g.el("i",{style:`animation-duration:${LIMIT}ms`})));
      ui.root.classList.add("picking");
      open = picking = true; deadline = performance.now() + LIMIT; board(); clock();
      const mine = turn;
      g.later(() => { if (turn === mine) choose(-1) }, LIMIT);
    }
    function choose(c){
      if (!picking || done || !g.alive) return;
      picking = false; ui.root.classList.remove("picking");
      ui.picks.forEach((b,i) => { b.disabled = true; b.classList.toggle("sel", i === c) });
      say(g.t("waitRival")); clock();
      const mine = turn;
      g.duel.exchange(mine, c, theirs => { if (theirs == null) return left(); reveal(c, theirs) });
    }
    function reveal(mine, theirs){
      const shooter = kicker(g.seed, turn), shooting = shooter === me;
      const shot = shooting ? mine : theirs, dive = shooting ? theirs : mine;
      const keep = dive < 0 || dive > 2 ? 1 : dive;                 /* 못 고른 골키퍼는 가운데에 서 있다 */
      const kicked = shot >= 0 && shot <= 2, goal = kicked && shot !== keep;
      kicks[shooter].push(goal);
      open = false; ui.time.replaceChildren();
      ui.keeper.style.transform = dive < 0 ? KEEPER_IDLE : KEEPER_AT[keep];
      if (kicked){
        ui.ball.style.transform = BALL_AT[shot];
        if (!goal) g.later(() => { ui.ball.style.transform = BALL_SAVED[shot] }, 340);
      }
      if (!kicked) say(g.t(shooting ? "late" : "rivalLate"), shooting ? "bad" : "good");
      else if (goal) say(g.t(shooting ? "goal" : "conceded"), shooting ? "good" : "bad");
      else say(g.t(shooting ? "blocked" : "saved"), shooting ? "bad" : "good");
      turn++; board(); g.progress(turn / TURNS);
      g.later(nextTurn, 1800);
    }
    function end(){
      done = true; g.status("");
      g.show(g.el("div",{class:"mid"}, g.t("over")), g.el("div",{class:"huge"}, `${total(me)} : ${total(1-me)}`), g.el("div",{class:"hint"}, `${names[me]} vs ${names[1-me]}`));
      g.later(finish, 1400);
    }
    g.intro(() => {
      g.show(g.el("div",{class:"mid"}, g.t("waitRival")));
      g.duel.ready(ok => { if (!ok) return left(); build(); nextTurn() });
    });
  }
});
})();
