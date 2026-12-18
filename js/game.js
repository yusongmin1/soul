/* 地牢之魂：回响 —— 核心逻辑与渲染（原创实现） */
(function () {
  'use strict';

  const D = window.GAME_DATA;
  const HEROES = D.HEROES, EQUIP_SLOTS = D.EQUIP_SLOTS, RARITY_LABEL = D.RARITY_LABEL, EQUIPMENT = D.EQUIPMENT, ENEMY_DEFS = D.ENEMY_DEFS, THEMES = D.THEMES;
  const BOSS_CYCLE = D.BOSS_CYCLE || ['knight', 'golem', 'lich'];
  const BOSS_INTERVAL = 3;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => b === undefined ? Math.random() * (a === undefined ? 1 : a) : a + Math.random() * (b - a);
  const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
  const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + (s || 0) * 144665) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const mmss = s => { s = Math.max(0, Math.floor(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;');

  const TILE = 32;
  const SLOT_ORDER = ['weapon', 'armor', 'trinket'];
  const BAG_MAX = 8;
  const RARITY_COLORS = { common: '#93a9cc', rare: '#5fc8ff', epic: '#f2c46b' };
  const RARITY_GLOW = { common: 'rgba(147,169,204,.42)', rare: 'rgba(95,200,255,.55)', epic: 'rgba(242,196,107,.65)' };
  // 掉率与商店概率在基础值上下调 30%
  const CHANCE_SCALE = 0.7;
  const GOLD_CHEST_CHANCE = 0.3 * CHANCE_SCALE;       // 21%：较低概率出现金宝箱
  const KEY_CHEST_CHANCE = 0.16 * CHANCE_SCALE;       // 11.2%：普通木箱掉钥匙
  const SILVER_KEY_CHEST_CHANCE = 0.18 * CHANCE_SCALE; // 12.6%：银宝箱额外掉钥匙
  const EQUIP_BY_ID = {};
  EQUIPMENT.forEach(e => { EQUIP_BY_ID[e.id] = e; });
  const HERO_BY_ID = {};
  HEROES.forEach(h => { HERO_BY_ID[h.id] = h; });
  const HERO_ICON = { blade: 'i-sword', ranger: 'i-bow', pyromancer: 'i-flame', berserker: 'i-axe', assassin: 'i-dagger', cleric: 'i-halo' };

  // ============================================================
  // 1. 存档与全局状态
  // ============================================================
  const SAVE_KEY = 'dungeon-souls-echo-v1';
  const BACKUP_KEY = 'dungeon-souls-echo-v1-backup';
  function defaultMeta() {
    return { crystals: 0, heroes: ['blade', 'ranger'], hero: 'blade', soundOn: true, bestFloor: 0, bestKills: 0, totalKills: 0, runs: 0 };
  }
  function normalizeMeta(o) {
    const d = defaultMeta();
    if (!o || typeof o !== 'object') return d;
    const heroes = Array.isArray(o.heroes) ? o.heroes.filter(id => HERO_BY_ID[id]) : [];
    if (heroes.indexOf('blade') < 0) heroes.unshift('blade');
    if (heroes.indexOf('ranger') < 0) heroes.push('ranger');
    return {
      crystals: Math.max(0, o.crystals | 0),
      heroes: heroes,
      hero: heroes.indexOf(o.hero) >= 0 ? o.hero : 'blade',
      soundOn: o.soundOn !== false,
      bestFloor: Math.max(0, o.bestFloor | 0),
      bestKills: Math.max(0, o.bestKills | 0),
      totalKills: Math.max(0, o.totalKills | 0),
      runs: Math.max(0, o.runs | 0)
    };
  }
  function loadMeta() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return defaultMeta();
      return normalizeMeta(JSON.parse(raw));
    } catch (e) { return defaultMeta(); }
  }
  function saveMeta() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(meta)); } catch (e) { /* 忽略隐私模式下的存储错误 */ }
  }
  function applyMeta(next) {
    const n = normalizeMeta(next);
    Object.keys(meta).forEach(k => { delete meta[k]; });
    Object.assign(meta, n);
  }
  function snapshotMeta() { return JSON.parse(JSON.stringify(meta)); }
  function getBackupInfo() {
    try {
      const raw = localStorage.getItem(BACKUP_KEY);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (!o || !o.meta) return null;
      return { savedAt: Math.max(0, o.savedAt | 0), meta: normalizeMeta(o.meta) };
    } catch (e) { return null; }
  }
  function createBackup(silent) {
    try {
      localStorage.setItem(BACKUP_KEY, JSON.stringify({ savedAt: Date.now(), meta: snapshotMeta() }));
      if (!silent) {
        toast('存档已备份', '已记录当前进度（魂晶 ' + meta.crystals + ' · 最深 ' + meta.bestFloor + ' 层）', 'i-save');
        sfx('click');
      }
      updateBackupUI();
      return true;
    } catch (e) {
      if (!silent) { toast('备份失败', '浏览器无法写入本地存储', 'i-lock'); sfx('click'); }
      return false;
    }
  }
  function formatStamp(ts) {
    const dt = new Date(ts || Date.now());
    const p = n => String(n).padStart(2, '0');
    return dt.getFullYear() + '-' + p(dt.getMonth() + 1) + '-' + p(dt.getDate()) + ' ' + p(dt.getHours()) + ':' + p(dt.getMinutes());
  }
  function restoreBackup() {
    const b = getBackupInfo();
    if (!b) { toast('没有可用备份', '请先在存档备份中备份当前进度', 'i-lock'); sfx('click'); return false; }
    applyMeta(b.meta);
    saveMeta();
    refreshMenu();
    initMenuScene();
    updateSoundUI();
    updateBackupUI();
    sfx('unlock');
    toast('备份已恢复', '已回到 ' + formatStamp(b.savedAt) + ' 备份的进度', 'i-restart');
    return true;
  }
  function closeMenuSubModals() {
    if (els.newGameModal) els.newGameModal.classList.add('is-hidden');
    if (els.backupPanel) els.backupPanel.classList.add('is-hidden');
  }
  function openNewGameModal() {
    closeMenuSubModals();
    updateBackupUI();
    if (els.newGameModal) els.newGameModal.classList.remove('is-hidden');
    sfx('click');
  }
  function closeNewGameModal() {
    if (els.newGameModal) els.newGameModal.classList.add('is-hidden');
    sfx('click');
  }
  function openBackupPanel() {
    closeMenuSubModals();
    updateBackupUI();
    if (els.backupPanel) els.backupPanel.classList.remove('is-hidden');
    sfx('click');
  }
  function closeBackupPanel() {
    if (els.backupPanel) els.backupPanel.classList.add('is-hidden');
    sfx('click');
  }
  function updateBackupUI() {
    const b = getBackupInfo();
    const cur = '当前进度：魂晶 <b>' + meta.crystals + '</b> · 最深层 <b>' + (meta.bestFloor || '—') + '</b> · 探索 <b>' + meta.runs + '</b> 次';
    const bk = b
      ? '上次备份：<b>' + formatStamp(b.savedAt) + '</b>（魂晶 <b>' + b.meta.crystals + '</b> · 最深层 <b>' + (b.meta.bestFloor || '—') + '</b> · 探索 <b>' + b.meta.runs + '</b> 次）'
      : '尚未备份过存档。';
    if (els.backupStatus) {
      els.backupStatus.innerHTML = cur + '<br>' + bk;
      els.backupStatus.classList.toggle('is-empty', !b);
    }
    if (els.ngBackupNote) {
      els.ngBackupNote.innerHTML = (b ? '已有备份（' + formatStamp(b.savedAt) + '）。' : '尚未备份过存档。') + '<br>当前进度：魂晶 <b>' + meta.crystals + '</b> · 已解锁英雄 <b>' + meta.heroes.length + '</b> · 最深层 <b>' + (meta.bestFloor || '—') + '</b>';
    }
    if (els.backupRestoreBtn) els.backupRestoreBtn.disabled = !b;
    if (els.backupBtn) els.backupBtn.title = b ? '存档备份（上次备份 ' + formatStamp(b.savedAt) + '）' : '存档备份';
  }
  function startNewGame(withBackup) {
    if (withBackup) createBackup(true);
    const fresh = defaultMeta();
    fresh.soundOn = meta.soundOn;
    applyMeta(fresh);
    saveMeta();
    closeMenuSubModals();
    refreshMenu();
    initMenuScene();
    updateSoundUI();
    updateBackupUI();
    if (window.GameAudio && meta.soundOn === false) window.GameAudio.setEnabled(false);
    startRun();
    toast('新的旅程', withBackup ? '旧存档已备份，进度已重置' : '进度已重置，开始全新的冒险', 'i-restart');
  }
  const meta = loadMeta();

  let state = 'menu';
  let map = null, colMap = null, mapW = 0, mapH = 0, flowDist = null, flowTimer = 0;
  let player = null, stats = {}, run = null;
  let enemies = [], projs = [], eprojs = [], hazards = [], pickups = [], chests = [], torches = [];
  let particles = [], floatTexts = [], slashes = [], shockwaves = [], afterimages = [], runeBeams = [];
  let cam = { x: 0, y: 0 }, camTarget = { x: 0, y: 0 }, shakeAmt = 0, shakeT = 0, flashRed = 0, flashWhite = 0;
  let menuScene = null;
  let bannerTimer = 0, elapsed = 0;
  let nextEnemyId = 1, nextItemUid = 1;
  let joystick = { active: false, id: null, dx: 0, dy: 0 };
  // 新增机关数组
  let traps = [];

  // 输入
  const keys = new Set();
  const mouse = { cx: 0, cy: 0, wx: 0, wy: 0, down: false };
  let isTouch = false;

  // 画布
  const canvas = $('gameCanvas');
  const ctx = canvas.getContext('2d');
  const lightCanvas = document.createElement('canvas');
  const lctx = lightCanvas.getContext('2d');
  let viewW = 960, viewH = 600, canvasScale = 1;

  // ============================================================
  // 2. DOM 引用
  // ============================================================
  const els = {
    hud: $('hud'), menu: $('menu'), menuLeft: $('menuLeft'),
    hpFill: $('hpFill'), hpText: $('hpText'), hpBar: document.querySelector('.hp-bar'), levelBadge: $('levelBadge'), xpFill: $('xpFill'), xpText: $('xpText'),
    heroBadge: $('heroBadge'), heroBadgeIcon: $('heroBadgeIcon'),
    floorLabel: $('floorLabel'), runeText: $('runeText'), runePips: $('runePips'), timeText: $('timeText'), objectiveText: $('objectiveText'),
    goldText: $('goldText'), killsText: $('killsText'), keyText: $('keyText'), hudGear: $('hudGear'), equipBtn: $('equipBtn'), pauseBtn: $('pauseBtn'), soundBtn: $('soundBtn'), soundIcon: $('soundIcon'),
    skillBtn: $('skillBtn'), skillIcon: $('skillIcon'), skillName: $('skillName'), skillCd: $('skillCd'), skillKey: $('skillKey'), skillSlotTag: $('skillSlotTag'), skillSwitchBtn: $('skillSwitchBtn'), interactBtn: $('interactBtn'),
    toasts: $('toasts'), banner: $('banner'), bannerTitle: $('bannerTitle'), bannerSub: $('bannerSub'),
    heroCards: $('heroCards'), heroDetail: $('heroDetail'), startBtn: $('startBtn'), crystalsMenu: $('crystalsMenu'), howBtn: $('howBtn'), howPanel: $('howPanel'),
    bestFloorText: $('bestFloorText'), bestKillsText: $('bestKillsText'), totalKillsText: $('totalKillsText'), runsText: $('runsText'),
    inventory: $('inventory'), invGold: $('invGold'), invStats: $('invStats'), invSlots: $('invSlots'), invBag: $('invBag'), invBagCount: $('invBagCount'), invCloseBtn: $('invCloseBtn'),
    bossBar: $('bossBar'), bossName: $('bossName'), bossFill: $('bossFill'), bossHpText: $('bossHpText'),
    newGameBtn: $('newGameBtn'), backupBtn: $('backupBtn'), newGameModal: $('newGameModal'), ngBackupNote: $('ngBackupNote'),
    ngBackupBtn: $('ngBackupBtn'), ngDirectBtn: $('ngDirectBtn'), ngCancelBtn: $('ngCancelBtn'),
    backupPanel: $('backupPanel'), backupStatus: $('backupStatus'), backupCreateBtn: $('backupCreateBtn'), backupRestoreBtn: $('backupRestoreBtn'), backupCloseBtn: $('backupCloseBtn'),
    pause: $('pause'), pauseFloor: $('pauseFloor'), pauseTime: $('pauseTime'), pauseKills: $('pauseKills'), pauseLevel: $('pauseLevel'), pauseBuild: $('pauseBuild'), resumeBtn: $('resumeBtn'), pauseRestartBtn: $('pauseRestartBtn'), pauseHomeBtn: $('pauseHomeBtn'),
    gameover: $('gameover'), goTitle: $('goTitle'), goSub: $('goSub'), goNew: $('goNew'), goFloor: $('goFloor'), goTime: $('goTime'), goKills: $('goKills'), goLevel: $('goLevel'), goGold: $('goGold'), goCrystals: $('goCrystals'), goBuild: $('goBuild'), retryBtn: $('retryBtn'), homeBtn: $('homeBtn'),
    joystick: $('joystick'), joystickKnob: $('joystickKnob'), touchControls: $('touchControls')
  };

  function setUse(el, id) { if (el) el.setAttribute('href', '#' + id); }
  function setState(s) {
    state = s;
    document.body.dataset.state = s;
  }

  // ============================================================
  // 3. 音频 / UI 辅助
  // ============================================================
  function sfx(name) { if (window.GameAudio) window.GameAudio.play(name); }
  function ensureAudio() { if (window.GameAudio) window.GameAudio.ensure(); }

  function toggleSound() {
    meta.soundOn = !meta.soundOn;
    if (window.GameAudio) { if (meta.soundOn) { window.GameAudio.ensure(); window.GameAudio.setEnabled(true); } else window.GameAudio.setEnabled(false); }
    saveMeta();
    updateSoundUI();
    if (meta.soundOn) sfx('click');
  }
  function updateSoundUI() {
    setUse(els.soundIcon, meta.soundOn ? 'i-volume' : 'i-mute');
    els.soundBtn.setAttribute('aria-pressed', String(meta.soundOn));
    els.soundBtn.setAttribute('aria-label', meta.soundOn ? '关闭声音' : '开启声音');
    els.soundBtn.title = '声音 (M)';
  }

  function toast(title, text, icon) {
    if (!els.toasts) return;
    while (els.toasts.children.length >= 4) els.toasts.removeChild(els.toasts.firstChild);
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = '<svg><use href="#' + (icon || 'i-gem') + '"/></svg><div><b>' + esc(title) + '</b>' + (text ? ' <span>' + esc(text) + '</span>' : '') + '</div>';
    els.toasts.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 320); }, 3000);
  }

  function showBanner(title, sub, kind, dur) {
    els.bannerTitle.textContent = title;
    els.bannerSub.textContent = sub || '';
    els.banner.className = 'banner show' + (kind ? ' ' + kind : '');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { els.banner.className = 'banner' + (kind ? ' ' + kind : ''); }, dur || 2200);
  }
  function hideBanner() { clearTimeout(bannerTimer); els.banner.className = 'banner'; }

  // ============================================================
  // 4. 菜单渲染（英雄选择 / 祭坛 / 记录）
  // ============================================================
  function renderRecords() {
    els.bestFloorText.textContent = meta.bestFloor > 0 ? '第 ' + meta.bestFloor + ' 层' : '—';
    els.bestKillsText.textContent = meta.bestKills > 0 ? String(meta.bestKills) : '—';
    els.totalKillsText.textContent = String(meta.totalKills);
    els.runsText.textContent = String(meta.runs);
    els.crystalsMenu.textContent = String(meta.crystals);
  }

  function renderHeroCards() {
    let html = '';
    HEROES.forEach(h => {
      const unlocked = meta.heroes.indexOf(h.id) >= 0;
      const active = meta.hero === h.id;
      const icon = HERO_ICON[h.id] || 'i-sword';
      const grad = 'linear-gradient(145deg,' + h.colors.cloth + ',' + h.colors.body + ')';
      html += '<button type="button" class="hero-card' + (active ? ' is-active' : '') + (unlocked ? '' : ' is-locked') + '" data-hero="' + h.id + '" aria-pressed="' + active + '">' +
        '<span class="hc-icon" style="background:' + grad + '"><svg><use href="#' + icon + '"/></svg></span>' +
        '<span class="hc-info"><span class="hc-name">' + esc(h.name) + ' · ' + esc(h.title) + '</span><span class="hc-title">' + esc(h.role) + '</span></span>' +
        (unlocked ? '' : '<span class="hc-lock"><svg><use href="#i-lock"/></svg>' + h.cost + '</span>') +
        '</button>';
    });
    els.heroCards.innerHTML = html;
  }

  function renderHeroDetail() {
    const h = HERO_BY_ID[meta.hero] || HEROES[0];
    const unlocked = meta.heroes.indexOf(h.id) >= 0;
    const icon = HERO_ICON[h.id] || 'i-sword';
    const bar = (label, v, max) => '<div class="hd-stat"><span>' + label + '</span><i><b style="width:' + Math.round(clamp(v / max, 0.08, 1) * 100) + '%"></b></i></div>';
    els.heroDetail.innerHTML =
      '<div class="hd-top"><span class="hd-name">' + esc(h.name) + ' · ' + esc(h.title) + '</span><span class="hd-role">' + esc(h.role) + '</span>' +
      (unlocked ? '' : '<span class="hd-role" style="color:#ff9d9d;border-color:rgba(255,93,115,.5);background:rgba(255,93,115,.12)">未解锁 · 点击上方头像消耗 ' + h.cost + ' 魂晶</span>') + '</div>' +
      '<div class="hd-desc">' + esc(h.desc) + '</div>' +
      '<div class="hd-grid"><div class="hd-stats">' +
        bar('生命', h.hp, 160) + bar('伤害', h.damage, 45) + bar('攻速', h.rate, 4.5) + bar('移速', h.speed, 185) +
      '</div><div class="hd-skill"><span class="hd-skill-ico"><svg><use href="#' + icon + '"/></svg></span><div><b>技能 · ' + esc(h.skill.name) + '</b><small>' + esc(h.skill.desc) + ' <em>冷却&nbsp;' + h.skill.cd.toFixed(1) + '&nbsp;秒</em></small></div></div></div>';
  }

  function refreshMenu() {
    renderHeroCards();
    renderHeroDetail();
    renderRecords();
    updateSoundUI();
    updateBackupUI();
  }

  // ============================================================
  // 4.5 装备系统：生成 / 属性说明 / 背包 / 局内商店
  // ============================================================
  function rarityWeights(floor) {
    const f = Math.min(10, Math.max(0, (floor || 1) - 1));
    const common = Math.max(0.36, 0.68 - 0.03 * f);
    const epic = Math.min(0.22, 0.04 + 0.016 * f);
    const rare = Math.max(0.18, 1 - common - epic);
    const total = common + rare + epic;
    return { common: common / total, rare: rare / total, epic: epic / total };
  }
  function rollRarity(floor) {
    const w = rarityWeights(floor), r = Math.random();
    if (r < w.epic) return 'epic';
    if (r < w.epic + w.rare) return 'rare';
    return 'common';
  }
  const round2 = v => Math.round(v * 100) / 100;
  function makeItem(defId, floor) {
    const def = EQUIP_BY_ID[defId];
    if (!def) return null;
    const f = Math.max(0, (floor || 1) - 1);
    const stats = {};
    Object.keys(def.stats).forEach(k => {
      const v = def.stats[k];
      if (k === 'proj' || k === 'pierce') stats[k] = v;
      else if (k === 'hp') stats[k] = Math.round(v * (1 + 0.12 * f));
      else if (k === 'thorns') stats[k] = Math.round(v * (1 + 0.14 * f));
      else if (k === 'regen' || k === 'lifesteal') stats[k] = round2(v * (1 + 0.10 * f));
      else if (k === 'slowFrac') stats[k] = Math.min(0.4, round2(v * (1 + 0.05 * f)));
      else stats[k] = round2(v * (1 + 0.07 * f));
    });
    const price = Math.round(def.price * (1 + 0.16 * f));
    return {
      uid: nextItemUid++, defId: def.id, slot: def.slot, rarity: def.rarity, name: def.name,
      icon: def.icon, desc: def.desc, stats: stats, floor: floor || 1,
      price: price, sell: Math.max(1, Math.floor(price * 0.4))
    };
  }
  function rollItem(floor, opts) {
    opts = opts || {};
    const f = floor || 1;
    let pool = EQUIPMENT.filter(e => (!opts.slot || e.slot === opts.slot) && (!opts.exclude || opts.exclude.indexOf(e.id) < 0));
    if (!pool.length) pool = EQUIPMENT.slice();
    const rarity = opts.rarity || rollRarity(f);
    let byRarity = pool.filter(e => e.rarity === rarity);
    if (!byRarity.length) byRarity = pool;
    return makeItem(pick(byRarity).id, f);
  }
  function rollShopStock(floor) {
    // 商人一次只出售三件装备（武器 / 护甲 / 饰品各一件）
    const stock = [], used = [];
    SLOT_ORDER.forEach(slot => {
      const it = rollItem(floor, { slot: slot, exclude: used });
      if (it) { stock.push(it); used.push(it.defId); }
    });
    while (stock.length < 3) {
      const it = rollItem(floor, { exclude: used });
      if (!it) break;
      stock.push(it); used.push(it.defId);
    }
    return stock.slice(0, 3);
  }

  const STAT_META = {
    dmgPct: ['伤害', 'pct'], ratePct: ['攻速', 'pct'], hp: ['生命上限', 'flat'], speedPct: ['移速', 'pct'],
    crit: ['暴击率', 'pct'], critMult: ['暴击伤害', 'pct'], rangePct: ['近战范围', 'pct'], arcPct: ['挥砍范围', 'pct'],
    knockPct: ['击退', 'pct'], proj: ['远程弹丸', 'plus'], pierce: ['穿透', 'plus'], lifesteal: ['击杀回复', 'flat'],
    regen: ['每秒回复', 'flat'], dmgRed: ['受到伤害', 'reduce'], thorns: ['受击反伤', 'flat'], skillCdPct: ['技能冷却', 'reduce'],
    pickPct: ['拾取范围', 'pct'], goldPct: ['金币获取', 'pct'], invuln: ['受击无敌', 'sec'], giantPct: ['对精英伤害', 'pct'],
    slowFrac: ['减速', 'pct']
  };
  function statLine(k, v) {
    const m = STAT_META[k]; if (!m) return '';
    const abs = Math.abs(v), pct = Math.round(abs * 100), sign = v >= 0 ? '+' : '-';
    if (m[1] === 'pct') return m[0] + ' ' + (v >= 0 ? '+' : '-') + pct + '%';
    if (m[1] === 'plus') return m[0] + ' +' + v;
    if (m[1] === 'flat') return m[0] + ' ' + sign + (Math.round(abs * 10) / 10);
    if (m[1] === 'sec') return m[0] + ' ' + sign + (Math.round(abs * 100) / 100) + ' 秒';
    if (m[1] === 'reduce') return m[0] + ' -' + pct + '%';
    return '';
  }
  function itemStatsText(item) {
    if (!item) return '';
    return Object.keys(item.stats).map(k => statLine(k, item.stats[k])).filter(Boolean).join(' · ');
  }
  function gearList() {
    if (!player || !player.gear) return [];
    return SLOT_ORDER.map(s => player.gear[s]).filter(Boolean);
  }

  function addGold(amount, showText, x, y) {
    if (!player || player.dead || !run) return 0;
    const gained = Math.max(1, Math.round(amount * (stats.goldMult || 1)));
    run.gold += gained; run.goldEarned += gained;
    if (showText) {
      floatText('+' + gained + ' 金币', x, y, '#ffd166', 10);
      sfx('coin');
    }
    return gained;
  }

  function acquireItem(item, opts) {
    opts = opts || {};
    if (!player || !item || !run) return 'none';
    const slot = item.slot;
    if (!player.gear[slot]) {
      player.gear[slot] = item;
      recalcStats();
      if (!opts.silent) {
        sfx('equip');
        toast((opts.from === 'shop' ? '购买并装备' : '获得并装备') + ' · ' + RARITY_LABEL[item.rarity], item.name + '（' + EQUIP_SLOTS[slot] + '）：' + itemStatsText(item), item.icon);
      }
      return 'equipped';
    }
    if (player.bag.length < BAG_MAX) {
      player.bag.push(item);
      if (!opts.silent) {
        sfx('equip');
        toast((opts.from === 'shop' ? '购买 · ' : '获得 · ') + RARITY_LABEL[item.rarity], item.name + ' 已放入背包（按 I 查看）', item.icon);
      }
      return 'bag';
    }
    run.gold += item.sell; run.goldEarned += item.sell;
    if (!opts.silent) {
      sfx('coin');
      toast('背包已满 · 自动出售', item.name + ' 折算为 ' + item.sell + ' 金币', 'i-coin');
    }
    return 'sold';
  }

  function equipFromBag(uid) {
    if (!player) return;
    const idx = player.bag.findIndex(it => it.uid === uid);
    if (idx < 0) return;
    const it = player.bag.splice(idx, 1)[0];
    const old = player.gear[it.slot];
    player.gear[it.slot] = it;
    if (old) player.bag.push(old);
    recalcStats();
    sfx('equip');
    renderInventory();
    updateHud();
  }
  function sellFromBag(uid) {
    if (!player || !run) return;
    const idx = player.bag.findIndex(it => it.uid === uid);
    if (idx < 0) return;
    const it = player.bag.splice(idx, 1)[0];
    run.gold += it.sell; run.goldEarned += it.sell;
    recalcStats();
    sfx('coin');
    renderInventory();
    updateHud();
  }

  // Tab / 背包面板：展示角色当前属性与已装备栏位
  function renderCharStats() {
    if (!els.invStats || !player || !run) return;
    const p = player, s = stats || {}, h = p.hero || {};
    const num = (v, d) => { const n = Number(v) || 0; return d === undefined ? String(Math.round(n)) : (Math.round(n * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); };
    const tiles = [];
    const add = (label, value, cls) => { tiles.push('<div class="inv-stat' + (cls ? ' ' + cls : '') + '"><small>' + label + '</small><b>' + value + '</b></div>'); };
    add('生命', Math.ceil(p.hp) + ' / ' + Math.round(p.maxHp), 'is-hp');
    add('等级', 'Lv.' + (p.level || 1), 'is-gold');
    add('伤害', num(s.damage, 1), 'is-gold');
    add('攻击速度', num(s.rate, 2) + ' / 秒');
    add('移动速度', num(s.speed));
    add('暴击率', Math.round((s.crit || 0) * 100) + '%');
    add('暴击伤害', Math.round((s.critMult || 1.75) * 100) + '%');
    if (s.isMelee) add('挥砍范围', Math.round(s.range || 0) + ' · ' + Math.round((s.arc || 0) * 180 / Math.PI) + '°');
    else add('弹丸 / 穿透', (1 + (s.extraProj || 0)) + ' / ' + (s.extraPierce || 0));
    add('击退', num(s.knock));
    add('技能冷却', num(s.skillCdMax, 1) + ' 秒');
    add('减伤', Math.round((1 - (s.damageTakenMult === undefined ? 1 : s.damageTakenMult)) * 100) + '%');
    add('拾取范围', num(s.pickupRadius));
    add('金币获取', '+' + Math.round(((s.goldMult || 1) - 1) * 100) + '%');
    add('受击无敌', num(s.invulnTime, 2) + ' 秒');
    if ((s.lifesteal || 0) > 0) add('击杀回复', num(s.lifesteal, 1));
    if ((s.regen || 0) > 0) add('每秒回复', num(s.regen, 1));
    if ((s.thornsDmg || 0) > 0) add('受击反伤', num(s.thornsDmg));
    if ((s.giantMult || 1) > 1) add('对精英伤害', '+' + Math.round((s.giantMult - 1) * 100) + '%');
    if ((s.slowFrac || 0) > 0) add('减速', Math.round(s.slowFrac * 100) + '%');
    add('金币', String(run.gold), 'is-gold');
    add('钥匙', String(run.keys || 0), 'is-gold');
    const heroLine = '<div class="inv-hero-line"><span class="sr-icon r-common"><svg><use href="#' + (HERO_ICON[h.id] || 'i-sword') + '"/></svg></span>' +
      '<div><b>' + esc(h.name || '英雄') + ' · ' + esc(h.title || '') + '</b><small>主技能：' + esc(h.skill ? h.skill.name : '—') + ' · 第二技能：' + esc(h.skill2 ? h.skill2.name : '—') + ' · 第 ' + (run.floor || 1) + ' 层 · 击杀 ' + (run.kills || 0) + '</small></div></div>';
    els.invStats.innerHTML = heroLine + '<div class="inv-stat-grid">' + tiles.join('') + '</div>';
  }

  function renderInventory() {
    if (!player || !run) return;
    els.invGold.textContent = String(run.gold);
    els.invBagCount.textContent = player.bag.length + ' / ' + BAG_MAX;
    renderCharStats();
    let slotsHtml = '';
    SLOT_ORDER.forEach(slot => {
      const it = player.gear[slot];
      if (it) {
        slotsHtml += '<div class="inv-slot is-filled r-' + it.rarity + '"><div class="inv-slot-head"><span class="slot-tag">' + EQUIP_SLOTS[slot] + '</span><span class="r-tag r-' + it.rarity + '">' + RARITY_LABEL[it.rarity] + '</span></div>' +
          '<div class="inv-item-main"><span class="sr-icon r-' + it.rarity + '"><svg><use href="#' + it.icon + '"/></svg></span><div><div class="inv-item-name">' + esc(it.name) + '</div><div class="inv-item-stats">' + esc(itemStatsText(it)) + '</div></div></div></div>';
      } else {
        slotsHtml += '<div class="inv-slot is-empty"><div class="inv-slot-head"><span class="slot-tag">' + EQUIP_SLOTS[slot] + '</span></div><div class="inv-empty-text">空栏位</div></div>';
      }
    });
    els.invSlots.innerHTML = slotsHtml;
    if (!player.bag.length) {
      els.invBag.innerHTML = '<div class="inv-empty">背包里还没有装备。去打开宝箱，或找流浪商人看看吧。</div>';
    } else {
      let bagHtml = '';
      player.bag.forEach(it => {
        bagHtml += '<div class="inv-row r-' + it.rarity + '"><span class="sr-icon r-' + it.rarity + '"><svg><use href="#' + it.icon + '"/></svg></span>' +
          '<div class="sr-info"><div class="sr-name">' + esc(it.name) + ' <span class="r-tag r-' + it.rarity + '">' + RARITY_LABEL[it.rarity] + '</span><span class="slot-tag">' + EQUIP_SLOTS[it.slot] + '</span></div>' +
          '<div class="sr-stats">' + esc(itemStatsText(it)) + '</div></div>' +
          '<div class="inv-row-actions"><button type="button" class="shop-buy" data-equip="' + it.uid + '">装备</button>' +
          '<button type="button" class="shop-buy sell" data-sell="' + it.uid + '"><svg><use href="#i-coin"/></svg>+' + it.sell + '</button></div></div>';
      });
      els.invBag.innerHTML = bagHtml;
    }
  }
  function openInventory() {
    if (state !== 'playing' || !player || player.dead) return;
    keys.clear(); mouse.down = false; endJoystick();
    setState('inventory');
    renderInventory();
    els.inventory.classList.remove('is-hidden');
    sfx('click');
  }
  function closeInventory() {
    if (state !== 'inventory') return;
    els.inventory.classList.add('is-hidden');
    setState('playing');
    mouse.down = false;
    sfx('click');
  }

  function vanishMerchant() {
    if (!map || !map.shop) return;
    const sh = map.shop;
    // 商人收起摊位化作紫烟消失
    burstParticles(sh.x, sh.y - 10, 26, '#b58cff', 170, { size: 3.4, glow: true, lifeMult: 1.2 });
    burstParticles(sh.x, sh.y - 8, 10, '#ffe2a1', 120, { size: 2.6, glow: true });
    shockwave(sh.x, sh.y, 10, 74, '#c9a6ff', 0.5, 3);
    sfx('magic');
    sh.gone = true;
    map.shop = null;
    mouse.down = false;
    updateHud();
  }
  function buyShopItem(index) {
    if (!map || !map.shop || !run || !player || state !== 'playing') return false;
    const sh = map.shop;
    if (dist(player.x, player.y, sh.x, sh.y) > 86) { sfx('click'); toast('流浪商人', '走近商人后才能购买装备', 'i-coin'); return false; }
    const offer = sh.stock[index];
    if (!offer || offer.sold || !offer.item) return false;
    const it = offer.item;
    if (run.gold < it.price) { sfx('click'); toast('金币不足', it.name + ' 需要 ' + it.price + ' 金币', 'i-coin'); return false; }
    if (player.gear[it.slot] && player.bag.length >= BAG_MAX) { sfx('click'); toast('背包已满', '先出售或穿戴一些装备，再回来购买', 'i-bag'); return false; }
    run.gold -= it.price;
    offer.sold = true;
    acquireItem(it, { from: 'shop' });
    sfx('buy');
    vanishMerchant();
    toast('流浪商人', '交易完成，商人收起摊位离开了', 'i-bag');
    return true;
  }

  /* ===== PART2 ===== */

  // ============================================================
  // 5. 地图生成 / 寻路 / 碰撞
  // ============================================================
  function isWall(tx, ty) {
    const mm = colMap || map;
    if (!mm) return true;
    return tx < 0 || ty < 0 || tx >= mm.w || ty >= mm.h || mm.tiles[ty * mm.w + tx] === 1;
  }
  function circleHitsWall(x, y, r) {
    const mm = colMap || map;
    if (!mm) return true;
    const MW = mm.w, MH = mm.h, tiles = mm.tiles;
    const minTx = Math.floor((x - r) / TILE), maxTx = Math.floor((x + r) / TILE);
    const minTy = Math.floor((y - r) / TILE), maxTy = Math.floor((y + r) / TILE);
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (tx < 0 || ty < 0 || tx >= MW || ty >= MH || tiles[ty * MW + tx] === 1) {
          const nx = clamp(x, tx * TILE, tx * TILE + TILE), ny = clamp(y, ty * TILE, ty * TILE + TILE);
          const dx = x - nx, dy = y - ny;
          if (dx * dx + dy * dy < r * r) return true;
        }
      }
    }
    return false;
  }
  function moveWithWalls(ent, dx, dy, r) {
    const eff = r * 0.82;
    const nx = ent.x + dx;
    if (!circleHitsWall(nx, ent.y, eff)) ent.x = nx;
    else if (!circleHitsWall(nx, ent.y - r * 0.45, eff)) { ent.x = nx; ent.y -= r * 0.2; }
    const ny = ent.y + dy;
    if (!circleHitsWall(ent.x, ny, eff)) ent.y = ny;
    else if (!circleHitsWall(ent.x - r * 0.45, ny, eff)) { ent.y = ny; ent.x -= r * 0.2; }
    ent.x = clamp(ent.x, r, mapW * TILE - r);
    ent.y = clamp(ent.y, r, mapH * TILE - r);
  }
  function hasLOS(ax, ay, bx, by) {
    const d = Math.hypot(bx - ax, by - ay);
    const steps = Math.ceil(d / 14);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const tx = Math.floor((ax + (bx - ax) * t) / TILE), ty = Math.floor((ay + (by - ay) * t) / TILE);
      if (isWall(tx, ty)) return false;
    }
    return true;
  }
  function inRoomPos(r, margin) {
    const m = margin === undefined ? 1 : margin;
    return {
      x: (r.x + m + Math.random() * Math.max(0.2, r.w - m * 2)) * TILE,
      y: (r.y + m + Math.random() * Math.max(0.2, r.h - m * 2)) * TILE
    };
  }
  function findFreeSpotNear(x, y, minR, maxR) {
    for (let i = 0; i < 40; i++) {
      const a = rand(TAU), d = rand(minR, maxR);
      const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
      if (!circleHitsWall(px, py, 16)) return { x: px, y: py };
    }
    return { x: x, y: y };
  }

  // ============================================================
  // 机关系统：间歇地刺 / 针刺发射器 / 毒液喷射器（可被击毁）
  // ============================================================
  function trapDirectionAngle(dir) {
    // 8 个方向：0 = 右，顺时针每 45° 一个方向（正交 4 向 + 斜向 4 向）
    return ((dir % 8) + 8) % 8 * (TAU / 8);
  }
  function createTrap(x, y, type, direction) {
    const dir = ((direction === undefined ? randi(0, 7) : direction) % 8 + 8) % 8;
    const trap = {
      x: x, y: y, type: type || 'spike', dir: dir,
      active: true, dead: false, hitFlash: 0,
      phase: 'idle', timer: rand(0.35, 1.9),
      anim: 0, fireFlash: 0,
      size: type === 'spike' ? 20 : type === 'poison' ? 18 : 15,
      hp: type === 'spike' ? 46 : type === 'poison' ? 40 : 30,
      maxHp: type === 'spike' ? 46 : type === 'poison' ? 40 : 30,
      damage: type === 'spike' ? 15 : type === 'poison' ? 13 : 12,
      color: type === 'spike' ? '#c98a52' : type === 'poison' ? '#8fd15a' : '#b9c6de'
    };
    return trap;
  }
  function spawnTrap(x, y, type, direction) {
    const trap = createTrap(x, y, type, direction);
    traps.push(trap);
    return trap;
  }
  function fireTrap(t) {
    const ang = trapDirectionAngle(t.dir);
    if (t.type === 'needle') {
      const ox = t.x + Math.cos(ang) * (t.size + 4), oy = t.y + Math.sin(ang) * (t.size + 4);
      addEnemyProjectile(ox, oy, ang, 320, t.damage, { type: 'arrow', life: 3.0, r: 5 });
      t.fireFlash = 0.18;
      sfx('enemyShoot');
      burstParticles(ox, oy, 5, '#e6edf8', 120, { angle: ang, spread: 0.35, size: 2.2, glow: true, lifeMult: 0.6 });
    } else if (t.type === 'poison') {
      const ox = t.x + Math.cos(ang) * (t.size + 4), oy = t.y + Math.sin(ang) * (t.size + 4);
      for (let k = -1; k <= 1; k++) {
        addEnemyProjectile(ox, oy, ang + k * 0.24, 215, t.damage, { type: 'poison', life: 2.1, r: 7 });
      }
      t.fireFlash = 0.26;
      sfx('trap');
      burstParticles(ox, oy, 10, '#8fd15a', 150, { angle: ang, spread: 0.42, size: 3, glow: true, lifeMult: 0.9 });
    }
  }
  function destroyTrap(t) {
    if (!t || !t.active) return;
    t.active = false; t.dead = true;
    burstParticles(t.x, t.y - 2, 16, t.color, 190, { size: 3, glow: true });
    burstParticles(t.x, t.y - 2, 8, '#6b6f7a', 130, { size: 2.5 });
    shockwave(t.x, t.y, 4, 34, t.color, 0.3, 2);
    sfx('break');
    floatText('机关已摧毁', t.x, t.y - 26, '#ffe2a1', 10);
  }
  function damageTrap(t, dmg) {
    if (!t || !t.active) return;
    t.hp -= Math.max(1, dmg);
    t.hitFlash = 0.14;
    if (traps.indexOf(t) < 0) return;
    if (t.hp <= 0) destroyTrap(t);
  }
  function damageTrapsInRadius(x, y, radius, dmg) {
    for (let i = 0; i < traps.length; i++) {
      const t = traps[i];
      if (!t.active) continue;
      if (dist(x, y, t.x, t.y) <= radius + t.size) damageTrap(t, dmg);
    }
  }
  function updateTraps(dt) {
    if (!map || !player) return;
    const p = player;
    for (let i = 0; i < traps.length; i++) {
      const t = traps[i];
      if (!t.active) continue;
      if (t.hitFlash > 0) t.hitFlash -= dt;
      if (t.fireFlash > 0) t.fireFlash -= dt;
      if (t.anim > 0) t.anim = Math.max(0, t.anim - dt);
      const isSpike = t.type === 'spike';
      t.timer -= dt;
      if (t.timer <= 0) {
        if (t.phase === 'idle') {
          t.phase = 'warn';
          t.timer = isSpike ? 0.5 : 0.42;
        } else if (t.phase === 'warn') {
          t.phase = 'fire';
          t.timer = isSpike ? 0.65 : 0.18;
          if (isSpike) {
            t.anim = 0.12;
            if (dist(p.x, p.y, t.x, t.y) < 340) sfx('trap');
            for (let k = 0; k < 4; k++) addParticle(t.x + rand(-t.size, t.size), t.y + rand(-t.size * 0.6, t.size * 0.6), rand(-12, 12), -rand(30, 70), 0.35, 2.2, t.color, { drag: 2.4 });
          } else {
            // 只有玩家在射程内且可见时机关才发射，避免全图弹幕堆积
            const d = dist(p.x, p.y, t.x, t.y);
            const maxD = t.type === 'poison' ? 430 : 540;
            if (!p.dead && d < maxD && hasLOS(t.x, t.y, p.x, p.y)) fireTrap(t);
            else { t.phase = 'idle'; t.timer = rand(0.5, 1.1); }
          }
        } else {
          t.phase = 'idle';
          t.timer = isSpike ? rand(1.35, 1.8) : t.type === 'poison' ? rand(1.55, 2.15) : rand(1.1, 1.6);
        }
      }
      // 间歇地刺：仅在大刺伸出时伤害踩在上面的玩家
      if (isSpike && t.phase === 'fire' && !p.dead) {
        if (dist(p.x, p.y, t.x, t.y) < t.size + p.r * 0.45 && p.invuln <= 0) {
          hurtPlayer(t.damage, t.x, t.y);
          if (state !== 'playing') return;
        }
      }
    }
  }
  function breakTrap(x, y, radius) {
    const r = radius || 26;
    let hit = false;
    for (let i = 0; i < traps.length; i++) {
      const t = traps[i];
      if (!t.active) continue;
      if (dist(x, y, t.x, t.y) < t.size + r) { destroyTrap(t); hit = true; }
    }
    return hit;
  }
  function drawTrap(g, t, time) {
    if (!t) return;
    g.save(); g.translate(t.x, t.y);
    const ang = trapDirectionAngle(t.dir);
    const warn = t.phase === 'warn';
    const fire = t.phase === 'fire';
    const pulse = 0.5 + 0.5 * Math.sin(time * 22);
    if (!t.active) {
      // 被摧毁后的残骸
      g.fillStyle = 'rgba(30,26,38,.85)';
      g.beginPath(); g.ellipse(0, 2, t.size * 0.9, t.size * 0.55, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(120,110,130,.55)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-8, -4); g.lineTo(6, 5); g.moveTo(7, -5); g.lineTo(-5, 4); g.stroke();
      g.restore(); return;
    }
    const flash = t.hitFlash > 0;
    if (t.type === 'spike') {
      // 金属底座
      g.fillStyle = flash ? '#ffffff' : '#3a3344';
      g.beginPath(); g.ellipse(0, 4, t.size, t.size * 0.62, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(201,138,82,.55)'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(0, 4, t.size - 2, t.size * 0.58, 0, 0, TAU); g.stroke();
      // 孔洞
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
        g.fillStyle = 'rgba(8,6,12,.7)';
        g.beginPath(); g.arc((i - 1) * 9, 4 + (j - 0.5) * 7, 2.2, 0, TAU); g.fill();
      }
      let ext = 0;
      if (fire) ext = 1;
      else if (warn) ext = 0.12 + pulse * 0.12;
      if (ext > 0.01) {
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
          const bx = (i - 1) * 9, by = 4 + (j - 0.5) * 7;
          const h = 15 * ext;
          g.fillStyle = flash ? '#ffffff' : (fire ? '#f2e6d8' : '#c98a52');
          g.beginPath(); g.moveTo(bx - 3, by); g.lineTo(bx, by - h); g.lineTo(bx + 3, by); g.closePath(); g.fill();
          g.fillStyle = 'rgba(255,255,255,.45)';
          g.beginPath(); g.moveTo(bx - 1, by); g.lineTo(bx, by - h); g.lineTo(bx + 0.5, by); g.closePath(); g.fill();
        }
      }
      if (warn) {
        g.strokeStyle = 'rgba(255,170,90,' + (0.45 + pulse * 0.45) + ')'; g.lineWidth = 2;
        g.beginPath(); g.ellipse(0, 4, t.size + 2, t.size * 0.64, 0, 0, TAU); g.stroke();
      }
    } else if (t.type === 'needle') {
      // 八角底座 + 朝向玩家的方向指示
      g.fillStyle = flash ? '#ffffff' : '#2c3446';
      g.beginPath();
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + Math.PI / 8; const r = t.size; if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r); else g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(185,198,222,.7)'; g.lineWidth = 1.6; g.stroke();
      g.rotate(ang);
      g.fillStyle = flash ? '#ffffff' : '#7f8fa8';
      g.fillRect(2, -5, t.size + 4, 10);
      g.fillStyle = '#1a1f2b'; g.fillRect(t.size + 1, -3, 4, 6);
      if (warn || fire) {
        g.fillStyle = fire ? '#fff5d6' : 'rgba(255,220,150,' + (0.35 + pulse * 0.65) + ')';
        g.beginPath(); g.moveTo(t.size + 6, -7); g.lineTo(t.size + 6 + (fire ? 15 : 7 + pulse * 4), 0); g.lineTo(t.size + 6, 7); g.closePath(); g.fill();
      }
      g.rotate(-ang);
      if (warn) {
        g.strokeStyle = 'rgba(255,220,150,' + (0.35 + pulse * 0.5) + ')'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(ang) * (t.size + 26), Math.sin(ang) * (t.size + 26)); g.stroke();
      }
    } else {
      // 毒液喷射器：绿色储液罐 + 喷嘴
      g.fillStyle = flash ? '#ffffff' : '#26322a';
      g.beginPath(); g.arc(0, 0, t.size, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(143,209,90,.7)'; g.lineWidth = 2;
      g.beginPath(); g.arc(0, 0, t.size - 2, 0, TAU); g.stroke();
      g.fillStyle = '#4e7a34'; g.beginPath(); g.arc(-2, -2, t.size * 0.52, 0, TAU); g.fill();
      g.fillStyle = 'rgba(190,255,150,' + (0.45 + (warn || fire ? pulse * 0.4 : 0)) + ')';
      g.beginPath(); g.arc(-4, -5, t.size * 0.22, 0, TAU); g.fill();
      g.rotate(ang);
      g.fillStyle = flash ? '#ffffff' : '#5f6f62';
      g.fillRect(4, -4, t.size + 3, 8);
      g.fillStyle = '#1d2a1f'; g.fillRect(t.size + 3, -5, 4, 10);
      if (warn || fire) {
        const r = (fire ? 14 : 6 + pulse * 5);
        g.fillStyle = 'rgba(143,209,90,' + (fire ? 0.75 : 0.3 + pulse * 0.35) + ')';
        g.beginPath(); g.arc(t.size + 8 + r * 0.4, 0, r * 0.6, 0, TAU); g.fill();
      }
      g.rotate(-ang);
      if (warn) {
        g.strokeStyle = 'rgba(143,209,90,' + (0.35 + pulse * 0.45) + ')'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(ang) * (t.size + 26), Math.sin(ang) * (t.size + 26)); g.stroke();
      }
    }
    // 受损时显示小血条
    if (t.hp < t.maxHp) {
      const w = t.size * 2.2, frac = clamp(t.hp / t.maxHp, 0, 1);
      g.fillStyle = 'rgba(8,6,14,.75)'; g.fillRect(-w / 2, -t.size - 16, w, 5);
      g.fillStyle = '#ff9a6b'; g.fillRect(-w / 2 + 1, -t.size - 15, (w - 2) * frac, 3);
    }
    g.restore();
  }

  function isBossFloor(floor) { return floor > 0 && floor % BOSS_INTERVAL === 0; }
  function bossTypeForFloor(floor) {
    const idx = Math.floor(floor / BOSS_INTERVAL) - 1;
    return BOSS_CYCLE[((idx % BOSS_CYCLE.length) + BOSS_CYCLE.length) % BOSS_CYCLE.length];
  }

  function generateMap(floor, demo) {
    const theme = THEMES[(floor - 1) % THEMES.length];
    const bossFloor = !demo && isBossFloor(floor);
    const MW = 46, MH = 34;
    let tiles, roomOf, rooms;
    let guard = 0;
    while (true) {
      guard++;
      tiles = new Uint8Array(MW * MH).fill(1);
      roomOf = new Int16Array(MW * MH).fill(-1);
      rooms = [];
      for (let attempt = 0; attempt < 420 && rooms.length < 13; attempt++) {
        const w = randi(6, 11), h = randi(5, 9);
        const x = randi(1, MW - w - 2), y = randi(1, MH - h - 2);
        let ok = true;
        for (let i = 0; i < rooms.length; i++) {
          const o = rooms[i];
          if (x < o.x + o.w + 2 && x + w + 2 > o.x && y < o.y + o.h + 2 && y + h + 2 > o.y) { ok = false; break; }
        }
        if (!ok) continue;
        const r = { x: x, y: y, w: w, h: h, cx: Math.floor(x + w / 2), cy: Math.floor(y + h / 2), idx: rooms.length };
        rooms.push(r);
        for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) { tiles[ty * MW + tx] = 0; roomOf[ty * MW + tx] = r.idx; }
      }
      if (rooms.length >= 7 || guard > 30) break;
    }
    mapW = MW; mapH = MH;
    // 起点：最靠左上的房间；出口：离起点最远的房间
    let startRoom = rooms[0];
    rooms.forEach(r => { if (r.cx + r.cy < startRoom.cx + startRoom.cy) startRoom = r; });
    let exitRoom = rooms[0], farD = -1;
    rooms.forEach(r => { const d = (r.cx - startRoom.cx) * (r.cx - startRoom.cx) + (r.cy - startRoom.cy) * (r.cy - startRoom.cy); if (d > farD) { farD = d; exitRoom = r; } });
    if (bossFloor) {
      // 首领关卡选择最大的房间作为首领竞技场
      let bestRoom = null, bestArea = -1;
      rooms.forEach(r => {
        if (r === startRoom) return;
        const area = r.w * r.h;
        if (area > bestArea) { bestArea = area; bestRoom = r; }
      });
      if (bestRoom) exitRoom = bestRoom;
    }

    const carveH = (x1, x2, y) => { for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) { if (x > 0 && x < MW - 1) { if (y > 0 && y < MH - 1) tiles[y * MW + x] = 0; if (y + 1 > 0 && y + 1 < MH - 1) tiles[(y + 1) * MW + x] = 0; } } };
    const carveV = (y1, y2, x) => { for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) { if (y > 0 && y < MH - 1) { if (x > 0 && x < MW - 1) tiles[y * MW + x] = 0; if (x + 1 > 0 && x + 1 < MW - 1) tiles[y * MW + x + 1] = 0; } } };
    const carveCorridor = (a, b) => {
      const ax = Math.min(a.cx, MW - 3), bx = Math.min(b.cx, MW - 3);
      const ay = Math.min(a.cy, MH - 3), by = Math.min(b.cy, MH - 3);
      if (Math.random() < 0.5) { carveH(ax, bx, ay); carveV(ay, by, bx); }
      else { carveV(ay, by, ax); carveH(ax, bx, by); }
    };
    // 链式连接所有房间
    const ordered = [startRoom]; const remaining = rooms.filter(r => r !== startRoom);
    while (remaining.length) {
      const last = ordered[ordered.length - 1];
      let bi = 0, bd = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = Math.abs(remaining[i].cx - last.cx) + Math.abs(remaining[i].cy - last.cy);
        if (d < bd) { bd = d; bi = i; }
      }
      const nx = remaining.splice(bi, 1)[0];
      carveCorridor(last, nx); ordered.push(nx);
    }
    // 额外环路
    for (let k = 0; k < 2; k++) { const a = pick(rooms), b = pick(rooms); if (a !== b) carveCorridor(a, b); }
    // 确保起点/出口为地板
    for (let ty = startRoom.y; ty < startRoom.y + startRoom.h; ty++) for (let tx = startRoom.x; tx < startRoom.x + startRoom.w; tx++) { tiles[ty * MW + tx] = 0; roomOf[ty * MW + tx] = startRoom.idx; }
    for (let ty = exitRoom.y; ty < exitRoom.y + exitRoom.h; ty++) for (let tx = exitRoom.x; tx < exitRoom.x + exitRoom.w; tx++) { tiles[ty * MW + tx] = 0; roomOf[ty * MW + tx] = exitRoom.idx; }

    const m = {
      w: MW, h: MH, tiles: tiles, roomOf: roomOf, rooms: rooms, startRoom: startRoom, exitRoom: exitRoom, floor: floor, theme: theme,
      themeIndex: (floor - 1) % THEMES.length, isBossFloor: bossFloor, bossType: bossFloor ? bossTypeForFloor(floor) : null
    };
    colMap = m;

    // 流浪商人的房间：尽量不占用起点与出口
    const shopCands = rooms.filter(r => r !== startRoom && r !== exitRoom);
    const shopRoom = shopCands.length ? pick(shopCands) : null;

    // 魂印数量与位置（避开商人房间）；首领关卡没有魂印，击败首领即可开启传送门
    let runeRooms = [];
    if (!bossFloor) {
      const runeCount = Math.min(5, 2 + Math.floor((floor + 1) / 2));
      const cand = rooms.filter(r => r !== startRoom && r !== exitRoom && r !== shopRoom);
      for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = cand[i]; cand[i] = cand[j]; cand[j] = t; }
      runeRooms = cand.slice(0, runeCount);
      while (runeRooms.length < runeCount) runeRooms.push(pick(rooms.filter(r => r !== startRoom && r !== shopRoom)));
    }
    m.runes = runeRooms.map(r => ({
      x: (r.cx + 0.5) * TILE + rand(-14, 14), y: (r.cy + 0.5) * TILE + rand(-14, 14),
      active: false, progress: 0, room: r.idx, pulse: rand(TAU)
    }));
    const exitX = (exitRoom.cx + 0.5) * TILE, exitY = (exitRoom.cy + 0.5) * TILE;
    m.portal = { x: exitX, y: exitY, open: false, progress: 0, pulse: 0 };
    m.bossSpawn = { x: exitX, y: clamp(exitY - 28, (exitRoom.y + 1) * TILE + 16, (exitRoom.y + exitRoom.h - 1) * TILE - 16) };
    m.startPos = { x: (startRoom.cx + 0.5) * TILE, y: (startRoom.cy + 0.5) * TILE };

    // 流浪商人：一次只出售 3 件随机装备，装备直接展示在他下方的地面上，按 1 / 2 / 3 购买
    if (shopRoom) {
      let sx = (shopRoom.cx + 0.5) * TILE, sy = (shopRoom.cy + 0.5) * TILE;
      if (circleHitsWall(sx, sy, 24)) {
        const alt = findSpotInRoom(shopRoom, 34);
        sx = alt.x; sy = alt.y;
      }
      m.shop = {
        x: sx, y: sy, room: shopRoom.idx, name: '流浪商人',
        stock: rollShopStock(floor).map(it => ({ item: it, sold: false })),
        found: false, pulse: rand(TAU)
      };
    } else m.shop = null;

    // 火把
    m.torches = [];
    rooms.forEach(r => {
      const xs = r.w >= 8 ? [r.x + 1, r.x + r.w - 2] : [r.cx];
      xs.forEach(tx => { m.torches.push({ x: tx * TILE + TILE / 2, y: r.y * TILE + 5, flick: rand(TAU), room: r.idx }); });
    });
    // 宝箱：普通木箱 + 每层保底 1 个需要钥匙的银宝箱 + 较低概率 1 个需要钥匙的金宝箱
    m.chests = [];
    const chestUsedSpots = [];
    const chestPrefRooms = rooms.filter(r => r !== startRoom && r !== exitRoom && r !== shopRoom);
    const chestFallbackRooms = rooms.filter(r => r !== startRoom && r !== exitRoom);
    const chestAnyRooms = rooms.filter(r => r !== startRoom);
    const placeChest = function (kind) {
      let r = null;
      if (chestPrefRooms.length) r = chestPrefRooms.splice(randi(0, chestPrefRooms.length - 1), 1)[0];
      else if (chestFallbackRooms.length) r = pick(chestFallbackRooms);
      else r = pick(chestAnyRooms.length ? chestAnyRooms : rooms);
      const minX = (r.x + 0.85) * TILE, maxX = (r.x + r.w - 0.85) * TILE;
      const minY = (r.y + 0.9) * TILE, maxY = (r.y + r.h - 0.85) * TILE;
      let cx = 0, cy = 0, found = false;
      for (let a = 0; a < 60 && !found; a++) {
        const tx = rand(minX, maxX), ty = rand(minY, maxY);
        if (circleHitsWall(tx, ty, 16)) continue;
        if (dist(tx, ty, m.startPos.x, m.startPos.y) < 70) continue;
        if (dist(tx, ty, m.portal.x, m.portal.y) < 56) continue;
        if (m.shop && dist(tx, ty, m.shop.x, m.shop.y) < 60) continue;
        if (m.runes.some(rn => dist(tx, ty, rn.x, rn.y) < 42)) continue;
        if (chestUsedSpots.some(c => dist(tx, ty, c.x, c.y) < 58)) continue;
        cx = tx; cy = ty; found = true;
      }
      if (!found) {
        cx = clamp((r.x + 1.2) * TILE + 10, (r.x + 1) * TILE + 12, (r.x + r.w - 1) * TILE - 12);
        cy = clamp((r.y + 1.2) * TILE + 10, (r.y + 1) * TILE + 12, (r.y + r.h - 1) * TILE - 12);
      }
      chestUsedSpots.push({ x: cx, y: cy });
      m.chests.push({ x: cx, y: cy, kind: kind, opened: false, pulse: rand(TAU), warnT: 0 });
    };
    const woodChestCount = Math.min(4, 2 + (floor >= 4 ? 1 : 0));
    for (let i = 0; i < woodChestCount; i++) placeChest('wood');
    placeChest('silver'); // 每一关保底一个需要钥匙的银宝箱
    if (Math.random() < GOLD_CHEST_CHANCE) placeChest('gold'); // 较低概率出现一个同样需要钥匙的金宝箱

    m.crates = [];
    rooms.forEach(r => {
      if (r === startRoom) return;
      if (bossFloor && r === exitRoom) return;
      const n = randi(0, 2);
      for (let i = 0; i < n; i++) {
        const p = inRoomPos(r, 1.3);
        if (Math.abs(p.x - m.portal.x) < 70 && Math.abs(p.y - m.portal.y) < 70) continue;
        if (m.shop && Math.abs(p.x - m.shop.x) < 64 && Math.abs(p.y - m.shop.y) < 64) continue;
        if (chestUsedSpots.some(c => dist(p.x, p.y, c.x, c.y) < 44)) continue;
        m.crates.push({ x: p.x, y: p.y, kind: Math.random() < 0.55 ? 'crate' : 'pot', dead: false, wob: rand(TAU) });
      }
    });
    // 机关：间歇地刺 / 针刺发射器 / 毒液喷射器（4/8 方向）
    m.traps = [];
    if (!demo) {
      const trapSpots = [];
      const trapOk = (x, y, minGap) => {
        if (circleHitsWall(x, y, 22)) return false;
        if (dist(x, y, m.startPos.x, m.startPos.y) < 170) return false;
        if (dist(x, y, m.portal.x, m.portal.y) < 96) return false;
        if (dist(x, y, m.bossSpawn.x, m.bossSpawn.y) < 90) return false;
        if (m.shop && dist(x, y, m.shop.x, m.shop.y) < 84) return false;
        if (m.runes.some(rn => dist(x, y, rn.x, rn.y) < 80)) return false;
        if (m.chests.some(c => dist(x, y, c.x, c.y) < 72)) return false;
        if (m.crates.some(c => dist(x, y, c.x, c.y) < 46)) return false;
        if (trapSpots.some(s => dist(x, y, s.x, s.y) < (minGap || 76))) return false;
        return true;
      };
      const trapPool = floor >= 2 ? [['spike', 4], ['needle', 3], ['poison', 2.4]] : [['spike', 4.5], ['needle', 2.4]];
      const trapTarget = Math.min(9, 2 + Math.floor(floor * 0.75));
      const trapRooms = rooms.filter(r => r !== startRoom && !(bossFloor && r === exitRoom));
      let tries = 0, placed = 0;
      while (placed < trapTarget && tries < 120 && trapRooms.length) {
        tries++;
        const room = pick(trapRooms);
        const pos = inRoomPos(room, 1.5);
        if (!trapOk(pos.x, pos.y)) continue;
        const type = weightedPick(trapPool, x => x[1])[0];
        const dir = type === 'spike' ? 0 : randi(0, 7);
        const tr = createTrap(pos.x, pos.y, type, dir);
        // 让机关的初始节拍错开，避免同时触发
        tr.timer = rand(0.35, 1.9) + placed * 0.07;
        m.traps.push(tr);
        trapSpots.push({ x: pos.x, y: pos.y });
        placed++;
      }
    }

    if (!demo) buildMapCanvas(m);
    return m;
  }

  function buildMapCanvas(m) {
    const c = document.createElement('canvas');
    c.width = m.w * TILE; c.height = m.h * TILE;
    const g = c.getContext('2d');
    const th = m.theme, MW = m.w, MH = m.h, tiles = m.tiles, roomOf = m.roomOf;
    g.fillStyle = th.wallEdge; g.fillRect(0, 0, c.width, c.height);
    const nearFloor = (tx, ty) => {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = tx + dx, ny = ty + dy;
        if (nx >= 0 && ny >= 0 && nx < MW && ny < MH && tiles[ny * MW + nx] === 0) return true;
      }
      return false;
    };
    // 地板
    for (let ty = 0; ty < MH; ty++) {
      for (let tx = 0; tx < MW; tx++) {
        if (tiles[ty * MW + tx] === 1) continue;
        const x = tx * TILE, y = ty * TILE;
        const inRoom = roomOf[ty * MW + tx] >= 0;
        const hv = hash(tx, ty, m.floor * 7 + 3);
        g.fillStyle = !inRoom ? th.floorC : ((tx + ty) & 1 ? th.floorA : th.floorB);
        g.fillRect(x, y, TILE, TILE);
        // 石板接缝
        g.strokeStyle = th.grout; g.lineWidth = 1; g.globalAlpha = 0.85;
        g.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
        g.globalAlpha = 1;
        // 细碎纹理
        if (hv < 0.3) {
          g.fillStyle = th.print; g.globalAlpha = 0.45;
          g.fillRect(x + 4 + Math.floor(hv * 90) % 18, y + 5 + Math.floor(hv * 53) % 16, 5, 3);
          g.globalAlpha = 1;
        } else if (hv > 0.82 && inRoom) {
          g.strokeStyle = th.grout; g.lineWidth = 1; g.globalAlpha = 0.7;
          g.beginPath(); g.moveTo(x + 7, y + 8); g.lineTo(x + 14, y + 16); g.lineTo(x + 12, y + 25); g.stroke();
          g.globalAlpha = 1;
        }
        // 靠墙苔藓 / 磨损
        const topWall = ty > 0 && tiles[(ty - 1) * MW + tx] === 1;
        const leftWall = tx > 0 && tiles[ty * MW + tx - 1] === 1;
        const h2 = hash(tx, ty, m.floor * 13 + 9);
        if ((topWall || leftWall) && h2 < 0.3) {
          g.fillStyle = th.moss; g.globalAlpha = 0.35;
          if (topWall) g.fillRect(x + 3 + h2 * 80 % 16, y, 10, 4);
          if (leftWall) g.fillRect(x, y + 4 + h2 * 60 % 16, 4, 9);
          g.globalAlpha = 1;
        }
        // 房间编号水印（装饰）
        if (inRoom && (tx + ty) % 9 === 0) {
          const hv2 = hash(tx, ty, 91);
          if (hv2 < 0.35) { g.fillStyle = th.print; g.globalAlpha = 0.28; g.font = 'bold 11px monospace'; g.fillText(pick(['I', 'II', 'III', 'IV', 'V']), x + 12, y + 21); g.globalAlpha = 1; }
        }
      }
    }
    // 房间装饰：骨堆、碎石、符文地纹
    m.rooms.forEach((r, ri) => {
      const rng = (n) => hash(ri * 17 + 1, n * 29 + 3, m.floor * 5 + 11);
      // 房间四角地毯/纹饰
      const px = (r.cx + 0.5) * TILE, py = (r.cy + 0.5) * TILE;
      if (ri !== m.startRoom.idx) {
        g.strokeStyle = th.accent; g.globalAlpha = 0.08; g.lineWidth = 2;
        g.beginPath(); g.arc(px, py, 52, 0, TAU); g.stroke();
        g.beginPath(); g.arc(px, py, 44, 0, TAU); g.stroke();
        g.globalAlpha = 1;
      }
      for (let k = 0; k < 7; k++) {
        const dx = (r.x + 1.2 + rng(k) * (r.w - 2.4)) * TILE, dy = (r.y + 1.2 + rng(k + 20) * (r.h - 2.4)) * TILE;
        const type = rng(k + 40);
        g.globalAlpha = 0.6;
        if (type < 0.34) { // 骨头
          g.strokeStyle = '#cfc7b0'; g.lineWidth = 2; g.beginPath(); g.moveTo(dx, dy); g.lineTo(dx + 8, dy + 3); g.moveTo(dx + 3, dy + 5); g.lineTo(dx + 9, dy - 1); g.stroke();
        } else if (type < 0.55) { // 小石子
          g.fillStyle = th.wallTop; g.beginPath(); g.arc(dx, dy, 2.2, 0, TAU); g.fill(); g.beginPath(); g.arc(dx + 5, dy + 2, 1.6, 0, TAU); g.fill();
        } else if (type < 0.68) { // 骨堆
          g.fillStyle = '#bdb49c'; g.beginPath(); g.arc(dx, dy, 3, 0, TAU); g.fill(); g.fillStyle = '#2a2620'; g.fillRect(dx - 2, dy - 1, 1.5, 1.5); g.fillRect(dx + 0.6, dy - 1, 1.5, 1.5);
        }
        g.globalAlpha = 1;
      }
    });
    // 墙体（靠近地板的墙画成凸起砖墙）
    for (let ty = 0; ty < MH; ty++) {
      for (let tx = 0; tx < MW; tx++) {
        if (tiles[ty * MW + tx] !== 1) continue;
        if (!nearFloor(tx, ty)) continue;
        const x = tx * TILE, y = ty * TILE;
        // 只有面板可见的墙才画
        g.fillStyle = th.wall; g.fillRect(x, y, TILE, TILE);
        // 顶部受光
        const aboveFloor = ty + 1 < MH && tiles[(ty + 1) * MW + tx] === 0;
        g.fillStyle = th.wallTop; g.fillRect(x, y, TILE, aboveFloor ? 9 : 5);
        // 底部阴影
        g.fillStyle = th.wallEdge; g.globalAlpha = 0.75; g.fillRect(x, y + TILE - 5, TILE, 5); g.globalAlpha = 1;
        // 砖缝
        g.strokeStyle = th.wallEdge; g.lineWidth = 1; g.globalAlpha = 0.7;
        g.beginPath(); g.moveTo(x + 0.5, y + 13.5); g.lineTo(x + TILE, y + 13.5); g.moveTo(x + 0.5, y + 24.5); g.lineTo(x + TILE, y + 24.5); g.stroke();
        const off = ((tx + (ty & 1) * 2) % 4) * 8 + 4;
        g.beginPath(); g.moveTo(x + off + 0.5, y + 5); g.lineTo(x + off + 0.5, y + 13); g.moveTo(x + ((off + 14) % 28) + 0.5, y + 14); g.lineTo(x + ((off + 14) % 28) + 0.5, y + 24); g.moveTo(x + ((off + 6) % 28) + 0.5, y + 25); g.lineTo(x + ((off + 6) % 28) + 0.5, y + TILE - 5); g.stroke();
        g.globalAlpha = 1;
        if (hash(tx, ty, m.floor + 4) < 0.2) { g.fillStyle = th.moss; g.globalAlpha = 0.4; g.fillRect(x, y + TILE - 12, TILE, 4); g.globalAlpha = 1; }
      }
    }
    // 火把壁座
    m.torches.forEach(t => {
      g.fillStyle = '#1b1410'; g.fillRect(t.x - 5, t.y - 3, 10, 12);
      g.fillStyle = '#4a3524'; g.fillRect(t.x - 3, t.y, 6, 7);
      g.fillStyle = th.accent; g.fillRect(t.x - 1, t.y - 4, 2, 4);
      g.fillStyle = 'rgba(205,175,116,.7)'; g.fillRect(t.x - 8, t.y + 7, 16, 2);
    });
    m.canvas = c;
  }
  function isWallDeep(tx, ty) { return tx < 0 || ty < 0 || tx >= mapW || ty >= mapH || map.tiles[ty * mapW + tx] === 1; }

  function computeFlow(px, py) {
    if (!map) return;
    if (!flowDist || flowDist.length !== mapW * mapH) flowDist = new Int16Array(mapW * mapH);
    const fd = flowDist; fd.fill(-1);
    let sx = clamp(Math.floor(px / TILE), 0, mapW - 1), sy = clamp(Math.floor(py / TILE), 0, mapH - 1);
    if (isWall(sx, sy)) {
      let best = null, bd = 1e9;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = sx + dx, ny = sy + dy;
        if (!isWall(nx, ny)) { const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = [nx, ny]; } }
      }
      if (!best) return;
      sx = best[0]; sy = best[1];
    }
    const q = new Int32Array(mapW * mapH); let qh = 0, qt = 0;
    const sIdx = sy * mapW + sx; fd[sIdx] = 0; q[qt++] = sIdx;
    while (qh < qt) {
      const cur = q[qh++]; const cx = cur % mapW, cy = (cur / mapW) | 0; const nd = fd[cur] + 1;
      if (cx > 0 && fd[cur - 1] < 0 && map.tiles[cur - 1] === 0) { fd[cur - 1] = nd; q[qt++] = cur - 1; }
      if (cx < mapW - 1 && fd[cur + 1] < 0 && map.tiles[cur + 1] === 0) { fd[cur + 1] = nd; q[qt++] = cur + 1; }
      if (cy > 0 && fd[cur - mapW] < 0 && map.tiles[cur - mapW] === 0) { fd[cur - mapW] = nd; q[qt++] = cur - mapW; }
      if (cy < mapH - 1 && fd[cur + mapW] < 0 && map.tiles[cur + mapW] === 0) { fd[cur + mapW] = nd; q[qt++] = cur + mapW; }
    }
  }
  const _fv = { x: 0, y: 0 };
  function flowVec(x, y, out) {
    const tx = clamp(Math.floor(x / TILE), 0, mapW - 1), ty = clamp(Math.floor(y / TILE), 0, mapH - 1);
    if (!flowDist) return false;
    let best = flowDist[ty * mapW + tx];
    if (best < 0) return false;
    let bx = tx, by = ty;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = tx + dx, ny = ty + dy;
        if (isWall(nx, ny)) continue;
        if (dx && dy && (isWall(tx + dx, ty) || isWall(tx, ty + dy))) continue;
        const d = flowDist[ny * mapW + nx];
        if (d >= 0 && d < best) { best = d; bx = nx; by = ny; }
      }
    }
    if (bx === tx && by === ty) return false;
    const gx = bx * TILE + TILE / 2, gy = by * TILE + TILE / 2;
    const dd = Math.hypot(gx - x, gy - y) || 1;
    out.x = (gx - x) / dd; out.y = (gy - y) / dd;
    return true;
  }
  function viewBounds(pad) {
    const p = pad || 0;
    return { x1: cam.x - viewW / 2 - p, y1: cam.y - viewH / 2 - p, x2: cam.x + viewW / 2 + p, y2: cam.y + viewH / 2 + p };
  }

  /* ===== PART3 ===== */

  // ============================================================
  // 6. 运行生命周期 / 玩家属性 / 强化
  // ============================================================
  function weightedPick(list, weightFn) {
    let total = 0;
    for (let i = 0; i < list.length; i++) total += weightFn(list[i]);
    let r = Math.random() * total;
    for (let i = 0; i < list.length; i++) { r -= weightFn(list[i]); if (r <= 0) return list[i]; }
    return list[list.length - 1];
  }
  function clearToasts() { while (els.toasts.firstChild) els.toasts.removeChild(els.toasts.firstChild); }
  function buildChipsHTML() {
    if (!player) return '<span class="build-empty">还没有装备</span>';
    let html = '';
    SLOT_ORDER.forEach(slot => {
      const it = player.gear && player.gear[slot];
      if (!it) return;
      html += '<span class="build-chip r-' + it.rarity + '"><small>' + EQUIP_SLOTS[slot] + '</small> ' + esc(it.name) + ' <b>' + RARITY_LABEL[it.rarity] + '</b></span>';
    });
    return html || '<span class="build-empty">还没有装备，去开宝箱或找流浪商人买一件吧</span>';
  }

  let hudGearSig = '';
  // HUD 已装备栏：实时展示武器 / 护甲 / 饰品图标与稀有度颜色
  function renderHudGear() {
    if (!els.hudGear) return;
    let sig = '';
    SLOT_ORDER.forEach(slot => {
      const it = player && player.gear ? player.gear[slot] : null;
      sig += (it ? it.uid + ':' + it.icon + ':' + it.rarity : '-') + '|';
    });
    if (sig === hudGearSig) return;
    hudGearSig = sig;
    const slotShort = { weapon: '武', armor: '甲', trinket: '饰' };
    let html = '';
    SLOT_ORDER.forEach(slot => {
      const it = player && player.gear ? player.gear[slot] : null;
      if (it) {
        html += '<span class="hud-gear-slot r-' + it.rarity + '" title="' + EQUIP_SLOTS[slot] + ' · ' + esc(it.name) + '（' + RARITY_LABEL[it.rarity] + '）">' +
          '<svg><use href="#' + it.icon + '"/></svg><small>' + slotShort[slot] + '</small></span>';
      } else {
        html += '<span class="hud-gear-slot is-empty" title="' + EQUIP_SLOTS[slot] + ' · 空栏位"><small>' + slotShort[slot] + '</small></span>';
      }
    });
    els.hudGear.innerHTML = html;
  }

  function recalcStats() {
    if (!player) return;
    const h = player.hero, g = player.gear || {};
    const items = SLOT_ORDER.map(sl => g[sl]).filter(Boolean);
    const sum = key => items.reduce((acc, it) => acc + ((it.stats && it.stats[key]) || 0), 0);
    const lv = Math.max(0, (player.level || 1) - 1);
    const isMelee = h.attack === 'arc';
    const s = stats;
    s.isMelee = isMelee;
    // 自动成长：每升 1 级生命上限 +8、伤害 +3%
    s.maxHp = h.hp + lv * 8 + sum('hp');
    let dmgMult = 1 + 0.03 * lv + sum('dmgPct');
    if (player.buffCry > 0) dmgMult *= 1.35;
    s.damage = h.damage * dmgMult;
    let rate = h.rate * (1 + sum('ratePct'));
    if (player.buffSwift > 0) rate *= 2;
    s.rate = rate;
    let spd = h.speed * (1 + sum('speedPct'));
    if (player.buffCry > 0) spd *= 1.2;
    s.speed = Math.max(60, spd);
    s.crit = Math.min(0.85, h.crit + sum('crit'));
    s.critMult = 1.75 + sum('critMult');
    s.range = isMelee ? h.range * (1 + sum('rangePct')) : 0;
    s.arc = isMelee ? h.arc * (1 + sum('arcPct')) : 0;
    s.knock = (h.knock || 120) * (1 + sum('knockPct'));
    s.extraProj = isMelee ? 0 : Math.floor(sum('proj'));
    s.extraPierce = (h.pierce || 0) + Math.floor(sum('pierce')) + (player.buffSwift > 0 ? 1 : 0);
    s.pickupRadius = 84 * (1 + sum('pickPct'));
    s.xpMult = 1;
    s.goldMult = 1 + sum('goldPct');
    s.skillCdMult = Math.max(0.35, 1 - sum('skillCdPct'));
    s.skillCdMax = Math.max(h.skill.cd, h.skill2 ? h.skill2.cd : 0) * s.skillCdMult;
    s.damageTakenMult = Math.max(0.35, 1 - sum('dmgRed'));
    s.lifesteal = sum('lifesteal');
    s.regen = sum('regen');
    s.thornsDmg = sum('thorns');
    s.giantMult = 1 + sum('giantPct');
    s.slowFrac = Math.min(0.45, sum('slowFrac'));
    s.boomChance = 0;
    s.boomDmg = s.damage * 0.75;
    s.invulnTime = 0.75 + sum('invuln');
    if (player.maxHp !== s.maxHp) { player.maxHp = s.maxHp; if (player.hp > player.maxHp) player.hp = player.maxHp; }
    if (player.skillCd > s.skillCdMax) player.skillCd = s.skillCdMax;
    renderHudGear();
  }

  function addParticle(x, y, vx, vy, life, size, color, opts) {
    if (particles.length > 620) return;
    opts = opts || {};
    particles.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, size: size, color: color, grav: opts.grav || 0, drag: opts.drag === undefined ? 2.6 : opts.drag, shrink: opts.shrink !== false, glow: !!opts.glow, ring: !!opts.ring });
  }
  function burstParticles(x, y, count, color, speed, opts) {
    opts = opts || {};
    for (let i = 0; i < count; i++) {
      const a = opts.angle !== undefined ? opts.angle + rand(-(opts.spread === undefined ? 0.4 : opts.spread), opts.spread === undefined ? 0.4 : opts.spread) : rand(TAU);
      const sp = rand(speed * 0.35, speed);
      addParticle(x, y, Math.cos(a) * sp, Math.sin(a) * sp, rand(0.25, 0.55) * (opts.lifeMult || 1), opts.size || rand(2, 4), color, opts);
    }
  }
  function floatText(text, x, y, color, size) {
    if (floatTexts.length > 48) floatTexts.shift();
    floatTexts.push({ text: String(text), x: x + rand(-5, 5), y: y, vy: -38, life: 0.72, max: 0.72, color: color || '#fff', size: size || 10 });
  }
  function shockwave(x, y, r0, r1, color, life, width) {
    if (shockwaves.length > 42) shockwaves.shift();
    shockwaves.push({ x: x, y: y, r0: r0, r1: r1, color: color || '#fff', life: life || 0.35, max: life || 0.35, width: width || 3 });
  }
  function shake(amount) { shakeAmt = Math.min(22, Math.max(shakeAmt, amount)); shakeT = 0.28; }

  function healPlayer(amount, silent) {
    if (!player || player.dead) return;
    const before = player.hp;
    player.hp = Math.min(player.maxHp, player.hp + amount);
    const diff = player.hp - before;
    if (!silent && diff >= 1) { floatText('+' + Math.round(diff), player.x, player.y - 22, '#7df2a8', 10); }
    if (!silent && diff >= 1) sfx('heal');
  }
  // 升级不再弹出任何选择界面：自动提升生命上限与伤害，并回复少量生命
  function addXp(v) {
    if (!player || player.dead) return;
    player.xp += v;
    let gained = 0;
    while (player.xp >= player.xpNeed) {
      player.xp -= player.xpNeed; player.level++; gained++;
      player.xpNeed = Math.round(12 + 8 * (player.level - 1) + 1.2 * (player.level - 1) * (player.level - 1));
    }
    if (gained > 0) {
      recalcStats();
      healPlayer(player.maxHp * 0.12 * gained, true);
      sfx('levelup');
      burstParticles(player.x, player.y - 8, 18, '#ffe2a1', 150, { size: 3, glow: true });
      shockwave(player.x, player.y, 8, 52, '#ffe2a1', 0.4, 3);
      floatText('升级 Lv.' + player.level, player.x, player.y - 34, '#ffe2a1', 12);
      if (state === 'playing') toast('升级 Lv.' + player.level, '生命上限 +' + (8 * gained) + ' · 伤害 +' + (3 * gained) + '%（自动成长）', 'i-star');
    }
  }

  // ============================================================
  // 7. 掉落 / 拾取 / 受伤 / 结算
  // ============================================================
  function spawnPickup(type, x, y, value) {
    if (pickups.length > 280) return;
    const a = rand(TAU), sp = rand(40, 130);
    pickups.push({ type: type, x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, value: value || 1, age: 0, delay: 0.22, pull: false, dead: false, phase: rand(TAU) });
  }
  // 装备掉落物：以可视化道具形式弹出在地面上，先落地展示片刻，靠近后自动拾取
  function spawnLootItem(item, x, y, tier) {
    if (!item) return null;
    // 朝远离玩家的方向弹出，避免一出现就被瞬间吸走
    let a = rand(TAU);
    if (player) {
      const dx = x - player.x, dy = y - player.y;
      if (Math.hypot(dx, dy) > 2) a = Math.atan2(dy, dx) + rand(-0.85, 0.85);
    }
    const sp = rand(78, 128);
    const o = {
      type: 'loot', item: item, tier: tier || 'wood', x: x, y: y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, value: 0, age: 0, delay: 0.72,
      pull: false, dead: false, phase: rand(TAU)
    };
    pickups.push(o);
    return o;
  }
  function dropLoot(x, y, e, noDrop) {
    if (noDrop) return;
    const f = map ? map.floor : 1;
    const goldRoll = () => Math.round(rand(2, 5) * (1 + 0.12 * (f - 1)));
    if (e.elite) {
      for (let i = 0; i < 4; i++) spawnPickup('xp', x + rand(-12, 12), y + rand(-12, 12), Math.max(1, Math.round(e.xp / 4)));
      if (Math.random() < 0.35) spawnPickup('heart', x, y, 0.16);
      const coins = 1 + (Math.random() < 0.45 ? 1 : 0);
      for (let i = 0; i < coins; i++) spawnPickup('gold', x + rand(-9, 9), y + rand(-9, 9), Math.round(rand(4, 7) * (1 + 0.12 * (f - 1))));
      return;
    }
    const n = 1 + (Math.random() < 0.35 ? 1 : 0);
    for (let i = 0; i < n; i++) spawnPickup('xp', x + rand(-8, 8), y + rand(-8, 8), Math.max(1, Math.round(e.xp / n)));
    if (Math.random() < 0.05) spawnPickup('heart', x, y, 0.16);
    if (Math.random() < 0.55) spawnPickup('gold', x + rand(-7, 7), y + rand(-7, 7), goldRoll());
  }
  function openChest(ch) {
    if (!ch || ch.opened) return false;
    const kind = ch.kind || 'wood';
    const floor = map ? map.floor : 1;
    // 金宝箱与银宝箱都需要消耗 1 把钥匙开启
    if (kind === 'gold' || kind === 'silver') {
      if (!run || (run.keys || 0) <= 0) {
        if (!ch.warnT || ch.warnT <= 0) {
          ch.warnT = 1.8;
          floatText('需要钥匙', ch.x, ch.y - 28, '#ffd166', 11);
          sfx('locked');
          const cname = kind === 'gold' ? '金宝箱' : '银宝箱';
          if (state === 'playing') toast(cname + '已上锁', '需要钥匙才能开启：普通宝箱有概率掉落，流浪商人偶尔出售', 'i-lock');
        }
        return false;
      }
      run.keys = Math.max(0, (run.keys || 0) - 1);
      floatText('消耗钥匙', ch.x, ch.y - 40, '#ffe2a1', 10);
    }
    ch.opened = true;
    const goldCol = kind === 'gold' ? '#ffd166' : kind === 'silver' ? '#cfe6ff' : '#f2c46b';
    sfx('chest');
    burstParticles(ch.x, ch.y - 8, 24, goldCol, 150, { size: 3, glow: true });
    shockwave(ch.x, ch.y, 8, kind === 'wood' ? 48 : 64, goldCol, 0.42, 3);
    let gained = 0, item = null;
    if (kind === 'gold') {
      gained = addGold(Math.round(rand(30, 48) * (1 + 0.15 * (floor - 1))), false, ch.x, ch.y);
      item = rollItem(floor, { rarity: Math.random() < 0.7 ? 'epic' : 'rare' });
    } else if (kind === 'silver') {
      gained = addGold(Math.round(rand(16, 26) * (1 + 0.15 * (floor - 1))), false, ch.x, ch.y);
      item = rollItem(floor, { rarity: Math.random() < 0.32 ? 'epic' : 'rare' });
      if (Math.random() < SILVER_KEY_CHEST_CHANCE) spawnPickup('key', ch.x + rand(-10, 10), ch.y + rand(-10, 10), 1);
    } else {
      gained = addGold(Math.round(rand(8, 15) * (1 + 0.15 * (floor - 1))), false, ch.x, ch.y);
      // 普通木箱仅 5% 概率掉落装备
      if (Math.random() < 0.05) item = rollItem(floor, {});
      // 普通箱子较低概率爆出钥匙
      if (Math.random() < KEY_CHEST_CHANCE) spawnPickup('key', ch.x + rand(-10, 10), ch.y + rand(-10, 10), 1);
    }
    if (gained > 0) floatText('+' + gained + ' 金币', ch.x, ch.y - 24, '#ffd166', 11);
    if (item) spawnLootItem(item, ch.x, ch.y - 2, kind);
    updateHud();
    return true;
  }

  function hurtPlayer(dmg, srcX, srcY) {
    if (!player || player.dead || state !== 'playing') return;
    if (player.invuln > 0) return;
    const real = Math.max(1, dmg * stats.damageTakenMult);
    player.hp -= real;
    player.invuln = stats.invulnTime;
    player.hitFlash = 0.22;
    flashRed = Math.max(flashRed, 0.35);
    shake(6 + Math.min(7, real * 0.22));
    sfx('hurt');
    floatText('-' + Math.round(real), player.x, player.y - 24, '#ff6b7a', 12);
    burstParticles(player.x, player.y, 10, '#ff5d73', 170, { size: 3 });
    if (srcX !== undefined) {
      const a = Math.atan2(player.y - srcY, player.x - srcX);
      player.kx += Math.cos(a) * 190; player.ky += Math.sin(a) * 190;
    }
    if (stats.thornsDmg > 0) {
      shockwave(player.x, player.y, 12, 88, '#ff8fb0', 0.3, 3);
      const list = enemies.slice();
      for (const e of list) {
        if (e.dead || e.spawnT > 0.25) continue;
        const d = dist(player.x, player.y, e.x, e.y);
        if (d < 88 + e.r) {
          const a = Math.atan2(e.y - player.y, e.x - player.x);
          damageEnemy(e, stats.thornsDmg, { kx: Math.cos(a) * 220, ky: Math.sin(a) * 220, color: '#ff8fb0', noBurst: false });
        }
      }
    }
    if (player.hp <= 0) { player.hp = 0; endRun(); }
    updateHud();
  }

  function endRun() {
    if (state === 'gameover' || !player) return;
    player.dead = true;
    hideBanner();
    setState('gameover');
    const raw = Math.floor(run.soulsTotal / 6) + Math.floor(run.time / 25) + run.floor * 14 + Math.floor(run.kills * 0.4);
    const earned = Math.max(1, raw);
    const prevBest = meta.bestFloor;
    meta.crystals += earned;
    meta.runs += 1;
    meta.totalKills += run.kills;
    meta.bestFloor = Math.max(meta.bestFloor, run.floor);
    meta.bestKills = Math.max(meta.bestKills, run.kills);
    saveMeta();
    els.goTitle.textContent = run.floor >= 3 ? '陨落于第 ' + run.floor + ' 层' : '魂归地牢';
    els.goSub.textContent = run.floor > prevBest && prevBest > 0
      ? '你刷新了最深层数纪录，带回的魂晶可在英雄列表中解锁新英雄。'
      : '你的灵魂留在了第 ' + run.floor + ' 层 · ' + (map ? map.theme.name : '') + '，下次走得更深。';
    els.goNew.classList.toggle('is-hidden', !(prevBest > 0 && run.floor > prevBest));
    els.goFloor.textContent = '第 ' + run.floor + ' 层';
    els.goTime.textContent = mmss(run.time);
    els.goKills.textContent = String(run.kills);
    els.goLevel.textContent = 'Lv.' + player.level;
    els.goGold.textContent = String(run.goldEarned);
    els.goCrystals.textContent = '+' + earned;
    els.goBuild.innerHTML = buildChipsHTML();
    els.gameover.classList.remove('is-hidden');
    els.inventory.classList.add('is-hidden');
    closeMenuSubModals();
    sfx('gameover');
    updateHud();
  }

  function pauseGame() {
    if (state !== 'playing') return;
    setState('paused');
    els.pauseFloor.textContent = '第 ' + run.floor + ' 层';
    els.pauseTime.textContent = mmss(run.time);
    els.pauseKills.textContent = String(run.kills);
    els.pauseLevel.textContent = 'Lv.' + player.level;
    els.pauseBuild.innerHTML = buildChipsHTML();
    els.pause.classList.remove('is-hidden');
    sfx('click');
  }
  function resumeGame() {
    if (state !== 'paused') return;
    els.pause.classList.add('is-hidden');
    setState('playing');
    sfx('click');
  }
  function goHome() {
    if (player) player.dead = true;
    hideBanner(); clearToasts();
    els.pause.classList.add('is-hidden'); els.gameover.classList.add('is-hidden');
    els.inventory.classList.add('is-hidden');
    closeMenuSubModals();
    els.hud.classList.add('is-hidden');
    els.menu.classList.remove('is-hidden');
    els.menuLeft.scrollTop = 0;
    setState('menu');
    refreshMenu();
    initMenuScene();
    sfx('click');
  }

  function scaleForFloor(floor) {
    const f = floor - 1;
    return { hp: 1 + 0.30 * f + 0.035 * f * f, dmg: 1 + 0.17 * f, speed: 1 + Math.min(0.32, 0.03 * f), xp: 1 + 0.22 * f };
  }
  function enemyPool(floor) {
    if (floor <= 1) return [['slime', 4], ['bat', 3], ['skeleton', 2]];
    const pool = [['slime', 2.6], ['bat', 2.4], ['skeleton', 3]];
    pool.push(['archer', 2.2], ['bomber', 1.7]);
    if (floor >= 3) pool.push(['mage', 1.8], ['brute', 1.4]);
    return pool;
  }
  function findSpotInRoom(r, pad) {
    for (let i = 0; i < 24; i++) {
      const p = inRoomPos(r, (pad || 24) / TILE);
      if (!circleHitsWall(p.x, p.y, 14)) return p;
    }
    return { x: (r.cx + 0.5) * TILE, y: (r.cy + 0.5) * TILE };
  }

  function spawnEnemy(type, x, y, opts) {
    const def = ENEMY_DEFS[type]; if (!def) return null;
    opts = opts || {};
    const fl = map ? map.floor : 1;
    const sc = scaleForFloor(fl);
    const elite = !!opts.elite;
    const r = def.r * (elite ? 1.22 : 1);
    const hpMult = sc.hp * (elite ? 2.1 : 1) * (opts.hpMult || 1);
    const e = {
      id: nextEnemyId++, type: type, def: def, x: x, y: y, r: r,
      hp: Math.round(def.hp * hpMult), maxHp: Math.round(def.hp * hpMult),
      speed: def.speed * sc.speed * (elite ? 1.06 : 1) * rand(0.94, 1.06),
      dmg: def.dmg * sc.dmg * (elite ? 1.3 : 1),
      xp: def.xp * sc.xp * (elite ? 3 : 1),
      elite: elite, ai: def.ai, dead: false,
      spawnT: opts.spawnT === undefined ? 0.5 : opts.spawnT,
      hitFlash: 0, slowT: 0, slowFrac: 0, stunT: 0, kx: 0, ky: 0, attackCd: rand(0.2, 0.7), shootCd: rand(0.7, 1.9),
      windup: 0, windupKind: '', windupDur: 0, aimAngle: 0, state: 'chase', stateT: 0,
      lungeT: 0, lungeVx: 0, lungeVy: 0, lungeCd: rand(0.5, 1.8),
      fuse: 0, slamCd: rand(0.6, 1.6), animT: rand(TAU), strafe: Math.random() < 0.5 ? 1 : -1, strafeT: rand(0.8, 2)
    };
    e.x = clamp(e.x, TILE + r, mapW * TILE - TILE - r);
    e.y = clamp(e.y, TILE + r, mapH * TILE - TILE - r);
    enemies.push(e);
    if (!opts.silentSpawn) {
      sfx('spawn');
      shockwave(e.x, e.y, 4, r * 2.4, '#b58cff', 0.4, 2);
    }
    return e;
  }

  function spawnBoss(type, x, y) {
    const def = ENEMY_DEFS[type];
    if (!def || !map) return null;
    const floor = map.floor;
    const sc = scaleForFloor(floor);
    const tier = Math.max(0, Math.floor(floor / BOSS_INTERVAL) - 1);
    // 后续轮次的首领在基础楼层成长上再略微增强
    const extra = 1 + Math.max(0, tier) * 0.12;
    const maxHp = Math.round(def.hp * sc.hp * extra);
    const boss = {
      id: nextEnemyId++, type: type, name: def.name, def: def, x: x, y: y, r: def.r,
      hp: maxHp, maxHp: maxHp,
      speed: def.speed * sc.speed * (1 + Math.min(0.2, tier * 0.04)),
      dmg: def.dmg * sc.dmg,
      xp: Math.round(def.xp * sc.xp),
      elite: false, isBoss: true, ai: def.ai, dead: false,
      spawnT: 0.9, hitFlash: 0, slowT: 0, slowFrac: 0, stunT: 0, kx: 0, ky: 0,
      attackCd: 1.0, shootCd: 1.5, windup: 0, windupKind: '', windupDur: 0, aimAngle: 0,
      state: 'chase', stateT: 0, lungeT: 0, lungeVx: 0, lungeVy: 0, lungeCd: 1.5,
      fuse: 0, slamCd: 1.5, animT: rand(TAU), strafe: 1, strafeT: 1.5,
      enraged: false, castCount: 0, abilityCd: 1.8, teleCd: 3.4,
      dashVx: 0, dashVy: 0, hitPlayerFlag: false, slamR: 0, spiralCd: 0, spiralAngle: 0
    };
    boss.x = clamp(boss.x, TILE + boss.r, mapW * TILE - TILE - boss.r);
    boss.y = clamp(boss.y, TILE + boss.r, mapH * TILE - TILE - boss.r);
    enemies.push(boss);
    if (run) run.boss = boss;
    sfx('bossRoar');
    shake(10); flashRed = Math.max(flashRed, 0.28);
    shockwave(boss.x, boss.y, 14, 170, def.accent, 0.7, 6);
    burstParticles(boss.x, boss.y, 28, def.accent, 240, { size: 4, glow: true, lifeMult: 1.3 });
    updateBossBar();
    return boss;
  }

  function spawnInitialEnemies() {
    const m = map;
    const rooms = m.rooms.filter(r => r !== m.startRoom && !(m.isBossFloor && r === m.exitRoom));
    let budget = m.isBossFloor ? Math.min(10, 4 + Math.floor(m.floor / 2)) : Math.min(32, 11 + m.floor * 3);
    const spawnAtRoom = (r, forceEliteChance) => {
      const p = findSpotInRoom(r, 26);
      if (dist(p.x, p.y, m.startPos.x, m.startPos.y) < 190) return;
      const type = weightedPick(enemyPool(m.floor), x => x[1])[0];
      const elite = m.floor >= 2 && Math.random() < (forceEliteChance || Math.min(0.2, 0.06 + m.floor * 0.015));
      spawnEnemy(type, p.x, p.y, { spawnT: rand(0.35, 0.8), elite: elite, silentSpawn: Math.random() < 0.5 });
    };
    rooms.forEach(r => {
      if (budget <= 0) return;
      const n = Math.min(budget, randi(1, 3));
      budget -= n;
      for (let i = 0; i < n; i++) spawnAtRoom(r);
    });
    let guard = 0;
    while (budget > 0 && guard++ < 120) { budget--; spawnAtRoom(pick(rooms)); }
  }

  function enterFloor(floor, first) {
    run.floor = floor;
    map = generateMap(floor);
    colMap = map;
    flowDist = new Int16Array(mapW * mapH);
    computeFlow(map.startPos.x, map.startPos.y);
    run.runesTotal = map.runes.length; run.runesDone = 0; run.portalOpen = false; run.boss = null;
    run.spawnTimer = Math.max(5, 9 - floor * 0.3);
    enemies = []; projs = []; eprojs = []; hazards = []; pickups = []; particles = []; floatTexts = []; slashes = []; shockwaves = []; afterimages = []; runeBeams = [];
    traps = map.traps ? map.traps.slice() : [];
    player.x = map.startPos.x; player.y = map.startPos.y;
    player.kx = player.ky = 0;
    if (!first) { healPlayer(player.maxHp * 0.15, true); player.invuln = Math.max(player.invuln, 1.0); }
    cam.x = camTarget.x = player.x; cam.y = camTarget.y = player.y;
    spawnInitialEnemies();
    // 首领关卡：每位首领只生成一次（金币 / 经验 / 装备奖励见 killEnemy）
    const th = map.theme;
    if (map.isBossFloor) {
      spawnBoss(map.bossType, map.bossSpawn.x, map.bossSpawn.y);
      const bdef = ENEMY_DEFS[map.bossType];
      showBanner('第 ' + floor + ' 层 · 首领关卡', '击败首领「' + bdef.name + '」以开启传送门', 'danger', 3200);
    } else if (first) showBanner('第 ' + floor + ' 层 · ' + th.name, '激活 ' + run.runesTotal + ' 枚魂印，开启传送门', '', 2400);
    else showBanner('第 ' + floor + ' 层 · ' + th.name, '魂印 ' + run.runesTotal + ' 枚 · 前路更深', '', 2300);
    sfx('floor');
    updateHud();
  }

  function nextFloor() {
    const nf = run.floor + 1;
    sfx('portal');
    flashWhite = 0.6;
    enterFloor(nf, false);
  }

  function startRun() {
    ensureAudio();
    hideBanner();
    const hero = HERO_BY_ID[meta.hero] || HEROES[0];
    clearToasts();
    els.menu.classList.add('is-hidden'); els.pause.classList.add('is-hidden'); els.gameover.classList.add('is-hidden');
    els.inventory.classList.add('is-hidden');
    els.hud.classList.remove('is-hidden');
    player = {
      hero: hero, x: 0, y: 0, r: 11, hp: 0, maxHp: 0, level: 1, xp: 0, xpNeed: 12,
      aim: 0, faceX: 1, moving: false, walkT: 0, attackAnim: 0, attackAnimMax: 0.2, fireCd: 0, skillCd: 0, invuln: 0.8, hitFlash: 0,
      buffSwift: 0, buffCry: 0, dead: false, kx: 0, ky: 0, stepT: 0, regenAcc: 0, skillFlash: 0, lastMoveX: 1, lastMoveY: 0,
      skillSlot: 0, skillCdMax: 0,
      gear: { weapon: null, armor: null, trinket: null }, bag: []
    };
    stats = {};
    nextEnemyId = 1; nextItemUid = 1;
    recalcStats();
    player.hp = player.maxHp;
    // 初始金币方便在找到第一位商人时就能买下一件普通装备
    run = { floor: 1, time: 0, kills: 0, souls: 0, soulsTotal: 0, runesDone: 0, runesTotal: 0, portalOpen: false, spawnTimer: 9, flowT: 0, gold: 25, goldEarned: 0, keys: 0, boss: null, bossKills: 0 };
    setUse(els.skillIcon, HERO_ICON[hero.id] || 'i-sword');
    refreshSkillUI();
    els.heroBadge.style.background = 'linear-gradient(145deg,' + hero.colors.cloth + ',' + hero.colors.body + ')';
    setUse(els.heroBadgeIcon, HERO_ICON[hero.id] || 'i-sword');
    setState('playing');
    enterFloor(1, true);
    sfx('portal');
  }

  /* ===== PART4 ===== */

  // ============================================================
  // 8. 战斗：玩家攻击 / 技能 / 伤害 / 击杀
  // ============================================================
  function rollCrit() { const crit = Math.random() < stats.crit; return { crit: crit, mult: crit ? stats.critMult : 1 }; }
  function setText(el, v) { v = String(v); if (el.textContent !== v) el.textContent = v; }

  function findNearestEnemy(x, y, maxD, needLoS) {
    let best = null, bd = maxD * maxD;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead || e.spawnT > 0.35) continue;
      const dx = e.x - x, dy = e.y - y, d2 = dx * dx + dy * dy;
      if (d2 < bd) { if (needLoS && !hasLOS(x, y, e.x, e.y)) continue; bd = d2; best = e; }
    }
    return best;
  }

  function breakCrate(c) {
    if (c.dead) return;
    c.dead = true;
    sfx('break');
    burstParticles(c.x, c.y - 4, 8, c.kind === 'pot' ? '#b58cff' : '#c9a06a', 130, { size: 3, grav: 240 });
    const r = Math.random();
    const f = map ? map.floor : 1;
    if (r < 0.55) { const n = randi(1, 2); for (let i = 0; i < n; i++) spawnPickup('xp', c.x, c.y, 2); }
    else if (r < 0.78) spawnPickup('gold', c.x, c.y, Math.round(rand(2, 5) * (1 + 0.10 * (f - 1))));
    else if (r < 0.88) spawnPickup('heart', c.x, c.y, 0.12);
  }

  // ---- 近战攻击击落飞行物 ----
  function shootDownProjectile(b, showText) {
    if (!b || b.dead) return false;
    b.dead = true;
    burstParticles(b.x, b.y, 6, '#ffe2a1', 150, { size: 2.4, lifeMult: 0.6, glow: true });
    burstParticles(b.x, b.y, 3, '#ffffff', 90, { size: 1.8, lifeMult: 0.5 });
    if (showText) floatText('击落', b.x, b.y - 12, '#ffe2a1', 9);
    return true;
  }
  function deflectProjectilesArc(px, py, aim, range, arc) {
    let count = 0;
    for (let i = 0; i < eprojs.length; i++) {
      const b = eprojs[i];
      if (b.dead) continue;
      const dx = b.x - px, dy = b.y - py, d = Math.hypot(dx, dy);
      if (d > range + 10 + b.r) continue;
      const ang = Math.atan2(dy, dx);
      const tol = arc / 2 + Math.atan2(b.r + 6, Math.max(1, d)) + 0.1;
      if (Math.abs(angDiff(aim, ang)) > tol) continue;
      if (shootDownProjectile(b, false)) count++;
    }
    if (count > 0) {
      sfx('deflect');
      floatText('击落 ×' + count, px, py - 36, '#ffe2a1', 11);
    }
    return count;
  }
  function deflectProjectilesRadius(px, py, radius) {
    let count = 0;
    const rr = radius + 12;
    for (let i = 0; i < eprojs.length; i++) {
      const b = eprojs[i];
      if (b.dead) continue;
      if (dist(b.x, b.y, px, py) > rr + b.r) continue;
      if (shootDownProjectile(b, false)) count++;
    }
    if (count > 0) {
      sfx('deflect');
      floatText('击落 ×' + count, px, py - 36, '#ffe2a1', 11);
    }
    return count;
  }
  function clearProjectilesAlong(ax, ay, bx, by, width) {
    let count = 0;
    const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy || 1;
    for (let i = 0; i < eprojs.length; i++) {
      const b = eprojs[i]; if (b.dead) continue;
      const t = clamp(((b.x - ax) * vx + (b.y - ay) * vy) / l2, 0, 1);
      const qx = ax + vx * t, qy = ay + vy * t;
      if (dist(b.x, b.y, qx, qy) > width + b.r) continue;
      if (shootDownProjectile(b, false)) count++;
    }
    if (count > 0) { sfx('deflect'); floatText('击落 ×' + count, bx, by - 36, '#ffe2a1', 11); }
    return count;
  }

  function doMelee() {
    const p = player, aim = p.aim;
    const range = stats.range, arc = stats.arc;
    p.attackAnimMax = clamp(1 / stats.rate * 0.75, 0.12, 0.28);
    p.attackAnim = p.attackAnimMax;
    sfx(p.hero.heavy ? 'swing' : 'slash');
    if (slashes.length > 18) slashes.shift();
    slashes.push({ x: p.x, y: p.y, angle: aim, range: range, arc: arc, life: 0.2, max: 0.2, color: p.hero.colors.accent, heavy: !!p.hero.heavy, dir: (slashes.length & 1) ? 1 : -1 });
    const list = enemies.slice();
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead || e.spawnT > 0.25) continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d > range + e.r * 0.85) continue;
      const ang = Math.atan2(dy, dx);
      const tol = arc / 2 + Math.atan2(e.r, Math.max(1, d)) * 0.75;
      if (Math.abs(angDiff(aim, ang)) > tol) continue;
      const roll = rollCrit();
      const kb = stats.knock * (e.elite ? 0.6 : 1);
      damageEnemy(e, stats.damage * roll.mult, { crit: roll.crit, kx: Math.cos(ang) * kb, ky: Math.sin(ang) * kb, srcX: p.x, srcY: p.y });
    }
    const crates = map.crates;
    for (let i = 0; i < crates.length; i++) {
      const c = crates[i];
      if (c.dead) continue;
      const dx = c.x - p.x, dy = c.y - p.y, d = Math.hypot(dx, dy);
      if (d <= range + 10 && Math.abs(angDiff(aim, Math.atan2(dy, dx))) <= arc / 2 + 0.3) breakCrate(c);
    }
    // 近战挥砍可以把扇形范围内的敌人飞行物击落
    deflectProjectilesArc(p.x, p.y, aim, range, arc);
    // 近战攻击也能击毁扇形范围内的机关
    for (let i = 0; i < traps.length; i++) {
      const t = traps[i];
      if (!t.active) continue;
      const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy);
      if (d <= range + t.size && Math.abs(angDiff(aim, Math.atan2(dy, dx))) <= arc / 2 + 0.3) damageTrap(t, stats.damage);
    }
    if (p.hero.heavy) shake(2.2);
  }

  function spawnPlayerProj(angle, opts) {
    opts = opts || {};
    const h = player.hero;
    const roll = opts.fixedRoll || rollCrit();
    const speed = opts.speed || h.projSpeed || 500;
    const life = opts.life || h.life || 1.1;
    const pr = {
      x: opts.x !== undefined ? opts.x : player.x + Math.cos(angle) * 14,
      y: opts.y !== undefined ? opts.y : player.y + Math.sin(angle) * 14 - 2,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, angle: angle,
      r: opts.r || (h.attack === 'orb' ? 9 : h.attack === 'fireball' ? 7 : 4.5),
      dmg: (opts.dmg !== undefined ? opts.dmg : stats.damage) * roll.mult, crit: roll.crit,
      life: life, maxLife: life,
      pierce: opts.pierce !== undefined ? opts.pierce : stats.extraPierce,
      type: opts.type || h.attack,
      explode: opts.explode !== undefined ? opts.explode : (h.explode || 0),
      aoeFrac: opts.aoeFrac !== undefined ? opts.aoeFrac : (h.aoeFrac || 0.6),
      hits: [], dead: false, phase: rand(TAU)
    };
    projs.push(pr);
    return pr;
  }

  function doRanged() {
    const h = player.hero;
    const n = 1 + stats.extraProj;
    const spread = h.attack === 'fireball' ? 0.16 : h.attack === 'dagger' ? 0.09 : 0.11;
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * spread + rand(-0.02, 0.02);
      spawnPlayerProj(player.aim + off);
    }
    player.attackAnimMax = clamp(1 / stats.rate * 0.6, 0.08, 0.2);
    player.attackAnim = player.attackAnimMax;
    if (h.attack === 'arrow') sfx('bow');
    else if (h.attack === 'dagger') sfx('dagger');
    else sfx('magic');
    burstParticles(player.x + Math.cos(player.aim) * 16, player.y - 3 + Math.sin(player.aim) * 16, 3, h.colors.glow, 90, { angle: player.aim, spread: 0.5, size: 2.4, glow: true, drag: 4 });
  }
  function attack() { if (stats.isMelee) doMelee(); else doRanged(); }

  function hitAoe(radius, mult, knock, opts) {
    opts = opts || {};
    const p = player;
    const list = enemies.slice();
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead || e.spawnT > 0.25) continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d > radius + e.r) continue;
      const ang = Math.atan2(dy, dx);
      const roll = rollCrit();
      const kb = knock * (e.elite ? 0.6 : 1);
      damageEnemy(e, stats.damage * mult * roll.mult, { crit: roll.crit, kx: Math.cos(ang) * kb, ky: Math.sin(ang) * kb, srcX: p.x, srcY: p.y, noBurst: opts.noBurst });
    }
    if (opts.deflect !== false) deflectProjectilesRadius(p.x, p.y, radius);
    if (opts.breakCrates !== false) {
      for (let i = 0; i < map.crates.length; i++) {
        const c = map.crates[i];
        if (!c.dead && dist(c.x, c.y, p.x, p.y) < radius + 14) breakCrate(c);
      }
    }
    if (opts.breakTraps !== false) damageTrapsInRadius(p.x, p.y, radius, stats.damage * Math.max(0.8, mult * 0.6));
  }

  function castSkill() {
    if (state !== 'playing' || !player || player.dead) return;
    const p = player;
    if (p.skillCd > 0) return;
    const id = p.hero.skill.id;
    const dmgBase = stats.damage;
    p.skillCd = p.hero.skill.cd * stats.skillCdMult;
    p.skillCdMax = p.skillCd;
    p.skillFlash = 0.45;
    p.invuln = Math.max(p.invuln, 0.25);
    switch (id) {
      case 'whirl': {
        p.invuln = Math.max(p.invuln, 0.6);
        sfx('whirl');
        hitAoe(94, 1.6, 340);
        shockwave(p.x, p.y, 14, 100, p.hero.colors.accent, 0.4, 5);
        burstParticles(p.x, p.y, 20, p.hero.colors.accent, 220, { size: 3, glow: true });
        shake(6);
        break;
      }
      case 'swiftVolley': {
        p.buffSwift = 3.0;
        recalcStats();
        sfx('skill');
        const n = 7 + Math.min(3, stats.extraProj);
        for (let i = 0; i < n; i++) {
          const off = lerp(-0.62, 0.62, n === 1 ? 0.5 : i / (n - 1));
          spawnPlayerProj(p.aim + off, { type: 'arrow', speed: 560 });
        }
        sfx('bow');
        burstParticles(p.x, p.y - 2, 16, '#b8ff9e', 180, { angle: p.aim, spread: 0.6, size: 3, glow: true });
        toast('疾风连射', '攻速翻倍 · 箭矢穿透 +1（3 秒）', 'i-bow');
        break;
      }
      case 'flameNova': {
        sfx('nova');
        hitAoe(104, 1.5, 280);
        const n = 14;
        for (let i = 0; i < n; i++) {
          const a = i / n * TAU + rand(-0.06, 0.06);
          spawnPlayerProj(a, { type: 'fireball', x: p.x + Math.cos(a) * 16, y: p.y + Math.sin(a) * 16, speed: 340, r: 7, dmg: dmgBase * 0.8, pierce: 0, life: 1.15, explode: 44, aoeFrac: 0.5 });
        }
        shockwave(p.x, p.y, 12, 112, '#ff9a3c', 0.45, 6);
        burstParticles(p.x, p.y, 26, '#ffb347', 250, { size: 4, glow: true });
        shake(7);
        p.invuln = Math.max(p.invuln, 0.4);
        break;
      }
      case 'warCry': {
        p.buffCry = 4.5;
        recalcStats();
        sfx('warcry');
        shockwave(p.x, p.y, 16, 190, '#ffb86b', 0.55, 6);
        deflectProjectilesRadius(p.x, p.y, 190);
        const list = enemies.slice();
        for (let i = 0; i < list.length; i++) {
          const e = list[i];
          if (e.dead || e.spawnT > 0.25) continue;
          const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
          if (d > 190 + e.r) continue;
          const ang = Math.atan2(dy, dx);
          const kb = 300 * (e.elite ? 0.5 : 1);
          e.stunT = Math.max(e.stunT, 1.4); e.slowT = Math.max(e.slowT, 2.4); e.slowFrac = Math.max(e.slowFrac, 0.6);
          e.kx += Math.cos(ang) * kb; e.ky += Math.sin(ang) * kb;
          floatText('震慑', e.x, e.y - e.r - 12, '#ffe2a1', 9);
        }
        burstParticles(p.x, p.y, 22, '#ffb86b', 240, { size: 3.5, glow: true });
        shake(8);
        toast('战吼', '伤害 +35% · 移速 +20%（4.5 秒）', 'i-axe');
        break;
      }
      case 'shadowStrike': {
        const ang = p.aim;
        sfx('dash');
        const hitSet = [];
        const startX = p.x, startY = p.y;
        let px = p.x, py = p.y;
        const step = 8, steps = Math.floor(184 / step);
        for (let i = 0; i < steps; i++) {
          const nx = px + Math.cos(ang) * step, ny = py + Math.sin(ang) * step;
          if (circleHitsWall(nx, ny, p.r * 0.82)) break;
          px = nx; py = ny;
          if (i % 3 === 0) afterimages.push({ x: px, y: py, aim: p.aim, hero: p.hero, life: 0.28, max: 0.28 });
          const list = enemies.slice();
          for (let j = 0; j < list.length; j++) {
            const e = list[j];
            if (e.dead || e.spawnT > 0.25 || hitSet.indexOf(e.id) >= 0) continue;
            if (dist(px, py, e.x, e.y) < 36 + e.r) {
              hitSet.push(e.id);
              const roll = rollCrit();
              const kb = 140;
              damageEnemy(e, dmgBase * 1.8 * roll.mult, { crit: roll.crit, kx: Math.cos(ang) * kb, ky: Math.sin(ang) * kb, srcX: px, srcY: py });
            }
          }
        }
        clearProjectilesAlong(startX, startY, px, py, 34);
        slashes.push({ x: px, y: py, angle: ang, range: 62, arc: 2.2, life: 0.22, max: 0.22, color: '#c9a6ff', heavy: false, dir: 1 });
        p.x = px; p.y = py; p.kx = p.ky = 0;
        p.invuln = Math.max(p.invuln, 0.55);
        burstParticles(px, py, 18, '#c9a6ff', 200, { size: 3, glow: true });
        shake(5);
        break;
      }
      case 'sanctuary': {
        sfx('holy');
        healPlayer(p.maxHp * 0.28, true);
        floatText('+' + Math.round(p.maxHp * 0.28), p.x, p.y - 26, '#7df2a8', 12);
        p.invuln = Math.max(p.invuln, 0.85);
        hitAoe(138, 1.6, 280);
        shockwave(p.x, p.y, 14, 146, '#ffe9a8', 0.55, 6);
        shockwave(p.x, p.y, 6, 105, '#fff6d6', 0.4, 3);
        burstParticles(p.x, p.y, 30, '#ffe9a8', 230, { size: 3.5, glow: true, lifeMult: 1.4 });
        flashWhite = Math.max(flashWhite, 0.14);
        shake(4);
        break;
      }
    }
    updateHud();
  }

  // 当前选中的技能（0 = 主技能，1 = 第二技能）
  function activeSkillDef() {
    if (!player) return null;
    const h = player.hero;
    return player.skillSlot === 1 && h.skill2 ? h.skill2 : h.skill;
  }
  function refreshSkillUI() {
    if (!player) return;
    const sk = activeSkillDef();
    if (!sk) return;
    if (els.skillName) els.skillName.textContent = sk.name;
    if (els.skillSlotTag) els.skillSlotTag.textContent = (player.skillSlot === 1 ? '技能 II' : '技能 I');
    if (els.skillBtn) els.skillBtn.title = sk.name + ' — ' + sk.desc + '（右键释放，← / → 切换技能）';
    if (els.skillSwitchBtn) els.skillSwitchBtn.setAttribute('aria-label', '切换技能：当前 ' + sk.name);
  }
  function toggleSkillSlot() {
    if (!player || !player.hero.skill2) return;
    player.skillSlot = player.skillSlot === 1 ? 0 : 1;
    refreshSkillUI();
    ensureAudio();
    const sk = activeSkillDef();
    sfx('click');
    toast('切换技能 · ' + sk.name, sk.desc, HERO_ICON[player.hero.id] || 'i-sword');
  }
  function castActiveSkill() {
    if (state !== 'playing' || !player || player.dead) return;
    if (player.skillSlot === 1) castAlternateSkill();
    else castSkill();
  }

  // 第二技能：每个英雄各有一个独立的副技能（右键释放当前选中的技能，← / → 切换）
  function castAlternateSkill() {
    if (state !== 'playing' || !player || player.dead) return;
    const p = player;
    if (p.skillCd > 0) return;
    const hero = p.hero;
    const s2 = hero.skill2;
    if (!s2) return;
    const id = s2.id;
    const dmgBase = stats.damage;
    p.skillCd = s2.cd * stats.skillCdMult;
    p.skillCdMax = p.skillCd;
    p.skillFlash = 0.45;
    p.invuln = Math.max(p.invuln, 0.25);
    switch (id) {
      case 'bladeWave': {
        const ang = p.aim;
        sfx('slash');
        spawnPlayerProj(ang, { type: 'wave', speed: 640, life: 0.78, r: 18, dmg: dmgBase * 1.8, pierce: 99, explode: 0 });
        clearProjectilesAlong(p.x, p.y, p.x + Math.cos(ang) * 170, p.y + Math.sin(ang) * 170, 44);
        slashes.push({ x: p.x, y: p.y, angle: ang, range: 78, arc: 1.4, life: 0.2, max: 0.2, color: p.hero.colors.accent, heavy: true, dir: 1 });
        shockwave(p.x, p.y, 10, 70, p.hero.colors.accent, 0.35, 4);
        burstParticles(p.x + Math.cos(ang) * 20, p.y + Math.sin(ang) * 20, 14, p.hero.colors.accent, 200, { angle: ang, spread: 0.5, size: 3, glow: true });
        shake(5);
        toast('裂空剑气', '贯穿剑气 · 斩落沿途飞行物', 'i-sword');
        break;
      }
      case 'piercingShot': {
        const ang = p.aim;
        sfx('skill'); sfx('bow');
        spawnPlayerProj(ang, { type: 'arrow', speed: 900, life: 1.05, r: 8, dmg: dmgBase * 1.5, pierce: 99, fixedRoll: { crit: true, mult: stats.critMult } });
        clearProjectilesAlong(p.x, p.y, p.x + Math.cos(ang) * 260, p.y + Math.sin(ang) * 260, 30);
        shockwave(p.x, p.y, 8, 56, '#b8ff9e', 0.3, 3);
        burstParticles(p.x + Math.cos(ang) * 16, p.y + Math.sin(ang) * 16, 12, '#b8ff9e', 220, { angle: ang, spread: 0.35, size: 3, glow: true });
        shake(4);
        toast('穿云箭', '必定暴击 · 穿透沿途所有敌人', 'i-bow');
        break;
      }
      case 'meteor': {
        const ang = p.aim;
        let tx = p.x + Math.cos(ang) * 150, ty = p.y + Math.sin(ang) * 150;
        for (let i = 15; i >= 1; i--) {
          const cx = p.x + Math.cos(ang) * 150 * i / 15, cy = p.y + Math.sin(ang) * 150 * i / 15;
          if (!circleHitsWall(cx, cy, 22)) { tx = cx; ty = cy; break; }
        }
        sfx('nova');
        explodeAt(tx, ty, 96, dmgBase * 2.0, { color: '#ff8a3c' });
        shockwave(tx, ty, 12, 112, '#ff9a3c', 0.5, 6);
        shockwave(tx, ty, 6, 76, '#ffe2a1', 0.32, 3);
        burstParticles(tx, ty, 36, '#ffb347', 300, { size: 4.5, glow: true });
        // 爆炸点附近的地面危险区以友方爆炸形式追加一次小范围余波（不伤害玩家）
        const list = enemies.slice();
        for (let i = 0; i < list.length; i++) {
          const e = list[i];
          if (e.dead || e.spawnT > 0.25) continue;
          if (dist(tx, ty, e.x, e.y) > 150 + e.r) continue;
          const a2 = Math.atan2(e.y - ty, e.x - tx);
          e.stunT = Math.max(e.stunT, 0.6);
          e.kx += Math.cos(a2) * 180; e.ky += Math.sin(a2) * 180;
        }
        shake(9);
        toast('陨火术', '在瞄准位置引爆陨石，大范围伤害并眩晕', 'i-flame');
        break;
      }
      case 'bullRush': {
        const ang = p.aim;
        sfx('dash');
        const hitSet = [];
        let px = p.x, py = p.y;
        const step = 8, steps = Math.floor(220 / step);
        for (let i = 0; i < steps; i++) {
          const nx = px + Math.cos(ang) * step, ny = py + Math.sin(ang) * step;
          if (circleHitsWall(nx, ny, p.r * 0.82)) break;
          px = nx; py = ny;
          if (i % 3 === 0) afterimages.push({ x: px, y: py, aim: p.aim, hero: p.hero, life: 0.26, max: 0.26 });
          const list = enemies.slice();
          for (let j = 0; j < list.length; j++) {
            const e = list[j];
            if (e.dead || e.spawnT > 0.25 || hitSet.indexOf(e.id) >= 0) continue;
            if (dist(px, py, e.x, e.y) < 38 + e.r) {
              hitSet.push(e.id);
              const roll = rollCrit();
              const kb = 340 * (e.elite ? 0.55 : 1);
              damageEnemy(e, dmgBase * 2.0 * roll.mult, { crit: roll.crit, kx: Math.cos(ang) * kb, ky: Math.sin(ang) * kb, srcX: px, srcY: py });
              if (!e.dead) { e.stunT = Math.max(e.stunT, 1.1); floatText('眩晕', e.x, e.y - e.r - 14, '#ffe2a1', 9); }
            }
          }
        }
        clearProjectilesAlong(p.x, p.y, px, py, 40);
        p.x = px; p.y = py; p.kx = p.ky = 0;
        p.invuln = Math.max(p.invuln, 0.6);
        shockwave(px, py, 10, 70, '#ffb86b', 0.35, 4);
        burstParticles(px, py, 20, '#ffb86b', 230, { size: 3.5, glow: true });
        shake(7);
        toast('蛮横冲锋', '向前猛冲 · 撞击眩晕并击退沿途敌人', 'i-axe');
        break;
      }
      case 'bladeStorm': {
        sfx('skill'); sfx('dagger');
        const n = 10;
        for (let i = 0; i < n; i++) {
          const a = p.aim + i / n * TAU;
          spawnPlayerProj(a, { type: 'dagger', speed: 540, life: 0.58, r: 5.5, dmg: dmgBase * 1.15, pierce: 2 });
        }
        shockwave(p.x, p.y, 10, 86, '#c9a6ff', 0.35, 4);
        burstParticles(p.x, p.y, 22, '#c9a6ff', 230, { size: 3, glow: true });
        p.invuln = Math.max(p.invuln, 0.35);
        shake(5);
        toast('千刃散', '向四周掷出一圈穿透短刃', 'i-dagger');
        break;
      }
      case 'holyLance': {
        const ang = p.aim;
        sfx('holy');
        spawnPlayerProj(ang, { type: 'holy', speed: 760, life: 0.95, r: 16, dmg: dmgBase * 1.9, pierce: 99, explode: 0 });
        clearProjectilesAlong(p.x, p.y, p.x + Math.cos(ang) * 250, p.y + Math.sin(ang) * 250, 46);
        shockwave(p.x, p.y, 10, 64, '#ffe9a8', 0.35, 4);
        burstParticles(p.x + Math.cos(ang) * 18, p.y + Math.sin(ang) * 18, 16, '#ffe9a8', 220, { angle: ang, spread: 0.4, size: 3, glow: true });
        p.invuln = Math.max(p.invuln, 0.4);
        shake(4);
        toast('圣光裁决', '贯穿圣光 · 击退敌人并斩落飞行物', 'i-halo');
        break;
      }
    }
    updateHud();
  }

  function checkPortal() {
    if (!map || run.portalOpen) return;
    const allRunes = run.runesDone >= run.runesTotal;
    const bossAlive = map.isBossFloor && run.boss && !run.boss.dead;
    if (allRunes && !bossAlive) {
      run.portalOpen = true; map.portal.open = true; map.portal.progress = 0;
      sfx('portalOpen');
      showBanner('传送门已开启', map.isBossFloor ? '首领已倒下，踏入漩涡前往下一层' : '踏入漩涡，前往更深的地牢', 'cool', 2600);
      shockwave(map.portal.x, map.portal.y, 10, 150, '#c9a6ff', 0.8, 5);
      burstParticles(map.portal.x, map.portal.y, 28, '#c9a6ff', 220, { size: 3.5, glow: true, lifeMult: 1.3 });
      updateHud();
    } else if (allRunes && bossAlive) {
      updateHud();
    }
  }

  // 开启魂印时在魂印周围生成完整的一圈敌人
  function spawnRuneRing(r) {
    const floor = map.floor;
    const count = Math.min(12, 6 + Math.floor(floor / 2));
    const baseAngle = rand(TAU);
    const ringR = 86 + Math.min(26, floor * 2);
    const pool = enemyPool(floor);
    const maxX = mapW * TILE - TILE, maxY = mapH * TILE - TILE;
    let spawned = 0;
    for (let i = 0; i < count; i++) {
      const a = baseAngle + i / count * TAU;
      let sx = 0, sy = 0, found = false;
      const radii = [ringR, ringR - 16, ringR - 32, ringR + 16, 50, 42];
      for (let k = 0; k < radii.length && !found; k++) {
        const rr = radii[k];
        const tx = r.x + Math.cos(a) * rr, ty = r.y + Math.sin(a) * rr;
        if (tx < TILE || ty < TILE || tx > maxX || ty > maxY) continue;
        if (!circleHitsWall(tx, ty, 14)) { sx = tx; sy = ty; found = true; }
      }
      if (!found) {
        const spot = findFreeSpotNear(r.x + Math.cos(a) * 60, r.y + Math.sin(a) * 60, 10, 44);
        sx = spot.x; sy = spot.y;
        if (circleHitsWall(sx, sy, 14)) continue;
      }
      const type = weightedPick(pool, x => x[1])[0];
      spawnEnemy(type, sx, sy, { spawnT: 0.55 + i * 0.025, silentSpawn: true });
      shockwave(sx, sy, 3, 24, '#b58cff', 0.36, 2.5);
      burstParticles(sx, sy, 4, '#b58cff', 90, { size: 2.5, glow: true, lifeMult: 0.6 });
      spawned++;
    }
    return spawned;
  }

  function activateRune(r) {
    if (r.active) return;
    r.active = true; r.progress = 1; run.runesDone++;
    sfx('runeDone');
    const accent = map.theme.accent;
    shockwave(r.x, r.y, 10, 120, accent, 0.55, 4);
    burstParticles(r.x, r.y, 26, accent, 190, { size: 3.5, glow: true, lifeMult: 1.4 });
    flashWhite = Math.max(flashWhite, 0.16);
    floatText('魂印激活 ' + run.runesDone + '/' + run.runesTotal, r.x, r.y - 34, '#ffe2a1', 12);
    // 激活魂印会惊动地牢：在魂印周围生成一圈敌人
    const n = spawnRuneRing(r);
    if (n > 0) {
      shockwave(r.x, r.y, 24, 128, '#b58cff', 0.6, 4);
      floatText('魂印守卫 ×' + n, r.x, r.y - 54, '#e0d0ff', 11);
      sfx('spawn');
    }
    checkPortal();
    updateHud();
  }

  // 找到玩家附近最近的未开启宝箱
  function nearestClosedChest(maxDist) {
    if (!map || !player) return null;
    let best = null, bd = maxDist === undefined ? 40 : maxDist;
    for (let i = 0; i < map.chests.length; i++) {
      const ch = map.chests[i];
      if (ch.opened) continue;
      const d = dist(player.x, player.y, ch.x, ch.y);
      if (d < bd) { bd = d; best = ch; }
    }
    return best;
  }
  function tryOpenNearestChest() {
    const ch = nearestClosedChest(40);
    if (ch) { openChest(ch); return true; }
    return false;
  }

  function updateInteractions(dt) {
    const p = player;
    // 走近流浪商人只做标记（不弹出窗口，装备展示在他下方，按数字键购买）
    if (map.shop) {
      const sh = map.shop;
      if (dist(p.x, p.y, sh.x, sh.y) < 86) sh.found = true;
    }
    for (let i = 0; i < map.chests.length; i++) {
      const ch = map.chests[i];
      if (ch.warnT > 0) ch.warnT -= dt;
      // 宝箱需要靠近后按空格键开启（不再自动开启）
    }
    for (let i = 0; i < map.runes.length; i++) {
      const r = map.runes[i];
      if (r.active) { r.progress = 0; continue; }
      if (dist(p.x, p.y, r.x, r.y) < 38) {
        if (r.progress === 0) sfx('rune');
        r.progress += dt / 0.85;
        if (Math.random() < dt * 14) addParticle(r.x + rand(-18, 18), r.y + rand(-10, 10), 0, -rand(24, 56), rand(0.4, 0.8), 2.5, map.theme.accent, { glow: true, drag: 1 });
        if (r.progress >= 1) activateRune(r);
      } else {
        r.progress = Math.max(0, r.progress - dt * 1.6);
      }
    }
    if (map.portal.open) {
      const po = map.portal;
      if (dist(p.x, p.y, po.x, po.y) < 34) {
        po.progress += dt / 0.8;
        if (Math.random() < dt * 16) addParticle(po.x + rand(-18, 18), po.y + rand(-18, 18), 0, -rand(30, 80), rand(0.5, 0.9), 3, '#c9a6ff', { glow: true, drag: 1 });
        if (po.progress >= 1) { nextFloor(); return; }
      } else po.progress = Math.max(0, po.progress - dt * 1.5);
    }
  }

  function updatePlayer(dt) {
    const p = player, h = p.hero;
    if (p.invuln > 0) p.invuln -= dt;
    if (p.hitFlash > 0) p.hitFlash -= dt;
    if (p.attackAnim > 0) p.attackAnim -= dt;
    if (p.fireCd > 0) p.fireCd -= dt;
    if (p.skillCd > 0) p.skillCd = Math.max(0, p.skillCd - dt);
    if (p.skillFlash > 0) p.skillFlash -= dt;
    if (p.buffSwift > 0) { p.buffSwift -= dt; if (p.buffSwift <= 0) { p.buffSwift = 0; toast('疾风连射', '效果结束', 'i-bow'); } }
    if (p.buffCry > 0) { p.buffCry -= dt; if (p.buffCry <= 0) p.buffCry = 0; }
    recalcStats();
    if (stats.regen > 0) {
      p.regenAcc += stats.regen * dt;
      if (p.regenAcc >= 1) { const n = Math.floor(p.regenAcc); p.regenAcc -= n; if (p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + n); }
    }
    // 移动
    let mx = 0, my = 0;
    if (joystick.active) { mx = joystick.dx; my = joystick.dy; }
    else {
      if (keys.has('KeyA')) mx -= 1;
      if (keys.has('KeyD')) mx += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
    }
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    p.moving = ml > 0.08;
    if (p.moving) {
      p.lastMoveX = mx / (ml || 1); p.lastMoveY = my / (ml || 1);
      p.walkT += dt * (stats.speed / 42);
      p.stepT -= dt;
      if (p.stepT <= 0) {
        p.stepT = 0.24;
        addParticle(p.x + rand(-4, 4), p.y + 9, rand(-8, 8), -rand(4, 14), 0.35, 2.5, 'rgba(200,190,170,.35)', { drag: 2 });
      }
    }
    moveWithWalls(p, mx * stats.speed * dt + p.kx * dt, my * stats.speed * dt + p.ky * dt, p.r);
    p.kx *= Math.exp(-dt * 7); p.ky *= Math.exp(-dt * 7);
    // 瞄准
    if (isTouch) {
      const tgt = findNearestEnemy(p.x, p.y, 560, true);
      if (tgt) p.aim = Math.atan2(tgt.y - p.y, tgt.x - p.x);
      else if (p.moving) p.aim = Math.atan2(my, mx);
    } else {
      updateMouseWorld();
      const adx = mouse.wx - p.x, ady = mouse.wy - p.y;
      if (adx * adx + ady * ady > 16) p.aim = Math.atan2(ady, adx);
    }
    p.faceX = Math.cos(p.aim) >= 0 ? 1 : -1;
    // 攻击
    const wantAttack = isTouch ? true : (mouse.down || keys.has('KeyJ'));
    if (wantAttack && p.fireCd <= 0 && !p.dead) {
      attack();
      p.fireCd = 1 / stats.rate;
    }
    updateInteractions(dt);
  }

  // ---------- 敌人弹药 / 危险区 / 爆炸 ----------
  function addEnemyProjectile(x, y, angle, speed, dmg, opts) {
    opts = opts || {};
    eprojs.push({
      x: x, y: y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, angle: angle,
      r: opts.r || 5, dmg: dmg, life: opts.life || 3.4, maxLife: opts.life || 3.4,
      type: opts.type || 'orb', homing: opts.homing || 0, dead: false, phase: rand(TAU), age: 0
    });
  }
  function addHazard(x, y, radius, delay, dmg, kind) {
    hazards.push({ x: x, y: y, r: radius, delay: delay, max: delay, dmg: dmg, kind: kind || 'mortar', dead: false, phase: rand(TAU) });
  }
  function enemyExplode(x, y, radius, dmg, color) {
    const col = color || '#ff8a3c';
    shockwave(x, y, 8, radius, col, 0.4, 4);
    burstParticles(x, y, 20, col, 230, { size: 4, glow: true });
    sfx('explode');
    shake(Math.min(8, 3 + radius * 0.05));
    if (dist(player.x, player.y, x, y) < radius + player.r * 0.4) hurtPlayer(dmg, x, y);
    for (let i = 0; i < map.crates.length; i++) { const c = map.crates[i]; if (!c.dead && dist(c.x, c.y, x, y) < radius + 8) breakCrate(c); }
  }
  function explodeAt(x, y, radius, dmg, opts) {
    opts = opts || {};
    const color = opts.color || '#ffb347';
    shockwave(x, y, 8, radius, color, 0.38, 4);
    burstParticles(x, y, 16, color, 220, { size: 3.5, glow: true });
    if (!opts.silent) sfx('explode');
    const list = enemies.slice();
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.dead || e.spawnT > 0.25) continue;
      if (opts.exclude && opts.exclude.indexOf(e.id) >= 0) continue;
      if (dist(x, y, e.x, e.y) > radius + e.r * 0.7) continue;
      const ang = Math.atan2(e.y - y, e.x - x);
      const roll = rollCrit();
      damageEnemy(e, dmg * roll.mult, { crit: roll.crit, kx: Math.cos(ang) * 140, ky: Math.sin(ang) * 140, srcX: x, srcY: y, noBurst: opts.noBurst, chain: opts.chain });
    }
    if (opts.breakCrates !== false) { for (let i = 0; i < map.crates.length; i++) { const c = map.crates[i]; if (!c.dead && dist(c.x, c.y, x, y) < radius + 10) breakCrate(c); } }
    if (opts.breakTraps !== false) damageTrapsInRadius(x, y, radius, dmg * (opts.trapDmgFrac === undefined ? 0.5 : opts.trapDmgFrac));
    if (!opts.silent) shake(Math.min(6, radius * 0.05));
  }

  function damageEnemy(e, amount, opts) {
    if (!e || e.dead || e.spawnT > 0.25) return;
    opts = opts || {};
    let dmg = amount;
    if ((e.elite || e.isBoss) && stats.giantMult > 1) dmg *= stats.giantMult;
    dmg = Math.max(1, Math.round(dmg));
    e.hp -= dmg;
    e.hitFlash = 0.11;
    floatText(dmg, e.x, e.y - e.r - 8, opts.crit ? '#ffd166' : '#ffffff', opts.crit ? 13 : 10);
    if (opts.kx !== undefined) {
      const kres = e.isBoss ? 0.12 : e.elite ? 0.55 : (e.type === 'brute' ? 0.35 : 1);
      e.kx += opts.kx * kres; e.ky += opts.ky * kres;
    }
    if (stats.slowFrac > 0 && !opts.noSlow) {
      const sf = stats.slowFrac * (e.isBoss ? 0.5 : e.type === 'brute' ? 0.5 : 1);
      e.slowT = Math.max(e.slowT, 1.2); e.slowFrac = Math.max(e.slowFrac, sf);
    }
    sfx(opts.crit ? 'crit' : 'hit');
    if (particles.length < 560) burstParticles(e.x, e.y, opts.crit ? 7 : 4, opts.crit ? '#ffe2a1' : (e.def.color || '#ffb3b3'), opts.crit ? 200 : 140, { size: 2.6, lifeMult: 0.6 });
    if (e.hp <= 0) killEnemy(e, opts);
  }

  function killEnemy(e, opts) {
    if (e.dead) return;
    e.dead = true;
    opts = opts || {};
    const def = e.def;
    if (!opts.noCount) run.kills++;
    if (stats.lifesteal > 0 && !opts.noHeal) {
      const before = player.hp;
      player.hp = Math.min(player.maxHp, player.hp + stats.lifesteal);
      if (player.hp - before >= 1) floatText('+' + Math.round(player.hp - before), player.x, player.y - 18, '#7df2a8', 9);
    }
    if (e.isBoss) {
      if (run.boss === e) run.boss = null;
      run.bossKills = (run.bossKills || 0) + 1;
      sfx('bossDie');
      flashWhite = Math.max(flashWhite, 0.42); shake(16);
      shockwave(e.x, e.y, 16, 260, def.accent, 0.9, 8);
      shockwave(e.x, e.y, 8, 160, '#ffffff', 0.6, 4);
      for (let i = 0; i < 6; i++) burstParticles(e.x + rand(-20, 20), e.y + rand(-20, 20), 16, i % 2 ? def.accent : '#ffe2a1', 300, { size: 4, glow: true, lifeMult: 1.8 });
      // 清理首领残留的弹幕与地面危险区，让玩家安心拾取奖励
      for (let i = 0; i < eprojs.length; i++) eprojs[i].dead = true;
      for (let i = 0; i < hazards.length; i++) hazards[i].dead = true;
      dropLoot(e.x, e.y, e, opts.noDrop);
      const f = map ? map.floor : 1;
      for (let i = 0; i < 6; i++) spawnPickup('gold', e.x + rand(-16, 16), e.y + rand(-16, 16), Math.round(rand(8, 14) * (1 + 0.15 * (f - 1))));
      for (let i = 0; i < 8; i++) spawnPickup('xp', e.x + rand(-18, 18), e.y + rand(-18, 18), Math.max(1, Math.round(e.xp / 8)));
      const reward = rollItem(f, { rarity: f >= 6 ? 'epic' : 'rare' });
      if (reward) acquireItem(reward, { from: 'boss' });
      showBanner('首领已讨伐', '「' + (e.name || def.name) + '」倒下了 · 传送门已开启', 'cool', 2800);
      checkPortal();
      updateBossBar();
      updateHud();
      return;
    }
    sfx('kill');
    burstParticles(e.x, e.y, 10, def.color, 160, { size: 3, lifeMult: 0.8 });
    burstParticles(e.x, e.y, 5, def.color2, 110, { size: 2.5, lifeMult: 1.1 });
    dropLoot(e.x, e.y, e, opts.noDrop);
    if (!opts.noBurst && stats.boomChance > 0 && Math.random() < stats.boomChance) {
      const chain = (opts.chain || 0) + 1;
      if (chain <= 3) explodeAt(e.x, e.y, 80, stats.boomDmg, { exclude: [e.id], color: '#ffb86b', chain: chain, silent: false });
    }
  }

  function updateBossBar() {
    if (!els.bossBar) return;
    const b = run && run.boss;
    if (!b || b.dead) { els.bossBar.classList.add('is-hidden'); return; }
    els.bossBar.classList.remove('is-hidden');
    setText(els.bossName, b.enraged ? ((b.name || b.def.name) + ' · 狂暴') : (b.name || b.def.name));
    els.bossFill.style.width = (clamp(b.hp / b.maxHp, 0, 1) * 100).toFixed(1) + '%';
    setText(els.bossHpText, Math.max(0, Math.ceil(b.hp / b.maxHp * 100)) + '%');
  }

  let hudPipsTotal = -1;
  function updateHud() {
    if (!player || !run || !map) return;
    const hpFrac = clamp(player.hp / player.maxHp, 0, 1);
    els.hpFill.style.width = (hpFrac * 100).toFixed(1) + '%';
    setText(els.hpText, Math.max(0, Math.ceil(player.hp)) + ' / ' + Math.round(player.maxHp));
    els.hpBar.classList.toggle('is-low', hpFrac < 0.3);
    setText(els.levelBadge, 'Lv.' + player.level);
    els.xpFill.style.width = (clamp(player.xp / player.xpNeed, 0, 1) * 100).toFixed(1) + '%';
    setText(els.xpText, Math.floor(player.xp) + ' / ' + player.xpNeed);
    setText(els.floorLabel, '第 ' + run.floor + ' 层 · ' + map.theme.name + (map.isBossFloor ? ' · 首领关卡' : ''));
    setText(els.runeText, map.isBossFloor ? '首领关卡' : ('魂印 ' + run.runesDone + ' / ' + run.runesTotal));
    if (hudPipsTotal !== run.runesTotal) {
      hudPipsTotal = run.runesTotal;
      let html = '';
      for (let i = 0; i < run.runesTotal; i++) html += '<span class="pip"></span>';
      els.runePips.innerHTML = html;
    }
    const pipsEls = els.runePips.children;
    for (let i = 0; i < pipsEls.length; i++) { const want = 'pip' + (i < run.runesDone ? ' on' : ''); if (pipsEls[i].className !== want) pipsEls[i].className = want; }
    setText(els.timeText, mmss(run.time));
    setText(els.killsText, run.kills);
    setText(els.goldText, run.gold);
    if (els.keyText) setText(els.keyText, String(run.keys || 0));
    let obj, hot = false;
    if (map.isBossFloor && run.boss && !run.boss.dead) {
      obj = '击败首领「' + (run.boss.name || run.boss.def.name) + '」，开启传送门'; hot = true;
    } else if (run.portalOpen) { obj = '传送门已开启！踏入漩涡前往下一层'; hot = true; }
    else if (map.isBossFloor) { obj = '首领已倒下，踏入传送门前往下一层'; hot = true; }
    else obj = '寻找并激活所有魂印（' + run.runesDone + '/' + run.runesTotal + '），开启传送门';
    if (!map.isBossFloor && map.shop && !map.shop.found) obj += ' · 找流浪商人买装备';
    setText(els.objectiveText, obj);
    els.objectiveText.classList.toggle('is-hot', hot);
    const cdFrac = (player.skillCdMax || stats.skillCdMax) > 0 ? clamp(player.skillCd / (player.skillCdMax || stats.skillCdMax), 0, 1) : 0;
    els.skillBtn.style.setProperty('--cd', cdFrac.toFixed(3));
    const cooling = player.skillCd > 0.05;
    if (els.skillBtn.classList.contains('is-cooling') !== cooling) {
      els.skillBtn.classList.toggle('is-cooling', cooling);
      els.skillBtn.classList.toggle('is-ready', !cooling);
    }
    setText(els.skillCd, cooling ? (player.skillCd >= 1 ? String(Math.ceil(player.skillCd)) : player.skillCd.toFixed(1)) : '');
    if (els.interactBtn) {
      const touchOn = isTouch || document.body.classList.contains('show-touch');
      els.interactBtn.classList.toggle('is-hidden', !(touchOn && !!nearestClosedChest(44)));
    }
    updateBossBar();
  }

  /* ===== PART5 ===== */

  // ============================================================
  // 9. 敌人 AI / 首领 / 弹幕 / 危险区
  // ============================================================
  function stepEnemy(e, vx, vy, dt) {
    moveWithWalls(e, vx * dt + e.kx * dt, vy * dt + e.ky * dt, e.r);
    const f = Math.exp(-dt * 6.5);
    e.kx *= f; e.ky *= f;
  }
  function chaseVec(e, speed, dt) {
    const p = player;
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    if (d < 250 && hasLOS(e.x, e.y, p.x, p.y)) stepEnemy(e, dx / d * speed, dy / d * speed, dt);
    else if (flowVec(e.x, e.y, _fv)) stepEnemy(e, _fv.x * speed, _fv.y * speed, dt);
    else stepEnemy(e, dx / d * speed, dy / d * speed, dt);
  }
  function contactDamage(e, mult) {
    if (e.attackCd > 0) return;
    const p = player;
    if (dist(e.x, e.y, p.x, p.y) < e.r + p.r + 2) {
      hurtPlayer(e.dmg * (mult || 1), e.x, e.y);
      e.attackCd = 0.85;
    }
  }

  function startBossAbility(e) {
    const p = player;
    const d = dist(e.x, e.y, p.x, p.y);
    e.aimAngle = Math.atan2(p.y - e.y, p.x - e.x);
    e.castCount++;
    if (e.ai === 'bossKnight') {
      if (d < 128) { e.state = 'wind'; e.stateT = 0.6; e.windupKind = 'bossSlam'; e.slamR = 118 + (e.enraged ? 18 : 0); }
      else if (e.enraged && e.castCount % 3 === 0) { e.state = 'wind'; e.stateT = 0.5; e.windupKind = 'bossSummon'; }
      else if (d < 470) { e.state = 'wind'; e.stateT = 0.62; e.windupKind = 'bossDash'; }
      else { e.state = 'wind'; e.stateT = 0.45; e.windupKind = 'bossFan'; }
    } else if (e.ai === 'bossGolem') {
      const r = Math.random();
      if (d < 142) { e.state = 'wind'; e.stateT = 0.65; e.windupKind = 'bossSlam'; e.slamR = 132 + (e.enraged ? 16 : 0); }
      else if (e.castCount % 4 === 0) { e.state = 'wind'; e.stateT = 0.55; e.windupKind = 'bossSummon'; }
      else if (r < 0.4) { e.state = 'wind'; e.stateT = 0.42; e.windupKind = 'bossRing'; }
      else if (r < 0.78) { e.state = 'wind'; e.stateT = 0.42; e.windupKind = 'bossMortar'; }
      else { e.state = 'wind'; e.stateT = 0.5; e.windupKind = 'bossSummon'; }
    } else {
      const r = Math.random();
      if (e.castCount % 4 === 0) { e.state = 'wind'; e.stateT = 0.5; e.windupKind = 'bossSummon'; }
      else if (r < 0.36) { e.state = 'wind'; e.stateT = 0.32; e.windupKind = 'bossSpiral'; }
      else if (r < 0.68) { e.state = 'wind'; e.stateT = 0.45; e.windupKind = 'bossHoming'; }
      else { e.state = 'wind'; e.stateT = 0.42; e.windupKind = 'bossRing'; }
    }
  }

  function executeBossAction(e) {
    const p = player, def = e.def, kind = e.windupKind;
    const ang = Math.atan2(p.y - e.y, p.x - e.x);
    if (kind === 'bossSlam') {
      const rad = e.slamR || 120;
      shockwave(e.x, e.y, 12, rad + 10, def.accent, 0.45, 6);
      burstParticles(e.x, e.y, 22, def.accent, 260, { size: 4, glow: true });
      sfx('bossSlam'); shake(9);
      if (dist(p.x, p.y, e.x, e.y) < rad + p.r * 0.4) hurtPlayer(e.dmg * 1.1, e.x, e.y);
      for (let i = 0; i < map.crates.length; i++) { const c = map.crates[i]; if (!c.dead && dist(c.x, c.y, e.x, e.y) < rad) breakCrate(c); }
      e.state = 'chase'; e.abilityCd = e.enraged ? 1.4 : 2.2;
    } else if (kind === 'bossDash') {
      e.state = 'dash'; e.stateT = e.enraged ? 0.46 : 0.4; e.hitPlayerFlag = false;
      const sp = e.enraged ? 560 : 500;
      e.dashVx = Math.cos(e.aimAngle) * sp; e.dashVy = Math.sin(e.aimAngle) * sp;
      sfx('dash'); shake(4);
    } else if (kind === 'bossFan') {
      const n = e.enraged ? 10 : 7;
      for (let i = 0; i < n; i++) {
        const a = ang + lerp(-0.55, 0.55, n === 1 ? 0.5 : i / (n - 1));
        addEnemyProjectile(e.x, e.y, a, 215, e.dmg * 0.6, { type: 'bullet', r: 5.5, life: 4.0 });
      }
      sfx('enemyShoot'); e.state = 'chase'; e.abilityCd = e.enraged ? 1.3 : 2.1;
    } else if (kind === 'bossRing') {
      const n = e.enraged ? 20 : 14, base = rand(TAU);
      for (let i = 0; i < n; i++) addEnemyProjectile(e.x, e.y, base + i / n * TAU, 138, e.dmg * 0.55, { type: 'bullet', r: 5.5, life: 4.2 });
      sfx('enemyShoot'); shockwave(e.x, e.y, 8, 60, def.accent, 0.3, 3);
      e.state = 'chase'; e.abilityCd = e.enraged ? 1.35 : 2.1;
    } else if (kind === 'bossMortar') {
      const n = e.enraged ? 8 : 5;
      addHazard(p.x, p.y, 46, 0.95, e.dmg * 0.95, 'mortar');
      for (let i = 1; i < n; i++) {
        const a = rand(TAU), dd = i === 1 ? 0 : rand(46, 150);
        const hx = clamp(p.x + Math.cos(a) * dd + (i === 1 ? (player.lastMoveX || 0) * 70 : 0), TILE * 1.5, mapW * TILE - TILE * 1.5);
        const hy = clamp(p.y + Math.sin(a) * dd + (i === 1 ? (player.lastMoveY || 0) * 70 : 0), TILE * 1.5, mapH * TILE - TILE * 1.5);
        addHazard(hx, hy, 46, 0.95 + i * 0.08, e.dmg * 0.95, 'mortar');
      }
      sfx('bossSlam'); e.state = 'chase'; e.abilityCd = e.enraged ? 1.2 : 2.2;
    } else if (kind === 'bossSpiral') {
      e.state = 'spiral'; e.stateT = e.enraged ? 2.3 : 1.9; e.spiralCd = 0; e.spiralAngle = rand(TAU);
      sfx('magic');
    } else if (kind === 'bossHoming') {
      const n = e.enraged ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const a = ang + (i - (n - 1) / 2) * 0.5;
        addEnemyProjectile(e.x, e.y, a, 105, e.dmg * 0.6, { type: 'homing', r: 7, life: 4.2, homing: 1.8 });
      }
      sfx('magic'); e.state = 'chase'; e.abilityCd = e.enraged ? 1.4 : 2.2;
    } else if (kind === 'bossSummon') {
      const types = e.ai === 'bossGolem' ? ['bomber', 'bat', 'skeleton'] : (e.ai === 'bossLich' ? ['skeleton', 'bat', 'bat'] : ['bat', 'skeleton', 'skeleton']);
      const n = e.enraged ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const spot = findFreeSpotNear(e.x + (p.x - e.x) * 0.45, e.y + (p.y - e.y) * 0.45, 30, 110);
        if (circleHitsWall(spot.x, spot.y, 16)) continue;
        spawnEnemy(types[i % types.length], spot.x, spot.y, { spawnT: 0.5 });
      }
      sfx('bossRoar'); e.state = 'chase'; e.abilityCd = e.enraged ? 1.8 : 2.6;
    }
  }

  function updateBoss(e, dt, spdMul) {
    const p = player, def = e.def;
    if (!e.enraged && e.hp <= e.maxHp * 0.5) {
      e.enraged = true;
      showBanner('首领狂暴', e.name + ' 被激怒了！', 'danger', 1800);
      sfx('bossRoar'); shake(10); flashRed = Math.max(flashRed, 0.3);
      shockwave(e.x, e.y, 12, 170, def.accent, 0.6, 6);
      burstParticles(e.x, e.y, 26, def.accent, 240, { size: 4, glow: true });
      e.abilityCd = Math.min(e.abilityCd, 0.9);
    }
    if (e.state === 'spiral') {
      e.stateT -= dt; e.spiralCd -= dt;
      while (e.spiralCd <= 0 && e.stateT > 0) {
        e.spiralCd += e.enraged ? 0.075 : 0.09;
        const arms = e.enraged ? 5 : 4;
        for (let i = 0; i < arms; i++) addEnemyProjectile(e.x, e.y, e.spiralAngle + i / arms * TAU, 132, e.dmg * 0.55, { type: 'bullet', r: 5, life: 4.2 });
        e.spiralAngle += 0.21;
      }
      stepEnemy(e, 0, 0, dt);
      if (e.stateT <= 0) { e.state = 'chase'; e.abilityCd = e.enraged ? 1.7 : 2.4; }
      return;
    }
    if (e.state === 'wind') {
      e.stateT -= dt;
      stepEnemy(e, 0, 0, dt);
      if (e.stateT <= 0) { e.state = 'chase'; executeBossAction(e); }
      return;
    }
    if (e.state === 'dash') {
      e.stateT -= dt;
      stepEnemy(e, e.dashVx, e.dashVy, dt);
      if (Math.random() < dt * 40) addParticle(e.x + rand(-8, 8), e.y + rand(-8, 8), 0, 0, 0.25, 6, def.accent, { glow: true, drag: 1 });
      if (!e.hitPlayerFlag && dist(e.x, e.y, p.x, p.y) < e.r + p.r + 8) { e.hitPlayerFlag = true; hurtPlayer(e.dmg * 1.2, e.x, e.y); if (state !== 'playing') return; }
      if (e.stateT <= 0) { e.state = 'chase'; e.abilityCd = e.enraged ? 1.25 : 2.0; shockwave(e.x, e.y, 8, 70, def.accent, 0.3, 4); }
      return;
    }
    if (e.ai === 'bossLich') {
      e.teleCd -= dt;
      if (e.teleCd <= 0) {
        e.teleCd = e.enraged ? 3.0 : 4.2;
        const d = dist(e.x, e.y, p.x, p.y);
        if (d < 170 || Math.random() < 0.6) {
          burstParticles(e.x, e.y, 18, def.accent, 180, { size: 3.5, glow: true });
          const spot = findFreeSpotNear(p.x, p.y, 170, 250);
          if (!circleHitsWall(spot.x, spot.y, e.r * 0.9)) {
            e.x = spot.x; e.y = spot.y;
            burstParticles(e.x, e.y, 18, def.accent, 180, { size: 3.5, glow: true });
            shockwave(e.x, e.y, 6, 60, def.accent, 0.35, 3);
            sfx('spawn');
          }
        }
      }
    }
    chaseVec(e, e.speed * spdMul * (e.enraged ? 1.2 : 1), dt);
    contactDamage(e, 0.5);
    if (state !== 'playing') return;
    e.abilityCd -= dt;
    if (e.abilityCd <= 0) startBossAbility(e);
  }

  function updateEnemy(e, dt) {
    const p = player;
    e.animT += dt;
    if (e.spawnT > 0) { e.spawnT -= dt; return; }
    if (e.hitFlash > 0) e.hitFlash -= dt;
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowFrac = 0; }
    if (e.stunT > 0) { e.stunT -= dt; stepEnemy(e, 0, 0, dt); return; }
    if (e.attackCd > 0) e.attackCd -= dt;
    if (e.shootCd > 0) e.shootCd -= dt;
    if (e.lungeCd > 0) e.lungeCd -= dt;
    if (e.slamCd > 0) e.slamCd -= dt;
    const spdMul = (e.slowT > 0 ? 1 - e.slowFrac : 1) * (e.enraged ? 1.25 : 1);
    if (e.isBoss) { updateBoss(e, dt, spdMul); return; }
    switch (e.ai) {
      case 'chase': {
        chaseVec(e, e.speed * spdMul, dt);
        contactDamage(e, 1);
        break;
      }
      case 'erratic': {
        const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
        const wob = Math.sin(e.animT * 6.5) * 0.9;
        const ux = dx / d - dy / d * wob, uy = dy / d + dx / d * wob;
        const ul = Math.hypot(ux, uy) || 1;
        stepEnemy(e, ux / ul * e.speed * spdMul, uy / ul * e.speed * spdMul, dt);
        contactDamage(e, 1);
        break;
      }
      case 'skeleton': {
        if (e.lungeT > 0) {
          e.lungeT -= dt;
          stepEnemy(e, e.lungeVx * 340 * spdMul, e.lungeVy * 340 * spdMul, dt);
          contactDamage(e, 1.15);
          if (e.lungeT <= 0) e.attackCd = Math.max(e.attackCd, 0.35);
          return;
        }
        if (e.windup > 0) {
          e.windup -= dt;
          e.aimAngle = Math.atan2(p.y - e.y, p.x - e.x);
          stepEnemy(e, 0, 0, dt);
          if (e.windup <= 0) { e.lungeT = 0.28; e.lungeVx = Math.cos(e.aimAngle); e.lungeVy = Math.sin(e.aimAngle); }
          return;
        }
        const d = dist(e.x, e.y, p.x, p.y);
        if (d < 100 && d > 26 && e.lungeCd <= 0 && hasLOS(e.x, e.y, p.x, p.y)) {
          e.windup = 0.38; e.windupKind = 'lunge'; e.lungeCd = 2.5; e.aimAngle = Math.atan2(p.y - e.y, p.x - e.x);
          stepEnemy(e, 0, 0, dt);
          return;
        }
        chaseVec(e, e.speed * spdMul, dt);
        contactDamage(e, 1);
        break;
      }
      case 'archer': {
        const d = dist(e.x, e.y, p.x, p.y);
        const los = hasLOS(e.x, e.y, p.x, p.y);
        if (e.windup > 0) {
          e.windup -= dt;
          e.aimAngle = Math.atan2(p.y - e.y, p.x - e.x);
          stepEnemy(e, 0, 0, dt);
          if (e.windup <= 0) {
            addEnemyProjectile(e.x + Math.cos(e.aimAngle) * 12, e.y + Math.sin(e.aimAngle) * 12, e.aimAngle, 250, e.dmg, { type: 'arrow', r: 4, life: 3.0 });
            sfx('enemyShoot');
            e.shootCd = rand(1.7, 2.3);
          }
          return;
        }
        if (e.shootCd <= 0 && los && d < 440) { e.windup = 0.36; e.windupKind = 'shoot'; e.aimAngle = Math.atan2(p.y - e.y, p.x - e.x); stepEnemy(e, 0, 0, dt); return; }
        e.strafeT -= dt; if (e.strafeT <= 0) { e.strafeT = rand(0.9, 1.8); e.strafe = -e.strafe; }
        if (d < 130 && los) {
          stepEnemy(e, -(p.x - e.x) / (d || 1) * e.speed * spdMul, -(p.y - e.y) / (d || 1) * e.speed * spdMul, dt);
        } else if (los && d < 320) {
          const tx = -(p.y - e.y) / (d || 1), ty = (p.x - e.x) / (d || 1);
          stepEnemy(e, tx * e.strafe * e.speed * 0.7 * spdMul, ty * e.strafe * e.speed * 0.7 * spdMul, dt);
        } else chaseVec(e, e.speed * spdMul, dt);
        break;
      }
      case 'mage': {
        const d = dist(e.x, e.y, p.x, p.y);
        const los = hasLOS(e.x, e.y, p.x, p.y);
        if (e.windup > 0) {
          e.windup -= dt;
          e.aimAngle = Math.atan2(p.y - e.y, p.x - e.x);
          stepEnemy(e, 0, 0, dt);
          if (e.windup <= 0) {
            for (let k = -1; k <= 1; k++) addEnemyProjectile(e.x, e.y, e.aimAngle + k * 0.3, 155, e.dmg, { type: 'orb', r: 6, life: 3.6 });
            sfx('enemyShoot');
            e.shootCd = rand(2.4, 3.0);
          }
          return;
        }
        if (e.shootCd <= 0 && los && d < 470) { e.windup = 0.5; e.windupKind = 'cast'; e.aimAngle = Math.atan2(p.y - e.y, p.x - e.x); stepEnemy(e, 0, 0, dt); return; }
        e.strafeT -= dt; if (e.strafeT <= 0) { e.strafeT = rand(1.0, 1.9); e.strafe = -e.strafe; }
        if (d < 160 && los) {
          stepEnemy(e, -(p.x - e.x) / (d || 1) * e.speed * spdMul, -(p.y - e.y) / (d || 1) * e.speed * spdMul, dt);
        } else if (los && d < 330) {
          const tx = -(p.y - e.y) / (d || 1), ty = (p.x - e.x) / (d || 1);
          stepEnemy(e, tx * e.strafe * e.speed * 0.6 * spdMul, ty * e.strafe * e.speed * 0.6 * spdMul, dt);
        } else chaseVec(e, e.speed * spdMul, dt);
        break;
      }
      case 'bomber': {
        if (e.fuse > 0) {
          e.fuse -= dt;
          stepEnemy(e, 0, 0, dt);
          if (e.fuse <= 0) {
            if (!e.dead) {
              enemyExplode(e.x, e.y, 66, e.dmg, '#ff8a3c');
              e.dead = true;
              run.kills += 0; // 自爆不计入击杀
            }
            if (state !== 'playing') return;
          }
          return;
        }
        const d = dist(e.x, e.y, p.x, p.y);
        if (d < 50) { e.fuse = 0.6; e.attackCd = 1.2; sfx('enemyShoot'); stepEnemy(e, 0, 0, dt); return; }
        chaseVec(e, e.speed * spdMul, dt);
        break;
      }
      case 'brute': {
        if (e.windup > 0) {
          e.windup -= dt;
          stepEnemy(e, 0, 0, dt);
          if (e.windup <= 0) {
            const rad = 92;
            shockwave(e.x, e.y, 10, rad + 8, '#ff7a6b', 0.4, 5);
            burstParticles(e.x, e.y, 18, '#9aa3ba', 220, { size: 3.5, grav: 120 });
            sfx('swing'); shake(5);
            if (dist(p.x, p.y, e.x, e.y) < rad + p.r * 0.5) hurtPlayer(e.dmg, e.x, e.y);
            for (let i = 0; i < map.crates.length; i++) { const c = map.crates[i]; if (!c.dead && dist(c.x, c.y, e.x, e.y) < rad) breakCrate(c); }
            e.slamCd = rand(2.2, 2.8);
            if (state !== 'playing') return;
          }
          return;
        }
        const d = dist(e.x, e.y, p.x, p.y);
        if (d < 84 && e.slamCd <= 0) { e.windup = 0.62; e.windupKind = 'slam'; stepEnemy(e, 0, 0, dt); return; }
        chaseVec(e, e.speed * spdMul, dt);
        contactDamage(e, 0.6);
        break;
      }
    }
  }

  function updateEnemies(dt) {
    const snapshot = enemies.slice();
    for (let i = 0; i < snapshot.length; i++) {
      const e = snapshot[i];
      if (e.dead) continue;
      updateEnemy(e, dt);
      if (state !== 'playing') return;
    }
    let anyDead = false;
    for (let i = 0; i < enemies.length; i++) if (enemies[i].dead) { anyDead = true; break; }
    if (anyDead) enemies = enemies.filter(e => !e.dead);
  }

  function updateEnemyProjectiles(dt) {
    const p = player;
    for (let i = 0; i < eprojs.length; i++) {
      const b = eprojs[i];
      if (b.dead) continue;
      b.age += dt; b.life -= dt;
      if (b.life <= 0) { b.dead = true; continue; }
      if (b.homing > 0) {
        const want = Math.atan2(p.y - b.y, p.x - b.x);
        const cur = Math.atan2(b.vy, b.vx);
        const na = cur + clamp(angDiff(cur, want), -b.homing * dt, b.homing * dt);
        const sp = Math.hypot(b.vx, b.vy);
        b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp;
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (Math.random() < dt * 20) addParticle(b.x, b.y, -b.vx * 0.06, -b.vy * 0.06, 0.3, b.type === 'arrow' ? 1.6 : 2.6, b.type === 'homing' ? '#c9a6ff' : b.type === 'poison' ? '#8fd15a' : '#ff9a6b', { glow: true, drag: 2 });
      if (circleHitsWall(b.x, b.y, 3)) { b.dead = true; burstParticles(b.x, b.y, 4, '#ffb36b', 80, { size: 2, lifeMult: 0.5 }); continue; }
      if (dist(b.x, b.y, p.x, p.y) < b.r + p.r) {
        b.dead = true;
        if (p.invuln <= 0) hurtPlayer(b.dmg, b.x - b.vx * 0.1, b.y - b.vy * 0.1);
        if (state !== 'playing') return;
      }
    }
    let anyDead = false;
    for (let i = 0; i < eprojs.length; i++) if (eprojs[i].dead) { anyDead = true; break; }
    if (anyDead) eprojs = eprojs.filter(b => !b.dead);
  }

  function updateHazards(dt) {
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      if (h.dead) continue;
      h.delay -= dt;
      if (h.delay <= 0) {
        h.dead = true;
        enemyExplode(h.x, h.y, h.r + 6, h.dmg, '#ff9a3c');
        if (state !== 'playing') return;
      }
    }
    let anyDead = false;
    for (let i = 0; i < hazards.length; i++) if (hazards[i].dead) { anyDead = true; break; }
    if (anyDead) hazards = hazards.filter(h => !h.dead);
  }

  function updatePlayerProjectiles(dt) {
    const p = player;
    for (let i = 0; i < projs.length; i++) {
      const b = projs[i];
      if (b.dead) continue;
      b.life -= dt;
      const aoeDmg = stats.damage * b.aoeFrac * (b.crit ? stats.critMult : 1);
      if (b.life <= 0) {
        b.dead = true;
        if (b.type === 'fireball' && b.explode > 0) explodeAt(b.x, b.y, b.explode, aoeDmg, { exclude: b.hits, color: '#ffb347' });
        continue;
      }
      const px = b.x, py = b.y;
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.type === 'fireball' && Math.random() < dt * 40) addParticle(b.x + rand(-3, 3), b.y + rand(-3, 3), -b.vx * 0.05, -b.vy * 0.05, 0.3, 3.2, '#ffb347', { glow: true, drag: 2 });
      if (b.type === 'orb' && Math.random() < dt * 30) addParticle(b.x, b.y, rand(-12, 12), rand(-12, 12), 0.3, 2.4, '#ffe9a8', { glow: true, drag: 2 });
      if (b.type === 'wave' && Math.random() < dt * 45) addParticle(b.x + rand(-6, 6), b.y + rand(-8, 8), -b.vx * 0.05, -b.vy * 0.05, 0.28, 2.8, '#ffd166', { glow: true, drag: 2 });
      if (b.type === 'holy' && Math.random() < dt * 45) addParticle(b.x + rand(-6, 6), b.y + rand(-6, 6), -b.vx * 0.04, -b.vy * 0.04, 0.3, 2.8, '#ffe9a8', { glow: true, drag: 2 });
      if (circleHitsWall(b.x, b.y, Math.min(6, b.r))) {
        if (b.type === 'fireball' && b.explode > 0) explodeAt(b.x - b.vx * dt * 0.5, b.y - b.vy * dt * 0.5, b.explode, aoeDmg, { exclude: b.hits, color: '#ffb347' });
        else burstParticles(b.x, b.y, 3, '#cfd6ff', 80, { size: 2, lifeMult: 0.5 });
        b.dead = true; continue;
      }
      const list = enemies.slice();
      for (let j = 0; j < list.length; j++) {
        const e = list[j];
        if (e.dead || e.spawnT > 0.25 || b.hits.indexOf(e.id) >= 0) continue;
        const rr = b.r + e.r + 2;
        const ddx = e.x - b.x, ddy = e.y - b.y;
        if (ddx * ddx + ddy * ddy > rr * rr) continue;
        b.hits.push(e.id);
        const ang = Math.atan2(b.vy, b.vx);
        const kb = (b.type === 'dagger' ? 55 : b.type === 'arrow' ? 85 : b.type === 'fireball' ? 130 : 110) * (e.isBoss ? 0.2 : 1);
        damageEnemy(e, b.dmg, { crit: b.crit, kx: Math.cos(ang) * kb, ky: Math.sin(ang) * kb, srcX: px, srcY: py });
        if (b.type === 'fireball' && b.explode > 0) {
          explodeAt(b.x, b.y, b.explode, aoeDmg, { exclude: b.hits, color: '#ffb347' });
          b.dead = true; break;
        }
        if (b.pierce > 0) b.pierce--;
        else { b.dead = true; break; }
      }
      if (b.dead) continue;
      // 弹丸命中机关：造成伤害并按其穿透属性决定是否继续飞行
      for (let j = 0; j < traps.length; j++) {
        const tr = traps[j];
        if (!tr.active) continue;
        if (Math.abs(tr.x - b.x) < tr.size + b.r && Math.abs(tr.y - b.y) < tr.size + b.r) {
          damageTrap(tr, b.dmg);
          if (b.type === 'fireball' && b.explode > 0) { explodeAt(b.x, b.y, b.explode, aoeDmg, { exclude: b.hits, color: '#ffb347' }); b.dead = true; }
          else if (b.pierce > 0) b.pierce--;
          else b.dead = true;
          break;
        }
      }
      if (b.dead) continue;
      for (let j = 0; j < map.crates.length; j++) {
        const c = map.crates[j];
        if (c.dead) continue;
        if (Math.abs(c.x - b.x) < 16 + b.r && Math.abs(c.y - b.y) < 16 + b.r) {
          breakCrate(c);
          if (b.type === 'fireball' && b.explode > 0) { explodeAt(b.x, b.y, b.explode, aoeDmg, { exclude: b.hits, color: '#ffb347' }); b.dead = true; }
          else if (b.pierce > 0) b.pierce--;
          else b.dead = true;
          break;
        }
      }
    }
    let anyDead = false;
    for (let i = 0; i < projs.length; i++) if (projs[i].dead) { anyDead = true; break; }
    if (anyDead) projs = projs.filter(b => !b.dead);
  }

  function updatePickups(dt) {
    const p = player;
    const pr = stats.pickupRadius, pr2 = pr * pr;
    for (let i = 0; i < pickups.length; i++) {
      const o = pickups[i];
      if (o.dead) continue;
      if (o.delay > 0) o.delay -= dt;
      o.age += dt;
      const dx = p.x - o.x, dy = p.y - o.y, d2 = dx * dx + dy * dy;
      const isLoot = o.type === 'loot';
      // 装备掉落物停留在地面等待玩家靠近（不受自动拾取范围影响，也不会超时自动飞走）
      const magnetR2 = isLoot ? 46 * 46 : pr2;
      const expired = !isLoot && o.age > 5.2;
      if (o.delay <= 0 && (o.pull || d2 < magnetR2 || expired)) {
        o.pull = true;
        const d = Math.sqrt(d2) || 1;
        const acc = 1700 + (o.type === 'heart' ? 200 : 0) - (isLoot ? 420 : 0);
        o.vx += dx / d * acc * dt; o.vy += dy / d * acc * dt;
        const sp = Math.hypot(o.vx, o.vy), maxSp = 680;
        if (sp > maxSp) { o.vx *= maxSp / sp; o.vy *= maxSp / sp; }
        o.x += o.vx * dt; o.y += o.vy * dt;
      } else {
        o.x += o.vx * dt; o.y += o.vy * dt;
        if (circleHitsWall(o.x, o.y, 4)) { o.x -= o.vx * dt; o.y -= o.vy * dt; o.vx *= -0.4; o.vy *= -0.4; }
        const fr = Math.exp(-dt * 4.5); o.vx *= fr; o.vy *= fr;
      }
      if (o.delay <= 0 && d2 < 24 * 24) {
        o.dead = true;
        if (o.type === 'xp') {
          run.soulsTotal += o.value; run.souls += o.value;
          addParticle(p.x + rand(-6, 6), p.y + rand(-6, 6), rand(-20, 20), -rand(30, 70), 0.35, 2.5, '#8ff0d0', { glow: true, drag: 2 });
          sfx('orb');
          addXp(o.value * stats.xpMult);
          if (state !== 'playing') return;
        } else if (o.type === 'gold') {
          addGold(o.value, true, o.x, o.y - 10);
        } else if (o.type === 'heart') {
          healPlayer(player.maxHp * o.value, false);
        } else if (o.type === 'key') {
          run.keys = (run.keys || 0) + 1;
          floatText('+1 钥匙', o.x, o.y - 12, '#ffe2a1', 11);
          sfx('key');
          updateHud();
        } else if (o.type === 'loot' && o.item) {
          const rc = RARITY_COLORS[o.item.rarity] || '#ffffff';
          floatText(o.item.name, p.x, p.y - 32, rc, 11);
          acquireItem(o.item, { from: 'chest' });
          if (state !== 'playing') return;
        }
      }
    }
    let anyDead = false;
    for (let i = 0; i < pickups.length; i++) if (pickups[i].dead) { anyDead = true; break; }
    if (anyDead) pickups = pickups.filter(o => !o.dead);
  }

  function updateSpawner(dt) {
    if (map && map.isBossFloor) return; // 首领关卡不刷新零散怪物，专注首领战
    run.spawnTimer -= dt;
    if (run.spawnTimer > 0) return;
    run.spawnTimer = Math.max(4.2, 8.5 - map.floor * 0.35) + rand(-0.5, 0.8);
    if (enemies.length >= 40) { run.spawnTimer = 1.5; return; }
    const vb = viewBounds(40);
    const cand = [];
    for (let i = 0; i < map.rooms.length; i++) {
      const r = map.rooms[i];
      if (r === map.startRoom) continue;
      const cx = (r.cx + 0.5) * TILE, cy = (r.cy + 0.5) * TILE;
      const d = dist(cx, cy, player.x, player.y);
      const onScreen = cx > vb.x1 && cx < vb.x2 && cy > vb.y1 && cy < vb.y2;
      if (d > 340 && !onScreen) cand.push(r);
    }
    if (!cand.length) { run.spawnTimer = 1.8; return; }
    const n = 2 + Math.min(3, Math.floor(map.floor / 2));
    let spawned = 0;
    for (let i = 0; i < n; i++) {
      const r = pick(cand), sp = findSpotInRoom(r, 24);
      if (dist(sp.x, sp.y, player.x, player.y) < 300) continue;
      const type = weightedPick(enemyPool(map.floor), x => x[1])[0];
      spawnEnemy(type, sp.x, sp.y, { spawnT: 0.6, elite: map.floor >= 3 && Math.random() < 0.12, silentSpawn: true });
      spawned++;
    }
    if (spawned) sfx('spawn');
  }

  function updateEffects(dt) {
    // 粒子（原地压缩）
    let w = 0;
    for (let i = 0; i < particles.length; i++) {
      const q = particles[i];
      q.life -= dt;
      if (q.life <= 0) continue;
      q.vy += q.grav * dt;
      const dr = Math.exp(-dt * q.drag);
      q.vx *= dr; q.vy *= dr;
      q.x += q.vx * dt; q.y += q.vy * dt;
      particles[w++] = q;
    }
    particles.length = w;
    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const f = floatTexts[i];
      f.life -= dt;
      if (f.life <= 0) { floatTexts.splice(i, 1); continue; }
      f.y += f.vy * dt; f.vy *= Math.exp(-dt * 2);
    }
    for (let i = slashes.length - 1; i >= 0; i--) { const s = slashes[i]; s.life -= dt; if (s.life <= 0) slashes.splice(i, 1); }
    for (let i = shockwaves.length - 1; i >= 0; i--) { const s = shockwaves[i]; s.life -= dt; if (s.life <= 0) shockwaves.splice(i, 1); }
    for (let i = afterimages.length - 1; i >= 0; i--) { const s = afterimages[i]; s.life -= dt; if (s.life <= 0) afterimages.splice(i, 1); }
  }

  function updateCamera(dt) {
    if (!player || !map) return;
    const k = 1 - Math.exp(-dt * 7.5);
    cam.x = lerp(cam.x, player.x, k); cam.y = lerp(cam.y, player.y, k);
    const halfW = viewW / 2, halfH = viewH / 2;
    const mw = mapW * TILE, mh = mapH * TILE;
    cam.x = mw <= viewW ? mw / 2 : clamp(cam.x, halfW, mw - halfW);
    cam.y = mh <= viewH ? mh / 2 : clamp(cam.y, halfH, mh - halfH);
    if (shakeT > 0) { shakeT -= dt; shakeAmt *= Math.exp(-dt * 9); if (shakeT <= 0) shakeAmt = 0; }
    if (flashRed > 0) flashRed = Math.max(0, flashRed - dt * 1.8);
    if (flashWhite > 0) flashWhite = Math.max(0, flashWhite - dt * 2.4);
  }

  function updateGame(dt) {
    run.time += dt;
    run.flowT -= dt;
    if (run.flowT <= 0) { run.flowT = 0.2; computeFlow(player.x, player.y); }
    updatePlayer(dt);
    if (state === 'playing') updatePlayerProjectiles(dt);
    if (state === 'playing') updateEnemies(dt);
    if (state === 'playing') updateEnemyProjectiles(dt);
    if (state === 'playing') updateHazards(dt);
    if (state === 'playing') updatePickups(dt);
    if (state === 'playing') updateSpawner(dt);
    if (state === 'playing') updateTraps(dt);  // 添加机关更新
    updateEffects(dt);
    updateCamera(dt);
    updateHud();
  }

  /* ===== PART6 ===== */

  // ============================================================
  // 10. 渲染：通用绘制辅助
  // ============================================================
  function roundRectPath(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }
  function glowCircle(g, x, y, r, inner, outer) {
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, inner); grd.addColorStop(1, outer);
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  function drawShadow(g, x, y, rx, ry) {
    g.fillStyle = 'rgba(0,0,0,.36)';
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
  }

  function drawWeapon(g, hero, swinging, c, weaponItem) {
    const at = hero.attack;
    const rar = weaponItem ? weaponItem.rarity : null;
    const rc = rar ? (RARITY_COLORS[rar] || c.accent) : null;
    const rg = rar ? (RARITY_GLOW[rar] || 'rgba(255,255,255,.35)') : null;
    const ext = rar === 'epic' ? 3.4 : rar === 'rare' ? 1.8 : 0;
    if (at === 'arc') {
      if (hero.heavy) {
        g.fillStyle = '#5a3d28'; g.fillRect(2, -1.8, 28, 3.6);
        g.fillStyle = '#3a2718'; g.fillRect(2, -1.8, 6, 3.6);
        if (rg && rar !== 'common') glowCircle(g, 32, 0, 18, rg, 'rgba(0,0,0,0)');
        g.fillStyle = rc || c.accent;
        g.beginPath(); g.moveTo(21, -2); g.quadraticCurveTo(36 + ext, -14, 40 + ext, -2); g.quadraticCurveTo(36 + ext, 10, 21, 2); g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,255,255,.55)';
        g.beginPath(); g.moveTo(34 + ext * 0.6, -9.5); g.quadraticCurveTo(40 + ext, -6, 40.5 + ext, -2); g.lineTo(35, -2); g.closePath(); g.fill();
        if (rc && rar === 'epic') { g.fillStyle = '#fff4c8'; g.beginPath(); g.arc(30, 0, 2.2, 0, TAU); g.fill(); }
      } else {
        g.fillStyle = '#6b4a2c'; g.fillRect(1, -1.8, 8, 3.6);
        g.fillStyle = rc || c.accent; g.fillRect(8.5, -5, 2.6, 10);
        if (rg && rar !== 'common') glowCircle(g, 25, 0, 19, rg, 'rgba(0,0,0,0)');
        const bladeCol = !rar ? '#dbe6f4' : rar === 'common' ? '#cfd8e6' : rar === 'rare' ? '#bfefff' : '#fff0bf';
        g.fillStyle = bladeCol; g.beginPath(); g.moveTo(11, -2.3); g.lineTo(31, -1.9); g.lineTo(35.5 + ext, 0); g.lineTo(31, 1.9); g.lineTo(11, 2.3); g.closePath(); g.fill();
        g.strokeStyle = rc || c.accent; g.lineWidth = 1.3; g.stroke();
        g.fillStyle = 'rgba(255,255,255,.65)'; g.fillRect(12, -1.6, 19 + ext, 1.1);
        if (swinging) { g.strokeStyle = rc || c.glow; g.globalAlpha = 0.5; g.lineWidth = 2; g.beginPath(); g.moveTo(12, 0); g.lineTo(36 + ext, 0); g.stroke(); g.globalAlpha = 1; }
      }
    } else if (at === 'arrow') {
      g.strokeStyle = rc || c.accent; g.lineWidth = 2.6; g.lineCap = 'round';
      g.beginPath(); g.arc(8, 0, 15, -1.05, 1.05); g.stroke();
      g.strokeStyle = 'rgba(240,235,215,.75)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(8 + Math.cos(-1.05) * 15, Math.sin(-1.05) * 15); g.lineTo(swinging ? 2 : 8 + Math.cos(1.05) * 15 * 0.2, 0); g.lineTo(8 + Math.cos(1.05) * 15, Math.sin(1.05) * 15); g.stroke();
      if (swinging) {
        g.strokeStyle = '#eadfc4'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(6, 0); g.lineTo(29, 0); g.stroke();
        if (rg && rar !== 'common') glowCircle(g, 31, 0, 13, rg, 'rgba(0,0,0,0)');
        g.fillStyle = rc || c.glow; g.beginPath(); g.moveTo(33 + ext, 0); g.lineTo(27, -3); g.lineTo(27, 3); g.closePath(); g.fill();
      }
    } else if (at === 'fireball') {
      g.fillStyle = '#5a3d28'; g.fillRect(1, -1.8, 25, 3.6);
      glowCircle(g, 29, 0, 11 + ext, 'rgba(255,150,60,.55)', 'rgba(255,90,30,0)');
      if (rc && rar !== 'common') { g.strokeStyle = rc; g.lineWidth = 2; g.beginPath(); g.arc(29, 0, 7.4, 0, TAU); g.stroke(); }
      g.fillStyle = '#ff8a3c'; g.beginPath(); g.arc(29, 0, 5.2, 0, TAU); g.fill();
      g.fillStyle = rc && rar === 'epic' ? '#fff0bf' : '#ffe2a1'; g.beginPath(); g.arc(29.8, -0.8, 2.4, 0, TAU); g.fill();
      if (swinging) { g.fillStyle = 'rgba(255,190,90,.8)'; g.beginPath(); g.moveTo(29, -4); g.quadraticCurveTo(40 + ext, -1, 36 + ext, 6); g.quadraticCurveTo(33, 1, 29, 4); g.closePath(); g.fill(); }
    } else if (at === 'dagger') {
      if (rg && rar !== 'common') glowCircle(g, 16, 1, 17, rg, 'rgba(0,0,0,0)');
      const bladeCol = !rar ? '#e6edf8' : rar === 'common' ? '#d6dfec' : rar === 'rare' ? '#c4f2ff' : '#ffeeb5';
      g.fillStyle = '#6b4a2c'; g.fillRect(2, 3.5, 5, 2.6);
      g.fillStyle = bladeCol; g.beginPath(); g.moveTo(7, 2.6); g.lineTo(21, 3.6); g.lineTo(25 + ext, 4.8); g.lineTo(20, 6.3); g.lineTo(7, 5.8); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(8, 3.4, 13 + ext, 1);
      g.fillStyle = '#6b4a2c'; g.fillRect(0, -4.5, 5, 2.6);
      g.fillStyle = rc || '#c9d4e6'; g.beginPath(); g.moveTo(5, -4.6); g.lineTo(17, -3.7); g.lineTo(20.5 + ext, -2.7); g.lineTo(16, -1.2); g.lineTo(5, -1.8); g.closePath(); g.fill();
    } else {
      g.fillStyle = '#c9a45a'; g.fillRect(1, -1.8, 25, 3.6);
      g.strokeStyle = rc || c.accent; g.lineWidth = 2.2; g.beginPath(); g.arc(28, 0, 7.5, 0, TAU); g.stroke();
      if (rc) glowCircle(g, 28, 0, 12 + ext, rg, 'rgba(0,0,0,0)');
      else glowCircle(g, 28, 0, 11, 'rgba(255,235,160,.6)', 'rgba(255,220,120,0)');
      g.fillStyle = rc || '#fff8dc'; g.beginPath(); g.arc(28, 0, 4.2, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(27, -1, 1.5, 0, TAU); g.fill();
    }
  }

  function drawHeroSprite(g, hero, x, y, o) {
    o = o || {};
    const c = hero.colors, t = o.time || 0;
    const aim = o.aim || 0, ca = Math.cos(aim), sa = Math.sin(aim);
    const moving = !!o.moving;
    const bob = moving ? Math.abs(Math.sin(o.walkT || 0)) * 1.8 : Math.sin(t * 2.2 + x * 0.013) * 0.6;
    const gear = o.gear || null;
    const armor = gear && gear.armor ? gear.armor : null;
    const weaponItem = gear && gear.weapon ? gear.weapon : null;
    const trinket = gear && gear.trinket ? gear.trinket : null;
    const armorCol = armor ? (RARITY_COLORS[armor.rarity] || '#93a9cc') : null;
    const trinketCol = trinket ? (RARITY_COLORS[trinket.rarity] || '#93a9cc') : null;
    g.save();
    g.translate(Math.round(x), Math.round(y));
    if (o.alpha !== undefined) g.globalAlpha = o.alpha;
    // 已穿戴稀有及以上装备时，脚下浮现对应稀有度光环
    if (gear) {
      let high = null;
      if ((armor && armor.rarity === 'epic') || (weaponItem && weaponItem.rarity === 'epic') || (trinket && trinket.rarity === 'epic')) high = 'epic';
      else if ((armor && armor.rarity === 'rare') || (weaponItem && weaponItem.rarity === 'rare') || (trinket && trinket.rarity === 'rare')) high = 'rare';
      if (high) {
        g.save(); g.strokeStyle = RARITY_COLORS[high]; g.lineWidth = 1.6;
        g.globalAlpha *= 0.42 + 0.16 * Math.sin(t * 3.4 + x * 0.01);
        g.beginPath(); g.ellipse(0, 10, 17 + Math.sin(t * 2.6) * 1.4, 6, 0, 0, TAU); g.stroke();
        g.restore();
      }
    }
    drawShadow(g, 0, 11, 11, 4.4);
    if (o.buffCry > 0) { g.strokeStyle = 'rgba(255,150,90,.6)'; g.lineWidth = 2; g.beginPath(); g.arc(0, -4, 18 + Math.sin(t * 10) * 1.6, 0, TAU); g.stroke(); }
    if (o.buffSwift > 0) { g.strokeStyle = 'rgba(160,255,150,.55)'; g.lineWidth = 2; g.beginPath(); g.arc(0, -4, 17 + Math.sin(t * 12) * 1.6, 0, TAU); g.stroke(); }
    // 已装备护甲：披风 / 肩甲 / 胸甲纹章
    if (armor) {
      const capeCol = armor.rarity === 'epic' ? '#a67a26' : armor.rarity === 'rare' ? '#2c6c92' : '#6f5b45';
      g.save(); g.globalAlpha *= 0.9;
      g.fillStyle = capeCol;
      g.beginPath(); g.moveTo(-8, -7 + bob * 0.4); g.quadraticCurveTo(-16, 4 + Math.sin(t * 3) * 1.5, -9, 15); g.lineTo(9, 15); g.quadraticCurveTo(16, 4 - Math.sin(t * 3) * 1.5, 8, -7 + bob * 0.4); g.closePath(); g.fill();
      g.fillStyle = armorCol; g.fillRect(-2, -8 + bob * 0.4, 4, 23);
      g.restore();
    }
    const step = moving ? Math.sin(o.walkT || 0) * 3 : 0;
    g.fillStyle = '#1c1c2b';
    g.fillRect(-6, 5 - Math.max(0, step), 6, 6 + Math.max(0, step));
    g.fillRect(1, 5 - Math.max(0, -step), 6, 6 + Math.max(0, -step));
    g.fillStyle = c.accent; g.fillRect(-6, 10, 6, 2); g.fillRect(1, 10, 6, 2);
    g.fillStyle = c.cloth;
    roundRectPath(g, -10, -10 + bob * 0.4, 20, 17, 5); g.fill();
    g.fillStyle = 'rgba(0,0,0,.22)'; roundRectPath(g, 3, -10 + bob * 0.4, 7, 17, 4); g.fill();
    g.fillStyle = c.accent; g.fillRect(-9, 0.4, 18, 2.4);
    g.fillStyle = c.body; g.fillRect(-12, -8 + bob * 0.4, 4, 6); g.fillRect(8, -8 + bob * 0.4, 4, 6);
    if (armor) {
      const by = -8 + bob * 0.4;
      g.fillStyle = armorCol; roundRectPath(g, -14, by, 5.5, 6.5, 2.2); g.fill(); roundRectPath(g, 8.5, by, 5.5, 6.5, 2.2); g.fill();
      g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(-13, by + 1, 3.4, 1.4); g.fillRect(9.5, by + 1, 3.4, 1.4);
      g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(-3, -4 + bob * 0.4, 6, 8);
      g.fillStyle = armorCol; g.beginPath(); g.moveTo(0, -6 + bob * 0.4); g.lineTo(3.4, -3 + bob * 0.4); g.lineTo(0, 4 + bob * 0.4); g.lineTo(-3.4, -3 + bob * 0.4); g.closePath(); g.fill();
      if (armor.rarity !== 'common') { g.strokeStyle = armorCol; g.globalAlpha = 0.55; g.lineWidth = 1.4; roundRectPath(g, -10.5, -10.5 + bob * 0.4, 21, 17.5, 5); g.stroke(); g.globalAlpha = 1; }
    }
    const hy = -19 + bob;
    g.fillStyle = c.body; g.beginPath(); g.arc(0, hy, 8.2, 0, TAU); g.fill();
    g.fillStyle = 'rgba(0,0,0,.1)'; g.beginPath(); g.arc(2.5, hy + 1, 7.4, -1.2, 1.2); g.fill();
    g.fillStyle = c.hair; g.beginPath(); g.arc(0, hy - 1.4, 8.5, Math.PI * 1.02, Math.PI * 1.98); g.fill();
    g.fillRect(-8.5, hy - 2.6, 3, 6.5); g.fillRect(5.5, hy - 2.6, 3, 6.5);
    g.fillStyle = '#1a1424';
    const ex = clamp(ca * 2.2, -2.2, 2.2), ey = clamp(sa * 1.3, -1.3, 1.3);
    g.fillRect(-3.8 + ex, hy + 0.6 + ey, 2.1, 2.8); g.fillRect(1.5 + ex, hy + 0.6 + ey, 2.1, 2.8);
    g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(-3.4 + ex, hy + 0.8 + ey, 0.8, 0.8); g.fillRect(1.9 + ex, hy + 0.8 + ey, 0.8, 0.8);
    if (o.hitFlash > 0) { g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(0, -7, 17, 0, TAU); g.fill(); }
    const swinging = o.attackAnim > 0;
    const prog = swinging ? 1 - o.attackAnim / (o.attackAnimMax || 0.2) : 0;
    g.save();
    g.translate(Math.cos(aim) * 3, -5 + bob * 0.3 + Math.sin(aim) * 1.5);
    let wAng = aim;
    if (hero.attack === 'arc' && swinging) wAng = aim - 1.0 + prog * 2.0;
    g.rotate(wAng);
    drawWeapon(g, hero, swinging, c, weaponItem);
    g.restore();
    // 已装备饰品：环绕英雄的浮空宝石
    if (trinket) {
      const ta = t * 2.4;
      const tx = Math.cos(ta) * 14, ty = -5 + bob * 0.3 + Math.sin(ta) * 4.5;
      glowCircle(g, tx, ty, 8, RARITY_GLOW[trinket.rarity] || 'rgba(255,255,255,.4)', 'rgba(0,0,0,0)');
      g.fillStyle = trinketCol;
      g.beginPath(); g.moveTo(tx, ty - 3.6); g.lineTo(tx + 2.8, ty); g.lineTo(tx, ty + 3.6); g.lineTo(tx - 2.8, ty); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(tx - 0.8, ty - 1, 1.1, 0, TAU); g.fill();
    }
    g.restore();
  }

  function drawHealthPip(g, e) {
    if (e.isBoss || e.hp >= e.maxHp) return;
    const w = Math.max(22, e.r * 2.2), frac = clamp(e.hp / e.maxHp, 0, 1);
    const x = -w / 2, y = -e.r - 17;
    g.fillStyle = 'rgba(8,6,16,.8)'; g.fillRect(x - 1, y - 1, w + 2, 5);
    g.fillStyle = e.elite ? '#f2c46b' : '#ff5d73'; g.fillRect(x, y, w * frac, 3);
  }

  function drawEnemySprite(g, e, time) {
    const d = e.def, t = time;
    g.save();
    g.translate(Math.round(e.x), Math.round(e.y));
    const sp = e.spawnT > 0 ? 1 - Math.min(1, e.spawnT / 0.6) : 1;
    if (e.spawnT > 0) { g.globalAlpha = 0.25 + sp * 0.75; g.scale(0.55 + sp * 0.45, 0.55 + sp * 0.45); }
    drawShadow(g, 0, d.boss ? 18 : e.r * 0.85, e.r * (d.boss ? 1.15 : 1), e.r * 0.38);
    if (e.elite) {
      g.strokeStyle = 'rgba(242,196,107,.75)'; g.lineWidth = 1.6;
      g.beginPath(); g.arc(0, -2, e.r + 8 + Math.sin(t * 5 + e.id) * 1.5, 0, TAU); g.stroke();
    }
    if (e.hitFlash > 0) g.filter = 'brightness(2.3) saturate(.5)';
    const bob = Math.sin(e.animT * (e.isBoss ? 2.4 : 5) + e.id) * (e.isBoss ? 2 : 1);
    const faceAng = (e.windup > 0 || e.state === 'dash') ? e.aimAngle : Math.atan2((player ? player.y : e.y + 100) - e.y, (player ? player.x : e.x + 100) - e.x);
    const face = Math.cos(faceAng) >= 0 ? 1 : -1;
    switch (e.type) {
      case 'slime': {
        const sq = 1 + Math.sin(e.animT * 7 + e.id) * 0.12;
        g.fillStyle = d.color2; g.beginPath(); g.ellipse(0, 5, 13 / sq, 8 * sq, 0, 0, TAU); g.fill();
        g.fillStyle = d.color; g.beginPath(); g.ellipse(0, 2, 11 / sq, 8 * sq, 0, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,255,255,.32)'; g.beginPath(); g.ellipse(-4, -2, 3.4, 2.2, -0.5, 0, TAU); g.fill();
        g.fillStyle = '#12200f'; g.beginPath(); g.arc(-3.6 + face * 1.5, 1, 1.7, 0, TAU); g.arc(3.4 + face * 1.5, 1, 1.7, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(-4.6 + face * 1.5, 0.2, 1, 1); g.fillRect(2.4 + face * 1.5, 0.2, 1, 1);
        g.fillStyle = d.dark; g.fillRect(-2 + face * 1.5, 4, 4, 1.6);
        break;
      }
      case 'bat': {
        const flap = Math.sin(e.animT * 17 + e.id) * 7;
        g.fillStyle = d.color2;
        g.beginPath(); g.moveTo(-2, -1); g.quadraticCurveTo(-13, -8 - flap, -19, -2 - flap * 0.5); g.quadraticCurveTo(-12, 0 - flap * 0.3, -6, 4); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(2, -1); g.quadraticCurveTo(13, -8 - flap, 19, -2 - flap * 0.5); g.quadraticCurveTo(12, 0 - flap * 0.3, 6, 4); g.closePath(); g.fill();
        g.fillStyle = d.color; g.beginPath(); g.ellipse(0, 0 + bob * 0.4, 6.5, 7.5, 0, 0, TAU); g.fill();
        g.beginPath(); g.moveTo(-4, -6); g.lineTo(-2.4, -12); g.lineTo(-0.4, -7); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(4, -6); g.lineTo(2.4, -12); g.lineTo(0.4, -7); g.closePath(); g.fill();
        g.fillStyle = '#ffef9a'; g.beginPath(); g.arc(-2.4, -1, 1.5, 0, TAU); g.arc(2.4, -1, 1.5, 0, TAU); g.fill();
        g.fillStyle = '#3a0d1d'; g.fillRect(-0.8, 3.4, 1.6, 2.4);
        break;
      }
      case 'skeleton': {
        g.fillStyle = d.color2; g.fillRect(-5.5, 6, 3.4, 6); g.fillRect(2.1, 6, 3.4, 6);
        g.fillStyle = d.color; roundRectPath(g, -6, -4, 12, 11, 3); g.fill();
        g.fillStyle = d.color2; g.fillRect(-5, -1, 10, 1.4); g.fillRect(-5, 2, 10, 1.4);
        g.fillStyle = d.color; g.beginPath(); g.arc(0, -11 + bob * 0.4, 7.6, 0, TAU); g.fill();
        g.fillStyle = d.dark; g.fillRect(-4.6, -13 + bob * 0.4, 3, 3.4); g.fillRect(1.6, -13 + bob * 0.4, 3, 3.4);
        g.fillStyle = '#ff5d4d'; g.fillRect(-3.8 + face, -12 + bob * 0.4, 1.5, 1.6); g.fillRect(2.4 + face, -12 + bob * 0.4, 1.5, 1.6);
        g.fillStyle = d.dark; g.fillRect(-2 + face, -6.6 + bob * 0.4, 4, 1.2);
        const sw = e.windup > 0 ? -1.1 : 0.5 + Math.sin(e.animT * 6) * 0.15;
        g.save(); g.translate(6, 0); g.rotate(sw);
        g.fillStyle = '#6b6f80'; g.fillRect(0, -1.4, 15, 2.8); g.fillStyle = '#cfd6e4'; g.beginPath(); g.moveTo(15, -2.2); g.lineTo(21, 0); g.lineTo(15, 2.2); g.closePath(); g.fill();
        g.fillStyle = '#4a3a28'; g.fillRect(-3, -2, 3, 4);
        g.restore();
        if (e.windup > 0) { g.strokeStyle = 'rgba(255,90,90,.85)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 19, 0, TAU); g.stroke(); }
        break;
      }
      case 'archer': {
        g.fillStyle = d.color2; g.beginPath(); g.moveTo(-8, 9); g.quadraticCurveTo(0, -9, 8, 9); g.closePath(); g.fill();
        g.fillStyle = d.color; g.beginPath(); g.moveTo(-5.5, -2); g.quadraticCurveTo(0, -17 + bob * 0.4, 5.5, -2); g.closePath(); g.fill();
        g.fillStyle = d.dark; g.beginPath(); g.ellipse(face * 1, -6 + bob * 0.4, 4.4, 4, 0, 0, TAU); g.fill();
        g.fillStyle = '#ffb347'; g.fillRect(-2 + face * 1.8, -7 + bob * 0.4, 1.6, 1.6); g.fillRect(0.6 + face * 1.8, -7 + bob * 0.4, 1.6, 1.6);
        g.save(); g.translate(7, -2); g.rotate(e.windup > 0 ? e.aimAngle - e.aimAngle : 0);
        g.strokeStyle = '#b98d4e'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 10, -1.1, 1.1); g.stroke();
        g.strokeStyle = 'rgba(240,235,215,.8)'; g.lineWidth = 1; g.beginPath(); g.moveTo(4.5, -8.9); g.lineTo(e.windup > 0 ? -4 : 4.5, 0); g.lineTo(4.5, 8.9); g.stroke();
        g.restore();
        g.fillStyle = '#7a5a34'; g.fillRect(-9, -6, 3, 10);
        if (e.windup > 0) { g.strokeStyle = 'rgba(255,120,90,.8)'; g.setLineDash([4, 4]); g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(e.aimAngle) * 240, Math.sin(e.aimAngle) * 240); g.stroke(); g.setLineDash([]); }
        break;
      }
      case 'mage': {
        g.fillStyle = d.color2; g.beginPath(); g.moveTo(-9, 10); g.quadraticCurveTo(-8, -8, 0, -19 + bob); g.quadraticCurveTo(8, -8, 9, 10); g.closePath(); g.fill();
        g.fillStyle = d.color; g.beginPath(); g.moveTo(-4.5, -4 + bob); g.quadraticCurveTo(0, -19 + bob, 4.5, -4 + bob); g.lineTo(2, 3 + bob); g.lineTo(-2, 3 + bob); g.closePath(); g.fill();
        g.fillStyle = d.dark; g.beginPath(); g.ellipse(0, -6 + bob, 3.8, 4, 0, 0, TAU); g.fill();
        g.fillStyle = '#d6b8ff'; g.fillRect(-2.2 + face * 1.2, -7.4 + bob, 1.6, 2); g.fillRect(0.6 + face * 1.2, -7.4 + bob, 1.6, 2);
        g.fillStyle = d.color; g.fillRect(-8, 0, 16, 2);
        g.fillStyle = '#4a3a28'; g.fillRect(8, -12 + bob, 2.4, 20);
        const chg = e.windup > 0 ? 1.6 : 1;
        glowCircle(g, 9.2, -14 + bob, 8 * chg, 'rgba(190,140,255,.75)', 'rgba(120,80,255,0)');
        g.fillStyle = '#e6d4ff'; g.beginPath(); g.arc(9.2, -14 + bob, 3 * chg, 0, TAU); g.fill();
        if (e.windup > 0) { g.strokeStyle = 'rgba(190,140,255,.7)'; g.setLineDash([4, 4]); g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(e.aimAngle) * 180, Math.sin(e.aimAngle) * 180); g.stroke(); g.setLineDash([]); }
        break;
      }
      case 'bomber': {
        const fusing = e.fuse > 0;
        const pulse = fusing ? 1 + Math.sin(t * 34) * 0.12 : 1 + Math.sin(e.animT * 5 + e.id) * 0.04;
        g.save(); g.scale(pulse, pulse);
        g.fillStyle = d.color2; roundRectPath(g, -5.5, 0, 11, 11, 4); g.fill();
        g.fillStyle = '#f1e2c4'; g.fillRect(-3, 9, 2.4, 3); g.fillRect(0.8, 9, 2.4, 3);
        g.fillStyle = fusing ? '#ffca5a' : d.color; g.beginPath(); g.ellipse(0, -4, 13, 10, 0, Math.PI, TAU); g.ellipse(0, -4, 13, 5, 0, 0, Math.PI); g.fill();
        g.fillStyle = 'rgba(255,255,255,.28)'; g.beginPath(); g.ellipse(-5, -9, 4, 2.1, -0.4, 0, TAU); g.fill();
        g.fillStyle = d.color2; g.beginPath(); g.arc(-6, -5, 2.4, 0, TAU); g.arc(4, -8, 2, 0, TAU); g.arc(6, -2, 1.7, 0, TAU); g.fill();
        g.fillStyle = '#22110a'; g.fillRect(-4.2 + face * 1.2, 1, 2.2, 3); g.fillRect(2 + face * 1.2, 1, 2.2, 3);
        g.strokeStyle = '#4a3a28'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -13); g.quadraticCurveTo(4, -18, 2, -21); g.stroke();
        if (fusing) { glowCircle(g, 2, -22, 7, 'rgba(255,220,120,.95)', 'rgba(255,120,40,0)'); g.strokeStyle = 'rgba(255,90,70,.85)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 28 + Math.sin(t * 30) * 2, 0, TAU); g.stroke(); }
        g.restore();
        break;
      }
      case 'brute': {
        g.fillStyle = d.color2; roundRectPath(g, -14, -4, 10, 20, 4); g.fill(); roundRectPath(g, 4, -4, 10, 20, 4); g.fill();
        g.fillStyle = d.color2; g.fillRect(-9, 10, 7, 7); g.fillRect(2, 10, 7, 7);
        g.fillStyle = d.color; roundRectPath(g, -13, -13 + bob * 0.4, 26, 26, 8); g.fill();
        g.fillStyle = 'rgba(255,255,255,.14)'; roundRectPath(g, -11, -11 + bob * 0.4, 22, 7, 4); g.fill();
        g.fillStyle = d.dark; g.fillRect(-8, -6 + bob * 0.4, 7, 2); g.fillRect(-8, 0 + bob * 0.4, 10, 2); g.fillRect(2, -9 + bob * 0.4, 6, 2);
        g.fillStyle = d.dark; roundRectPath(g, -6, -22 + bob * 0.4, 12, 9, 3); g.fill();
        g.fillStyle = '#ffb347'; g.fillRect(-4 + face, -19 + bob * 0.4, 2.4, 2.4); g.fillRect(1.6 + face, -19 + bob * 0.4, 2.4, 2.4);
        g.fillStyle = '#ff7a5c'; g.fillRect(-1.5, -8 + bob * 0.4, 3, 4);
        if (e.windup > 0) { g.strokeStyle = 'rgba(255,110,90,.8)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 4, 92, 0, TAU); g.globalAlpha = 0.35; g.fillStyle = 'rgba(255,80,60,.25)'; g.fill(); g.globalAlpha = 1; g.stroke(); }
        break;
      }
      case 'knight': drawBossKnight(g, e, d, t, bob, face); break;
      case 'golem': drawBossGolem(g, e, d, t, bob, face); break;
      case 'lich': drawBossLich(g, e, d, t, bob, face); break;
    }
    g.filter = 'none';
    // 蓄力通用提示
    if (e.state === 'wind' && e.windupKind) {
      const k = e.windupKind;
      if (k === 'bossSlam') { const rad = e.slamR || 120; g.strokeStyle = 'rgba(255,90,70,.85)'; g.fillStyle = 'rgba(255,70,50,.16)'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, rad, 0, TAU); g.fill(); g.stroke(); }
      else if (k === 'bossDash') { g.save(); g.rotate(e.aimAngle); g.fillStyle = 'rgba(255,80,80,.22)'; g.fillRect(0, -17, 460, 34); g.strokeStyle = 'rgba(255,110,110,.8)'; g.lineWidth = 2; g.setLineDash([10, 8]); g.beginPath(); g.moveTo(0, -17); g.lineTo(460, -17); g.moveTo(0, 17); g.lineTo(460, 17); g.stroke(); g.setLineDash([]); g.restore(); }
      else if (k === 'bossRing' || k === 'bossFan' || k === 'bossHoming' || k === 'bossMortar' || k === 'bossSummon' || k === 'bossSpiral') {
        const col = k === 'bossSummon' ? '180,140,255' : '255,150,80';
        g.strokeStyle = 'rgba(' + col + ',.85)'; g.lineWidth = 2; g.beginPath(); g.arc(0, -4, e.r + 12 + Math.sin(t * 22) * 2, 0, TAU); g.stroke();
        if (k === 'bossFan' || k === 'bossHoming') { g.save(); g.rotate(e.aimAngle); g.fillStyle = 'rgba(' + col + ',.16)'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 190, -0.5, 0.5); g.closePath(); g.fill(); g.restore(); }
      }
    }
    drawHealthPip(g, e);
    g.restore();
  }

  function drawBossKnight(g, e, d, t, bob, face) {
    // 披风
    g.fillStyle = '#4a1622'; g.beginPath(); g.moveTo(-20, -14); g.quadraticCurveTo(-34, 10 + Math.sin(t * 5) * 3, -24, 24); g.lineTo(24, 24); g.quadraticCurveTo(34, 10 + Math.cos(t * 5) * 3, 20, -14); g.closePath(); g.fill();
    // 腿甲
    g.fillStyle = '#2b3147'; roundRectPath(g, -14, 12, 11, 12, 4); g.fill(); roundRectPath(g, 3, 12, 11, 12, 4); g.fill();
    // 躯干
    g.fillStyle = d.color2; roundRectPath(g, -19, -18 + bob, 38, 34, 10); g.fill();
    g.fillStyle = d.color; roundRectPath(g, -16, -15 + bob, 32, 18, 7); g.fill();
    g.fillStyle = d.accent; g.fillRect(-3, -12 + bob, 6, 16);
    g.fillStyle = '#f2c46b'; g.fillRect(-19, 6 + bob, 38, 3.4);
    // 肩甲尖刺
    g.fillStyle = d.color; g.beginPath(); g.moveTo(-25, -10 + bob); g.lineTo(-19, -24 + bob); g.lineTo(-11, -10 + bob); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(25, -10 + bob); g.lineTo(19, -24 + bob); g.lineTo(11, -10 + bob); g.closePath(); g.fill();
    // 头盔
    g.fillStyle = '#3a4260'; roundRectPath(g, -11, -38 + bob, 22, 22, 7); g.fill();
    g.fillStyle = d.dark; g.fillRect(-8, -31 + bob, 16, 6);
    g.fillStyle = '#ff4455'; g.fillRect(-6.4 + face * 1.5, -29.4 + bob, 4, 2.6); g.fillRect(2.4 + face * 1.5, -29.4 + bob, 4, 2.6);
    g.fillStyle = d.color; g.beginPath(); g.moveTo(-10, -36 + bob); g.lineTo(-17, -50 + bob); g.lineTo(-5, -39 + bob); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(10, -36 + bob); g.lineTo(17, -50 + bob); g.lineTo(5, -39 + bob); g.closePath(); g.fill();
    // 巨剑
    const sw = e.state === 'wind' && e.windupKind === 'bossSlam' ? -1.15 : (e.state === 'dash' ? 1.25 : 0.35 + Math.sin(e.animT * 3) * 0.12);
    g.save(); g.translate(19, -2 + bob); g.rotate(sw);
    g.fillStyle = '#3d2a1c'; g.fillRect(-2, -2.4, 12, 4.8); g.fillStyle = '#f2c46b'; g.fillRect(9, -6, 3.4, 12);
    const grd = g.createLinearGradient(12, 0, 54, 0); grd.addColorStop(0, '#aab6cc'); grd.addColorStop(1, '#f2f6ff');
    g.fillStyle = grd; g.beginPath(); g.moveTo(12, -5); g.lineTo(46, -4); g.lineTo(56, 0); g.lineTo(46, 4); g.lineTo(12, 5); g.closePath(); g.fill();
    if (e.state === 'wind') { g.strokeStyle = 'rgba(255,80,80,.7)'; g.lineWidth = 3; g.beginPath(); g.moveTo(12, 0); g.lineTo(58, 0); g.stroke(); }
    g.restore();
  }
  function drawBossGolem(g, e, d, t, bob, face) {
    // 双臂
    g.fillStyle = d.color2; roundRectPath(g, -34, -16 + bob, 16, 34, 7); g.fill(); roundRectPath(g, 18, -16 + bob, 16, 34, 7); g.fill();
    g.fillStyle = d.color; g.beginPath(); g.arc(-26, 20 + bob, 11, 0, TAU); g.arc(26, 20 + bob, 11, 0, TAU); g.fill();
    // 熔岩裂纹
    g.strokeStyle = d.accent; g.lineWidth = 2; g.globalAlpha = 0.85;
    g.beginPath(); g.moveTo(-26, -2 + bob); g.lineTo(-24, 8 + bob); g.lineTo(-30, 14 + bob); g.moveTo(26, -6 + bob); g.lineTo(23, 4 + bob); g.lineTo(29, 10 + bob); g.stroke(); g.globalAlpha = 1;
    // 躯干
    const grd = g.createLinearGradient(0, -32 + bob, 0, 24 + bob); grd.addColorStop(0, d.color); grd.addColorStop(1, d.color2);
    g.fillStyle = grd; roundRectPath(g, -24, -30 + bob, 48, 54, 12); g.fill();
    g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(-14, -26 + bob, 4, 46); g.fillRect(9, -22 + bob, 5, 42);
    // 熔核
    const corePulse = 0.85 + Math.sin(t * 6) * 0.15 + (e.state === 'wind' ? 0.25 : 0);
    glowCircle(g, 0, -2 + bob, 22 * corePulse, 'rgba(255,170,70,.95)', 'rgba(255,90,30,0)');
    g.fillStyle = '#ffd27a'; g.beginPath(); g.arc(0, -2 + bob, 6.5 * corePulse, 0, TAU); g.fill();
    g.fillStyle = '#fff3d0'; g.beginPath(); g.arc(0, -2 + bob, 3, 0, TAU); g.fill();
    // 头
    g.fillStyle = d.color2; roundRectPath(g, -11, -45 + bob, 22, 16, 5); g.fill();
    g.fillStyle = '#ffb347'; g.fillRect(-7 + face * 1.6, -39 + bob, 5, 3.4); g.fillRect(2 + face * 1.6, -39 + bob, 5, 3.4);
    g.fillStyle = d.accent; g.fillRect(-6, -33 + bob, 12, 1.8);
    // 头顶碎石
    g.fillStyle = d.color; g.beginPath(); g.moveTo(-9, -45 + bob); g.lineTo(-4, -54 + bob); g.lineTo(1, -46 + bob); g.lineTo(7, -52 + bob); g.lineTo(10, -44 + bob); g.closePath(); g.fill();
  }
  function drawBossLich(g, e, d, t, bob, face) {
    const float = Math.sin(t * 2.6) * 3;
    // 幽灵下摆
    g.fillStyle = 'rgba(60,40,110,.55)';
    g.beginPath(); g.moveTo(-16, 2); g.quadraticCurveTo(-20, 22 + Math.sin(t * 4) * 3, -8, 26, 0); g.lineTo(8, 26); g.quadraticCurveTo(20, 22 - Math.sin(t * 4) * 3, 16, 2); g.closePath(); g.fill();
    // 长袍
    g.fillStyle = d.color2; g.beginPath(); g.moveTo(-17, 20); g.quadraticCurveTo(-16, -12, 0, -22 + float); g.quadraticCurveTo(16, -12, 17, 20); g.closePath(); g.fill();
    g.fillStyle = d.color; g.beginPath(); g.moveTo(-9, 14); g.quadraticCurveTo(-8, -6, 0, -16 + float); g.quadraticCurveTo(8, -6, 9, 14); g.closePath(); g.fill();
    g.fillStyle = d.dark; g.fillRect(-17, 10, 34, 3); g.fillStyle = d.accent; g.fillRect(-2.4, 10, 4.8, 3);
    // 兜帽与骷髅
    g.fillStyle = d.color2; g.beginPath(); g.moveTo(-14, -10 + float); g.quadraticCurveTo(0, -40 + float, 14, -10 + float); g.lineTo(8, -4 + float); g.lineTo(-8, -4 + float); g.closePath(); g.fill();
    g.fillStyle = '#e8e2d2'; g.beginPath(); g.arc(0, -16 + float, 7.4, 0, TAU); g.fill();
    g.fillStyle = '#0d1c22'; g.beginPath(); g.ellipse(-3.2 + face * 1.2, -17.4 + float, 2.2, 2.6, 0, 0, TAU); g.ellipse(3.2 + face * 1.2, -17.4 + float, 2.2, 2.6, 0, 0, TAU); g.fill();
    g.fillStyle = d.accent; g.beginPath(); g.arc(-3.2 + face * 1.2, -17.2 + float, 1.1, 0, TAU); g.arc(3.2 + face * 1.2, -17.2 + float, 1.1, 0, TAU); g.fill();
    g.fillStyle = '#0d1c22'; g.fillRect(-1, -11.6 + float, 2, 1.6);
    // 王冠
    g.fillStyle = d.accent; g.beginPath(); g.moveTo(-7, -22 + float); g.lineTo(-8, -30 + float); g.lineTo(-4, -25 + float); g.lineTo(0, -32 + float); g.lineTo(4, -25 + float); g.lineTo(8, -30 + float); g.lineTo(7, -22 + float); g.closePath(); g.fill();
    // 双手邪能
    for (let k = -1; k <= 1; k += 2) {
      const hx = k * 21, hy = 2 + Math.sin(t * 3 + k) * 2 + float * 0.4;
      glowCircle(g, hx, hy, 11, 'rgba(190,150,255,.85)', 'rgba(120,80,255,0)');
      g.fillStyle = '#e8e2d2'; g.beginPath(); g.arc(hx, hy, 3.4, 0, TAU); g.fill();
    }
    // 环绕魂火
    const orbN = e.enraged ? 5 : 3;
    for (let i = 0; i < orbN; i++) {
      const a = t * (e.enraged ? 2.6 : 1.7) + i / orbN * TAU;
      const ox = Math.cos(a) * 30, oy = -8 + Math.sin(a) * 10 + float * 0.3;
      glowCircle(g, ox, oy, 7, 'rgba(220,190,255,.9)', 'rgba(140,90,255,0)');
    }
    if (e.state === 'spiral') { g.strokeStyle = 'rgba(200,160,255,.7)'; g.lineWidth = 2; g.beginPath(); g.arc(0, -6, 30 + Math.sin(t * 16) * 3, 0, TAU); g.stroke(); }
  }

  /* ===== PART7 ===== */

  // ============================================================
  // 11. 渲染：世界物件
  // ============================================================
  function drawRuneFloor(g, r, accent, t, emissive) {
    g.save(); g.translate(r.x, r.y);
    if (!emissive) {
      // 石质基座
      g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(0, 3, 30, 18, 0, 0, TAU); g.fill();
      g.fillStyle = '#1a1826'; g.beginPath(); g.ellipse(0, 0, 26, 16, 0, 0, TAU); g.fill();
      g.strokeStyle = r.active ? accent : 'rgba(200,195,225,.35)'; g.globalAlpha = r.active ? 0.9 : 0.55; g.lineWidth = 2;
      g.beginPath(); g.ellipse(0, 0, 22, 13, 0, 0, TAU); g.stroke();
      g.globalAlpha = 1;
      const rot = t * (r.active ? 1.2 : 0.5) * (r.spinDir || 1);
      g.strokeStyle = accent; g.globalAlpha = r.active ? 0.85 : 0.4; g.lineWidth = 2;
      g.setLineDash([9, 7]); g.lineDashOffset = -rot * 14;
      g.beginPath(); g.ellipse(0, 0, 34, 20, 0, 0, TAU); g.stroke();
      g.setLineDash([]); g.globalAlpha = 1;
      // 地面符纹
      g.strokeStyle = accent; g.globalAlpha = r.active ? 0.85 : 0.4; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(-10, 0); g.lineTo(0, -8); g.lineTo(10, 0); g.lineTo(0, 8); g.closePath(); g.stroke();
      g.beginPath(); g.arc(0, 0, 3.6, 0, TAU); g.stroke();
      g.globalAlpha = 1;
      // 悬浮菱形水晶
      const bob = Math.sin(t * 2.4 + r.pulse) * 3.5;
      const cy = -30 + bob;
      if (!r.active) {
        g.fillStyle = 'rgba(10,8,20,.85)'; g.beginPath(); g.moveTo(0, cy - 11); g.lineTo(7, cy); g.lineTo(0, cy + 11); g.lineTo(-7, cy); g.closePath(); g.fill();
        g.strokeStyle = accent; g.globalAlpha = 0.75; g.lineWidth = 1.6; g.stroke(); g.globalAlpha = 1;
        g.fillStyle = accent; g.globalAlpha = 0.5; g.beginPath(); g.moveTo(0, cy - 5); g.lineTo(3, cy); g.lineTo(0, cy + 5); g.lineTo(-3, cy); g.closePath(); g.fill(); g.globalAlpha = 1;
      }
    } else {
      const bob = Math.sin(t * 2.4 + r.pulse) * 3.5;
      if (r.active) {
        // 光柱 + 亮晶
        const grd = g.createLinearGradient(0, -120, 0, 6);
        grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.5, hexA(accent, 0.22)); grd.addColorStop(1, hexA(accent, 0.5));
        g.fillStyle = grd; g.beginPath(); g.moveTo(-16, 0); g.lineTo(-7, -120); g.lineTo(7, -120); g.lineTo(16, 0); g.closePath(); g.fill();
        g.strokeStyle = accent; g.lineWidth = 2; g.globalAlpha = 0.8;
        g.beginPath(); g.ellipse(0, 0, 32, 18, 0, 0, TAU); g.stroke(); g.globalAlpha = 1;
        const cy = -34 + bob;
        glowCircle(g, 0, cy, 22, hexA(accent, 0.7), hexA(accent, 0));
        g.fillStyle = '#fff9e8'; g.beginPath(); g.moveTo(0, cy - 12); g.lineTo(7.5, cy); g.lineTo(0, cy + 12); g.lineTo(-7.5, cy); g.closePath(); g.fill();
        g.fillStyle = accent; g.beginPath(); g.moveTo(0, cy - 7); g.lineTo(4, cy); g.lineTo(0, cy + 7); g.lineTo(-4, cy); g.closePath(); g.fill();
      } else if (r.progress > 0) {
        // 引导进度环
        const p = clamp(r.progress, 0, 1);
        g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 5; g.beginPath(); g.arc(0, -14, 26, 0, TAU); g.stroke();
        g.strokeStyle = '#ffe2a1'; g.lineWidth = 4; g.beginPath(); g.arc(0, -14, 26, -Math.PI / 2, -Math.PI / 2 + TAU * p); g.stroke();
        glowCircle(g, 0, -34, 16 + p * 14, hexA(accent, 0.35 + p * 0.4), hexA(accent, 0));
      }
    }
    g.restore();
  }
  function hexA(hex, a) {
    if (!hex || hex.charAt(0) !== '#') return hex || 'rgba(255,255,255,' + a + ')';
    let h = hex.slice(1);
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function drawPortalFloor(g, po, t) {
    g.save(); g.translate(po.x, po.y);
    // 石环
    g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.ellipse(0, 4, 36, 22, 0, 0, TAU); g.fill();
    g.fillStyle = '#252036';
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * TAU + (po.open ? t * 0.25 : 0);
      const sx = Math.cos(a) * 31, sy = Math.sin(a) * 18;
      g.beginPath(); g.ellipse(sx, sy, 6.5, 5, a, 0, TAU); g.fill();
    }
    g.strokeStyle = po.open ? '#c9a6ff' : 'rgba(150,135,190,.45)'; g.lineWidth = 2;
    g.beginPath(); g.ellipse(0, 0, 27, 15, 0, 0, TAU); g.stroke();
    if (!po.open) {
      g.fillStyle = '#0d0b18'; g.beginPath(); g.ellipse(0, 0, 22, 12, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(160,140,210,.4)'; g.lineWidth = 1.6; g.setLineDash([5, 5]);
      g.beginPath(); g.ellipse(0, 0, 16, 9, 0, 0, TAU); g.stroke(); g.setLineDash([]);
      // 封印锁纹
      g.strokeStyle = 'rgba(190,170,240,.5)'; g.lineWidth = 2;
      g.beginPath(); g.arc(0, -3, 4, Math.PI, 0); g.stroke(); g.strokeRect(-6, -3, 12, 9);
      g.fillStyle = 'rgba(190,170,240,.6)'; g.fillRect(-1, 0, 2, 4);
    }
    g.restore();
  }
  function drawPortalEmissive(g, po, t, progress) {
    g.save(); g.translate(po.x, po.y);
    if (po.open) {
      glowCircle(g, 0, 0, 44, 'rgba(170,130,255,.5)', 'rgba(120,80,230,0)');
      const grd = g.createLinearGradient(0, -100, 0, 14);
      grd.addColorStop(0, 'rgba(190,150,255,0)'); grd.addColorStop(0.55, 'rgba(170,130,255,.2)'); grd.addColorStop(1, 'rgba(200,170,255,.5)');
      g.fillStyle = grd; g.beginPath(); g.moveTo(-22, 2); g.lineTo(-10, -100); g.lineTo(10, -100); g.lineTo(22, 2); g.closePath(); g.fill();
      // 漩涡
      for (let i = 0; i < 4; i++) {
        const a0 = t * 2.6 + i * Math.PI / 2, rad = 20 - i * 3.6;
        g.strokeStyle = i % 2 ? 'rgba(240,225,255,.9)' : 'rgba(160,120,255,.9)'; g.lineWidth = 3.2; g.lineCap = 'round';
        g.beginPath(); g.ellipse(0, 0, rad, rad * 0.56, 0, a0, a0 + 1.5); g.stroke();
      }
      glowCircle(g, 0, 0, 10, 'rgba(255,250,255,.95)', 'rgba(200,170,255,0)');
      for (let i = 0; i < 5; i++) {
        const a = t * 1.4 + i * 1.256, rr = 24 + Math.sin(t * 3 + i) * 5;
        const px = Math.cos(a) * rr, py = Math.sin(a) * rr * 0.55 - 6 - ((t * 26 + i * 17) % 34);
        g.fillStyle = 'rgba(220,200,255,.8)'; g.fillRect(px - 1.2, py - 1.2, 2.4, 2.4);
      }
      if (progress > 0) {
        g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 5; g.beginPath(); g.arc(0, -12, 36, 0, TAU); g.stroke();
        g.strokeStyle = '#ffe2a1'; g.lineWidth = 4; g.beginPath(); g.arc(0, -12, 36, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(progress, 0, 1)); g.stroke();
      }
    }
    g.restore();
  }

  function drawHazardFloor(g, h, t) {
    const p = 1 - clamp(h.delay / h.max, 0, 1);
    g.save(); g.translate(h.x, h.y);
    g.fillStyle = 'rgba(255,90,40,' + (0.08 + p * 0.16) + ')'; g.beginPath(); g.arc(0, 0, h.r, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,140,70,.9)'; g.lineWidth = 2.2; g.setLineDash([7, 5]); g.lineDashOffset = -t * 16;
    g.beginPath(); g.arc(0, 0, h.r, 0, TAU); g.stroke(); g.setLineDash([]);
    g.strokeStyle = 'rgba(255,220,150,.9)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, h.r * (1 - p), 0, TAU); g.stroke();
    g.fillStyle = 'rgba(255,200,120,.85)'; g.fillRect(-2, -2, 4, 4);
    g.restore();
  }

  function drawChestSprite(g, ch, t) {
    const kind = ch.kind || 'wood';
    const pal = kind === 'gold'
      ? { body: '#8a6a1c', body2: '#c9982a', lid: '#ffd766', trim: '#fff1a8', dark: '#4a3410', glow: 'rgba(255,215,110,.34)', spark: '#fff3c4' }
      : kind === 'silver'
        ? { body: '#6f7f96', body2: '#9db0ca', lid: '#d7e4f5', trim: '#f0f7ff', dark: '#3a4658', glow: 'rgba(190,225,255,.28)', spark: '#eaf5ff' }
        : { body: '#6e4523', body2: '#8a5a2e', lid: '#8e5d31', trim: '#f2c46b', dark: '#5a3619', glow: 'rgba(242,196,107,.24)', spark: '#ffe9a8' };
    g.save(); g.translate(ch.x, ch.y);
    drawShadow(g, 0, 8, 15, 5);
    if (!ch.opened) {
      const pulseR = kind === 'wood' ? 28 : kind === 'silver' ? 34 : 38;
      glowCircle(g, 0, -6, pulseR + Math.sin(t * 3 + ch.pulse) * 4, pal.glow, 'rgba(0,0,0,0)');
      g.fillStyle = pal.body; roundRectPath(g, -14, -10, 28, 18, 3); g.fill();
      g.fillStyle = pal.lid; roundRectPath(g, -14, -14, 28, 9, 4); g.fill();
      g.fillStyle = pal.trim; g.fillRect(-14, -7, 28, 3); g.fillRect(-2.4, -9, 4.8, 8);
      if (kind !== 'wood') {
        g.fillStyle = pal.trim;
        g.fillRect(-14, -14, 2.4, 9); g.fillRect(11.6, -14, 2.4, 9);
        g.fillRect(-14, -4, 2.4, 10); g.fillRect(11.6, -4, 2.4, 10);
        g.fillStyle = 'rgba(255,255,255,.45)'; g.fillRect(-10, -13, 9, 1.4);
      }
      g.fillStyle = pal.dark; g.fillRect(-14, 3, 28, 1.6);
      g.fillStyle = pal.spark; g.beginPath(); g.arc(0, -2 + Math.sin(t * 4 + ch.pulse) * 1.2, 2.4, 0, TAU); g.fill();
      // 金宝箱与银宝箱均需钥匙：无钥匙显示锁扣，持有钥匙时锁孔发光
      if (kind === 'gold' || kind === 'silver') {
        const hasKey = !!(run && (run.keys || 0) > 0);
        const lockCol = kind === 'gold' ? '#ffd166' : '#d8ebff';
        if (!hasKey) {
          g.fillStyle = '#3a2a12'; roundRectPath(g, -4.5, -3, 9, 8, 2); g.fill();
          g.strokeStyle = lockCol; g.lineWidth = 1.8; g.beginPath(); g.arc(0, -3, 3.2, Math.PI, 0); g.stroke();
          g.fillStyle = lockCol; g.beginPath(); g.arc(0, 0.5, 1.5, 0, TAU); g.fill();
        } else {
          glowCircle(g, 0, 0, 9, kind === 'gold' ? 'rgba(255,235,170,.55)' : 'rgba(205,235,255,.55)', 'rgba(0,0,0,0)');
        }
      }
      const sp = (t * 0.8 + ch.pulse) % 1;
      g.fillStyle = pal.spark; g.globalAlpha = 1 - sp;
      g.fillRect(-10 + ch.pulse * 4, -20 - sp * 12, 2, 2); g.fillRect(9, -16 - ((sp + 0.4) % 1) * 12, 2, 2);
      g.globalAlpha = 1;
    } else {
      g.fillStyle = pal.body; roundRectPath(g, -14, -4, 28, 12, 3); g.fill();
      g.fillStyle = '#140d0a'; roundRectPath(g, -12, -7, 24, 5, 2); g.fill();
      g.fillStyle = pal.body2; g.save(); g.translate(0, -6); g.rotate(-0.7); roundRectPath(g, -14, -8, 28, 8, 3); g.fill(); g.fillStyle = pal.trim; g.fillRect(-14, -3, 28, 2.4); g.restore();
      g.fillStyle = pal.trim; g.fillRect(-14, 2, 28, 2.4);
      g.fillStyle = pal.dark; g.fillRect(-14, 6, 28, 1.6);
    }
    g.restore();
  }
  function drawMerchantSprite(g, sh, t) {
    g.save(); g.translate(sh.x, sh.y);
    drawShadow(g, 0, 10, 14, 5);
    const bob = Math.sin(t * 2.2 + 1.3) * 1.2;
    // 灯笼光晕
    glowCircle(g, 15, -4, 34, 'rgba(255,196,100,.25)', 'rgba(255,196,100,0)');
    // 摊位布篷
    g.fillStyle = '#3a2a55'; roundRectPath(g, -17, -30, 34, 9, 3); g.fill();
    g.fillStyle = '#c9a45c'; g.fillRect(-17, -25, 34, 2);
    for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#6b4aa0' : '#8f6bc9'; g.fillRect(-17 + i * 8.5, -30, 4.5, 6); }
    // 斗篷身体
    g.fillStyle = '#2f3a52'; roundRectPath(g, -10, -8 + bob, 20, 20, 5); g.fill();
    g.fillStyle = '#3f4f70'; roundRectPath(g, -8, -6 + bob, 16, 12, 4); g.fill();
    g.fillStyle = '#d9b36a'; g.fillRect(-2, -4 + bob, 4, 14);
    // 脸与兜帽
    g.fillStyle = '#4a3a63'; g.beginPath(); g.arc(0, -13 + bob, 9.5, 0, TAU); g.fill();
    g.fillStyle = '#e9c9a0'; g.beginPath(); g.arc(0, -12 + bob, 6, 0, TAU); g.fill();
    g.fillStyle = '#f2e6d0'; g.beginPath(); g.moveTo(-5, -10 + bob); g.quadraticCurveTo(0, -1 + bob, 5, -10 + bob); g.closePath(); g.fill();
    g.fillStyle = '#20152e'; g.beginPath(); g.arc(-2.4, -13 + bob, 1.2, 0, TAU); g.arc(2.4, -13 + bob, 1.2, 0, TAU); g.fill();
    // 钱袋
    g.fillStyle = '#8a6a3b'; g.beginPath(); g.ellipse(-13, 2 + bob * 0.3, 5, 6, 0, 0, TAU); g.fill();
    g.fillStyle = '#ffd166'; g.beginPath(); g.arc(-13, 0, 2, 0, TAU); g.fill();
    // 灯笼
    g.strokeStyle = '#5a4630'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(12, 2 + bob); g.lineTo(15, -8 + bob); g.stroke();
    g.fillStyle = '#ffcf6b'; roundRectPath(g, 12, -8 + bob, 7, 9, 2); g.fill();
    g.fillStyle = '#fff3c4'; g.fillRect(14, -6 + bob, 3, 5);
    // 商字招牌
    g.fillStyle = 'rgba(255,209,102,.95)'; g.font = 'bold 11px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText('商', 0, -36 + Math.sin(t * 3) * 1.5);
    // 下方地面展示在售的三件装备，并标注购买按键
    if (sh.stock && sh.stock.length) {
      const n = sh.stock.length;
      const gap = 32;
      const near = player ? dist(player.x, player.y, sh.x, sh.y) < 86 : false;
      const baseY = 31;
      sh.stock.forEach((offer, i) => {
        if (offer.sold || !offer.item) return;
        const it = offer.item;
        const dx = (i - (n - 1) / 2) * gap;
        const rc = RARITY_COLORS[it.rarity] || '#93a9cc';
        const rg = RARITY_GLOW[it.rarity] || 'rgba(255,255,255,.35)';
        g.save(); g.translate(dx, baseY);
        glowCircle(g, 0, 0, 16, rg, 'rgba(0,0,0,0)');
        g.fillStyle = 'rgba(14,10,24,.86)';
        roundRectPath(g, -13, -13, 26, 26, 6); g.fill();
        g.strokeStyle = rc; g.globalAlpha = near ? 1 : 0.82; g.lineWidth = 1.4;
        roundRectPath(g, -13, -13, 26, 26, 6); g.stroke();
        g.globalAlpha = 1;
        g.save(); g.scale(0.62, 0.62);
        drawItemGlyph(g, it, t + i * 0.8);
        g.restore();
        // 左上角数字键角标
        g.fillStyle = near ? 'rgba(242,196,107,.96)' : 'rgba(242,196,107,.72)';
        roundRectPath(g, -17, -17, 12, 12, 3); g.fill();
        g.fillStyle = '#1b1308'; g.font = 'bold 9px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(i + 1), -11, -10.5);
        g.textBaseline = 'alphabetic';
        // 价格
        const afford = run && run.gold >= it.price;
        g.font = 'bold 9px system-ui, sans-serif'; g.textAlign = 'center';
        g.fillStyle = afford ? '#ffe2a1' : '#9c90b8';
        g.fillText(it.price + '金', 0, 25);
        g.restore();
      });
      // 地面上的购买按键提示
      const hint = '按 1 / 2 / 3 键购买';
      const yHint = baseY + 39;
      g.font = 'bold 10px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 3; g.strokeStyle = 'rgba(8,6,14,.85)';
      g.strokeText(hint, 0, yHint);
      g.fillStyle = near ? '#ffe2a1' : 'rgba(255,226,161,.82)';
      g.fillText(hint, 0, yHint);
      g.textBaseline = 'alphabetic';
    }
    g.restore();
  }

  function drawCrateSprite(g, c, t) {
    g.save(); g.translate(c.x, c.y);
    drawShadow(g, 0, 8, 12, 4.4);
    if (c.kind === 'crate') {
      g.fillStyle = '#7d5630'; roundRectPath(g, -12, -12, 24, 22, 2); g.fill();
      g.strokeStyle = '#4b301a'; g.lineWidth = 2;
      roundRectPath(g, -12, -12, 24, 22, 2); g.stroke();
      g.beginPath(); g.moveTo(-11, -11); g.lineTo(11, 9); g.moveTo(11, -11); g.lineTo(-11, 9); g.stroke();
      g.fillStyle = '#a67645'; g.fillRect(-12, -12, 24, 3); g.fillRect(-2, -12, 4, 22);
      g.fillStyle = '#e0b070'; g.fillRect(-10, -11, 8, 1.4);
    } else {
      g.fillStyle = '#5d3b5e'; g.beginPath(); g.ellipse(0, 0, 11, 12, 0, 0, TAU); g.fill();
      g.fillStyle = '#7c5280'; g.beginPath(); g.ellipse(-2, -2, 8, 9, 0, 0, TAU); g.fill();
      g.fillStyle = '#4a2c4d'; g.beginPath(); g.ellipse(0, -10, 7, 3.4, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.ellipse(-4, -4, 2.6, 4.4, 0.4, 0, TAU); g.fill();
      g.fillStyle = '#e6c27a'; g.fillRect(-11, -3, 22, 2.4);
    }
    g.restore();
  }

  function drawItemGlyph(g, item, t) {
    const slot = item.slot || 'trinket';
    const rc = RARITY_COLORS[item.rarity] || '#ffffff';
    const bob = Math.sin(t * 3.2) * 1.4;
    g.save(); g.translate(0, bob);
    if (slot === 'weapon') {
      if (item.icon === 'i-bow') {
        g.strokeStyle = '#d9b36a'; g.lineWidth = 2.2; g.lineCap = 'round';
        g.beginPath(); g.arc(-2, 0, 8, -1.1, 1.1); g.stroke();
        g.strokeStyle = 'rgba(245,240,220,.85)'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(1.4, -7.1); g.lineTo(1.4, 7.1); g.stroke();
        g.strokeStyle = rc; g.lineWidth = 2; g.beginPath(); g.moveTo(1.4, 0); g.lineTo(10, 0); g.stroke();
      } else if (item.icon === 'i-axe') {
        g.strokeStyle = '#8a5a2e'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(-7, 7); g.lineTo(6, -6); g.stroke();
        g.fillStyle = rc; g.beginPath(); g.moveTo(2, -9); g.quadraticCurveTo(11, -7, 9, 2); g.quadraticCurveTo(5, -2, 1, -2); g.closePath(); g.fill();
      } else if (item.icon === 'i-dagger' || item.icon === 'i-twin-dagger') {
        g.fillStyle = '#6b4a2c'; g.fillRect(-8, 2, 5, 2.4);
        g.fillStyle = rc; g.beginPath(); g.moveTo(-3, 1); g.lineTo(8, -2); g.lineTo(10, 0); g.lineTo(-3, 5); g.closePath(); g.fill();
      } else if (item.icon === 'i-flame' || item.icon === 'i-star' || item.icon === 'i-halo' || item.icon === 'i-staff' || item.icon === 'i-scepter') {
        g.strokeStyle = '#8a5a2e'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(-7, 8); g.lineTo(4, -4); g.stroke();
        g.fillStyle = rc; g.beginPath(); g.arc(5, -6, 4.4, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(4, -7, 1.6, 0, TAU); g.fill();
      } else {
        g.fillStyle = '#6b4a2c'; g.fillRect(-9, 2, 5, 2.6);
        g.fillStyle = '#d9b36a'; g.fillRect(-5, -3, 2.4, 10);
        g.fillStyle = rc; g.beginPath(); g.moveTo(-3, -1.6); g.lineTo(7, -2.2); g.lineTo(11, 0); g.lineTo(7, 2.2); g.lineTo(-3, 1.6); g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(-1, -1.3, 7, 1);
      }
    } else if (slot === 'armor') {
      g.fillStyle = '#4a556e'; g.beginPath(); g.moveTo(-7, -7); g.lineTo(-2, -9); g.lineTo(0, -6); g.lineTo(2, -9); g.lineTo(7, -7); g.lineTo(8, 6); g.lineTo(0, 10); g.lineTo(-8, 6); g.closePath(); g.fill();
      g.fillStyle = rc; g.beginPath(); g.moveTo(-5, -5); g.lineTo(0, -2); g.lineTo(5, -5); g.lineTo(6, 5); g.lineTo(0, 8); g.lineTo(-6, 5); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(-1, -2, 2, 7);
    } else {
      g.strokeStyle = rc; g.lineWidth = 2.4; g.beginPath(); g.arc(0, 2, 6.5, 0, TAU); g.stroke();
      g.fillStyle = rc; g.beginPath(); g.moveTo(0, -10); g.lineTo(4.4, -4.5); g.lineTo(0, 0); g.lineTo(-4.4, -4.5); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(-1.4, -5.4, 1.2, 0, TAU); g.fill();
    }
    g.restore();
  }

  function drawPickupSprite(g, o, t) {
    g.save(); g.translate(o.x, o.y + Math.sin(t * 4 + o.phase) * 1.6);
    if (o.type === 'xp') {
      const big = o.value >= 4;
      glowCircle(g, 0, 0, big ? 12 : 9, 'rgba(110,240,210,.5)', 'rgba(110,240,210,0)');
      g.fillStyle = '#5fe0c0'; g.beginPath(); g.arc(0, 0, big ? 4.2 : 3.2, 0, TAU); g.fill();
      g.fillStyle = '#eafff8'; g.beginPath(); g.arc(-1, -1, big ? 1.8 : 1.3, 0, TAU); g.fill();
      if (big) { g.strokeStyle = 'rgba(190,255,240,.7)'; g.lineWidth = 1.2; g.beginPath(); g.arc(0, 0, 5.4, t * 2, t * 2 + 1.8); g.stroke(); }
    } else if (o.type === 'gold') {
      glowCircle(g, 0, 0, 11, 'rgba(255,209,102,.5)', 'rgba(255,209,102,0)');
      g.fillStyle = '#ffd166'; g.beginPath(); g.ellipse(0, 0, 5.2, 4.4, 0, 0, TAU); g.fill();
      g.fillStyle = '#c9892b'; g.beginPath(); g.ellipse(0, 0.4, 3.4, 2.8, 0, 0, TAU); g.fill();
      g.fillStyle = '#fff3c4'; g.fillRect(-1, -1.6, 2, 3.2);
    } else if (o.type === 'key') {
      glowCircle(g, 0, 0, 17, 'rgba(255,220,130,.52)', 'rgba(255,200,90,0)');
      g.save(); g.rotate(-0.5);
      g.strokeStyle = '#ffe2a1'; g.lineWidth = 2.4; g.lineCap = 'round';
      g.beginPath(); g.arc(-5, 0, 4.4, 0, TAU); g.stroke();
      g.beginPath(); g.moveTo(-0.6, 0); g.lineTo(10, 0); g.stroke();
      g.beginPath(); g.moveTo(6, 0); g.lineTo(6, 4.4); g.moveTo(9.4, 0); g.lineTo(9.4, 3.4); g.stroke();
      g.fillStyle = '#ffd166'; g.beginPath(); g.arc(-5, 0, 1.5, 0, TAU); g.fill();
      g.restore();
    } else if (o.type === 'loot' && o.item) {
      const rc = RARITY_COLORS[o.item.rarity] || '#ffffff';
      const glow = RARITY_GLOW[o.item.rarity] || 'rgba(255,255,255,.4)';
      const pulse = 0.5 + 0.5 * Math.sin(t * 3.2 + o.phase);
      // 稀有度光柱，让地面掉落的装备一眼可见
      const grd = g.createLinearGradient(0, -58, 0, 10);
      grd.addColorStop(0, 'rgba(0,0,0,0)');
      grd.addColorStop(0.55, rc);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.save(); g.globalAlpha = 0.2 + pulse * 0.16; g.fillStyle = grd;
      g.beginPath(); g.moveTo(-8, 10); g.lineTo(-3, -56); g.lineTo(3, -56); g.lineTo(8, 10); g.closePath(); g.fill(); g.restore();
      // 地面光环
      g.save(); g.globalAlpha = 0.7; g.strokeStyle = rc; g.lineWidth = 1.6;
      g.beginPath(); g.ellipse(0, 11, 15 + pulse * 2.5, 5.4, 0, 0, TAU); g.stroke();
      g.globalAlpha = 0.28; g.fillStyle = rc;
      g.beginPath(); g.ellipse(0, 11, 13 + pulse * 2, 4.6, 0, 0, TAU); g.fill(); g.restore();
      glowCircle(g, 0, 0, 26 + pulse * 3, glow, 'rgba(0,0,0,0)');
      // 环绕星点
      for (let k = 0; k < 4; k++) {
        const sa = t * 1.7 + k * Math.PI / 2 + o.phase;
        g.globalAlpha = 0.5 + 0.35 * Math.sin(t * 5 + k);
        g.fillStyle = rc;
        g.beginPath(); g.arc(Math.cos(sa) * 16, Math.sin(sa) * 5.5 + 1, 1.4, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
      g.save(); g.scale(1.18, 1.18); drawItemGlyph(g, o.item, t); g.restore();
      // 常驻名称标签（槽位 + 装备名），靠近拾取后消失
      g.save();
      g.font = '700 10px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const label = (o.item.slot && EQUIP_SLOTS[o.item.slot] ? EQUIP_SLOTS[o.item.slot] + ' · ' : '') + o.item.name;
      const tw = g.measureText ? g.measureText(label).width : label.length * 10;
      g.fillStyle = 'rgba(8,6,16,.9)';
      roundRectPath(g, -tw / 2 - 7, -72, tw + 14, 17, 6); g.fill();
      g.strokeStyle = rc; g.lineWidth = 1; g.globalAlpha = 0.9;
      roundRectPath(g, -tw / 2 - 7, -72, tw + 14, 17, 6); g.stroke();
      g.globalAlpha = 1; g.fillStyle = rc; g.fillText(label, 0, -63);
      g.restore();
    } else {
      glowCircle(g, 0, 0, 15, 'rgba(255,93,115,.5)', 'rgba(255,93,115,0)');
      g.fillStyle = '#ff5d73';
      g.beginPath(); g.moveTo(0, 6); g.bezierCurveTo(-10, -2, -6, -9, 0, -4); g.bezierCurveTo(6, -9, 10, -2, 0, 6); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,.65)'; g.beginPath(); g.arc(-3.2, -3.6, 1.6, 0, TAU); g.fill();
    }
    g.restore();
  }

  function drawPlayerProj(g, b, t) {
    g.save(); g.translate(b.x, b.y);
    if (b.type === 'arrow') {
      g.rotate(b.angle);
      g.strokeStyle = '#e9dcc0'; g.lineWidth = 2; g.beginPath(); g.moveTo(-14, 0); g.lineTo(8, 0); g.stroke();
      g.fillStyle = b.crit ? '#ffe2a1' : '#bff5ff'; g.beginPath(); g.moveTo(13, 0); g.lineTo(6, -3.4); g.lineTo(6, 3.4); g.closePath(); g.fill();
      g.strokeStyle = '#8fd8ff'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-14, 0); g.lineTo(-18, -3); g.moveTo(-14, 0); g.lineTo(-18, 3); g.stroke();
    } else if (b.type === 'fireball') {
      glowCircle(g, 0, 0, 17, 'rgba(255,150,60,.6)', 'rgba(255,90,30,0)');
      g.fillStyle = '#ff8a3c'; g.beginPath(); g.arc(0, 0, 6.4, 0, TAU); g.fill();
      g.fillStyle = '#ffe2a1'; g.beginPath(); g.arc(1, -1, 3, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,180,90,.7)'; g.beginPath(); g.moveTo(-4, -4); g.quadraticCurveTo(-14, 0, -7, 5); g.quadraticCurveTo(-8, 1, -4, 4); g.closePath(); g.fill();
    } else if (b.type === 'dagger') {
      g.rotate(b.angle);
      g.fillStyle = '#6b4a2c'; g.fillRect(-11, -1.6, 5, 3.2);
      g.fillStyle = b.crit ? '#ffe2a1' : '#e6edf8'; g.beginPath(); g.moveTo(-6, -2.4); g.lineTo(8, -1.8); g.lineTo(13, 0); g.lineTo(8, 1.8); g.lineTo(-6, 2.4); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,.65)'; g.fillRect(-5, -1.4, 10, 1);
    } else if (b.type === 'wave') {
      g.rotate(b.angle);
      glowCircle(g, 4, 0, 34, 'rgba(255,226,161,.55)', 'rgba(255,190,90,0)');
      g.strokeStyle = '#fff2cf'; g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); g.arc(-10, 0, 22, -0.95, 0.95); g.stroke();
      g.strokeStyle = 'rgba(242,196,107,.85)'; g.lineWidth = 2.5;
      g.beginPath(); g.arc(-15, 0, 27, -0.75, 0.75); g.stroke();
      g.fillStyle = '#ffe2a1'; g.beginPath(); g.moveTo(20, 0); g.lineTo(6, -8); g.lineTo(9, 0); g.lineTo(6, 8); g.closePath(); g.fill();
    } else if (b.type === 'holy') {
      g.rotate(b.angle);
      glowCircle(g, 2, 0, 32, 'rgba(255,240,190,.8)', 'rgba(255,214,110,0)');
      g.fillStyle = '#fff8dc';
      g.beginPath(); g.moveTo(24, 0); g.lineTo(8, -7); g.lineTo(-12, -5); g.lineTo(-18, 0); g.lineTo(-12, 5); g.lineTo(8, 7); g.closePath(); g.fill();
      g.fillStyle = '#ffd166'; g.beginPath(); g.arc(6, 0, 3.6, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,236,170,.9)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-22, -8); g.lineTo(-30, -8); g.moveTo(-22, 8); g.lineTo(-30, 8); g.stroke();
    } else {
      glowCircle(g, 0, 0, 16, 'rgba(255,236,170,.6)', 'rgba(255,220,130,0)');
      g.strokeStyle = 'rgba(255,225,150,.85)'; g.lineWidth = 1.8; g.beginPath(); g.arc(0, 0, 8 + Math.sin(t * 8 + b.phase) * 1.2, 0, TAU); g.stroke();
      g.fillStyle = '#fff8dc'; g.beginPath(); g.arc(0, 0, 5.6, 0, TAU); g.fill();
      g.fillStyle = '#ffd166'; g.beginPath(); g.arc(0, 0, 3.2, 0, TAU); g.fill();
    }
    g.restore();
  }
  function drawEnemyProj(g, b, t) {
    g.save(); g.translate(b.x, b.y);
    if (b.type === 'arrow') {
      g.rotate(Math.atan2(b.vy, b.vx));
      g.strokeStyle = '#d8c9a8'; g.lineWidth = 2; g.beginPath(); g.moveTo(-11, 0); g.lineTo(7, 0); g.stroke();
      g.fillStyle = '#ff8a7a'; g.beginPath(); g.moveTo(11, 0); g.lineTo(5, -3); g.lineTo(5, 3); g.closePath(); g.fill();
    } else if (b.type === 'homing') {
      glowCircle(g, 0, 0, 14, 'rgba(200,160,255,.7)', 'rgba(140,90,255,0)');
      g.fillStyle = '#e6d4ff'; g.beginPath(); g.arc(0, 0, 4.4, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(220,190,255,.8)'; g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, 7 + Math.sin(t * 10 + b.phase) * 1.2, 0, TAU); g.stroke();
    } else if (b.type === 'orb') {
      glowCircle(g, 0, 0, 13, 'rgba(190,130,255,.7)', 'rgba(130,80,255,0)');
      g.fillStyle = '#c79cff'; g.beginPath(); g.arc(0, 0, 5.2, 0, TAU); g.fill();
      g.fillStyle = '#f2e6ff'; g.beginPath(); g.arc(0, 0, 2.4, 0, TAU); g.fill();
    } else if (b.type === 'poison') {
      glowCircle(g, 0, 0, 16, 'rgba(143,209,90,.7)', 'rgba(80,150,40,0)');
      g.fillStyle = '#7cc24a'; g.beginPath(); g.arc(0, 0, 6.2, 0, TAU); g.fill();
      g.fillStyle = '#d8ffb0'; g.beginPath(); g.arc(-1.6, -1.6, 2.4, 0, TAU); g.fill();
    } else {
      glowCircle(g, 0, 0, 11, 'rgba(255,110,90,.7)', 'rgba(255,70,50,0)');
      g.fillStyle = '#ff7a5c'; g.beginPath(); g.arc(0, 0, b.r, 0, TAU); g.fill();
      g.fillStyle = '#ffe2c8'; g.beginPath(); g.arc(-1, -1, b.r * 0.45, 0, TAU); g.fill();
    }
    g.restore();
  }

  function drawSlash(g, s) {
    const a = clamp(s.life / s.max, 0, 1);
    g.save(); g.translate(s.x, s.y);
    g.rotate(s.angle);
    const sweep = (1 - a) * 0.25;
    const a0 = -s.arc / 2 + sweep, a1 = s.arc / 2 + sweep;
    const grd = g.createRadialGradient(0, 0, s.range * 0.35, 0, 0, s.range);
    grd.addColorStop(0, hexA(s.color, 0)); grd.addColorStop(0.7, hexA(s.color, 0.35 * a)); grd.addColorStop(1, hexA(s.color, 0.75 * a));
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, s.range + (s.heavy ? 8 : 0), a0, a1); g.closePath(); g.fill();
    g.strokeStyle = hexA('#ffffff', 0.85 * a); g.lineWidth = s.heavy ? 4.5 : 3; g.lineCap = 'round';
    g.beginPath(); g.arc(0, 0, s.range - 2, a0 + (a1 - a0) * 0.25, a1); g.stroke();
    g.strokeStyle = hexA(s.color, 0.9 * a); g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, s.range * 0.62, a0 + (a1 - a0) * 0.1, a1 - (a1 - a0) * 0.1); g.stroke();
    g.restore();
  }
  function drawShockwave(g, s) {
    const p = 1 - clamp(s.life / s.max, 0, 1);
    const rad = lerp(s.r0, s.r1, 1 - (1 - p) * (1 - p));
    const a = 1 - p;
    g.strokeStyle = hexA(s.color, a * 0.85); g.lineWidth = Math.max(1, s.width * a);
    g.beginPath(); g.arc(s.x, s.y, rad, 0, TAU); g.stroke();
    g.strokeStyle = hexA('#ffffff', a * 0.35); g.lineWidth = Math.max(1, s.width * 0.4 * a);
    g.beginPath(); g.arc(s.x, s.y, Math.max(1, rad - 3), 0, TAU); g.stroke();
  }
  function drawParticles(g, glowOnly) {
    for (let i = 0; i < particles.length; i++) {
      const q = particles[i];
      if (!!q.glow !== glowOnly) continue;
      const a = clamp(q.life / q.max, 0, 1);
      const sz = q.shrink ? q.size * (0.4 + a * 0.6) : q.size;
      if (q.glow) {
        g.globalAlpha = a * 0.5; g.fillStyle = q.color;
        g.beginPath(); g.arc(q.x, q.y, sz * 2.2, 0, TAU); g.fill();
      }
      g.globalAlpha = a; g.fillStyle = q.color;
      g.fillRect(q.x - sz / 2, q.y - sz / 2, sz, sz);
      g.globalAlpha = 1;
    }
  }
  function drawFloatTexts(g) {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < floatTexts.length; i++) {
      const f = floatTexts[i];
      const a = clamp(f.life / f.max * 1.6, 0, 1);
      g.globalAlpha = a;
      g.font = '800 ' + f.size + 'px system-ui, sans-serif';
      g.lineWidth = 3; g.strokeStyle = 'rgba(8,5,16,.85)';
      g.strokeText(f.text, f.x, f.y);
      g.fillStyle = f.color; g.fillText(f.text, f.x, f.y);
    }
    g.globalAlpha = 1;
  }
  function drawTorchFlame(g, tor, t) {
    const fl = Math.sin(t * 11 + tor.flick) * 0.5 + Math.sin(t * 17 + tor.flick * 2) * 0.3;
    const fh = 11 + fl * 3.2;
    g.save(); g.translate(Math.round(tor.x), Math.round(tor.y - 7));
    glowCircle(g, 0, -5, 28 + fl * 4, 'rgba(255,170,70,.32)', 'rgba(255,120,40,0)');
    g.fillStyle = '#ff7a2e'; g.beginPath(); g.moveTo(-4.4, 2); g.quadraticCurveTo(-5.6, -fh * 0.5, fl * 2, -fh); g.quadraticCurveTo(5.6, -fh * 0.45, 4.4, 2); g.closePath(); g.fill();
    g.fillStyle = '#ffc857'; g.beginPath(); g.moveTo(-2.6, 2); g.quadraticCurveTo(-3.2, -fh * 0.35, fl * 1.4, -fh * 0.68); g.quadraticCurveTo(3.2, -fh * 0.3, 2.6, 2); g.closePath(); g.fill();
    g.fillStyle = '#fff3c4'; g.fillRect(-1.2, -2, 2.4, 4);
    g.restore();
  }

  function buildLights(camera, m, t, heroLight, includeTorches, extra) {
    const lights = [];
    if (heroLight) lights.push({ x: heroLight.x, y: heroLight.y, r: heroLight.r || 185, a: 0.95 });
    if (m && includeTorches) {
      for (let i = 0; i < m.torches.length; i++) {
        const tor = m.torches[i];
        lights.push({ x: tor.x, y: tor.y + 12, r: 148 + Math.sin(t * 9 + tor.flick) * 14, a: 0.92 });
      }
    }
    if (extra) for (let i = 0; i < extra.length; i++) lights.push(extra[i]);
    return lights;
  }
  function drawLighting(camera, lights, ambient) {
    lctx.setTransform(1, 0, 0, 1, 0, 0);
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, viewW, viewH);
    lctx.fillStyle = 'rgba(5,4,14,' + ambient + ')';
    lctx.fillRect(0, 0, viewW, viewH);
    lctx.globalCompositeOperation = 'destination-out';
    const ox = viewW / 2 - camera.x, oy = viewH / 2 - camera.y;
    for (let i = 0; i < lights.length; i++) {
      const L = lights[i];
      const sx = L.x + ox, sy = L.y + oy, r = L.r;
      if (sx + r < 0 || sy + r < 0 || sx - r > viewW || sy - r > viewH) continue;
      const grd = lctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      const a = L.a === undefined ? 1 : L.a;
      grd.addColorStop(0, 'rgba(0,0,0,' + a + ')');
      grd.addColorStop(0.5, 'rgba(0,0,0,' + (a * 0.62) + ')');
      grd.addColorStop(0.82, 'rgba(0,0,0,' + (a * 0.2) + ')');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = grd;
      lctx.beginPath(); lctx.arc(sx, sy, r, 0, TAU); lctx.fill();
    }
    lctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(lightCanvas, 0, 0);
  }
  function beginWorld(g, camera, sx, sy) {
    g.save();
    g.translate(Math.round(viewW / 2 - camera.x + sx), Math.round(viewH / 2 - camera.y + sy));
  }

  /* ===== PART8 ===== */

  // ============================================================
  // 12. 渲染：游戏世界
  // ============================================================
  function renderGame() {
    const t = elapsed;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over';
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#05040a'; ctx.fillRect(0, 0, viewW, viewH);
    if (!map || !player) return;
    const sx = shakeT > 0 ? (Math.random() * 2 - 1) * shakeAmt : 0;
    const sy = shakeT > 0 ? (Math.random() * 2 - 1) * shakeAmt : 0;
    const th = map.theme;

    // ---- 第一层：地图与实体 ----
    beginWorld(ctx, cam, sx, sy);
    ctx.drawImage(map.canvas, 0, 0);
    for (let i = 0; i < map.runes.length; i++) drawRuneFloor(ctx, map.runes[i], th.accent, t, false);
    drawPortalFloor(ctx, map.portal, t);
    for (let i = 0; i < hazards.length; i++) drawHazardFloor(ctx, hazards[i], t);
    for (let i = 0; i < traps.length; i++) drawTrap(ctx, traps[i], t);
    for (let i = 0; i < shockwaves.length; i++) drawShockwave(ctx, shockwaves[i]);
    for (let i = 0; i < afterimages.length; i++) { const a = afterimages[i]; drawHeroSprite(ctx, a.hero, a.x, a.y, { aim: a.aim, time: t, alpha: clamp(a.life / a.max, 0, 1) * 0.42, gear: player ? player.gear : null }); }
    for (let i = 0; i < pickups.length; i++) drawPickupSprite(ctx, pickups[i], t);

    const drawables = [];
    for (let i = 0; i < map.crates.length; i++) { const c = map.crates[i]; if (!c.dead) drawables.push({ y: c.y, kind: 'crate', ref: c }); }
    for (let i = 0; i < map.chests.length; i++) drawables.push({ y: map.chests[i].y, kind: 'chest', ref: map.chests[i] });
    for (let i = 0; i < enemies.length; i++) drawables.push({ y: enemies[i].y, kind: 'enemy', ref: enemies[i] });
    if (map.shop) drawables.push({ y: map.shop.y, kind: 'shop', ref: map.shop });
    drawables.push({ y: player.y, kind: 'player', ref: player });
    drawables.sort((a, b) => a.y - b.y);
    for (let i = 0; i < drawables.length; i++) {
      const d = drawables[i];
      if (d.kind === 'crate') drawCrateSprite(ctx, d.ref, t);
      else if (d.kind === 'chest') drawChestSprite(ctx, d.ref, t);
      else if (d.kind === 'enemy') drawEnemySprite(ctx, d.ref, t);
      else if (d.kind === 'shop') drawMerchantSprite(ctx, d.ref, t);
      else {
        const p = d.ref;
        let alpha = p.dead ? 0.35 : 1;
        if (p.invuln > 0 && !p.dead) { const cyc = (p.invuln * 14) % 1; alpha = cyc < 0.5 ? 1 : 0.55; }
        drawHeroSprite(ctx, p.hero, p.x, p.y, {
          aim: p.aim, walkT: p.walkT, moving: p.moving, attackAnim: p.attackAnim, attackAnimMax: p.attackAnimMax,
          invuln: p.invuln, hitFlash: p.hitFlash, buffCry: p.buffCry, buffSwift: p.buffSwift, time: t, alpha: alpha,
          gear: p.gear
        });
      }
    }
    for (let i = 0; i < slashes.length; i++) drawSlash(ctx, slashes[i]);
    for (let i = 0; i < projs.length; i++) drawPlayerProj(ctx, projs[i], t);
    drawParticles(ctx, false);
    ctx.restore();

    // ---- 光照 ----
    const extraLights = [];
    for (let i = 0; i < map.runes.length; i++) { const r = map.runes[i]; if (r.active) extraLights.push({ x: r.x, y: r.y - 16, r: 125, a: 0.72 }); }
    if (map.portal.open) extraLights.push({ x: map.portal.x, y: map.portal.y, r: 150, a: 0.85 });
    if (map.shop) extraLights.push({ x: map.shop.x, y: map.shop.y - 8, r: 128, a: 0.78 });
    for (let i = 0; i < map.chests.length; i++) {
      const ch = map.chests[i];
      if (!ch.opened) extraLights.push({ x: ch.x, y: ch.y - 6, r: ch.kind === 'gold' ? 96 : ch.kind === 'silver' ? 78 : 54, a: 0.75 });
    }
    for (let i = 0; i < pickups.length; i++) {
      const o = pickups[i];
      if (o.type === 'loot' || o.type === 'key') extraLights.push({ x: o.x, y: o.y, r: o.type === 'loot' ? 58 : 46, a: 0.72 });
    }
    if (player.hitFlash > 0) extraLights.push({ x: player.x, y: player.y, r: 230, a: 0.5 });
    const lights = buildLights(cam, map, t, { x: player.x, y: player.y - 4, r: 194 + Math.sin(t * 3.1) * 6, a: 0.96 }, true, extraLights);
    drawLighting(cam, lights, 0.52);

    // ---- 第二层：自发光 ----
    beginWorld(ctx, cam, sx, sy);
    for (let i = 0; i < map.torches.length; i++) drawTorchFlame(ctx, map.torches[i], t);
    for (let i = 0; i < map.runes.length; i++) drawRuneFloor(ctx, map.runes[i], th.accent, t, true);
    drawPortalEmissive(ctx, map.portal, t, map.portal.progress);
    // 靠近未开启的宝箱时显示“空格开启”提示
    if (!isTouch && state === 'playing') {
      for (let i = 0; i < map.chests.length; i++) {
        const ch = map.chests[i];
        if (ch.opened || dist(player.x, player.y, ch.x, ch.y) >= 44) continue;
        const bx = ch.x, by = ch.y - 36 + Math.sin(t * 4 + ch.pulse) * 2;
        ctx.save();
        ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const label = '空格 开启';
        const w = ctx.measureText(label).width + 16;
        ctx.fillStyle = 'rgba(16,13,28,.88)'; ctx.strokeStyle = 'rgba(242,196,107,.7)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx - w / 2, by - 10, w, 20, 8) : ctx.rect(bx - w / 2, by - 10, w, 20);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffe2a1'; ctx.fillText(label, bx, by + 1);
        ctx.restore();
      }
    }
    for (let i = 0; i < eprojs.length; i++) drawEnemyProj(ctx, eprojs[i], t);
    drawParticles(ctx, true);
    if (!isTouch && state === 'playing') {
      const mx = mouse.wx, my = mouse.wy;
      ctx.strokeStyle = 'rgba(255,226,161,.85)'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(mx, my, 9, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(mx - 15, my); ctx.lineTo(mx - 5, my); ctx.moveTo(mx + 5, my); ctx.lineTo(mx + 15, my); ctx.moveTo(mx, my - 15); ctx.lineTo(mx, my - 5); ctx.moveTo(mx, my + 5); ctx.lineTo(mx, my + 15); ctx.stroke();
      ctx.fillStyle = 'rgba(255,240,210,.95)'; ctx.fillRect(mx - 1.2, my - 1.2, 2.4, 2.4);
    }
    drawFloatTexts(ctx);
    ctx.restore();

    // ---- 屏幕叠加 ----
    if (flashRed > 0) { ctx.fillStyle = 'rgba(255,45,70,' + (flashRed * 0.42) + ')'; ctx.fillRect(0, 0, viewW, viewH); }
    if (flashWhite > 0) { ctx.fillStyle = 'rgba(255,250,236,' + (flashWhite * 0.8) + ')'; ctx.fillRect(0, 0, viewW, viewH); }
    if (state === 'playing' && !player.dead && player.hp / player.maxHp < 0.32) {
      const a = 0.18 + 0.1 * Math.sin(t * 5);
      const grd = ctx.createRadialGradient(viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.32, viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.62);
      grd.addColorStop(0, 'rgba(255,20,50,0)'); grd.addColorStop(1, 'rgba(255,20,50,' + a + ')');
      ctx.fillStyle = grd; ctx.fillRect(0, 0, viewW, viewH);
    }
  }

  // ============================================================
  // 13. 主菜单动态演示场景
  // ============================================================
  function makeMenuEnemy(type, x, y, idx) {
    const def = ENEMY_DEFS[type];
    return {
      id: idx + 900, type: type, def: def, x: x, y: y, r: def.r, hp: def.hp, maxHp: def.hp, elite: false, isBoss: false,
      hitFlash: 0, animT: rand(TAU), spawnT: 0, windup: 0, state: 'chase', fuse: 0, enraged: false, aimAngle: rand(TAU), homeX: x, homeY: y, ph: rand(TAU)
    };
  }
  function initMenuScene() {
    const floor = 1 + ((Math.floor(Math.random() * 4)));
    const m = generateMap(floor, true);
    buildMapCanvas(m);
    // 选择靠近地图中心的房间作为演示舞台，保证右侧视野内能看到英雄与怪物
    let sr = m.rooms[0], bestScore = 1e9;
    for (let i = 0; i < m.rooms.length; i++) {
      const r = m.rooms[i];
      const edge = r.x <= 1 || r.y <= 1 || r.x + r.w >= m.w - 1 || r.y + r.h >= m.h - 1;
      const score = Math.abs(r.cx - m.w / 2) + Math.abs(r.cy - m.h / 2) + (edge ? 6 : 0) - Math.min(2, (r.w * r.h) / 40);
      if (score < bestScore) { bestScore = score; sr = r; }
    }
    const cx = (sr.cx + 0.5) * TILE, cy = (sr.cy + 0.5) * TILE;
    const hero = HERO_BY_ID[meta.hero] || HEROES[0];
    const types = floor === 2 ? ['skeleton', 'bat', 'slime'] : floor === 3 ? ['skeleton', 'archer', 'bat'] : floor === 4 ? ['bomber', 'slime', 'bat'] : ['slime', 'bat', 'skeleton'];
    const enemies = [];
    const spots = [[92, -44], [-96, 36], [74, 66], [-64, -66], [128, 34], [-128, -22]];
    for (let i = 0; i < spots.length; i++) {
      let ex = cx + spots[i][0], ey = cy + spots[i][1];
      if (circleHitsWall(ex, ey, 16)) { ex = cx + spots[i][0] * 0.5; ey = cy + spots[i][1] * 0.5; }
      enemies.push(makeMenuEnemy(types[i % types.length], ex, ey, i));
    }
    menuScene = {
      map: m, hero: hero, cx: cx, cy: cy, hx: cx - 8, hy: cy + 6, enemies: enemies, t: 0,
      camera: { x: cx - (window.innerWidth >= 900 && !isTouch ? viewW * 0.17 : 0), y: cy }, attackT: 0, attackMax: 0.22, attackCd: 1.4, slashes: [], motes: [], aim: 0, flash: 0
    };
    // 预置一些环境微尘
    for (let i = 0; i < 26; i++) menuScene.motes.push({ x: cx + rand(-260, 260), y: cy + rand(-180, 180), vx: rand(-9, 9), vy: rand(-22, -6), life: rand(1, 4), max: 4, size: rand(1.6, 3.2), color: Math.random() < 0.5 ? m.theme.accent : '#ffe2a1' });
  }
  function updateMenuScene(dt) {
    const sc = menuScene; if (!sc) return;
    sc.t += dt;
    for (let i = 0; i < sc.motes.length; i++) {
      const q = sc.motes[i]; q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt;
      if (q.life <= 0) { q.x = sc.cx + rand(-280, 280); q.y = sc.cy + rand(-120, 200); q.life = q.max = rand(2, 4.5); }
    }
    for (let i = 0; i < sc.enemies.length; i++) {
      const e = sc.enemies[i];
      e.animT += dt;
      e.aimAngle = Math.atan2(sc.hy - 8 - e.y, sc.hx - e.x);
      if (e.type !== 'bat') {
        e.x = e.homeX + Math.sin(sc.t * 0.8 + e.ph) * 9;
        e.y = e.homeY + Math.cos(sc.t * 0.9 + e.ph) * 7;
      } else {
        e.x = e.homeX + Math.sin(sc.t * 1.3 + e.ph) * 18;
        e.y = e.homeY + Math.sin(sc.t * 1.9 + e.ph) * 10;
      }
    }
    sc.aim = Math.atan2(sc.enemies[0].y - sc.hy + 8, sc.enemies[0].x - sc.hx) + Math.sin(sc.t * 0.7) * 0.35;
    sc.attackCd -= dt;
    if (sc.attackCd <= 0 && sc.attackT <= 0) {
      sc.attackCd = 2.3 + rand(0.8);
      sc.attackT = sc.attackMax;
      const h = sc.hero;
      if (h.attack === 'arc') {
        sc.slashes.push({ x: sc.hx + Math.cos(sc.aim) * 14, y: sc.hy - 4 + Math.sin(sc.aim) * 14, angle: sc.aim, range: 62, arc: 1.75, life: 0.24, max: 0.24, color: h.colors.accent, heavy: !!h.heavy });
        const first = sc.enemies[0]; first.hitFlash = 0.12;
        if (!first.life) first.life = 0;
      } else {
        sc.boltT = 0;
        sc.bolt = { x: sc.hx + Math.cos(sc.aim) * 16, y: sc.hy - 5 + Math.sin(sc.aim) * 16, vx: Math.cos(sc.aim) * 260, vy: Math.sin(sc.aim) * 260, life: 0.42, type: h.attack, angle: sc.aim, crit: false, phase: 0 };
      }
    }
    if (sc.attackT > 0) sc.attackT -= dt;
    if (sc.bolt) { sc.bolt.x += sc.bolt.vx * dt; sc.bolt.y += sc.bolt.vy * dt; sc.bolt.life -= dt; if (sc.bolt.life <= 0) sc.bolt = null; }
    for (let i = sc.slashes.length - 1; i >= 0; i--) { sc.slashes[i].life -= dt; if (sc.slashes[i].life <= 0) sc.slashes.splice(i, 1); }
    for (let i = 0; i < sc.enemies.length; i++) { if (sc.enemies[i].hitFlash > 0) sc.enemies[i].hitFlash -= dt; }
    // 镜头缓慢漂移并钳制在地图内
    const mw = sc.map.w * TILE, mh = sc.map.h * TILE;
    let tx = sc.cx + 14 + Math.sin(sc.t * 0.24) * 26, ty = sc.cy + Math.cos(sc.t * 0.19) * 14;
    tx = mw <= viewW ? mw / 2 : clamp(tx, viewW / 2, mw - viewW / 2);
    ty = mh <= viewH ? mh / 2 : clamp(ty, viewH / 2, mh - viewH / 2);
    sc.camera.x = lerp(sc.camera.x, tx, 1 - Math.exp(-dt * 1.8));
    sc.camera.y = lerp(sc.camera.y, ty, 1 - Math.exp(-dt * 1.8));
  }
  function renderMenuScene() {
    const sc = menuScene;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#05040a'; ctx.fillRect(0, 0, viewW, viewH);
    if (!sc) return;
    const t = sc.t, m = sc.map, th = m.theme;
    const camera = { x: sc.camera.x, y: sc.camera.y };
    beginWorld(ctx, camera, 0, 0);
    ctx.drawImage(m.canvas, 0, 0);
    for (let i = 0; i < m.crates.length; i++) if (!m.crates[i].dead) drawCrateSprite(ctx, m.crates[i], t);
    for (let i = 0; i < m.chests.length; i++) drawChestSprite(ctx, m.chests[i], t);
    const list = sc.enemies.slice();
    list.push({ menuHero: true, y: sc.hy, x: sc.hx });
    list.sort((a, b) => a.y - b.y);
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (o.menuHero) {
        drawHeroSprite(ctx, sc.hero, sc.hx, sc.hy, { aim: sc.aim, walkT: 0, moving: false, attackAnim: sc.attackT, attackAnimMax: sc.attackMax, time: t, alpha: 1 });
      } else drawEnemySprite(ctx, o, t);
    }
    for (let i = 0; i < sc.slashes.length; i++) drawSlash(ctx, sc.slashes[i]);
    if (sc.bolt) drawPlayerProj(ctx, sc.bolt, t);
    ctx.restore();

    const lights = buildLights(camera, m, t, { x: sc.hx, y: sc.hy - 4, r: 200, a: 0.95 }, true, null);
    drawLighting(camera, lights, 0.56);

    beginWorld(ctx, camera, 0, 0);
    for (let i = 0; i < m.torches.length; i++) drawTorchFlame(ctx, m.torches[i], t);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < sc.motes.length; i++) {
      const q = sc.motes[i], a = clamp(q.life / q.max, 0, 1) * 0.7;
      ctx.globalAlpha = a; ctx.fillStyle = q.color;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.size, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.restore();
  }

  /* ===== PART9 ===== */

  // ============================================================
  // 14. 输入 / 尺寸 / 主循环 / 初始化
  // ============================================================
  function blurActive() { const a = document.activeElement; if (a && a !== document.body && typeof a.blur === 'function') a.blur(); }
  function enableTouch(silent) {
    if (isTouch) return;
    isTouch = true;
    document.body.classList.add('show-touch');
    resize();
    if (!silent) sfx('click');
  }
  function updateMouseWorld() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    mouse.wx = cam.x + ((mouse.cx - rect.left) / rect.width - 0.5) * viewW;
    mouse.wy = cam.y + ((mouse.cy - rect.top) / rect.height - 0.5) * viewH;
  }
  function updateJoystick(ev) {
    const r = els.joystick.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const maxR = r.width / 2 - 20;
    let dx = (ev.clientX - cx) / maxR, dy = (ev.clientY - cy) / maxR;
    const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    joystick.dx = dx; joystick.dy = dy;
    els.joystickKnob.style.transform = 'translate(' + (dx * maxR).toFixed(1) + 'px,' + (dy * maxR).toFixed(1) + 'px)';
  }
  function endJoystick() {
    joystick.active = false; joystick.id = null; joystick.dx = 0; joystick.dy = 0;
    if (els.joystickKnob) els.joystickKnob.style.transform = '';
    if (els.joystick) els.joystick.classList.remove('is-active');
  }
  function selectHero(id) {
    const h = HERO_BY_ID[id]; if (!h) return;
    ensureAudio();
    if (meta.heroes.indexOf(id) < 0) {
      if (meta.crystals >= h.cost) {
        meta.crystals -= h.cost; meta.heroes.push(id); meta.hero = id; saveMeta();
        sfx('unlock');
        refreshMenu();
        initMenuScene();
        toast('英雄解锁', h.name + ' · ' + h.title + ' 已加入', HERO_ICON[id] || 'i-sword');
      } else {
        sfx('click');
        toast('魂晶不足', '解锁 ' + h.name + ' 需要 ' + h.cost + ' 魂晶（当前 ' + meta.crystals + '）', 'i-lock');
      }
      return;
    }
    if (meta.hero !== id) {
      meta.hero = id; saveMeta();
      sfx('select');
      renderHeroCards(); renderHeroDetail();
      initMenuScene();
    }
  }
  function doPauseToggle() {
    if (state === 'playing') pauseGame();
    else if (state === 'paused') resumeGame();
    else if (state === 'inventory') closeInventory();
    else if (state === 'gameover') goHome();
    else if (state === 'menu') {
      if (els.newGameModal && !els.newGameModal.classList.contains('is-hidden')) { closeNewGameModal(); return; }
      if (els.backupPanel && !els.backupPanel.classList.contains('is-hidden')) { closeBackupPanel(); return; }
      els.howPanel.classList.add('is-hidden');
    }
  }

  function bindEvents() {
    window.addEventListener('resize', function () { resize(); });
    window.addEventListener('keydown', function (ev) {
      const code = ev.code;
      if (code === 'KeyM') { if (!ev.repeat) { ensureAudio(); toggleSound(); } return; }
      if (code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight') ev.preventDefault();
      if (code === 'Enter' || code === 'NumpadEnter') {
        const tag = ev.target && ev.target.tagName;
        if (tag === 'BUTTON' || tag === 'A') return;
        if (state === 'menu') {
          if ((els.newGameModal && !els.newGameModal.classList.contains('is-hidden')) || (els.backupPanel && !els.backupPanel.classList.contains('is-hidden'))) return;
          ev.preventDefault(); ensureAudio(); startRun();
        } else if (state === 'gameover') { ev.preventDefault(); startRun(); }
        return;
      }
      if (code === 'KeyI' || code === 'KeyB') {
        if (ev.repeat) return;
        if (state === 'playing') { ensureAudio(); openInventory(); }
        else if (state === 'inventory') closeInventory();
        return;
      }
      // Tab：打开 / 关闭角色属性与装备面板
      if (code === 'Tab') {
        if (state === 'playing' || state === 'inventory') {
          ev.preventDefault();
          if (ev.repeat) return;
          if (state === 'playing') { ensureAudio(); openInventory(); }
          else closeInventory();
        }
        return;
      }
      if (code === 'Escape' || code === 'KeyP') { if (!ev.repeat) doPauseToggle(); return; }
      // ← / → 切换主技能与第二技能
      if (code === 'ArrowLeft' || code === 'ArrowRight') {
        if (state === 'playing' && !ev.repeat) toggleSkillSlot();
        return;
      }
      // 空格键：仅用于开启附近的宝箱（不释放技能）
      if (code === 'Space' || code === 'KeyL') {
        if (state === 'playing' && !ev.repeat) {
          ensureAudio();
          tryOpenNearestChest();
        }
        return;
      }
      // 数字键 1 / 2 / 3：向流浪商人购买对应的装备
      if (code === 'Digit1' || code === 'Numpad1' || code === 'Digit2' || code === 'Numpad2' || code === 'Digit3' || code === 'Numpad3') {
        if (state === 'playing' && !ev.repeat) {
          ensureAudio();
          const idx = code.endsWith('1') ? 0 : code.endsWith('2') ? 1 : 2;
          buyShopItem(idx);
        }
        return;
      }
      if (code === 'KeyR' && (state === 'paused' || state === 'gameover')) { if (!ev.repeat) { ensureAudio(); startRun(); } return; }
      if (state === 'playing') keys.add(code);
    });
    window.addEventListener('keyup', function (ev) { keys.delete(ev.code); });
    window.addEventListener('mousemove', function (ev) { mouse.cx = ev.clientX; mouse.cy = ev.clientY; });
    window.addEventListener('mousedown', function (ev) {
      if (ev.target !== canvas || isTouch) return;
      if (state !== 'playing') return;
      ensureAudio();
      mouse.cx = ev.clientX; mouse.cy = ev.clientY;
      updateMouseWorld();
      if (ev.button === 0) mouse.down = true;
      else if (ev.button === 2) { ev.preventDefault(); castActiveSkill(); }
    });
    window.addEventListener('mouseup', function (ev) { if (ev.button === 0) mouse.down = false; });
    window.addEventListener('contextmenu', function (ev) { if (ev.target === canvas) ev.preventDefault(); });
    window.addEventListener('blur', function () {
      keys.clear(); mouse.down = false; endJoystick();
      if (state === 'playing') pauseGame();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { keys.clear(); mouse.down = false; endJoystick(); if (state === 'playing') pauseGame(); }
    });

    // 触摸：首次触摸切换到触屏模式
    window.addEventListener('touchstart', function () { enableTouch(true); }, { passive: true });

    // 虚拟摇杆
    els.joystick.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      if (ev.pointerType === 'touch') enableTouch(true);
      else if (!document.body.classList.contains('show-touch')) return;
      joystick.active = true; joystick.id = ev.pointerId;
      els.joystick.classList.add('is-active');
      try { els.joystick.setPointerCapture(ev.pointerId); } catch (e) { /* 忽略 */ }
      updateJoystick(ev);
      ensureAudio();
    });
    els.joystick.addEventListener('pointermove', function (ev) {
      if (!joystick.active || ev.pointerId !== joystick.id) return;
      ev.preventDefault();
      updateJoystick(ev);
    });
    const joyEnd = function (ev) { if (joystick.active && (ev.pointerId === undefined || ev.pointerId === joystick.id)) endJoystick(); };
    els.joystick.addEventListener('pointerup', joyEnd);
    els.joystick.addEventListener('pointercancel', joyEnd);
    els.joystick.addEventListener('lostpointercapture', joyEnd);

    // 技能按钮
    els.skillBtn.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      if (ev.pointerType === 'touch') enableTouch(true);
      ensureAudio();
      castActiveSkill();
    });
    els.skillBtn.addEventListener('click', function (ev) {
      if (ev.detail === 0) { ensureAudio(); castActiveSkill(); }
    });
    if (els.skillSwitchBtn) {
      els.skillSwitchBtn.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        if (ev.pointerType === 'touch') enableTouch(true);
        toggleSkillSlot();
      });
      els.skillSwitchBtn.addEventListener('click', function (ev) {
        if (ev.detail === 0) toggleSkillSlot();
      });
    }
    if (els.interactBtn) {
      els.interactBtn.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        if (ev.pointerType === 'touch') enableTouch(true);
        ensureAudio();
        if (state === 'playing') tryOpenNearestChest();
      });
    }

    // 菜单按钮
    els.startBtn.addEventListener('click', function () { blurActive(); startRun(); });
    els.howBtn.addEventListener('click', function () { blurActive(); ensureAudio(); els.howPanel.classList.toggle('is-hidden'); sfx('click'); });
    // 新开始游戏与存档备份
    els.newGameBtn.addEventListener('click', function () { blurActive(); ensureAudio(); openNewGameModal(); });
    els.ngCancelBtn.addEventListener('click', function () { blurActive(); closeNewGameModal(); });
    els.ngBackupBtn.addEventListener('click', function () { blurActive(); ensureAudio(); startNewGame(true); });
    els.ngDirectBtn.addEventListener('click', function () { blurActive(); ensureAudio(); startNewGame(false); });
    els.newGameModal.addEventListener('click', function (ev) { if (ev.target === els.newGameModal) closeNewGameModal(); });
    els.backupBtn.addEventListener('click', function () { blurActive(); ensureAudio(); openBackupPanel(); });
    els.backupCloseBtn.addEventListener('click', function () { blurActive(); closeBackupPanel(); });
    els.backupPanel.addEventListener('click', function (ev) { if (ev.target === els.backupPanel) closeBackupPanel(); });
    els.backupCreateBtn.addEventListener('click', function () { blurActive(); ensureAudio(); createBackup(false); });
    els.backupRestoreBtn.addEventListener('click', function () { blurActive(); ensureAudio(); restoreBackup(); });
    els.resumeBtn.addEventListener('click', function () { blurActive(); resumeGame(); });
    els.pauseRestartBtn.addEventListener('click', function () { blurActive(); startRun(); });
    els.pauseHomeBtn.addEventListener('click', function () { blurActive(); goHome(); });
    els.retryBtn.addEventListener('click', function () { blurActive(); startRun(); });
    els.homeBtn.addEventListener('click', function () { blurActive(); goHome(); });
    els.pauseBtn.addEventListener('click', function () { blurActive(); if (state === 'playing') pauseGame(); });
    els.soundBtn.addEventListener('click', function () { blurActive(); ensureAudio(); toggleSound(); });
    els.equipBtn.addEventListener('click', function () { blurActive(); ensureAudio(); openInventory(); });

    // 背包与装备
    els.invCloseBtn.addEventListener('click', function () { blurActive(); closeInventory(); });
    els.inventory.addEventListener('click', function (ev) { if (ev.target === els.inventory) closeInventory(); });
    els.invBag.addEventListener('click', function (ev) {
      const eq = ev.target.closest('[data-equip]');
      if (eq) { ensureAudio(); equipFromBag(parseInt(eq.dataset.equip, 10)); return; }
      const sell = ev.target.closest('[data-sell]');
      if (sell) { ensureAudio(); sellFromBag(parseInt(sell.dataset.sell, 10)); }
    });

    els.heroCards.addEventListener('click', function (ev) {
      const card = ev.target.closest('[data-hero]');
      if (card) selectHero(card.dataset.hero);
    });
  }

  function resize() {
    const w = Math.max(200, window.innerWidth), h = Math.max(200, window.innerHeight);
    const touchMode = isTouch || document.body.classList.contains('show-touch');
    let desiredW;
    if (touchMode) desiredW = h >= w ? 430 : 880;
    else desiredW = clamp(w * 0.64, 820, 1180);
    let s = desiredW / w;
    let cw = Math.round(w * s), ch = Math.round(h * s);
    if (cw > 1400) { s = 1400 / cw; cw = 1400; ch = Math.round(ch * s); }
    if (ch > 1400) { s = 1400 / ch; ch = 1400; cw = Math.round(cw * s); }
    canvas.width = cw; canvas.height = ch;
    viewW = cw; viewH = ch;
    ctx.imageSmoothingEnabled = false;
    lightCanvas.width = cw; lightCanvas.height = ch;
    lctx.imageSmoothingEnabled = false;
    if (mouse.cx === 0 && mouse.cy === 0) { mouse.cx = w / 2; mouse.cy = h / 2; }
  }

  let lastT = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    const now = ts / 1000;
    let dt = lastT ? now - lastT : 1 / 60;
    lastT = now;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.05) dt = 0.05;
    elapsed += dt;
    if (state === 'menu') {
      updateMenuScene(dt);
      renderMenuScene();
    } else {
      if (state === 'playing') updateGame(dt);
      renderGame();
    }
  }

  function init() {
    if (window.GameAudio && meta.soundOn === false) window.GameAudio.setEnabled(false);
    const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    if (coarse) { isTouch = true; document.body.classList.add('show-touch'); }
    resize();
    refreshMenu();
    els.hud.classList.add('is-hidden');
    setState('menu');
    initMenuScene();
    bindEvents();
    requestAnimationFrame(frame);
  }

  // 调试接口（便于自动化测试；不影响正常游玩）
  window.__ds = {
    get state() { return state; }, get player() { return player; }, get run() { return run; }, get map() { return map; }, get stats() { return stats; },
    get enemies() { return enemies; }, get projs() { return projs; }, get eprojs() { return eprojs; }, get hazards() { return hazards; }, get pickups() { return pickups; },
    get meta() { return meta; }, get cam() { return cam; }, get viewW() { return viewW; }, get viewH() { return viewH; }, get mouse() { return mouse; },
    get isTouch() { return isTouch; }, get keys() { return keys; }, get traps() { return traps; },
    startRun: startRun, enterFloor: enterFloor, nextFloor: nextFloor,
    damageEnemy: damageEnemy, spawnEnemy: spawnEnemy, killEnemy: killEnemy,
    pauseGame: pauseGame, resumeGame: resumeGame, endRun: endRun, castSkill: castSkill, castAlternateSkill: castAlternateSkill, castActiveSkill: castActiveSkill, toggleSkillSlot: toggleSkillSlot, activateRune: activateRune, checkPortal: checkPortal,
    computeFlow: computeFlow, generateMap: generateMap, hurtPlayer: hurtPlayer, enemyExplode: enemyExplode, addHazard: addHazard,
    addEnemyProjectile: addEnemyProjectile, refreshMenu: refreshMenu, toggleSound: toggleSound, goHome: goHome, openChest: openChest,
    spawnPickup: spawnPickup, spawnLootItem: spawnLootItem, addXp: addXp, recalcStats: recalcStats, saveMeta: saveMeta, updateHud: updateHud, selectHero: selectHero,
    rollItem: rollItem, acquireItem: acquireItem, equipFromBag: equipFromBag, sellFromBag: sellFromBag,
    openInventory: openInventory, closeInventory: closeInventory,
    buyShopItem: buyShopItem, breakCrate: breakCrate, doMeleeAttack: attack,
    spawnBoss: spawnBoss, isBossFloor: isBossFloor, bossTypeForFloor: bossTypeForFloor, spawnRuneRing: spawnRuneRing,
    createBackup: createBackup, restoreBackup: restoreBackup, startNewGame: startNewGame, getBackupInfo: getBackupInfo,
    openNewGameModal: openNewGameModal, closeNewGameModal: closeNewGameModal, openBackupPanel: openBackupPanel, closeBackupPanel: closeBackupPanel,
    setMouseDown: function (v) { mouse.down = !!v; },
    aimAt: function (x, y) { if (player) player.aim = Math.atan2(y - player.y, x - player.x); },
    teleport: function (x, y) { if (player) { player.x = x; player.y = y; cam.x = x; cam.y = y; } },
    breakTrap: breakTrap, damageTrap: damageTrap, spawnTrap: spawnTrap, nearestClosedChest: nearestClosedChest, tryOpenNearestChest: tryOpenNearestChest
  };

  init();
})();
