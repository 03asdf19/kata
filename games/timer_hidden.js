/* 타이머 맞추기 (가림) (가림/보임 두 가지 중 하나, 규칙은 같음)
   시작 전에 10~20초 중 목표가 정해지고(같은 판이면 상대와 같은 숫자), 3초 카운트다운 뒤 타이머가 돈다.
   타이머는 시작하면 화면에서 사라진다. 감으로 목표 시간에 맞춰 멈추는 버전.
   클릭 또는 스페이스로 멈추면 점수는 목표와의 오차(초, 낮을수록 좋음). 목표의 2배가 지나도록 안 멈추면 오차 = 목표. */
Arena.addGame({
  id: "timer_hidden",
  cat: "physical",
  mini: "M24 13a14 14 0 1 0 0 28a14 14 0 1 0 0-28z M24 27v-8 M19 5h10 M24 5v8",
  better: "low",
  decimals: 2,
  ai: { easy:[1.3,0.5], normal:[0.7,0.3], hard:[0.3,0.15] },
  text: {
    ko:{name:"눈감고 타이머", alias:"타이머 맞추기 가림 스톱워치 타이머", desc:"목표 시간(10~20초)에 맞춰 멈춰요. 3초 카운트다운 뒤 타이머가 가려져요", unit:"초", goal:"목표", goalN:"{n}초", ready:"곧 시작해요", stopHint:"클릭 또는 스페이스바로 멈추기", errEarly:"{e}초 빨랐어요", errLate:"{e}초 늦었어요", exact:"딱 맞았어요!", over:"시간 초과! 멈추지 못했어요", dStop:"멈춘 시간"},
    zh:{name:"闭眼计时器", alias:"计时器对准 隐藏 计时器", desc:"在目标时间（10~20秒）准时按停。3秒倒计时后计时器会被隐藏", unit:"秒", goal:"目标", goalN:"{n}秒", ready:"马上开始", stopHint:"点击或按空格键停止", errEarly:"快了{e}秒", errLate:"慢了{e}秒", exact:"分毫不差！", over:"超时！没能停下", dStop:"停止时间"},
    ja:{name:"目を閉じてタイマー", alias:"タイマーぴったり 非表示 タイマー", desc:"目標時間（10〜20秒）ちょうどで止める。3秒のカウントダウン後、タイマーは見えなくなります", unit:"秒", goal:"目標", goalN:"{n}秒", ready:"まもなく開始", stopHint:"クリックかスペースキーで止める", errEarly:"{e}秒早かった", errLate:"{e}秒遅かった", exact:"ぴったり！", over:"時間切れ！止められませんでした", dStop:"止めた時間"},
    en:{name:"Eyes-Closed Timer", alias:"Timer Match Hidden timer", desc:"Stop right on the target time (10–20 s). After a 3-second countdown, the timer disappears", unit:"s", goal:"Target", goalN:"{n}s", ready:"Get ready", stopHint:"Click or press Space to stop", errEarly:"{e}s early", errLate:"{e}s late", exact:"Spot on!", over:"Out of time! You didn't stop", dStop:"Stopped at"}
  },
  icon: '<circle cx="75" cy="44" r="24" fill="none" stroke="#eef1ff" stroke-width="5"/><rect x="68" y="9" width="14" height="8" rx="2" fill="#eef1ff"/><text x="75" y="54" text-anchor="middle" font-size="30" font-weight="700" fill="#ffca52" font-family="sans-serif">?</text>',
  css: `
.th-pad{position:absolute;inset:0;width:100%;border:0;border-radius:0;background:var(--arena);color:var(--arena-ink);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;cursor:pointer}
.th-pad.count{background:var(--arena2)}
.th-goal{display:flex;flex-direction:column;align-items:center;line-height:1.2}
.th-goal span{color:var(--arena-muted);font-size:14px;font-weight:700}
.th-goal b{font-family:var(--f-display);font-size:48px;color:#ffca52}
.th-clock{min-height:1.05em}
.th-pad.dim .th-clock{color:var(--arena-muted)}
.th-note{font-size:20px;font-weight:700;min-height:1.6em}
.th-note.good{color:#6fe0a8} .th-note.bad{color:#ff93a2}
.th-pad .hint{font-size:13px}`,
  play(g){
    const HIDDEN = true;
    const target = 10 + Math.floor(g.random() * 11);      /* 10~20초, 같은 판이면 모두 같은 숫자 */
    let phase = "idle", t0 = 0, lastReport = 0;
    const pad = g.el("button", {type:"button", class:"th-pad"});
    const clock = g.el("div", {class:"huge th-clock"}), note = g.el("div", {class:"th-note", "aria-live":"polite"}), hint = g.el("div", {class:"hint"});
    const goal = g.el("div", {class:"th-goal"}, g.el("span", {}, g.t("goal")), g.el("b", {}, g.t("goalN", {n:target})));
    pad.append(goal, clock, note, hint);
    const paint = (cls, big, text, hintText = "") => { pad.className = "th-pad " + cls; clock.textContent = big; note.textContent = text; note.className = "th-note"; hint.textContent = hintText };
    const now = ev => { const n = performance.now(), s = ev && ev.timeStamp; return s && Math.abs(s - n) < 1000 ? Math.min(s, n) : n };

    function count(n){
      if (n === 0) return begin();
      phase = "count"; paint("count", String(n), g.t("ready"));
      g.later(() => count(n - 1), 1000);
    }
    function begin(){
      phase = "run"; t0 = performance.now();
      paint(HIDDEN ? "dim" : "", HIDDEN ? "?" : "0.00", "", g.t("stopHint"));
      g.later(() => stop(null), target * 2000 + 60);         /* 목표의 2배가 지나면 자동으로 끝 */
      g.frame(tick);
    }
    function tick(){
      if (phase !== "run") return;
      const e = (performance.now() - t0) / 1000;
      /* 가림 버전: 타이머도 진행 막대도 보여 주지 않는다 */
      g.frame(tick);
    }
    function stop(ev){
      if (phase !== "run") return;
      phase = "done";
      const out = ev === null, e = out ? target * 2 : Math.max(0, (now(ev) - t0) / 1000), err = Math.abs(e - target), shown = err.toFixed(2);
      paint("", e.toFixed(2) + g.t("unit"), "", "");
      note.className = "th-note " + (err < 0.005 ? "good" : "bad");
      note.textContent = out ? g.t("over") : shown === "0.00" ? g.t("exact") : g.t(e < target ? "errEarly" : "errLate", {e:shown});
      g.progress(1);
      if (out) g.miss(pad, {big:true}); else if (err <= 0.05) g.hit(pad, {big:true}); else if (err <= 0.25) g.hit(pad); else g.miss(pad);
      g.detail([{label:g.t("goal"), value:g.t("goalN", {n:target})}, {label:g.t("dStop"), value:out ? "—" : e.toFixed(2) + g.t("unit")}]);
      g.later(() => g.finish(err), 1700);
    }
    g.press(pad, e => { if (phase === "run") stop(e) });
    g.on(window, "keydown", e => { if ((e.code === "Space" || e.key === "Enter") && !e.repeat){ e.preventDefault(); if (phase === "run") stop(e) } });
    g.intro(() => { g.show(pad); pad.focus({preventScroll:true}); count(3) });
  }
});
