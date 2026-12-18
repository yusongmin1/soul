/* 地牢之魂：回响 —— 数据表（原创设定） */
(function () {
  'use strict';

  const HEROES = [
    {
      id: 'blade', name: '布兰', title: '流浪剑士', role: '近战 · 均衡',
      desc: '挥舞大剑的流浪勇士，攻守均衡。旋风斩能撕开包围并短暂无敌；挥剑时还能将飞行物击落。',
      attack: 'arc', hp: 118, speed: 152, damage: 24, rate: 2.3, range: 64, arc: 1.75,
      knock: 170, crit: 0.08,
      skill: { id: 'whirl', name: '旋风斩', desc: '旋转挥砍周围所有敌人并击退，同时击落附近飞行物，期间短暂无敌。', cd: 5.0 },
      skill2: { id: 'bladeWave', name: '裂空剑气', desc: '向前劈出一道贯穿剑气，重创沿途敌人并斩落路径上的飞行物。', cd: 4.0 },
      colors: { body: '#8fa8c8', cloth: '#3457a6', hair: '#dbe6ff', accent: '#ffd166', glow: '#7fb4ff' },
      cost: 0
    },
    {
      id: 'ranger', name: '莉娅', title: '荒野游侠', role: '远程 · 迅捷',
      desc: '百步穿杨的弓箭手，身法轻盈但身板较脆。疾风连射可在瞬间倾泻箭雨。',
      attack: 'arrow', hp: 86, speed: 166, damage: 15, rate: 3.4, projSpeed: 580,
      knock: 60, crit: 0.12, pierce: 0,
      skill: { id: 'swiftVolley', name: '疾风连射', desc: '3 秒内攻击速度翻倍、箭矢额外穿透，并立刻射出一轮扇形箭雨。', cd: 5.0 },
      skill2: { id: 'piercingShot', name: '穿云箭', desc: '射出一支高速贯穿巨箭，必定暴击并穿透沿途所有敌人。', cd: 4.2 },
      colors: { body: '#a9c9a0', cloth: '#2f6b45', hair: '#c96a3a', accent: '#f4e08a', glow: '#8ef0a8' },
      cost: 0
    },
    {
      id: 'pyromancer', name: '伊格尼', title: '炎术士', role: '远程 · 爆发',
      desc: '操控烈焰的术士，火球命中后爆炸并波及周围敌人。烈焰新星可清空近身尸群。',
      attack: 'fireball', hp: 96, speed: 146, damage: 26, rate: 1.9, projSpeed: 400,
      knock: 90, crit: 0.08, pierce: 0, explode: 44, aoeFrac: 0.6,
      skill: { id: 'flameNova', name: '烈焰新星', desc: '释放一圈烈焰火球并引爆身边区域，同时焚毁近身飞行物，造成大范围伤害。', cd: 6.0 },
      skill2: { id: 'meteor', name: '陨火术', desc: '在瞄准位置召唤陨石轰击，造成大范围爆炸、击退并短暂眩晕敌人。', cd: 5.5 },
      colors: { body: '#e08a6a', cloth: '#7a2f5e', hair: '#ffb347', accent: '#ffcf5c', glow: '#ff8a3c' },
      cost: 80
    },
    {
      id: 'berserker', name: '格罗姆', title: '狂战士', role: '近战 · 重击',
      desc: '来自北境的狂战士，生命雄厚、挥砍范围巨大。战吼能震慑并击退周围敌人，重斧同样可以劈落飞行物。',
      attack: 'arc', hp: 152, speed: 140, damage: 40, rate: 1.55, range: 76, arc: 2.1,
      knock: 290, crit: 0.06, heavy: true,
      skill: { id: 'warCry', name: '战吼', desc: '震慑并击退周围敌人、震落附近飞行物，4.5 秒内伤害 +35%、移速 +20%。', cd: 8.0 },
      skill2: { id: 'bullRush', name: '蛮横冲锋', desc: '向前方猛冲撞击沿途敌人，造成重创、强力击退并眩晕，冲锋期间无敌。', cd: 5.0 },
      colors: { body: '#d9a57e', cloth: '#7a2a24', hair: '#e07a3a', accent: '#ffd166', glow: '#ff7a4c' },
      cost: 140
    },
    {
      id: 'assassin', name: '薇拉', title: '暗影刺客', role: '近战 · 暴击',
      desc: '来去如风的刺客，投掷短刃造成高额暴击伤害。影袭可瞬身穿刺沿途所有敌人并斩落弹幕。',
      attack: 'dagger', hp: 82, speed: 178, damage: 13, rate: 4.2, projSpeed: 650,
      knock: 50, crit: 0.22, pierce: 1, life: 0.34,
      skill: { id: 'shadowStrike', name: '影袭', desc: '朝瞄准方向瞬身突进，对沿途敌人造成重创并斩落飞行物，期间无敌。', cd: 3.6 },
      skill2: { id: 'bladeStorm', name: '千刃散', desc: '向四周掷出一圈穿透短刃，造成大范围高额暴击伤害。', cd: 4.5 },
      colors: { body: '#b9a8d9', cloth: '#2a2148', hair: '#7a5cd6', accent: '#c9a6ff', glow: '#a57cff' },
      cost: 220
    },
    {
      id: 'cleric', name: '赛拉', title: '圣职者', role: '远程 · 生存',
      desc: '侍奉圣光的祭司，圣光球可穿透多个敌人。圣光庇护能治疗自身并净化周围邪物。',
      attack: 'orb', hp: 106, speed: 146, damage: 20, rate: 2.2, projSpeed: 360,
      knock: 90, crit: 0.08, pierce: 2, life: 0.95,
      skill: { id: 'sanctuary', name: '圣光庇护', desc: '回复 28% 最大生命，短暂无敌，净化击退周围敌人并震落附近飞行物。', cd: 10.0 },
      skill2: { id: 'holyLance', name: '圣光裁决', desc: '射出一道贯穿圣光，灼烧并击退沿途敌人，击落路径上的飞行物。', cd: 4.5 },
      colors: { body: '#f1d9b8', cloth: '#e8e2f2', hair: '#f4d47a', accent: '#ffd166', glow: '#ffe9a8' },
      cost: 320
    }
  ];

  // 装备：对局内通过宝箱与流浪商人获得。stats 中的数值会随楼层成长。
  const EQUIP_SLOTS = { weapon: '武器', armor: '护甲', trinket: '饰品' };
  const RARITY_LABEL = { common: '普通', rare: '稀有', epic: '史诗' };

  const EQUIPMENT = [
    // ---- 武器 ----
    { id: 'iron_sword',      slot: 'weapon', rarity: 'common', name: '铁刃',       icon: 'i-sword',    price: 36, desc: '朴实耐用的长剑。', stats: { dmgPct: 0.12 } },
    { id: 'hunter_bow',      slot: 'weapon', rarity: 'common', name: '猎手短弓',   icon: 'i-bow',      price: 38, desc: '轻巧的短弓，出手更快。', stats: { ratePct: 0.10, dmgPct: 0.05 } },
    { id: 'apprentice_staff', slot: 'weapon', rarity: 'common', name: '学徒法杖',   icon: 'i-staff',    price: 38, desc: '镶嵌余烬石的练习法杖。', stats: { dmgPct: 0.08, skillCdPct: 0.08 } },
    { id: 'bone_dagger',     slot: 'weapon', rarity: 'common', name: '骨柄短匕',   icon: 'i-dagger',   price: 36, desc: '锋利的骨刃，容易命中要害。', stats: { crit: 0.08, ratePct: 0.06 } },
    { id: 'war_axe',         slot: 'weapon', rarity: 'rare',   name: '裂地战斧',   icon: 'i-axe',      price: 78, desc: '沉重的双刃战斧，一击势大力沉。', stats: { dmgPct: 0.26, rangePct: 0.12, knockPct: 0.25, speedPct: -0.03 } },
    { id: 'twin_daggers',    slot: 'weapon', rarity: 'rare',   name: '双生影刃',   icon: 'i-twin-dagger', price: 80, desc: '快得只剩残影的成对短刃。', stats: { ratePct: 0.16, crit: 0.10, dmgPct: 0.06 } },
    { id: 'star_rod',        slot: 'weapon', rarity: 'rare',   name: '星辉法杖',   icon: 'i-star',     price: 82, desc: '引动星辉，弹丸会分裂并穿透敌人。', stats: { dmgPct: 0.14, proj: 1, pierce: 1, skillCdPct: 0.06 } },
    { id: 'holy_scepter',    slot: 'weapon', rarity: 'epic',   name: '圣辉权杖',   icon: 'i-scepter',  price: 120, desc: '圣光凝成的权杖，攻守兼备。', stats: { dmgPct: 0.26, skillCdPct: 0.18, regen: 0.8, hp: 15 } },
    { id: 'dragon_fang',     slot: 'weapon', rarity: 'epic',   name: '龙牙巨剑',   icon: 'i-greatsword', price: 128, desc: '以龙牙锻造的巨剑，无坚不摧。', stats: { dmgPct: 0.38, crit: 0.10, knockPct: 0.30 } },
    // ---- 护甲 ----
    { id: 'leather_armor',   slot: 'armor', rarity: 'common', name: '硬皮甲',     icon: 'i-armor',    price: 34, desc: '轻便的皮甲，提供基础防护。', stats: { hp: 20, dmgRed: 0.04 } },
    { id: 'apprentice_robe', slot: 'armor', rarity: 'common', name: '学徒长袍',   icon: 'i-robe',     price: 36, desc: '绘有简化法阵的布袍。', stats: { hp: 10, skillCdPct: 0.08 } },
    { id: 'chain_mail',      slot: 'armor', rarity: 'rare',   name: '锁子甲',     icon: 'i-chainmail', price: 82, desc: '细密铁环编成的重甲，略微拖慢脚步。', stats: { hp: 35, dmgRed: 0.09, speedPct: -0.03 } },
    { id: 'shadow_cloak',    slot: 'armor', rarity: 'rare',   name: '暗影斗篷',   icon: 'i-cloak',    price: 80, desc: '融入阴影的斗篷，让人难以命中。', stats: { speedPct: 0.08, crit: 0.06, invuln: 0.2 } },
    { id: 'bramble_plate',   slot: 'armor', rarity: 'epic',   name: '荆棘重甲',   icon: 'i-plate',    price: 122, desc: '受击时向四周迸射荆棘。', stats: { hp: 45, dmgRed: 0.10, thorns: 40 } },
    { id: 'phoenix_robe',    slot: 'armor', rarity: 'epic',   name: '凤凰羽衣',   icon: 'i-flame',    price: 124, desc: '羽毛间流转着不灭的暖意。', stats: { hp: 30, dmgRed: 0.06, regen: 1.2 } },
    // ---- 饰品 ----
    { id: 'ruby_ring',       slot: 'trinket', rarity: 'common', name: '红宝石戒',   icon: 'i-ring',    price: 32, desc: '温润的红宝石，微微增强生命力。', stats: { hp: 18 } },
    { id: 'swift_boots',     slot: 'trinket', rarity: 'common', name: '疾风之靴',   icon: 'i-boot',    price: 34, desc: '踩上去轻飘飘的旧靴子。', stats: { speedPct: 0.08 } },
    { id: 'hawk_eye',        slot: 'trinket', rarity: 'common', name: '鹰眼护符',   icon: 'i-eye',     price: 34, desc: '能看清敌人破绽的护符。', stats: { crit: 0.08 } },
    { id: 'lucky_coin',      slot: 'trinket', rarity: 'common', name: '寻宝护符',   icon: 'i-charm',   price: 36, desc: '更容易发现金币，拾取范围更大。', stats: { goldPct: 0.20, pickPct: 0.30 } },
    { id: 'leech_fang',      slot: 'trinket', rarity: 'rare',   name: '嗜血獠牙',   icon: 'i-fang',    price: 82, desc: '每次击杀都会汲取生命。', stats: { lifesteal: 2.5, dmgPct: 0.06 } },
    { id: 'storm_orb',       slot: 'trinket', rarity: 'rare',   name: '风暴宝珠',   icon: 'i-orb',     price: 84, desc: '宝珠中酝酿着迅捷的雷光。', stats: { ratePct: 0.14, skillCdPct: 0.10 } },
    { id: 'frost_heart',     slot: 'trinket', rarity: 'epic',   name: '寒霜之心',   icon: 'i-snow',    price: 124, desc: '攻击会令敌人减速。', stats: { slowFrac: 0.25, dmgPct: 0.12 } },
    { id: 'giant_skull',     slot: 'trinket', rarity: 'epic',   name: '屠巨者徽记', icon: 'i-skull',   price: 118, desc: '对精英与强壮怪物造成更多伤害。', stats: { giantPct: 0.28, crit: 0.08, dmgPct: 0.06 } }
  ];

  const ENEMY_DEFS = {
    slime:    { name: '腐化史莱姆', hp: 26,  speed: 64,  dmg: 8,  r: 12, xp: 4,  ai: 'chase',    color: '#6fcf5a', color2: '#2f7a3d', dark: '#17361f' },
    bat:      { name: '血蝠',       hp: 15,  speed: 132, dmg: 6,  r: 8,  xp: 3,  ai: 'erratic',  color: '#c06294', color2: '#5a2340', dark: '#26101d' },
    skeleton: { name: '骷髅兵',     hp: 40,  speed: 88,  dmg: 11, r: 12, xp: 5,  ai: 'skeleton', color: '#d9d4bf', color2: '#7a7466', dark: '#2b2924' },
    archer:   { name: '骸骨弓手',   hp: 30,  speed: 80,  dmg: 8,  r: 11, xp: 6,  ai: 'archer',   color: '#c9c2a8', color2: '#6c5a3a', dark: '#262219' },
    mage:     { name: '邪术师',     hp: 36,  speed: 68,  dmg: 10, r: 12, xp: 7,  ai: 'mage',     color: '#9a6cff', color2: '#3d2466', dark: '#1b1130' },
    bomber:   { name: '自爆菌',     hp: 24,  speed: 96,  dmg: 18, r: 12, xp: 5,  ai: 'bomber',   color: '#e07a3a', color2: '#6b2f1a', dark: '#30150c' },
    brute:    { name: '石甲巨怪',   hp: 120, speed: 54,  dmg: 16, r: 18, xp: 13, ai: 'brute',    color: '#8c93a8', color2: '#3f4558', dark: '#191c26' },
    // ---- 首领（每 3 层出现一次的 Boss 关卡）----
    knight:   { name: '血月骑士 · 阿撒兹', hp: 420, speed: 86, dmg: 18, r: 26, xp: 90,  ai: 'bossKnight', boss: true, accent: '#ff5d73', color: '#9aa6c6', color2: '#3a4260', dark: '#1b1626' },
    golem:    { name: '熔岩巨像 · 奥格',   hp: 560, speed: 60, dmg: 22, r: 30, xp: 110, ai: 'bossGolem',  boss: true, accent: '#ff9a3c', color: '#b06a45', color2: '#5a3424', dark: '#1d130e' },
    lich:     { name: '骸骨巫妖 · 摩尔',   hp: 500, speed: 74, dmg: 20, r: 24, xp: 120, ai: 'bossLich',   boss: true, accent: '#b98cff', color: '#9a7be0', color2: '#3d2466', dark: '#160f28' }
  };
  const BOSS_CYCLE = ['knight', 'golem', 'lich'];

  const THEMES = [
    { id: 'moss',  name: '苔藓地窖', floorA: '#1d2b2a', floorB: '#223231', floorC: '#172221', grout: '#121b1a',
      wall: '#2b3d3b', wallTop: '#3d5350', wallEdge: '#0f1717', accent: '#6fe3a0', print: '#3a544f', moss: '#3f7a5a', cloth: '#2e6b52' },
    { id: 'crypt', name: '血色墓穴', floorA: '#2b1c22', floorB: '#332128', floorC: '#22151a', grout: '#180d11',
      wall: '#432c35', wallTop: '#5c3e48', wallEdge: '#160c10', accent: '#ff6b7a', print: '#5a3a44', moss: '#6b2f3d', cloth: '#6e2a38' },
    { id: 'frost', name: '寒霜回廊', floorA: '#1b2433', floorB: '#202b3d', floorC: '#151d2a', grout: '#101725',
      wall: '#31425c', wallTop: '#486180', wallEdge: '#0b1120', accent: '#7fd8ff', print: '#3b5270', moss: '#3f6a8a', cloth: '#2a4c78' },
    { id: 'ember', name: '熔火深渊', floorA: '#2a1a16', floorB: '#321f19', floorC: '#20130f', grout: '#170c09',
      wall: '#46302a', wallTop: '#66453b', wallEdge: '#150b09', accent: '#ff9a3c', print: '#5e3c30', moss: '#7a3a25', cloth: '#6d3320' }
  ];

  window.GAME_DATA = { HEROES, EQUIP_SLOTS, RARITY_LABEL, EQUIPMENT, ENEMY_DEFS, BOSS_CYCLE, THEMES };
})();
