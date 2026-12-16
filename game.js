'use strict';

/* =========================================================
 *  COSMIC BREAKER — 초안
 *  흐름: 스테이지(섹터) → 연구실 → 스테이지 → 연구실 ...
 * ========================================================= */

const W = 800;
const H = 600;
const FRAME = 16;   // 좌우 금속 프레임 두께 (= 벽)

/* ---------- 밸런스 설정 (여기 숫자만 바꿔서 튜닝) ---------- */
const CFG = {
  startLives: 3,
  energyPerClear: 2,

  // 스테이지 진행에 따른 기본값 변화 (한계값 포함)
  baseSpeed: 340,        // 1스테이지 공 속도 (px/s)
  speedPerStage: 12,     // 스테이지당 증가량
  maxStageSpeed: 720,    // 스테이지 진행으로 도달하는 최대 속도
  basePaddle: 150,       // 1스테이지 바 길이 (px)
  paddlePerStage: 6,     // 스테이지당 감소량
  minStagePaddle: 72,    // 스테이지 진행으로 도달하는 최소 길이

  // 업그레이드 1회당 효과
  paddleStep: 12,        // 바 길이 ±12px
  speedStepPct: 0.04,    // 공 속도 ±4%
  riskBonus: 0.03,       // 위험 업그레이드 1단계당 점수 +3%

  // 업그레이드 단계 한계
  paddleLvMin: -4, paddleLvMax: 6,
  speedLvMin: -5,  speedLvMax: 5,
  maxBalls: 5,
  maxPower: 8,

  // 최종 적용값의 절대 한계
  absPaddleMin: 40, absPaddleMax: 240,
  absSpeedMin: 220, absSpeedMax: 950,

  // 공 파워 특수 효과 (불꽃/관통/충격파). 잠시 꺼 둠: true로 바꾸면 다시 켜짐
  powerEffects: false,

  // 블록
  cols: 10,
  blockH: 20,
  blockGap: 5,
  blockTop: 60,
  maxRows: 8,            // 블록 최대 줄 수 → 패들과 최소 약 300px 간격 유지
  sideMargin: 28,
  maxBlockHp: 7,
};

/* ---------- 업그레이드 정의 ---------- */
const UPGRADES = [
  { id: 'paddleUp',   icon: 'grow', name: '함선 확장',       cost: 1, type: 'normal',
    desc: `바 길이 +${CFG.paddleStep}` },
  { id: 'speedDown',  icon: 'slow', name: '중력 감쇠장',     cost: 1, type: 'normal',
    desc: `공 속도 -${Math.round(CFG.speedStepPct * 100)}%` },
  { id: 'paddleDown', icon: 'shrink', name: '경량화 설계',      cost: 1, type: 'risk',
    desc: `바 길이 -${CFG.paddleStep}, 획득 점수 +${Math.round(CFG.riskBonus * 100)}%` },
  { id: 'speedUp',    icon: 'fast', name: '오버드라이브',     cost: 1, type: 'risk',
    desc: `공 속도 +${Math.round(CFG.speedStepPct * 100)}%, 획득 점수 +${Math.round(CFG.riskBonus * 100)}%` },
  { id: 'ballUp',     icon: 'multi', name: '플라즈마 분열',    cost: 3, type: 'major',
    desc: '발사하는 공의 개수 +1' },
  { id: 'powerUp',    icon: 'power', name: '코어 증폭',        cost: 5, type: 'major',
    desc: '공 파워 +1 (블록 피해 증가)' },
];

/* ---------- 유틸 ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const DEG = Math.PI / 180;

/* ---------- 효과음 (Web Audio로 합성, 파일 없음) ---------- */
const Sfx = (() => {
  let ac = null, master = null;
  let muted = (() => { try { return localStorage.getItem('cosmicMuted') === '1'; } catch { return false; } })();
  const lastPlay = {};

  function unlock() {
    try {
      if (!ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        master = ac.createGain();
        master.gain.value = 0.35;
        master.connect(ac.destination);
      }
      if (ac.state === 'suspended') ac.resume();
    } catch { ac = null; }
  }

  // 기본 음 하나: 파형, 시작/끝 주파수, 길이, 볼륨
  function tone(type, f0, f1, dur, vol = 0.5, delay = 0) {
    const t = ac.currentTime + delay;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol = 0.4, freq = 1200, delay = 0) {
    const t = ac.currentTime + delay;
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const f = ac.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    const g = ac.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(master);
    src.start(t);
  }

  const SOUNDS = {
    launch:  () => { tone('sawtooth', 220, 880, 0.18, 0.25); },
    paddle:  () => { tone('square', 330, 520, 0.07, 0.22); },
    wall:    () => { tone('triangle', 600, 500, 0.04, 0.15); },
    hit:     (tier = 2) => {
      // 단단한 블록일수록 낮고 묵직한 금속음
      const f = 1100 - Math.min(tier, 7) * 110;
      tone('square', f, f * 0.7, 0.06, 0.16);
      tone('triangle', f * 2.4, f * 2.3, 0.12, 0.08);
      noise(0.05, 0.18, 3500);
    },
    break:   (hp = 1) => {
      const base = 520 + Math.min(hp, 7) * 70;
      tone('triangle', base, base * 2, 0.09, 0.3);
      noise(0.12, 0.25, 1800);
    },
    pierce:  () => { tone('sawtooth', 1400, 500, 0.12, 0.18); noise(0.1, 0.25, 2500); },
    shock:   () => { tone('sine', 180, 50, 0.3, 0.4); noise(0.25, 0.3, 300); },
    lose:    () => { tone('sawtooth', 440, 60, 0.6, 0.35); noise(0.4, 0.3, 400); },
    clear:   () => { [523, 659, 784, 1047].forEach((f, i) => tone('square', f, f, 0.16, 0.22, i * 0.09)); },
    over:    () => { [392, 330, 262, 196].forEach((f, i) => tone('triangle', f, f * 0.98, 0.3, 0.3, i * 0.18)); },
    buy:     () => { tone('sine', 660, 1320, 0.12, 0.3); tone('sine', 990, 1980, 0.12, 0.2, 0.05); },
    buyBig:  () => { [440, 660, 880, 1320].forEach((f, i) => tone('sine', f, f * 1.5, 0.14, 0.25, i * 0.05)); },
    deny:    () => { tone('square', 160, 120, 0.15, 0.25); },
    undo:    () => { tone('sine', 880, 440, 0.12, 0.25); },
    click:   () => { tone('sine', 700, 900, 0.05, 0.2); },
  };

  function play(name, arg) {
    if (muted || !ac || ac.state !== 'running') return;
    // 같은 소리가 한 프레임에 여러 번 겹치지 않게
    const now = performance.now();
    if (lastPlay[name] && now - lastPlay[name] < 25) return;
    lastPlay[name] = now;
    try { SOUNDS[name](arg); } catch {}
  }
  function toggleMute() {
    muted = !muted;
    try { localStorage.setItem('cosmicMuted', muted ? '1' : '0'); } catch {}
    return muted;
  }
  return { unlock, play, toggleMute, isMuted: () => muted };
})();

/* ---------- 파생 수치 ---------- */
function stageBaseSpeed(stage) {
  return Math.min(CFG.maxStageSpeed, CFG.baseSpeed + (stage - 1) * CFG.speedPerStage);
}
function stageBasePaddle(stage) {
  return Math.max(CFG.minStagePaddle, CFG.basePaddle - (stage - 1) * CFG.paddlePerStage);
}
function calcPaddleW(stage, up) {
  return clamp(stageBasePaddle(stage) + up.paddle * CFG.paddleStep, CFG.absPaddleMin, CFG.absPaddleMax);
}
function calcSpeed(stage, up) {
  return clamp(stageBaseSpeed(stage) * (1 + up.speed * CFG.speedStepPct), CFG.absSpeedMin, CFG.absSpeedMax);
}
function calcMult(up) {
  return 1 + CFG.riskBonus * (Math.max(0, -up.paddle) + Math.max(0, up.speed));
}
// 섹터에서 쓸 수 있는 최대 줄 수: 1섹터 3줄, 이후 2섹터마다 한 줄씩 증가 (최대 CFG.maxRows)
function stageRows(stage) {
  return stage === 1 ? 3 : Math.min(4 + Math.floor((stage - 1) / 2), CFG.maxRows);
}
// 블록이 장갑 블록(체력 2 이상)으로 나올 확률
function stageToughChance(stage) {
  return stage === 1 ? 0 : Math.min(0.65, 0.18 + stage * 0.04);
}
function stageMaxHp(stage) {
  return Math.min(CFG.maxBlockHp, 1 + Math.floor(stage / 2));
}

/* ---------- 공 파워 단계별 효과 ----------
 *  파워 2: 불꽃 코어 (색/잔불/타격 충격파)
 *  파워 3+: 관통 — 블록을 부수면 튕기지 않고 뚫고 지나감 (패들에 닿을 때마다 파워-2회 충전)
 *  파워 5+: 충격파 — 블록을 부수면 주변 블록에도 피해 1
 *  파워 6+: 백열 플라즈마 (전기 아크) */
const POWER_STYLE = [
  null,
  { core: '#ffffff', glow: '#8fe9ff', trail: '140,200,255' },
  { core: '#fff1c2', glow: '#ffae2b', trail: '255,170,60' },
  { core: '#ffe0b8', glow: '#ff6a1f', trail: '255,110,40' },
  { core: '#ffd6f0', glow: '#ff3fa4', trail: '255,70,160' },
  { core: '#eadcff', glow: '#a04bff', trail: '170,90,255' },
  { core: '#ffffff', glow: '#7b5cff', trail: '200,180,255' },
];
const powerStyle = (p) => POWER_STYLE[Math.min(p, POWER_STYLE.length - 1)];
const pierceCount = (p) => (CFG.powerEffects ? Math.max(0, p - 2) : 0);
const hasSplash = (p) => CFG.powerEffects && p >= 5;
function powerPerks(p) {
  const out = [];
  if (p >= 2) out.push('불꽃 코어');
  if (p >= 3) out.push(`관통 ${pierceCount(p)}회`);
  if (hasSplash(p)) out.push('충격파');
  return out.length ? out.join(' · ') : '기본';
}

/* ---------- 캔버스 ---------- */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resize();
window.addEventListener('resize', resize);

/* ---------- 게임 상태 ---------- */
const game = {
  mode: 'title',   // title | serve | play | clear | lab | paused | over
  prevMode: null,
  stage: 1,
  score: 0,
  lives: CFG.startLives,
  energy: 0,
  up: { paddle: 0, speed: 0, balls: 1, power: 1 },
  blocks: [],
  balls: [],
  particles: [],
  floaters: [],
  paddle: { x: W / 2, y: H - 46, w: 150, h: 16, targetX: W / 2 },
  speed: 300,
  mult: 1,
  t: 0,
  bannerT: 0,
  clearT: 0,
  shake: 0,
  best: (() => { try { return Number(localStorage.getItem('cosmicBest') || 0); } catch { return 0; } })(),
};

/* ---------- 배경 (별 / 성운 / 행성) ---------- */
const stars = [];
for (let layer = 0; layer < 3; layer++) {
  const count = [110, 45, 14][layer];
  for (let i = 0; i < count; i++) {
    stars.push({
      x: Math.random() * W, y: Math.random() * H,
      layer, s: [0.6, 1.1, 1.6][layer], v: [4, 10, 20][layer],
      tw: Math.random() * Math.PI * 2,
      sparkle: layer === 2 && Math.random() < 0.6,
    });
  }
}

// 심우주 성운 (한 번만 그려 둠)
const nebula = document.createElement('canvas');
nebula.width = W; nebula.height = H;
(function paintNebula() {
  const n = nebula.getContext('2d');
  const g0 = n.createLinearGradient(0, 0, 0, H);
  g0.addColorStop(0, '#03051a');
  g0.addColorStop(0.5, '#070a26');
  g0.addColorStop(1, '#0a0722');
  n.fillStyle = g0; n.fillRect(0, 0, W, H);
  const blobs = [
    [170, 120, 220, 'rgba(110,50,210,0.22)'], [260, 210, 160, 'rgba(70,60,220,0.16)'],
    [620, 300, 260, 'rgba(40,80,220,0.16)'], [520, 380, 180, 'rgba(120,50,200,0.14)'],
    [360, 470, 240, 'rgba(150,40,170,0.10)'], [700, 110, 150, 'rgba(40,170,230,0.10)'],
    [90, 430, 170, 'rgba(40,110,230,0.10)'],
  ];
  for (const [x, y, r, c] of blobs) {
    const g = n.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)');
    n.fillStyle = g; n.fillRect(0, 0, W, H);
  }
  // 성운 결 (얇은 먼지 띠)
  n.globalAlpha = 0.05;
  for (let i = 0; i < 260; i++) {
    const x = rand(0, W), y = 120 + Math.sin(x / 140) * 90 + rand(-70, 70);
    const g = n.createRadialGradient(x, y, 0, x, y, rand(10, 40));
    g.addColorStop(0, '#9fb4ff'); g.addColorStop(1, 'rgba(0,0,0,0)');
    n.fillStyle = g; n.fillRect(x - 40, y - 40, 80, 80);
  }
  n.globalAlpha = 1;
})();

function updateStars(dt) {
  for (const s of stars) {
    s.y += s.v * dt;
    s.tw += dt * 2;
    if (s.y > H) { s.y = 0; s.x = Math.random() * W; }
  }
}
function drawSparkle(x, y, r, a, color = '#dfe8ff') {
  ctx.globalAlpha = a;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
  ctx.globalAlpha = 1;
}
function drawBackground() {
  ctx.drawImage(nebula, 0, 0);
  for (const s of stars) {
    const a = clamp(0.4 + 0.35 * Math.sin(s.tw) + s.layer * 0.12, 0.1, 1);
    if (s.sparkle) {
      drawSparkle(s.x, s.y, 3 + 2 * Math.sin(s.tw * 0.7), a);
    } else {
      ctx.fillStyle = `rgba(220,230,255,${a})`;
      ctx.fillRect(s.x, s.y, s.s, s.s);
    }
  }
}

// 좌우 금속 프레임 (네온 트림)
const frameSprite = document.createElement('canvas');
frameSprite.width = FRAME + 8; frameSprite.height = H;
(function paintFrame() {
  const c = frameSprite.getContext('2d');
  const w = FRAME;
  const g = c.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, '#0d1222'); g.addColorStop(0.45, '#2a3352'); g.addColorStop(0.8, '#1a2038'); g.addColorStop(1, '#0b0f1e');
  c.fillStyle = g; c.fillRect(0, 0, w, H);
  // 판 이음새와 각진 홈
  for (let y = 60; y < H; y += 110) {
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(0, y, w, 2);
    c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(0, y + 2, w, 1);
    c.fillStyle = '#0a0d18';
    c.beginPath(); c.moveTo(w, y + 20); c.lineTo(w - 5, y + 26); c.lineTo(w - 5, y + 70); c.lineTo(w, y + 76); c.fill();
  }
  // 네온 띠 (시안 / 바이올렛)
  c.shadowBlur = 8;
  for (let y = 90, i = 0; y < H - 30; y += 110, i++) {
    const col = i % 2 ? '#a35cff' : '#3fd8ff';
    c.shadowColor = col; c.fillStyle = col;
    c.fillRect(4, y, 3, 46);
    c.fillRect(4, y + 52, 3, 8);
  }
  // 안쪽 가장자리 네온 라인
  c.shadowColor = '#3fd8ff'; c.fillStyle = '#7fe9ff';
  c.fillRect(w - 1.5, 0, 1.5, H);
  c.shadowBlur = 0;
})();
function drawFrames() {
  ctx.drawImage(frameSprite, 0, 0);
  ctx.save();
  ctx.translate(W, 0); ctx.scale(-1, 1);
  ctx.drawImage(frameSprite, 0, 0);
  ctx.restore();
}

/* ---------- 블록 생성 ---------- */
// 체력(등급)별 재질
//  1: 네온 크리스탈 (시안/마젠타/바이올렛)   2~3: 강철 장갑   4~5: 중장갑(건메탈)
//  6: 골드 코어   7: 충전된 플라즈마 크리스탈 (전기 방전)
const CRYSTALS = [
  { light: '#c4f5ff', base: '#2fc4f0', dark: '#0a4a86', glow: '#3fd8ff' },
  { light: '#ffc6de', base: '#ee4690', dark: '#730f46', glow: '#ff4f9a' },
  { light: '#e0cbff', base: '#9a5cf5', dark: '#361581', glow: '#a35cff' },
];
const GOLD = { light: '#fff3bf', base: '#f2b632', dark: '#6e4306', glow: '#ffcf3f' };
const PLASMA = { light: '#ffd2f4', base: '#b43ad4', dark: '#2c0841', glow: '#ff5fd2' };
function blockAccent(bl) {
  const t = Math.min(bl.maxHp, 7);
  if (t === 1) return CRYSTALS[bl.hue % 3].glow;
  if (t <= 3) return '#d6dde8';
  if (t <= 5) return '#7fe9ff';
  if (t === 6) return GOLD.glow;
  return PLASMA.glow;
}

// 색 섞기 (#rrggbb, #rrggbb, 0~1)
function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (v, sh) => (v >> sh) & 255;
  const m = (sh) => Math.round(ch(pa, sh) + (ch(pb, sh) - ch(pa, sh)) * t);
  return `rgb(${m(16)},${m(8)},${m(0)})`;
}

// 블록마다 고유한 금 모양. 손상될수록 한 줄기씩 드러난다
function makeCracks(w, h) {
  const out = [];
  const ix = rand(w * 0.3, w * 0.7), iy = rand(h * 0.35, h * 0.65);
  const n = 5;
  for (let i = 0; i < n; i++) {
    let ang = (i / n) * Math.PI * 2 + rand(-0.4, 0.4);
    let x = ix, y = iy;
    const pts = [[x, y]];
    const segs = randInt(2, 3);
    for (let k = 0; k < segs; k++) {
      ang += rand(-0.7, 0.7);
      const len = rand(6, 15);
      x = clamp(x + Math.cos(ang) * len, 1, w - 1);
      y = clamp(y + Math.sin(ang) * len * 0.55, 1, h - 1);
      pts.push([x, y]);
    }
    out.push(pts);
  }
  return out;
}

/* 블록 배치 맵 (가로 10칸)
 *  # : 일반 블록 (섹터에 따라 장갑 블록이 섞임)
 *  @ : 핵심 블록 (그 섹터의 최대 체력에 가까운 장갑)
 *  . : 빈칸
 * 섹터마다 그 섹터의 최대 줄 수에 맞는 맵 중에서, 최근에 나온 맵을 피해 무작위로 고르고 좌우 반전도 섞는다. */
const MAPS = [
  { name: '방어선', map: ['##########', '##########', '##########'] },
  { name: '파도', map: ['##....##..', '.##..##.##', '..####...#', '...##.....'] },
  { name: '갈라진 벽', map: ['####..####', '####..####', '..........', '###.##.###'] },
  { name: '미니 피라미드', map: ['....##....', '...####...', '..######..', '.###@@###.'] },
  { name: '두 개의 섬', map: ['.###..###.', '#####.####', '#@@##.##@@', '.###..###.'] },
  { name: '징검다리', map: ['#.#.#.#.#.', '.#.#.#.#.#', '#.#.#.#.#.', '.#.#.#.#.#'] },
  { name: '행성과 고리', map: ['...####...', '..######..', '##########', '..##@@##..', '...####...'] },
  { name: '위성', map: ['###.##.###', '###@##@###', '###.##.###', '....##....', '....@@....'] },
  { name: '계단', map: ['##........', '####......', '######....', '########..', '##########'] },
  { name: '혜성', map: ['.......###', '....######', '..#####@@#', '....######', '.......###'] },
  { name: '바코드', map: ['##.#.###.#', '##.#.###.#', '##.#.@##.#', '##.#.###.#', '##.#.###.#'] },
  { name: 'X 교차로', map: ['##......##', '.##....##.', '..##@@##..', '..##@@##..', '.##....##.', '##......##'] },
  { name: '요새', map: ['##########', '#........#', '#.@@@@@@.#', '#.@@@@@@.#', '#........#', '##########'] },
  { name: '운석 무리', map: ['##....##..', '##....##..', '...##....#', '...##...##', '##.....##.', '##........'] },
  { name: '방패', map: ['.########.', '##########', '##@@##@@##', '.##@@@@##.', '..######..', '....##....'] },
  { name: '로켓', map: ['....##....', '...####...', '...#@@#...', '...####...', '..######..', '.##.##.##.', '.#..##..#.'] },
  { name: '별', map: ['....##....', '....##....', '##########', '.###@@###.', '..######..', '.###..###.', '.##....##.'] },
  { name: '쌍둥이 탑', map: ['.##....##.', '.##....##.', '.@@....@@.', '.##....##.', '.##.##.##.', '.########.', '##########'] },
  { name: '모래시계', map: ['##########', '.########.', '..######..', '....@@....', '..######..', '.########.', '##########'] },
  { name: '다이아몬드', map: ['....##....', '...####...', '..##@@##..', '.##@@@@##.', '..##@@##..', '...####...', '....##....'] },
  { name: '사다리', map: ['#........#', '##########', '#........#', '###@##@###', '#........#', '##########', '#........#'] },
  { name: '과녁', map: ['##########', '#........#', '#.######.#', '#.#.@@.#.#', '#.######.#', '#........#', '##########'] },
  { name: '소용돌이 은하', map: ['##########', '.........#', '.#######.#', '.#.@@..#.#', '.#.#####.#', '.#.......#', '.#########', '..........'] },
  { name: '우주 정거장', map: ['....##....', '#..####..#', '##########', '#.#@##@#.#', '##########', '#..####..#', '....##....', '....@@....'] },
  { name: '성운 구름', map: ['..###.....', '.#####..##', '###@###.##', '.#####.###', '..###..#@#', '......####', '..##...##.', '.####.....'] },
  { name: '격자 감옥', map: ['##########', '#.#.##.#.#', '##########', '#.#@##@#.#', '##########', '#.#.##.#.#', '##########', '..........'] },
];

function pickMap(stage) {
  if (stage === 1) return { ...MAPS[0], mirror: false };
  const maxRows = stageRows(stage);
  const recent = game.recentMaps || [];
  let pool = MAPS.slice(1).filter((m) => m.map.length <= maxRows && m.map.length >= maxRows - 2 && !recent.includes(m.name));
  if (!pool.length) pool = MAPS.slice(1).filter((m) => m.map.length <= maxRows && !recent.includes(m.name));
  if (!pool.length) pool = MAPS.slice(1).filter((m) => m.map.length <= maxRows);
  const m = pool[Math.floor(Math.random() * pool.length)];
  game.recentMaps = [m.name, ...recent].slice(0, 6);
  return { ...m, mirror: Math.random() < 0.5 };
}

function buildStage(stage) {
  const picked = pickMap(stage);
  game.mapName = picked.name;
  const maxHp = stageMaxHp(stage);
  const toughChance = stageToughChance(stage);
  const bw = (W - CFG.sideMargin * 2 - CFG.blockGap * (CFG.cols - 1)) / CFG.cols;
  const rows = picked.map.length;

  const blocks = [];
  for (let r = 0; r < rows; r++) {
    const line = picked.mirror ? [...picked.map[r]].reverse().join('') : picked.map[r];
    for (let c = 0; c < CFG.cols; c++) {
      const ch = line[c];
      if (ch !== '#' && ch !== '@') continue;
      let hp = 1;
      if (ch === '@') {
        hp = Math.max(1, maxHp - (Math.random() < 0.4 ? 1 : 0));
      } else if (Math.random() < toughChance) {
        // 위쪽 줄일수록 단단한 블록이 나오기 쉽게
        const topBias = 1 - r / rows;
        hp = clamp(Math.round(rand(2, maxHp) * (0.6 + 0.4 * topBias) + 0.4), 2, Math.max(2, maxHp));
        if (maxHp < 2) hp = 1;
      }
      blocks.push({
        x: CFG.sideMargin + c * (bw + CFG.blockGap),
        y: CFG.blockTop + r * (CFG.blockH + CFG.blockGap),
        w: bw, h: CFG.blockH,
        hp, maxHp: hp, alive: true, hitT: 0, cracks: makeCracks(bw, CFG.blockH), hue: (r + stage) % 3,
      });
    }
  }
  return blocks;
}

/* ---------- 스테이지 / 서브 ---------- */
function startStage() {
  game.blocks = buildStage(game.stage);
  game.speed = calcSpeed(game.stage, game.up);
  game.paddle.w = calcPaddleW(game.stage, game.up);
  game.mult = calcMult(game.up);
  game.particles = [];
  game.floaters = [];
  game.rings = [];
  game.bannerT = 2.4;
  serve();
}

function serve() {
  game.mode = 'serve';
  game.balls = [];
  const n = game.up.balls;
  for (let i = 0; i < n; i++) {
    game.balls.push({ x: 0, y: 0, vx: 0, vy: 0, r: ballRadius(), trail: [], offset: (i - (n - 1) / 2) * 16, pierce: pierceCount(game.up.power) });
  }
  stickBalls();
}

function ballRadius() { return CFG.powerEffects ? 7 + Math.min(game.up.power - 1, 5) * 0.55 : 7.5; }

function stickBalls() {
  const p = game.paddle;
  for (const b of game.balls) {
    b.x = clamp(p.x + b.offset, p.x - p.w / 2 + b.r, p.x + p.w / 2 - b.r);
    b.y = p.y - b.r - 1;
  }
}

function launch() {
  if (game.mode !== 'serve' || game.adminOpen) return;
  const n = game.balls.length;
  const spread = n > 1 ? Math.min(70, 18 * (n - 1)) : 0;
  game.balls.forEach((b, i) => {
    const base = n > 1 ? -spread / 2 + (spread * i) / (n - 1) : 0;
    const ang = (base + rand(-10, 10)) * DEG;
    b.vx = Math.sin(ang) * game.speed;
    b.vy = -Math.cos(ang) * game.speed;
  });
  game.mode = 'play';
  Sfx.play('launch');
}

/* ---------- 입력 ---------- */
const keys = {};
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Backquote') { Admin.toggle(); return; }
  if (game.adminOpen) return;
  keys[e.code] = true;
  Sfx.unlock();
  if (e.code === 'KeyM') { Sfx.toggleMute(); updateMuteBtn(); }
  if (e.code === 'Space') {
    e.preventDefault();
    if (game.mode === 'serve') launch();
  }
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

function pointerToGameX(clientX) {
  const rect = canvas.getBoundingClientRect();
  return ((clientX - rect.left) / rect.width) * W;
}
canvas.addEventListener('mousemove', (e) => { game.paddle.targetX = pointerToGameX(e.clientX); game.usePointer = true; });
canvas.addEventListener('mousedown', () => { Sfx.unlock(); launch(); });
canvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  Sfx.unlock();
  game.paddle.targetX = pointerToGameX(e.touches[0].clientX); game.usePointer = true;
  launch();
}, { passive: false });
canvas.addEventListener('touchmove', (e) => {
  e.preventDefault();
  game.paddle.targetX = pointerToGameX(e.touches[0].clientX); game.usePointer = true;
}, { passive: false });

function togglePause() {
  if (game.mode === 'serve' || game.mode === 'play') {
    game.prevMode = game.mode;
    game.mode = 'paused';
    showOverlay('pause');
  } else if (game.mode === 'paused') {
    game.mode = game.prevMode;
    hideOverlays();
  }
}

/* ---------- 업데이트 ---------- */
function update(dt) {
  game.t += dt;
  updateStars(dt);
  updateParticles(dt);
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 20);
  if (game.bannerT > 0) game.bannerT -= dt;

  if (game.mode === 'serve' || game.mode === 'play') {
    updatePaddle(dt);
    if (game.mode === 'serve') stickBalls();
    else updateBalls(dt);
  }

  if (game.mode === 'clear') {
    game.clearT -= dt;
    if (game.clearT <= 0) openLab();
  }
}

function updatePaddle(dt) {
  const p = game.paddle;
  const kb = (keys.ArrowLeft || keys.KeyA ? -1 : 0) + (keys.ArrowRight || keys.KeyD ? 1 : 0);
  if (kb !== 0) {
    game.usePointer = false;
    p.x += kb * 720 * dt;
    p.targetX = p.x;
  } else if (game.usePointer) {
    p.x += (p.targetX - p.x) * Math.min(1, dt * 25);
  }
  p.x = clamp(p.x, FRAME + p.w / 2, W - FRAME - p.w / 2);
}

function updateBalls(dt) {
  for (const b of game.balls) {
    const dist = Math.hypot(b.vx, b.vy) * dt;
    const steps = Math.max(1, Math.ceil(dist / 3));
    const sdt = dt / steps;
    for (let i = 0; i < steps; i++) {
      if (stepBall(b, sdt)) break;
    }
    b.trail.push({ x: b.x, y: b.y });
    if (b.trail.length > 14) b.trail.shift();
  }

  // 떨어진 공 제거
  game.balls = game.balls.filter((b) => !b.dead);
  if (game.balls.length === 0) loseLife();

  // 클리어 체크
  if (game.mode === 'play' && game.blocks.every((bl) => !bl.alive)) stageClear();
}

function normalizeVelocity(b) {
  const sp = game.speed;
  let ang = Math.atan2(b.vy, b.vx);
  let vx = Math.cos(ang), vy = Math.sin(ang);
  // 너무 수평으로 흐르지 않도록
  const minVy = 0.28;
  if (Math.abs(vy) < minVy) {
    vy = Math.sign(vy || -1) * minVy;
    vx = Math.sign(vx || 1) * Math.sqrt(1 - minVy * minVy);
  }
  b.vx = vx * sp; b.vy = vy * sp;
}

// 공 한 스텝 이동. 공이 사라지면 true 반환
function stepBall(b, dt) {
  b.x += b.vx * dt;
  b.y += b.vy * dt;

  // 벽
  if (b.x < FRAME + b.r) { b.x = FRAME + b.r; b.vx = Math.abs(b.vx); Sfx.play('wall'); }
  if (b.x > W - FRAME - b.r) { b.x = W - FRAME - b.r; b.vx = -Math.abs(b.vx); Sfx.play('wall'); }
  if (b.y < b.r + 40) { b.y = b.r + 40; b.vy = Math.abs(b.vy); Sfx.play('wall'); }

  // 바닥
  if (game.god && b.y + b.r > H) { b.y = H - b.r; b.vy = -Math.abs(b.vy); Sfx.play('wall'); }
  if (b.y - b.r > H) { b.dead = true; return true; }

  // 패들
  const p = game.paddle;
  if (b.vy > 0 && b.y + b.r >= p.y && b.y - b.r <= p.y + p.h &&
      b.x >= p.x - p.w / 2 - b.r && b.x <= p.x + p.w / 2 + b.r) {
    const off = clamp((b.x - p.x) / (p.w / 2), -1, 1);
    const ang = off * 62 * DEG;
    b.vx = Math.sin(ang) * game.speed;
    b.vy = -Math.cos(ang) * game.speed;
    b.y = p.y - b.r;
    spawnSparks(b.x, p.y, '#8fe9ff', 6, 120);
    b.pierce = pierceCount(game.up.power);
    Sfx.play('paddle');
  }

  // 블록
  for (const bl of game.blocks) {
    if (!bl.alive) continue;
    const nx = clamp(b.x, bl.x, bl.x + bl.w);
    const ny = clamp(b.y, bl.y, bl.y + bl.h);
    const dx = b.x - nx, dy = b.y - ny;
    if (dx * dx + dy * dy > b.r * b.r) continue;

    // 관통: 이번 타격으로 블록이 부서지고 관통 횟수가 남아 있으면 튕기지 않고 지나감
    if (b.pierce > 0 && bl.hp <= game.up.power) {
      b.pierce--;
      hitBlock(bl, true);
      game.rings.push({ x: b.x, y: b.y, r: 4, max: 26, t: 0.25, color: powerStyle(game.up.power).glow });
      continue;
    }
    // 충돌 축 결정 (침투량이 작은 축으로 반사)
    const cx = bl.x + bl.w / 2, cy = bl.y + bl.h / 2;
    const px = bl.w / 2 + b.r - Math.abs(b.x - cx);
    const py = bl.h / 2 + b.r - Math.abs(b.y - cy);
    if (px < py) {
      b.vx = Math.sign(b.x - cx) * Math.abs(b.vx);
      b.x += Math.sign(b.x - cx) * px;
    } else {
      b.vy = Math.sign(b.y - cy) * Math.abs(b.vy);
      b.y += Math.sign(b.y - cy) * py;
    }
    normalizeVelocity(b);
    hitBlock(bl);
    break; // 한 스텝에 블록 하나만
  }
  return false;
}

// pierced: 관통으로 부순 경우 / splash: 충격파 피해 (연쇄 없음)
function hitBlock(bl, pierced = false, splash = false) {
  const pw = game.up.power;
  bl.hp -= splash ? 1 : pw;
  bl.hitT = 0.15;
  const col = blockAccent(bl);
  const cx = bl.x + bl.w / 2, cy = bl.y + bl.h / 2;
  const st = powerStyle(pw);
  if (!splash) game.rings.push({ x: cx, y: cy, r: 4, max: bl.hp <= 0 ? 34 : 20, t: 0.28, color: col });
  if (bl.hp <= 0) {
    bl.alive = false;
    const pts = Math.round(10 * bl.maxHp * game.mult);
    game.score += pts;
    spawnShards(cx, cy, col, 10);
    spawnSparks(cx, cy, '#ffffff', 6, 240);
    spawnSparks(cx, cy, col, 10, 200);
    if (CFG.powerEffects && pw >= 2 && !splash) spawnSparks(cx, cy, st.glow, 6 + pw * 2, 260);
    game.floaters.push({ x: cx, y: bl.y, text: `+${pts}`, t: 0.8, color: col });
    game.shake = Math.min(8, game.shake + 1.2 + pw * 0.3);
    Sfx.play(pierced ? 'pierce' : 'break', bl.maxHp);
    if (!splash && hasSplash(pw)) shockwave(bl);
  } else {
    // 장갑에 튕기는 금속 불꽃
    spawnSparks(cx, cy, '#ffe7a8', 8, 220);
    spawnShards(cx, cy, '#aab4c4', 2);
    Sfx.play('hit', bl.maxHp);
  }
}

// 파워 5 이상: 부서진 블록 주변(상하좌우·대각) 블록에 피해 1
function shockwave(src) {
  const cx = src.x + src.w / 2, cy = src.y + src.h / 2;
  const rx = src.w + CFG.blockGap + 2, ry = src.h + CFG.blockGap + 2;
  game.rings.push({ x: cx, y: cy, r: 10, max: 70, t: 0.4, color: '#c59bff', wide: true });
  Sfx.play('shock');
  for (const bl of game.blocks) {
    if (!bl.alive || bl === src) continue;
    const dx = Math.abs(bl.x + bl.w / 2 - cx), dy = Math.abs(bl.y + bl.h / 2 - cy);
    if (dx <= rx && dy <= ry) hitBlock(bl, false, true);
  }
}

function loseLife() {
  game.lives -= 1;
  game.shake = 10;
  if (game.lives <= 0) {
    gameOver();
  } else {
    Sfx.play('lose');
    serve();
  }
}

function stageClear() {
  game.mode = 'clear';
  game.clearT = 1.8;
  game.energy += CFG.energyPerClear;
  Sfx.play('clear');
  game.balls.forEach((b) => spawnSparks(b.x, b.y, '#ffe066', 20, 260));
}

function gameOver() {
  game.mode = 'over';
  Sfx.play('over');
  if (!game.cheated && game.score > game.best) {
    game.best = game.score;
    try { localStorage.setItem('cosmicBest', String(game.best)); } catch {}
  }
  document.getElementById('overResult').innerHTML =
    `<div><span>도달 섹터</span><b>${game.stage}</b></div>
     <div><span>점수</span><b>${game.score.toLocaleString()}</b></div>
     <div><span>최고 점수</span><b>${game.best.toLocaleString()}</b></div>` +
    (game.cheated ? '<p class="note">관리자 모드를 사용해 최고 점수에 기록되지 않았어요.</p>' : '');
  document.getElementById('bestScore').textContent = game.best.toLocaleString();
  showOverlay('over');
}

/* ---------- 파티클 ---------- */
// 기하학적 파편 (회전하는 삼각형)
function spawnShards(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = rand(60, 220);
    game.particles.push({ shard: true, x: x + rand(-12, 12), y: y + rand(-5, 5), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      rot: rand(0, 6.28), vr: rand(-10, 10), t: rand(0.4, 0.8), max: 0.8, color, s: rand(3, 7) });
  }
}
function spawnSparks(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = rand(speed * 0.3, speed);
    game.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: rand(0.3, 0.7), max: 0.7, color, s: rand(1.5, 3.2) });
  }
}
function updateParticles(dt) {
  for (const p of game.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= 0.96; p.vy *= 0.96;
    if (p.shard) { p.rot += p.vr * dt; p.vy += 260 * dt; }
    p.t -= dt;
  }
  game.particles = game.particles.filter((p) => p.t > 0);
  for (const f of game.floaters) { f.y -= 30 * dt; f.t -= dt; }
  game.floaters = game.floaters.filter((f) => f.t > 0);
  for (const bl of game.blocks) if (bl.hitT > 0) bl.hitT -= dt;
  for (const r of game.rings || []) { r.t -= dt; r.r += (r.max - r.r) * Math.min(1, dt * 14); }
  if (game.rings) game.rings = game.rings.filter((r) => r.t > 0);
  // 파워 2 이상: 날아가는 공에서 잔불이 떨어짐
  const pw = game.up.power;
  if (CFG.powerEffects && pw >= 2 && game.mode === 'play') {
    const st = powerStyle(pw);
    for (const b of game.balls) {
      if (Math.random() < 0.25 + pw * 0.08) {
        game.particles.push({ x: b.x + rand(-3, 3), y: b.y + rand(-3, 3), vx: rand(-25, 25), vy: rand(-25, 25),
          t: rand(0.2, 0.45), max: 0.45, color: Math.random() < 0.5 ? st.glow : st.core, s: rand(1.2, 2.6) });
      }
    }
  }
}

/* ---------- 그리기 ---------- */
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function draw() {
  ctx.save();
  if (game.shake > 0) ctx.translate(rand(-game.shake, game.shake) * 0.5, rand(-game.shake, game.shake) * 0.5);

  drawBackground();
  drawFrames();

  if (game.mode !== 'title') {
    drawBlocks();
    drawPaddle();
    drawRings();
    drawBalls();
    drawParticles();
  }
  ctx.restore();

  if (game.mode !== 'title') drawHUD();
  drawMessages();
}

function drawBlocks() {
  for (const bl of game.blocks) if (bl.alive) drawBlock(bl);
}

// 모서리를 깎은 사각형 경로
function chamfer(c, x, y, w, h, k) {
  c.beginPath();
  c.moveTo(x + k, y); c.lineTo(x + w - k, y); c.lineTo(x + w, y + k); c.lineTo(x + w, y + h - k);
  c.lineTo(x + w - k, y + h); c.lineTo(x + k, y + h); c.lineTo(x, y + h - k); c.lineTo(x, y + k);
  c.closePath();
}

/* 블록 스프라이트: 재질별로 한 번만 그려 캐시 (발광 여백 PAD 포함) */
const PAD = 10;
const spriteCache = new Map();
function blockSprite(tier, hue, w, h) {
  const key = `${tier}-${tier === 1 ? hue : 0}-${Math.round(w)}x${h}`;
  let cv = spriteCache.get(key);
  if (cv) return cv;
  cv = document.createElement('canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = (w + PAD * 2) * dpr; cv.height = (h + PAD * 2) * dpr;
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  c.translate(PAD, PAD);
  if (tier === 1) paintCrystal(c, w, h, CRYSTALS[hue % 3], false);
  else if (tier <= 3) paintSteel(c, w, h, tier === 3);
  else if (tier <= 5) paintHeavy(c, w, h, tier === 5);
  else if (tier === 6) paintCrystal(c, w, h, GOLD, 'gem');
  else paintCrystal(c, w, h, PLASMA, 'core');
  spriteCache.set(key, cv);
  return cv;
}

function bolt(c, x, y, r = 1.7) {
  c.fillStyle = 'rgba(0,0,0,0.55)'; c.beginPath(); c.arc(x + 0.5, y + 0.6, r + 0.4, 0, Math.PI * 2); c.fill();
  const g = c.createRadialGradient(x - r * 0.4, y - r * 0.4, 0, x, y, r);
  g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#7d8696');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
}

// 유리처럼 빛나는 크리스탈 (골드/플라즈마도 같은 틀)
function paintCrystal(c, w, h, col, extra) {
  const k = 5;
  c.save();
  c.shadowColor = col.glow; c.shadowBlur = 12;
  chamfer(c, 0, 0, w, h, k); c.fillStyle = col.dark; c.fill();
  c.restore();
  // 바깥 베벨
  let g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, col.light); g.addColorStop(0.45, col.base); g.addColorStop(1, col.dark);
  chamfer(c, 0, 0, w, h, k); c.fillStyle = g; c.fill();
  // 안쪽 면
  const i = 3.2;
  g = c.createLinearGradient(0, i, 0, h - i);
  g.addColorStop(0, mix(col.base, col.light, 0.35)); g.addColorStop(0.5, col.base); g.addColorStop(1, mix(col.base, col.dark, 0.55));
  chamfer(c, i, i, w - i * 2, h - i * 2, 3); c.fillStyle = g; c.fill();
  // 유리 반사
  c.save();
  chamfer(c, i, i, w - i * 2, h - i * 2, 3); c.clip();
  c.fillStyle = 'rgba(255,255,255,0.16)';
  c.beginPath(); c.moveTo(i, i); c.lineTo(w * 0.55, i); c.lineTo(w * 0.42, h * 0.5); c.lineTo(i, h * 0.5); c.fill();
  c.restore();
  // 베벨 라인
  c.lineWidth = 1;
  c.strokeStyle = 'rgba(255,255,255,0.55)';
  chamfer(c, i, i, w - i * 2, h - i * 2, 3); c.stroke();
  c.strokeStyle = mix(col.light, '#ffffff', 0.4);
  chamfer(c, 0.5, 0.5, w - 1, h - 1, k); c.stroke();
  if (extra === 'gem') {
    // 골드 코어: 가운데 보석 + 반짝임
    const cx = w / 2, cy = h / 2;
    c.save(); c.shadowColor = '#fff0a0'; c.shadowBlur = 8;
    c.fillStyle = '#ffe680';
    c.beginPath(); c.moveTo(cx, cy - 6); c.lineTo(cx + 5, cy); c.lineTo(cx, cy + 6); c.lineTo(cx - 5, cy); c.closePath(); c.fill();
    c.restore();
    c.fillStyle = '#fffbe6';
    c.beginPath(); c.moveTo(cx, cy - 6); c.lineTo(cx + 5, cy); c.lineTo(cx, cy); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(110,70,0,0.6)'; c.beginPath(); c.moveTo(cx - 5, cy); c.lineTo(cx + 5, cy); c.stroke();
  } else if (extra === 'core') {
    // 플라즈마: 어두운 중심에 빛나는 코어
    const cx = w / 2, cy = h / 2;
    const rg = c.createRadialGradient(cx, cy, 0, cx, cy, 11);
    rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.3, col.glow); rg.addColorStop(1, 'rgba(255,95,210,0)');
    c.fillStyle = rg; c.fillRect(cx - 12, cy - 12, 24, 24);
  } else {
    // 가운데 네온 슬릿
    const sw = w * 0.34;
    c.save(); c.shadowColor = col.glow; c.shadowBlur = 8;
    roundRectC(c, w / 2 - sw / 2, h / 2 - 1.6, sw, 3.2, 1.6); c.fillStyle = mix(col.light, '#ffffff', 0.5); c.fill();
    c.restore();
  }
}

// 강철 장갑 (2~3)
function paintSteel(c, w, h, reinforced) {
  const k = 5;
  chamfer(c, 0, 0, w, h, k); c.fillStyle = '#1a1f29'; c.fill();
  let g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#f2f5fa'); g.addColorStop(0.5, '#a7b0be'); g.addColorStop(1, '#5c6575');
  chamfer(c, 1, 1, w - 2, h - 2, k - 0.5); c.fillStyle = g; c.fill();
  const f = reinforced ? 4.5 : 3.5;
  g = c.createLinearGradient(0, f, 0, h - f);
  g.addColorStop(0, '#d2d8e1'); g.addColorStop(1, '#8a93a2');
  chamfer(c, f, f, w - f * 2, h - f * 2, 2); c.fillStyle = g; c.fill();
  // 헤어라인 금속결
  c.save(); chamfer(c, f, f, w - f * 2, h - f * 2, 2); c.clip();
  for (let y = f + 1; y < h - f; y += 1.6) { c.fillStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.06})`; c.fillRect(f, y, w, 0.6); }
  c.restore();
  c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1; chamfer(c, f, f, w - f * 2, h - f * 2, 2); c.stroke();
  // 좌우 시안 조명
  c.save(); c.shadowColor = '#3fd8ff'; c.shadowBlur = 6; c.fillStyle = '#8ff0ff';
  const lh = reinforced ? h - 10 : h * 0.4;
  c.fillRect(1.6, h / 2 - lh / 2, 1.6, lh); c.fillRect(w - 3.2, h / 2 - lh / 2, 1.6, lh);
  if (reinforced) { c.fillRect(w / 2 - 9, 1.4, 18, 1.4); c.fillRect(w / 2 - 9, h - 2.8, 18, 1.4); }
  c.restore();
  const bx = f + 3, by = f + 2.6;
  bolt(c, bx, by); bolt(c, w - bx, by); bolt(c, bx, h - by); bolt(c, w - bx, h - by);
  if (reinforced) { bolt(c, w / 2, by, 1.4); bolt(c, w / 2, h - by, 1.4); }
}

// 중장갑 건메탈 (4~5)
function paintHeavy(c, w, h, charged) {
  const k = 5;
  chamfer(c, 0, 0, w, h, k); c.fillStyle = '#07090d'; c.fill();
  let g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#7a8190'); g.addColorStop(0.45, '#3a404b'); g.addColorStop(1, '#1c2027');
  chamfer(c, 1, 1, w - 2, h - 2, k - 0.5); c.fillStyle = g; c.fill();
  // 위아래 경고 줄무늬 띠
  c.save(); chamfer(c, 1, 1, w - 2, h - 2, k - 0.5); c.clip();
  for (const by of [1, h - 4.5]) {
    c.fillStyle = '#15181e'; c.fillRect(0, by, w, 3.5);
    c.fillStyle = 'rgba(160,170,185,0.35)';
    for (let x = -6; x < w; x += 6) { c.beginPath(); c.moveTo(x, by + 3.5); c.lineTo(x + 3, by); c.lineTo(x + 5, by); c.lineTo(x + 2, by + 3.5); c.fill(); }
  }
  c.restore();
  const f = 5;
  g = c.createLinearGradient(0, f, 0, h - f);
  g.addColorStop(0, '#4a515d'); g.addColorStop(1, '#262a32');
  chamfer(c, f, f, w - f * 2, h - f * 2, 2); c.fillStyle = g; c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.15)'; c.lineWidth = 1; chamfer(c, f, f, w - f * 2, h - f * 2, 2); c.stroke();
  if (charged) {
    c.save(); c.shadowColor = '#3fd8ff'; c.shadowBlur = 8; c.fillStyle = '#7fe9ff';
    c.fillRect(f + 6, h / 2 - 0.8, w - f * 2 - 12, 1.6);
    c.fillRect(1.5, h / 2 - 4, 1.8, 8); c.fillRect(w - 3.3, h / 2 - 4, 1.8, 8);
    c.restore();
  }
  bolt(c, 4, h / 2, 1.5); bolt(c, w - 4, h / 2, 1.5);
}

function roundRectC(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

function drawBlock(bl) {
  const tier = Math.min(bl.maxHp, 7);
  const dmg = 1 - bl.hp / bl.maxHp;
  const w = bl.w, h = bl.h;
  let x = bl.x, y = bl.y;
  if (bl.hitT > 0) { x += rand(-1, 1) * bl.hitT * 12; y += rand(-1, 1) * bl.hitT * 6; }

  ctx.drawImage(blockSprite(tier, bl.hue, w, h), x - PAD, y - PAD, w + PAD * 2, h + PAD * 2);

  ctx.save();
  ctx.translate(x, y);

  // 골드 코어: 반짝임
  if (tier === 6) {
    const a = 0.5 + 0.5 * Math.sin(game.t * 3 + bl.x * 0.1);
    drawSparkle(w * 0.22, h * 0.35, 3, a, '#fffbe6');
    drawSparkle(w * 0.8, h * 0.65, 2.5, 1 - a, '#fffbe6');
  }
  // 플라즈마: 전기 방전
  if (tier === 7 && Math.random() < 0.6) {
    ctx.strokeStyle = 'rgba(255,220,250,0.9)'; ctx.lineWidth = 1;
    ctx.shadowColor = PLASMA.glow; ctx.shadowBlur = 6;
    for (let k = 0; k < 2; k++) {
      const dir = k ? 1 : -1;
      let px = w / 2, py = h / 2;
      ctx.beginPath(); ctx.moveTo(px, py);
      for (let s2 = 0; s2 < 4; s2++) { px += dir * rand(5, 9); py = clamp(py + rand(-4, 4), 2, h - 2); ctx.lineTo(px, py); }
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }

  // 손상: 어두워지고, 안쪽에서 빛이 새는 금이 단계적으로 늘어남
  if (dmg > 0) {
    chamfer(ctx, 0, 0, w, h, 5);
    ctx.fillStyle = `rgba(0,0,0,${dmg * 0.3})`; ctx.fill();
    const glow = tier === 1 ? '#ffffff' : tier >= 6 ? '#fff3c0' : '#ffc46b';
    const shown = Math.ceil(dmg * bl.cracks.length);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = 0; i < shown; i++) {
      const pts = bl.cracks[i];
      const path = () => { ctx.beginPath(); pts.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); };
      ctx.strokeStyle = 'rgba(10,8,12,0.85)'; ctx.lineWidth = 2.2; path(); ctx.stroke();
      ctx.strokeStyle = glow; ctx.lineWidth = 0.9; ctx.shadowColor = glow; ctx.shadowBlur = 5; path(); ctx.stroke();
      ctx.shadowBlur = 0;
    }
    if (dmg >= 0.5) {
      const rg = ctx.createRadialGradient(bl.cracks[0][0][0], bl.cracks[0][0][1], 0, bl.cracks[0][0][0], bl.cracks[0][0][1], 9);
      rg.addColorStop(0, glow); rg.addColorStop(1, 'rgba(255,200,120,0)');
      ctx.globalAlpha = 0.7; ctx.fillStyle = rg; ctx.fillRect(-2, -2, w + 4, h + 4); ctx.globalAlpha = 1;
    }
  }

  if (bl.hitT > 0) {
    chamfer(ctx, 0, 0, w, h, 5);
    ctx.fillStyle = `rgba(255,255,255,${bl.hitT * 3.5})`; ctx.fill();
  }
  ctx.restore();
}

// 메탈릭 캡슐 함선. 길이 단계가 위험(-) 쪽이면 마젠타 트림, 확장(+)이면 보조 포드가 붙음
function drawPaddle() {
  const p = game.paddle;
  const w = p.w, h = p.h, x0 = p.x - w / 2, y = p.y;
  const lv = game.up.paddle;
  const trim = lv < 0 ? '#ff4f9a' : '#3fd8ff';
  const trimLight = lv < 0 ? '#ffc2dc' : '#c4f5ff';

  // 추진기
  const thr = w >= 170 ? [0.16, 0.39, 0.61, 0.84] : [0.27, 0.73];
  const flick = 8 + Math.sin(game.t * 40) * 2.5;
  for (const f of thr) {
    const tx = x0 + w * f;
    const fg = ctx.createLinearGradient(0, y + h + 4, 0, y + h + 6 + flick + 6);
    fg.addColorStop(0, '#ffffff'); fg.addColorStop(0.25, trimLight); fg.addColorStop(1, 'rgba(60,120,255,0)');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.moveTo(tx - 4.5, y + h + 5); ctx.quadraticCurveTo(tx, y + h + 8 + flick * 1.6, tx + 4.5, y + h + 5); ctx.fill();
    const ng = ctx.createLinearGradient(0, y + h - 2, 0, y + h + 6);
    ng.addColorStop(0, '#9aa3b2'); ng.addColorStop(1, '#3a414e');
    ctx.fillStyle = ng;
    roundRect(tx - 6, y + h - 2, 12, 7.5, 2.5); ctx.fill();
  }

  // 본체
  ctx.save();
  ctx.shadowColor = trim; ctx.shadowBlur = 14;
  roundRect(x0, y, w, h, h / 2); ctx.fillStyle = '#141923'; ctx.fill();
  ctx.restore();
  const bg = ctx.createLinearGradient(0, y, 0, y + h);
  bg.addColorStop(0, '#f4f7fb'); bg.addColorStop(0.35, '#c3cbd7'); bg.addColorStop(0.7, '#7e8898'); bg.addColorStop(1, '#4a5262');
  roundRect(x0 + 1, y + 1, w - 2, h - 2, h / 2 - 1); ctx.fillStyle = bg; ctx.fill();

  // 이음새
  const seams = [x0 + h * 0.95, x0 + w - h * 0.95];
  if (lv > 0) seams.push(x0 + w * 0.3, x0 + w * 0.7);
  for (const sx of seams) {
    ctx.fillStyle = 'rgba(20,24,34,0.7)'; ctx.fillRect(sx, y + 2, 1.3, h - 4);
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(sx + 1.3, y + 2, 0.8, h - 4);
  }
  // 확장 포드 네온 라인
  if (lv > 0) {
    ctx.save(); ctx.shadowColor = trim; ctx.shadowBlur = 6; ctx.fillStyle = trimLight;
    ctx.fillRect(x0 + h * 1.3, y + 3, w * 0.3 - h * 1.6, 1.3);
    ctx.fillRect(x0 + w * 0.7 + h * 0.3, y + 3, w * 0.3 - h * 1.6, 1.3);
    ctx.restore();
  }

  // 양 끝 발광 캡
  for (const cx of [x0 + h / 2, x0 + w - h / 2]) {
    const cg = ctx.createRadialGradient(cx, y + h / 2, 0, cx, y + h / 2, h / 2 - 1.5);
    cg.addColorStop(0, '#ffffff'); cg.addColorStop(0.45, trimLight); cg.addColorStop(1, trim);
    ctx.save(); ctx.shadowColor = trim; ctx.shadowBlur = 10;
    ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(cx, y + h / 2, h / 2 - 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 가운데 네온 슬롯
  const sw = Math.max(24, w * 0.34), sh = h * 0.42;
  roundRect(p.x - sw / 2, y + h / 2 - sh / 2, sw, sh, sh / 2); ctx.fillStyle = '#10141e'; ctx.fill();
  ctx.save(); ctx.shadowColor = trim; ctx.shadowBlur = 10;
  roundRect(p.x - sw / 2 + 2, y + h / 2 - sh / 2 + 1.5, sw - 4, sh - 3, (sh - 3) / 2); ctx.fillStyle = trimLight; ctx.fill();
  ctx.restore();

  // 윗면 하이라이트
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(x0 + h * 0.9, y + 1.6, w - h * 1.8, 1);
}

// 크롬 에너지 구체 + 시안 혜성 꼬리
function drawBalls() {
  const pw = game.up.power;
  const st = powerStyle(pw);
  const fx = CFG.powerEffects && pw >= 2;
  const trailRGB = fx ? st.trail : '90,215,255';
  for (const b of game.balls) {
    // 꼬리: 점점 가늘어지는 리본
    const tl = b.trail.length;
    ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 1; i < tl; i++) {
      const a = i / tl;
      ctx.strokeStyle = `rgba(${trailRGB},${a * 0.45})`;
      ctx.lineWidth = b.r * 1.8 * a;
      ctx.beginPath(); ctx.moveTo(b.trail[i - 1].x, b.trail[i - 1].y); ctx.lineTo(b.trail[i].x, b.trail[i].y); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';

    if (fx) {
      const pulse = 1 + 0.15 * Math.sin(game.t * 14);
      const rr = b.r * (2.2 + pw * 0.2) * pulse;
      const g = ctx.createRadialGradient(b.x, b.y, b.r * 0.5, b.x, b.y, rr);
      g.addColorStop(0, st.glow + 'aa'); g.addColorStop(1, st.glow + '00');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, rr, 0, Math.PI * 2); ctx.fill();
      if (b.pierce > 0 && game.mode === 'play') {
        ctx.strokeStyle = st.core; ctx.lineWidth = 1.5;
        for (let k = 0; k < b.pierce; k++) {
          const a0 = game.t * 8 + (k * Math.PI * 2) / b.pierce;
          ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 4, a0, a0 + 0.9); ctx.stroke();
        }
      }
    }

    // 블룸
    const bloom = ctx.createRadialGradient(b.x, b.y, b.r * 0.6, b.x, b.y, b.r * 2.6);
    bloom.addColorStop(0, fx ? st.glow + '88' : 'rgba(80,210,255,0.55)');
    bloom.addColorStop(1, 'rgba(80,210,255,0)');
    ctx.fillStyle = bloom; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 2.6, 0, Math.PI * 2); ctx.fill();
    // 크롬 구체
    const og = ctx.createRadialGradient(b.x - b.r * 0.4, b.y - b.r * 0.45, b.r * 0.1, b.x, b.y, b.r);
    og.addColorStop(0, '#ffffff'); og.addColorStop(0.45, fx ? st.core : '#d8e2f0'); og.addColorStop(1, fx ? st.glow : '#5f6d86');
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = fx ? st.glow : '#9ff0ff'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r - 0.4, 0, Math.PI * 2); ctx.stroke();
    // 반사광
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.ellipse(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.28, b.r * 0.16, -0.6, 0, Math.PI * 2); ctx.fill();
  }
}

function drawRings() {
  for (const r of game.rings || []) {
    ctx.globalAlpha = clamp(r.t * 3, 0, 1);
    ctx.strokeStyle = r.color;
    ctx.lineWidth = r.wide ? 3 : 2;
    ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawParticles() {
  ctx.globalCompositeOperation = 'lighter';
  for (const p of game.particles) {
    ctx.globalAlpha = clamp(p.t / p.max, 0, 1);
    ctx.fillStyle = p.color;
    if (p.shard) {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.beginPath(); ctx.moveTo(0, -p.s); ctx.lineTo(p.s * 0.6, p.s * 0.5); ctx.lineTo(-p.s * 0.5, p.s * 0.4); ctx.closePath();
      ctx.fill(); ctx.restore();
    } else {
      ctx.beginPath(); ctx.arc(p.x, p.y, p.s / 2, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `700 13px ${FONT_D}`;
  for (const f of game.floaters) {
    ctx.globalAlpha = clamp(f.t / 0.8, 0, 1);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

const FONT_D = 'Orbitron, "Noto Sans KR", sans-serif';
const FONT_K = '"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

function drawBolt(x, y, s, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x + 0.15 * s, y - 0.5 * s);
  ctx.lineTo(x - 0.3 * s, y + 0.08 * s);
  ctx.lineTo(x - 0.02 * s, y + 0.08 * s);
  ctx.lineTo(x - 0.15 * s, y + 0.5 * s);
  ctx.lineTo(x + 0.3 * s, y - 0.1 * s);
  ctx.lineTo(x + 0.02 * s, y - 0.1 * s);
  ctx.closePath(); ctx.fill();
}

function drawHUD() {
  const g = ctx.createLinearGradient(0, 0, 0, 40);
  g.addColorStop(0, '#1c2440'); g.addColorStop(0.5, '#121831'); g.addColorStop(1, '#0a0e20');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 40);
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(0, 0, W, 1);
  // 가운데 점수 패널 (각진 홈)
  ctx.fillStyle = '#080b18';
  ctx.beginPath(); ctx.moveTo(W / 2 - 110, 0); ctx.lineTo(W / 2 + 110, 0); ctx.lineTo(W / 2 + 96, 38); ctx.lineTo(W / 2 - 96, 38); ctx.fill();
  ctx.strokeStyle = 'rgba(127,233,255,0.35)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(W / 2 - 110, 0); ctx.lineTo(W / 2 - 96, 38); ctx.lineTo(W / 2 + 96, 38); ctx.lineTo(W / 2 + 110, 0); ctx.stroke();

  // 블록 진행도 바
  const total = game.blocks.length || 1;
  const left = game.blocks.filter((b) => b.alive).length;
  const prog = 1 - left / total;
  ctx.fillStyle = '#05070f';
  ctx.fillRect(0, 40, W, 3);
  const pg = ctx.createLinearGradient(0, 0, W, 0);
  pg.addColorStop(0, '#3fd8ff'); pg.addColorStop(0.6, '#a35cff'); pg.addColorStop(1, '#ff4f9a');
  ctx.fillStyle = pg;
  ctx.fillRect(0, 40, W * prog, 3);

  ctx.textBaseline = 'alphabetic';

  // 왼쪽: 섹터
  ctx.textAlign = 'left';
  ctx.font = `600 9px ${FONT_D}`;
  ctx.fillStyle = 'rgba(143,233,255,0.6)';
  ctx.fillText('SECTOR', 16, 15);
  ctx.font = `800 18px ${FONT_D}`;
  ctx.fillStyle = '#8fe9ff';
  ctx.fillText(String(game.stage).padStart(2, '0'), 16, 34);
  if (game.cheated) {
    ctx.font = `700 9px ${FONT_D}`;
    ctx.fillStyle = '#ff7a9a';
    ctx.fillText('ADMIN', 56, 33);
  }

  // 가운데: 점수
  ctx.textAlign = 'center';
  ctx.font = `600 9px ${FONT_D}`;
  ctx.fillStyle = 'rgba(230,236,255,0.5)';
  ctx.fillText('SCORE', W / 2, 15);
  ctx.font = `800 19px ${FONT_D}`;
  ctx.fillStyle = '#f2f5ff';
  const sc = game.score.toLocaleString();
  ctx.fillText(sc, W / 2, 34);
  if (game.mult > 1) {
    const sw = ctx.measureText(sc).width;
    ctx.font = `700 11px ${FONT_D}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ff9ab0';
    ctx.fillText(`x${game.mult.toFixed(2)}`, W / 2 + sw / 2 + 8, 33);
  }

  // 오른쪽: 에너지 + 목숨 (맨 오른쪽 80px은 버튼 자리)
  const rx = W - 96;
  for (let i = 0; i < game.lives; i++) {
    const lx = rx - i * 24;
    ctx.fillStyle = '#5bb8ff';
    roundRect(lx - 9, 21, 18, 7, 3.5); ctx.fill();
    ctx.fillStyle = '#ff78f0';
    ctx.fillRect(lx - 2.5, 23, 5, 2.5);
  }
  const ex = rx - game.lives * 24 - 22;
  ctx.textAlign = 'right';
  ctx.font = `800 16px ${FONT_D}`;
  ctx.fillStyle = '#ffe066';
  ctx.fillText(String(game.energy), ex, 31);
  const ew = ctx.measureText(String(game.energy)).width;
  drawBolt(ex - ew - 9, 25, 14, '#ffe066');
}

function drawMessages() {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if ((game.mode === 'serve' || game.mode === 'play') && game.bannerT > 0) {
    const a = clamp(game.bannerT, 0, 1);
    ctx.globalAlpha = a;
    ctx.font = `600 13px ${FONT_D}`;
    ctx.fillStyle = 'rgba(200,212,255,0.8)';
    ctx.fillText('ENTERING', W / 2, H * 0.55 - 34);
    ctx.font = `900 46px ${FONT_D}`;
    ctx.fillStyle = '#8fe9ff';
    ctx.shadowColor = '#3cc8ff'; ctx.shadowBlur = 20;
    ctx.fillText(`SECTOR ${game.stage}`, W / 2, H * 0.55 + 4);
    ctx.shadowBlur = 0;
    if (game.mapName) {
      ctx.font = `500 15px ${FONT_K}`;
      ctx.fillStyle = 'rgba(220,228,255,0.85)';
      ctx.fillText(game.mapName, W / 2, H * 0.55 + 42);
    }
    ctx.globalAlpha = 1;
  }
  if (game.mode === 'serve') {
    ctx.font = `500 15px ${FONT_K}`;
    ctx.fillStyle = `rgba(230,236,255,${0.55 + 0.45 * Math.sin(game.t * 4)})`;
    ctx.fillText('클릭 또는 SPACE로 발사', W / 2, H - 92);
  }
  if (game.mode === 'clear') {
    ctx.font = `900 44px ${FONT_D}`;
    ctx.fillStyle = '#ffe066';
    ctx.shadowColor = '#ffb300'; ctx.shadowBlur = 24;
    ctx.fillText('SECTOR CLEAR', W / 2, H * 0.5);
    ctx.shadowBlur = 0;
    ctx.font = `700 19px ${FONT_K}`;
    const txt = `에너지 +${CFG.energyPerClear}`;
    const tw = ctx.measureText(txt).width;
    ctx.fillText(txt, W / 2 + 10, H * 0.5 + 46);
    drawBolt(W / 2 - tw / 2 - 6, H * 0.5 + 46, 18, '#ffe066');
  }
}

/* ---------- 오버레이 ---------- */
const overlays = ['title', 'lab', 'pause', 'over'];
function showOverlay(id) {
  overlays.forEach((o) => document.getElementById(o).classList.toggle('show', o === id));
}
function hideOverlays() { showOverlay(null); }

/* ---------- 연구실 ---------- */
let labHistory = [];

function canBuy(id) {
  const u = game.up;
  const next = game.stage + 1;
  const test = (mod) => ({ ...u, ...mod });
  switch (id) {
    case 'paddleUp':
      if (u.paddle >= CFG.paddleLvMax) return [false, '최대 단계'];
      if (calcPaddleW(next, test({ paddle: u.paddle + 1 })) <= calcPaddleW(next, u)) return [false, '길이 한계 도달'];
      return [true, ''];
    case 'paddleDown':
      if (u.paddle <= CFG.paddleLvMin) return [false, '최소 단계'];
      if (calcPaddleW(next, test({ paddle: u.paddle - 1 })) >= calcPaddleW(next, u)) return [false, '길이 한계 도달'];
      return [true, ''];
    case 'speedDown':
      if (u.speed <= CFG.speedLvMin) return [false, '최소 단계'];
      if (calcSpeed(next, test({ speed: u.speed - 1 })) >= calcSpeed(next, u)) return [false, '속도 한계 도달'];
      return [true, ''];
    case 'speedUp':
      if (u.speed >= CFG.speedLvMax) return [false, '최대 단계'];
      if (calcSpeed(next, test({ speed: u.speed + 1 })) <= calcSpeed(next, u)) return [false, '속도 한계 도달'];
      return [true, ''];
    case 'ballUp':
      if (u.balls >= CFG.maxBalls) return [false, '최대 개수'];
      return [true, ''];
    case 'powerUp':
      if (u.power >= CFG.maxPower) return [false, '최대 파워'];
      return [true, ''];
  }
  return [false, ''];
}

function applyUpgrade(id) {
  const u = game.up;
  if (id === 'paddleUp') u.paddle++;
  if (id === 'paddleDown') u.paddle--;
  if (id === 'speedDown') u.speed--;
  if (id === 'speedUp') u.speed++;
  if (id === 'ballUp') u.balls++;
  if (id === 'powerUp') u.power++;
}

// 업그레이드 아이콘 (SVG)
const ICONS = {
  grow:   '<path d="M3 12h18M3 12l4-4M3 12l4 4M21 12l-4-4M21 12l-4 4"/>',
  shrink: '<path d="M2 12h7M22 12h-7M9 12l-3-3M9 12l-3 3M15 12l3-3M15 12l3 3"/>',
  slow:   '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  fast:   '<path d="M4 6l7 6-7 6M13 6l7 6-7 6"/>',
  multi:  '<circle cx="6" cy="15" r="3"/><circle cx="18" cy="15" r="3"/><circle cx="12" cy="7" r="3"/>',
  power:  '<path d="M12 2l2.5 6.5L21 9l-5 4.5L17.5 21 12 17l-5.5 4L8 13.5 3 9l6.5-.5z"/>',
  bolt:   '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
};
const svg = (name, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

// 단계 트랙: min~max 칸, 0 기준으로 현재 단계까지 칠함
function levelTrack(lv, min, max, goodDir) {
  let cells = '';
  for (let i = min; i <= max; i++) {
    if (i === 0) { cells += '<i class="zero"></i>'; continue; }
    const on = (lv > 0 && i > 0 && i <= lv) || (lv < 0 && i < 0 && i >= lv);
    const good = Math.sign(i) === goodDir;
    cells += `<i class="${on ? (good ? 'on good' : 'on risk') : ''}"></i>`;
  }
  return `<div class="track">${cells}</div>`;
}
function pips(n, max) {
  let out = '';
  for (let i = 1; i <= max; i++) out += `<i class="${i <= n ? 'on core' : ''}"></i>`;
  return `<div class="track pips">${out}</div>`;
}
function powerNote() {
  const p = game.up.power;
  if (p >= CFG.maxPower) return `<div class="perk">현재 <b>${powerPerks(p)}</b></div>`;
  return `<div class="perk">현재 <b>${powerPerks(p)}</b><br>다음 <b class="next">${powerPerks(p + 1)}</b></div>`;
}

function levelInfo(id) {
  const u = game.up;
  const sgn = (v) => (v > 0 ? `+${v}` : `${v}`);
  if (id === 'paddleUp' || id === 'paddleDown')
    return [`단계 ${sgn(u.paddle)}`, levelTrack(u.paddle, CFG.paddleLvMin, CFG.paddleLvMax, 1)];
  if (id === 'speedUp' || id === 'speedDown')
    return [`단계 ${sgn(u.speed)}`, levelTrack(u.speed, CFG.speedLvMin, CFG.speedLvMax, -1)];
  if (id === 'ballUp') return [`${u.balls} / ${CFG.maxBalls}`, pips(u.balls, CFG.maxBalls)];
  if (id === 'powerUp') return [`${u.power} / ${CFG.maxPower}`, pips(u.power, CFG.maxPower)];
  return ['', ''];
}

function buy(id) {
  const up = UPGRADES.find((x) => x.id === id);
  const [ok] = canBuy(id);
  if (!ok) { Sfx.play('deny'); return; }
  if (game.energy < up.cost) {
    const el = document.querySelector('.energy');
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    Sfx.play('deny');
    return;
  }
  labHistory.push({ up: { ...game.up }, energy: game.energy });
  game.energy -= up.cost;
  applyUpgrade(id);
  Sfx.play(up.cost >= 5 ? 'buyBig' : 'buy');
  renderLab();
}

function undo() {
  const h = labHistory.pop();
  if (!h) return;
  game.up = h.up;
  game.energy = h.energy;
  Sfx.play('undo');
  renderLab();
}

function openLab() {
  game.mode = 'lab';
  labHistory = [];
  renderLab();
  showOverlay('lab');
}

function renderLab() {
  const next = game.stage + 1;
  const u = game.up;
  const base = { paddle: 0, speed: 0 };
  document.getElementById('labSub').textContent = `섹터 ${game.stage} 클리어 · 다음 목적지 섹터 ${next}`;
  document.getElementById('labEnergy').textContent = game.energy;

  const pw = calcPaddleW(next, u), pwBase = calcPaddleW(next, { ...u, ...base });
  const sp = calcSpeed(next, u), spBase = calcSpeed(next, { ...u, ...base });
  const mult = calcMult(u);
  const diff = (v, b, invert) => {
    const d = Math.round(v - b);
    if (d === 0) return ['기본값', ''];
    const good = invert ? d < 0 : d > 0;
    return [`기본 ${Math.round(b)} ${d > 0 ? '+' : ''}${d}`, good ? 'good' : 'bad'];
  };
  const [pwTxt, pwCls] = diff(pw, pwBase, false);
  const [spTxt, spCls] = diff(sp, spBase, true);
  const gauge = (v, a, b) => `<div class="gauge"><span style="width:${clamp(((v - a) / (b - a)) * 100, 3, 100)}%"></span></div>`;

  document.getElementById('labStats').innerHTML = `
    <div class="stat"><div class="k">바 길이</div><div class="v">${Math.round(pw)}</div>${gauge(pw, CFG.absPaddleMin, CFG.absPaddleMax)}<div class="d ${pwCls}">${pwTxt}</div></div>
    <div class="stat"><div class="k">공 속도</div><div class="v">${Math.round(sp)}</div>${gauge(sp, CFG.absSpeedMin, CFG.absSpeedMax)}<div class="d ${spCls}">${spTxt}</div></div>
    <div class="stat"><div class="k">공 개수</div><div class="v">${u.balls}</div>${pips(u.balls, CFG.maxBalls)}<div class="d"></div></div>
    <div class="stat"><div class="k">공 파워</div><div class="v">${u.power}</div>${pips(u.power, CFG.maxPower)}<div class="d"></div></div>
    <div class="stat"><div class="k">점수 배율</div><div class="v ${mult > 1 ? 'gold' : ''}">x${mult.toFixed(2)}</div><div class="d ${mult > 1 ? 'gold' : ''}">${mult > 1 ? '위험 보너스 적용 중' : '위험 업그레이드 시 상승'}</div></div>
  `;
  document.getElementById('labForecast').innerHTML =
    `<span>섹터 ${next} 예보</span> 기본 바 길이 ${Math.round(stageBasePaddle(next))} · 기본 공 속도 ${Math.round(stageBaseSpeed(next))} · 최대 장갑 등급 <b>${stageMaxHp(next)}</b>`;

  const cards = document.getElementById('labCards');
  cards.innerHTML = UPGRADES.map((up) => {
    const [ok, why] = canBuy(up.id);
    const afford = game.energy >= up.cost;
    const [lvTxt, track] = levelInfo(up.id);
    const tag = up.type === 'risk' ? '<span class="tag">RISK</span>' : up.type === 'major' ? '<span class="tag">CORE</span>' : '';
    return `
      <div class="card ${up.type}">
        <div class="top"><span class="badge">${svg(up.icon)}</span><div><div class="name">${up.name}${tag}</div><div class="desc">${up.desc}</div>${up.id === 'powerUp' && CFG.powerEffects ? powerNote() : ''}</div></div>
        <div class="lvrow">${track}<span class="lv">${lvTxt}</span></div>
        <button class="btn buy" data-id="${up.id}" ${ok && afford ? '' : 'disabled'}>${svg('bolt', 'b')} ${up.cost}</button>
        <div class="why">${!ok ? why : !afford ? '에너지 부족' : ''}</div>
      </div>`;
  }).join('');
  document.getElementById('btnUndo').disabled = labHistory.length === 0;
}
document.getElementById('labCards').addEventListener('click', (e) => {
  const b = e.target.closest('.buy');
  if (b) buy(b.dataset.id);
});

/* ---------- 버튼 ---------- */
function newGame() {
  game.stage = 1;
  game.score = 0;
  game.lives = CFG.startLives;
  game.energy = 0;
  game.up = { paddle: 0, speed: 0, balls: 1, power: 1 };
  game.cheated = false;
  game.god = false;
  game.paddle.x = W / 2; game.paddle.targetX = W / 2;
  hideOverlays();
  startStage();
}

document.getElementById('btnStart').addEventListener('click', () => { Sfx.unlock(); Sfx.play('launch'); newGame(); });
document.getElementById('btnRetry').addEventListener('click', newGame);
document.getElementById('btnResume').addEventListener('click', togglePause);
document.getElementById('btnUndo').addEventListener('click', undo);
document.getElementById('btnNext').addEventListener('click', () => {
  game.stage += 1;
  hideOverlays();
  startStage();
});
function updateMuteBtn() {
  const b = document.getElementById('btnMute');
  b.innerHTML = Sfx.isMuted()
    ? '<svg class="ico" viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6"/></svg>'
    : '<svg class="ico" viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM17 8a5 5 0 0 1 0 8M19.5 5.5a8.5 8.5 0 0 1 0 13"/></svg>';
  b.title = Sfx.isMuted() ? '소리 켜기 (M)' : '소리 끄기 (M)';
}
document.getElementById('btnMute').addEventListener('click', (e) => {
  Sfx.unlock(); Sfx.toggleMute(); updateMuteBtn(); Sfx.play('click');
  e.currentTarget.blur();
});
// 모든 버튼 클릭 시 오디오 활성화
document.addEventListener('pointerdown', () => Sfx.unlock(), true);
updateMuteBtn();

document.getElementById('bestScore').textContent = game.best.toLocaleString();

/* ---------- 관리자 모드 ( ` 키 또는 오른쪽 위 렌치 버튼) ---------- */
const Admin = (() => {
  const el = document.getElementById('admin');
  const UP_ROWS = [
    ['paddle', '바 길이 단계', CFG.paddleLvMin, CFG.paddleLvMax],
    ['speed', '공 속도 단계', CFG.speedLvMin, CFG.speedLvMax],
    ['balls', '공 개수', 1, CFG.maxBalls],
    ['power', '공 파워', 1, CFG.maxPower],
  ];

  function mark() { game.cheated = true; }

  // 업그레이드 변경을 진행 중인 스테이지에 바로 반영
  function applyLive() {
    game.speed = calcSpeed(game.stage, game.up);
    game.paddle.w = calcPaddleW(game.stage, game.up);
    game.mult = calcMult(game.up);
    for (const b of game.balls) if (b.vx || b.vy) normalizeVelocity(b);
    if (game.mode === 'serve') serve();
    if (game.mode === 'lab') renderLab();
  }

  function goStage(n) {
    mark();
    game.stage = clamp(Math.round(n) || 1, 1, 99);
    if (game.mode === 'title' || game.mode === 'over') {
      game.score = 0;
      game.lives = CFG.startLives;
    }
    game.paddle.x = W / 2;
    hideOverlays();
    startStage();
  }

  function render() {
    const st = game.stage;
    const u = game.up;
    const sgn = (v) => (v > 0 ? `+${v}` : `${v}`);
    const rows = [];
    for (let i = 1; i <= 20; i++) {
      rows.push(`<tr class="${i === st ? 'cur' : ''}" data-stage="${i}">
        <td>${i}</td><td>${Math.round(stageBaseSpeed(i))}</td><td>${Math.round(stageBasePaddle(i))}</td>
        <td>${stageMaxHp(i)}</td><td>${stageRows(i)}</td><td>${Math.round(stageToughChance(i) * 100)}%</td></tr>`);
    }
    el.innerHTML = `
      <header><b>관리자 모드</b><span class="hint">열려 있는 동안 게임 정지</span><button class="x" data-a="close" aria-label="닫기">×</button></header>

      <section>
        <h4>섹터 이동</h4>
        <div class="row">
          <button data-a="stage-" aria-label="이전 섹터">−</button>
          <input id="adStage" type="number" min="1" max="99" value="${st}" />
          <button data-a="stage+" aria-label="다음 섹터">+</button>
          <button class="go" data-a="go">이 섹터 시작</button>
        </div>
      </section>

      <section>
        <h4>빠른 조작</h4>
        <div class="grid">
          <button data-a="clear">즉시 클리어</button>
          <button data-a="lab">연구실 열기</button>
          <button data-a="e5">에너지 +5</button>
          <button data-a="e50">에너지 +50</button>
          <button data-a="life">목숨 +1</button>
          <button data-a="god" class="${game.god ? 'on' : ''}">무적 ${game.god ? 'ON' : 'OFF'}</button>
        </div>
      </section>

      <section>
        <h4>업그레이드 (비용 없이 즉시 적용)</h4>
        ${UP_ROWS.map(([k, label, mn, mx]) => `
          <div class="row up">
            <span class="lbl">${label}</span>
            <button data-a="dec" data-k="${k}" ${u[k] <= mn ? 'disabled' : ''}>−</button>
            <span class="val">${k === 'paddle' || k === 'speed' ? sgn(u[k]) : u[k]}</span>
            <button data-a="inc" data-k="${k}" ${u[k] >= mx ? 'disabled' : ''}>+</button>
          </div>`).join('')}
        <button class="wide" data-a="reset">업그레이드 초기화</button>
      </section>

      <section>
        <h4>현재 적용값 · 섹터 ${st}</h4>
        <div class="kv">
          <span>바 길이</span><b>${Math.round(calcPaddleW(st, u))}</b>
          <span>공 속도</span><b>${Math.round(calcSpeed(st, u))}</b>
          <span>점수 배율</span><b>x${calcMult(u).toFixed(2)}</b>
          <span>에너지</span><b>${game.energy}</b>
          <span>목숨</span><b>${game.lives}</b>
          <span>남은 블록</span><b>${game.blocks.filter((b) => b.alive).length}</b>
        </div>
      </section>

      <section>
        <h4>섹터별 기본값 (행을 누르면 이동)</h4>
        <div class="scroll">
          <table>
            <thead><tr><th>섹터</th><th>공 속도</th><th>바 길이</th><th>최대 체력</th><th>최대 줄</th><th>장갑 확률</th></tr></thead>
            <tbody>${rows.join('')}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  function act(a, k) {
    const inp = document.getElementById('adStage');
    switch (a) {
      case 'close': close(); return;
      case 'stage-': inp.value = Math.max(1, (+inp.value || 1) - 1); return;
      case 'stage+': inp.value = Math.min(99, (+inp.value || 1) + 1); return;
      case 'go': goStage(+inp.value); break;
      case 'clear':
        if (game.mode === 'serve' || game.mode === 'play') {
          mark();
          game.blocks.forEach((b) => (b.alive = false));
          stageClear();
          close();
          return;
        }
        break;
      case 'lab':
        mark();
        if (game.mode === 'title' || game.mode === 'over') { game.lives = CFG.startLives; game.blocks = []; }
        openLab();
        break;
      case 'e5': mark(); game.energy += 5; if (game.mode === 'lab') renderLab(); break;
      case 'e50': mark(); game.energy += 50; if (game.mode === 'lab') renderLab(); break;
      case 'life': mark(); game.lives += 1; break;
      case 'god': mark(); game.god = !game.god; break;
      case 'inc': case 'dec': {
        const row = UP_ROWS.find((r) => r[0] === k);
        mark();
        game.up[k] = clamp(game.up[k] + (a === 'inc' ? 1 : -1), row[2], row[3]);
        applyLive();
        break;
      }
      case 'reset':
        mark();
        game.up = { paddle: 0, speed: 0, balls: 1, power: 1 };
        applyLive();
        break;
    }
    Sfx.play('click');
    render();
  }

  el.addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-stage]');
    if (tr) { goStage(+tr.dataset.stage); Sfx.play('click'); render(); return; }
    const b = e.target.closest('button[data-a]');
    if (b) act(b.dataset.a, b.dataset.k);
  });
  el.addEventListener('keydown', (e) => {
    if (e.target.id === 'adStage' && e.key === 'Enter') { goStage(+e.target.value); render(); }
    if (e.key === 'Escape' || e.code === 'Backquote') { e.preventDefault(); close(); }
  });

  function open() { game.adminOpen = true; render(); el.classList.add('show'); }
  function close() {
    game.adminOpen = false;
    el.classList.remove('show');
    last = performance.now();
    for (const k in keys) keys[k] = false;
  }
  function toggle() { if (!allowed) return; game.adminOpen ? close() : open(); }

  // 호스트만 사용 가능:
  //  - claude.ai 아티팩트로 열면 아티팩트 소유자일 때만
  //  - 로컬 파일 / localhost 로 열면 (개발 중) 항상 허용
  let allowed = false;
  function setAllowed(v) {
    allowed = v;
    document.getElementById('btnAdmin').hidden = !v;
    document.getElementById('keyAdmin').hidden = !v;
    if (!v && game.adminOpen) close();
  }
  setAllowed(false);
  const local = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (local) {
    setAllowed(true);
  } else {
    // claude.ai 연결은 페이지 스크립트보다 늦게 붙을 수 있어서, 붙을 때까지 잠시 기다렸다가 소유자인지 확인
    let tries = 0;
    const check = () => {
      if (window.claude && typeof window.claude.use === 'function') {
        window.claude.use('user')
          .then((u) => (u ? u.isOwner() : false))
          .then((own) => setAllowed(!!own))
          .catch(() => setAllowed(false));
      } else if (tries++ < 40) {
        setTimeout(check, 250);
      }
    };
    check();
  }
  return { toggle, open, close };
})();
document.getElementById('btnAdmin').addEventListener('click', (e) => { Admin.toggle(); e.currentTarget.blur(); });

/* ---------- 루프 ---------- */
var last = performance.now();
function loop(now) {
  const dt = Math.min(1 / 30, (now - last) / 1000);
  last = now;
  if (game.mode !== 'paused' && !game.adminOpen) update(dt);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// 디버그용 (콘솔에서 game 확인 가능)
window.__game = game;
