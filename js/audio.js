/* 地牢之魂：回响 —— WebAudio 合成音效引擎（原创合成，无外部音频） */
(function () {
  'use strict';

  let ctx = null;
  let master = null;
  let enabled = true;
  let noiseBuf = null;
  const lastAt = {};

  // 同名音效的最小触发间隔（毫秒），避免密集战斗时爆音
  const THROTTLE = {
    hit: 45, crit: 60, kill: 55, orb: 55, hurt: 120, break: 60, enemyShoot: 70, spawn: 90,
    step: 300, click: 40, card: 40, heal: 150, slash: 45, bow: 50, magic: 60, explode: 80,
    deflect: 60, coin: 50, buy: 80, equip: 60, bossRoar: 400, bossSlam: 160, bossDie: 300, key: 80, locked: 200, trap: 90
  };

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended' && enabled) { try { ctx.resume(); } catch (e) { /* ignore */ } }
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { return null; }
    master = ctx.createGain();
    master.gain.value = enabled ? 0.5 : 0;
    master.connect(ctx.destination);
    // 预生成 1 秒白噪声
    const len = Math.floor(ctx.sampleRate * 1.0);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    if (ctx.state === 'suspended' && enabled) { try { ctx.resume(); } catch (e) { /* ignore */ } }
    return ctx;
  }

  function setEnabled(v) {
    enabled = !!v;
    if (master && ctx) {
      try { master.gain.setTargetAtTime(enabled ? 0.5 : 0, ctx.currentTime, 0.02); } catch (e) { master.gain.value = enabled ? 0.5 : 0; }
      if (enabled && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* ignore */ } }
    }
  }

  function isEnabled() { return enabled; }

  function tone(o) {
    if (!ctx || !enabled) return;
    const t0 = ctx.currentTime + (o.delay || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(20, o.f0), t0);
    if (o.f1 != null) {
      if (o.exp) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + o.dur);
      else osc.frequency.linearRampToValueAtTime(Math.max(20, o.f1), t0 + o.dur);
    }
    const v = (o.vol == null ? 0.2 : o.vol);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t0 + (o.attack || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g);
    if (o.pan != null && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = o.pan;
      g.connect(p); p.connect(master);
    } else g.connect(master);
    osc.start(t0);
    osc.stop(t0 + o.dur + 0.03);
  }

  function noise(o) {
    if (!ctx || !enabled || !noiseBuf) return;
    const t0 = ctx.currentTime + (o.delay || 0);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = o.filter || 'bandpass';
    flt.frequency.setValueAtTime(Math.max(40, o.f0 || 1200), t0);
    if (o.f1 != null) flt.frequency.exponentialRampToValueAtTime(Math.max(40, o.f1), t0 + o.dur);
    flt.Q.value = o.q == null ? 1 : o.q;
    const g = ctx.createGain();
    const v = (o.vol == null ? 0.2 : o.vol);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t0 + (o.attack || 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    src.connect(flt); flt.connect(g); g.connect(master);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + o.dur + 0.03);
  }

  function chord(notes, o) {
    notes.forEach(function (f, i) {
      tone({ f0: f, type: o.type || 'triangle', dur: o.dur || 0.25, vol: (o.vol || 0.12) * (i === 0 ? 1 : 0.8), delay: (o.delay || 0) + (o.stagger || 0) * i, attack: o.attack });
    });
  }

  const SOUNDS = {
    click: function () { tone({ f0: 620, f1: 480, type: 'triangle', dur: 0.06, vol: 0.14 }); },
    select: function () { tone({ f0: 520, f1: 780, type: 'triangle', dur: 0.09, vol: 0.15 }); tone({ f0: 780, f1: 1040, type: 'sine', dur: 0.12, vol: 0.1, delay: 0.06 }); },
    card: function () { tone({ f0: 440, f1: 660, type: 'triangle', dur: 0.1, vol: 0.16 }); tone({ f0: 880, type: 'sine', dur: 0.16, vol: 0.08, delay: 0.05 }); },
    slash: function () { noise({ dur: 0.12, vol: 0.2, f0: 1900, f1: 500, q: 1.4 }); },
    swing: function () { noise({ dur: 0.16, vol: 0.24, f0: 900, f1: 260, q: 1.1 }); },
    bow: function () { tone({ f0: 420, f1: 180, type: 'triangle', dur: 0.09, vol: 0.16 }); noise({ dur: 0.05, vol: 0.1, f0: 3000, f1: 1400, q: 0.8 }); },
    dagger: function () { noise({ dur: 0.06, vol: 0.14, f0: 3600, f1: 1800, q: 2 }); tone({ f0: 980, f1: 620, type: 'sine', dur: 0.05, vol: 0.07 }); },
    magic: function () { tone({ f0: 360, f1: 760, type: 'sine', dur: 0.16, vol: 0.16 }); tone({ f0: 720, f1: 1200, type: 'triangle', dur: 0.12, vol: 0.07, delay: 0.02 }); },
    holy: function () { chord([523, 659, 784, 1047], { type: 'sine', vol: 0.11, dur: 0.5, stagger: 0.04 }); },
    hit: function () { noise({ dur: 0.045, vol: 0.16, f0: 1500, f1: 700, q: 1.2 }); tone({ f0: 220, f1: 150, type: 'square', dur: 0.05, vol: 0.05 }); },
    crit: function () { tone({ f0: 1200, f1: 900, type: 'square', dur: 0.07, vol: 0.09 }); noise({ dur: 0.07, vol: 0.16, f0: 4200, f1: 1800, q: 1.5 }); },
    kill: function () { tone({ f0: 360, f1: 130, type: 'sawtooth', dur: 0.14, vol: 0.12 }); noise({ dur: 0.1, vol: 0.14, f0: 900, f1: 240, q: 0.8 }); },
    orb: function () { tone({ f0: 880 + Math.random() * 160, f1: 1320, type: 'sine', dur: 0.07, vol: 0.06 }); },
    heal: function () { chord([523, 659, 784], { type: 'sine', vol: 0.12, dur: 0.22, stagger: 0.05 }); },
    hurt: function () { tone({ f0: 190, f1: 70, type: 'sawtooth', dur: 0.22, vol: 0.22 }); noise({ dur: 0.14, vol: 0.18, f0: 500, f1: 180, q: 0.8 }); },
    dash: function () { noise({ dur: 0.18, vol: 0.2, f0: 500, f1: 2200, q: 1.2 }); },
    skill: function () { tone({ f0: 300, f1: 900, type: 'triangle', dur: 0.24, vol: 0.18 }); noise({ dur: 0.22, vol: 0.18, f0: 600, f1: 2800, q: 1.1 }); },
    whirl: function () { noise({ dur: 0.14, vol: 0.22, f0: 1400, f1: 400, q: 1.3 }); noise({ dur: 0.14, vol: 0.2, f0: 400, f1: 1500, q: 1.3, delay: 0.11 }); },
    nova: function () { noise({ dur: 0.45, vol: 0.28, f0: 900, f1: 120, q: 0.7 }); tone({ f0: 160, f1: 50, type: 'sawtooth', dur: 0.4, vol: 0.2 }); },
    warcry: function () { chord([110, 165, 220], { type: 'sawtooth', vol: 0.16, dur: 0.5, stagger: 0.01 }); noise({ dur: 0.35, vol: 0.2, f0: 300, f1: 120, q: 0.6 }); },
    rune: function () { chord([392, 523, 659], { type: 'sine', vol: 0.1, dur: 0.35, stagger: 0.06 }); },
    runeDone: function () { chord([523, 659, 784, 1047, 1319], { type: 'triangle', vol: 0.12, dur: 0.4, stagger: 0.055 }); noise({ dur: 0.4, vol: 0.1, f0: 800, f1: 3200, q: 1 }); },
    portalOpen: function () { chord([262, 392, 523, 659, 784], { type: 'sine', vol: 0.13, dur: 0.9, stagger: 0.07, attack: 0.05 }); noise({ dur: 0.8, vol: 0.12, f0: 300, f1: 1800, q: 1.2 }); },
    portal: function () { noise({ dur: 0.55, vol: 0.24, f0: 300, f1: 2400, q: 0.9 }); tone({ f0: 220, f1: 880, type: 'sine', dur: 0.5, vol: 0.16 }); },
    floor: function () { chord([196, 294, 392, 587], { type: 'triangle', vol: 0.14, dur: 0.6, stagger: 0.09, attack: 0.03 }); },
    levelup: function () { chord([523, 659, 784, 1047], { type: 'triangle', vol: 0.14, dur: 0.3, stagger: 0.08 }); tone({ f0: 1568, type: 'sine', dur: 0.35, vol: 0.08, delay: 0.32 }); },
    chest: function () { noise({ dur: 0.12, vol: 0.15, f0: 380, f1: 180, q: 2 }); chord([659, 880, 1175], { type: 'sine', vol: 0.12, dur: 0.28, delay: 0.1, stagger: 0.06 }); },
    deflect: function () { tone({ f0: 1320, f1: 1840, type: 'triangle', dur: 0.07, vol: 0.12 }); noise({ dur: 0.07, vol: 0.14, f0: 3600, f1: 1500, q: 2.2 }); },
    coin: function () { tone({ f0: 980, f1: 1320, type: 'triangle', dur: 0.06, vol: 0.09 }); tone({ f0: 1480, type: 'sine', dur: 0.09, vol: 0.05, delay: 0.04 }); },
    buy: function () { chord([659, 880, 1109], { type: 'triangle', vol: 0.11, dur: 0.16, stagger: 0.045 }); noise({ dur: 0.08, vol: 0.08, f0: 2600, f1: 1400, q: 1.6 }); },
    key: function () { tone({ f0: 784, f1: 1175, type: 'triangle', dur: 0.12, vol: 0.12 }); tone({ f0: 1319, type: 'sine', dur: 0.16, vol: 0.08, delay: 0.07 }); noise({ dur: 0.05, vol: 0.08, f0: 3200, f1: 2000, q: 2 }); },
    locked: function () { tone({ f0: 220, f1: 150, type: 'square', dur: 0.12, vol: 0.08 }); noise({ dur: 0.08, vol: 0.1, f0: 700, f1: 300, q: 2 }); },
    equip: function () { noise({ dur: 0.09, vol: 0.14, f0: 1700, f1: 500, q: 1.3 }); tone({ f0: 330, f1: 494, type: 'triangle', dur: 0.1, vol: 0.1 }); },
    break: function () { noise({ dur: 0.1, vol: 0.18, f0: 700, f1: 220, q: 0.9 }); },
    trap: function () { noise({ dur: 0.16, vol: 0.16, f0: 620, f1: 180, q: 1.1 }); tone({ f0: 190, f1: 88, type: 'sawtooth', dur: 0.13, vol: 0.1 }); },
    enemyShoot: function () { tone({ f0: 300, f1: 170, type: 'square', dur: 0.09, vol: 0.07 }); },
    spawn: function () { noise({ dur: 0.22, vol: 0.12, f0: 200, f1: 900, q: 1.5 }); },
    explode: function () { noise({ dur: 0.38, vol: 0.3, f0: 700, f1: 90, q: 0.6 }); tone({ f0: 130, f1: 42, type: 'sine', dur: 0.36, vol: 0.24 }); },
    gameover: function () { chord([392, 330, 262, 196], { type: 'triangle', vol: 0.16, dur: 0.7, stagger: 0.22 }); tone({ f0: 98, f1: 49, type: 'sawtooth', dur: 1.3, vol: 0.14 }); },
    bossRoar: function () { chord([82, 123, 164], { type: 'sawtooth', vol: 0.18, dur: 0.65, stagger: 0.02 }); noise({ dur: 0.5, vol: 0.2, f0: 260, f1: 90, q: 0.6 }); },
    bossSlam: function () { tone({ f0: 110, f1: 38, type: 'sine', dur: 0.34, vol: 0.28 }); noise({ dur: 0.3, vol: 0.26, f0: 520, f1: 110, q: 0.7 }); },
    bossDie: function () { chord([392, 523, 784, 1047, 1319], { type: 'triangle', vol: 0.16, dur: 0.7, stagger: 0.08 }); noise({ dur: 0.7, vol: 0.26, f0: 900, f1: 120, q: 0.6 }); },
    unlock: function () { chord([523, 659, 784, 1047], { type: 'triangle', vol: 0.14, dur: 0.35, stagger: 0.07 }); noise({ dur: 0.35, vol: 0.1, f0: 1200, f1: 3600, q: 1 }); }
  };

  function play(name) {
    if (!enabled) return;
    if (!ensure()) return;
    const fn = SOUNDS[name];
    if (!fn) return;
    const now = (window.performance && performance.now) ? performance.now() : Date.now();
    const gap = THROTTLE[name] || 0;
    if (gap && lastAt[name] && now - lastAt[name] < gap) return;
    lastAt[name] = now;
    try { fn(); } catch (e) { /* ignore audio errors */ }
  }

  window.GameAudio = { ensure: ensure, play: play, setEnabled: setEnabled, isEnabled: isEnabled };
})();
