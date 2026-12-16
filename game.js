'use strict';

/* =========================================================
 *  COSMIC BREAKER — 초안
 *  흐름: 스테이지(섹터) → 연구실 → 스테이지 → 연구실 ...
 * ========================================================= */

const W = 800;
const H = 600;

/* ---------- 밸런스 설정 (여기 숫자만 바꿔서 튜닝) ---------- */
const CFG = {
  startLives: 3,
  energyPerClear: 2,

  // 스테이지 진행에 따른 기본값 변화 (한계값 포함)
  baseSpeed: 420,        // 1스테이지 공 속도 (px/s)
  speedPerStage: 20,     // 스테이지당 증가량
  maxStageSpeed: 700,    // 스테이지 진행으로 도달하는 최대 속도
  basePaddle: 150,       // 1스테이지 바 길이 (px)
  paddlePerStage: 6,     // 스테이지당 감소량
  minStagePaddle: 72,    // 스테이지 진행으로 도달하는 최소 길이

  // 업그레이드 1회당 효과
  paddleStep: 12,        // 바 길이 ±12px
  speedStepPct: 0.06,    // 공 속도 ±6%
  riskBonus: 0.03,       // 위험 업그레이드 1단계당 점수 +3%

  // 업그레이드 단계 한계
  paddleLvMin: -4, paddleLvMax: 6,
  speedLvMin: -5,  speedLvMax: 5,
  maxBalls: 5,
  maxPower: 8,

  // 최종 적용값의 절대 한계
  absPaddleMin: 40, absPaddleMax: 240,
  absSpeedMin: 260, absSpeedMax: 900,

  // 블록
  cols: 10,
  blockH: 22,
  blockGap: 5,
  blockTop: 70,
  sideMargin: 26,
  maxBlockHp: 7,
};

/* ---------- 업그레이드 정의 ---------- */
const UPGRADES = [
  { id: 'paddleUp',   icon: '⟷', name: '함선 확장',       cost: 1, type: 'normal',
    desc: `바 길이 +${CFG.paddleStep}` },
  { id: 'speedDown',  icon: '🧲', name: '중력 감쇠장',     cost: 1, type: 'normal',
    desc: `공 속도 -${Math.round(CFG.speedStepPct * 100)}%` },
  { id: 'paddleDown', icon: '✂', name: '경량화 설계',      cost: 1, type: 'risk',
    desc: `바 길이 -${CFG.paddleStep}, 획득 점수 +${Math.round(CFG.riskBonus * 100)}%` },
  { id: 'speedUp',    icon: '🔥', name: '오버드라이브',     cost: 1, type: 'risk',
    desc: `공 속도 +${Math.round(CFG.speedStepPct * 100)}%, 획득 점수 +${Math.round(CFG.riskBonus * 100)}%` },
  { id: 'ballUp',     icon: '✦', name: '플라즈마 분열',    cost: 5, type: 'major',
    desc: '발사하는 공의 개수 +1' },
  { id: 'powerUp',    icon: '💥', name: '코어 증폭',        cost: 5, type: 'major',
    desc: '공 파워 +1 (블록에 주는 피해 증가)' },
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
    hit:     () => { tone('square', 900, 700, 0.05, 0.18); noise(0.04, 0.15, 3000); },
    break:   (hp = 1) => {
      const base = 520 + Math.min(hp, 7) * 70;
      tone('triangle', base, base * 2, 0.09, 0.3);
      noise(0.12, 0.25, 1800);
    },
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
function stageMaxHp(stage) {
  return Math.min(CFG.maxBlockHp, 1 + Math.floor(stage / 2));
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
  paddle: { x: W / 2, y: H - 42, w: 150, h: 14, targetX: W / 2 },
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
  const count = [90, 50, 22][layer];
  for (let i = 0; i < count; i++) {
    stars.push({
      x: Math.random() * W, y: Math.random() * H,
      layer, s: [0.7, 1.2, 1.9][layer], v: [6, 14, 30][layer],
      tw: Math.random() * Math.PI * 2,
    });
  }
}

const nebula = document.createElement('canvas');
nebula.width = W; nebula.height = H;
(function paintNebula() {
  const n = nebula.getContext('2d');
  const g0 = n.createLinearGradient(0, 0, 0, H);
  g0.addColorStop(0, '#05051a');
  g0.addColorStop(1, '#0a0418');
  n.fillStyle = g0; n.fillRect(0, 0, W, H);
  const blobs = [
    [180, 160, 260, 'rgba(120,40,200,0.20)'],
    [620, 260, 300, 'rgba(30,90,220,0.18)'],
    [400, 520, 280, 'rgba(200,40,140,0.12)'],
    [680, 80, 160, 'rgba(40,200,220,0.10)'],
  ];
  for (const [x, y, r, c] of blobs) {
    const g = n.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)');
    n.fillStyle = g; n.fillRect(0, 0, W, H);
  }
  // 행성
  const px = 690, py = 470, pr = 70;
  const pg = n.createRadialGradient(px - 25, py - 25, 10, px, py, pr);
  pg.addColorStop(0, 'rgba(120,150,255,0.55)');
  pg.addColorStop(0.7, 'rgba(50,50,140,0.45)');
  pg.addColorStop(1, 'rgba(20,10,60,0.35)');
  n.fillStyle = pg; n.beginPath(); n.arc(px, py, pr, 0, Math.PI * 2); n.fill();
  n.strokeStyle = 'rgba(170,190,255,0.25)'; n.lineWidth = 3;
  n.beginPath(); n.ellipse(px, py, pr * 1.7, pr * 0.35, -0.35, 0, Math.PI * 2); n.stroke();
})();

function updateStars(dt) {
  for (const s of stars) {
    s.y += s.v * dt;
    s.tw += dt * 2;
    if (s.y > H) { s.y = 0; s.x = Math.random() * W; }
  }
}
function drawBackground() {
  ctx.drawImage(nebula, 0, 0);
  for (const s of stars) {
    const a = 0.45 + 0.35 * Math.sin(s.tw) + s.layer * 0.1;
    ctx.fillStyle = `rgba(220,230,255,${clamp(a, 0.1, 1)})`;
    ctx.fillRect(s.x, s.y, s.s, s.s);
  }
}

/* ---------- 블록 생성 ---------- */
const HP_COLORS = [
  null,
  ['#41e0ff', '#1677c9'], // 1
  ['#5dff9e', '#159e5a'], // 2
  ['#ffe45c', '#c4931a'], // 3
  ['#ff9f43', '#c4541a'], // 4
  ['#ff5fd2', '#a0218a'], // 5
  ['#ff4f6d', '#a41a35'], // 6
  ['#e3d4ff', '#7a5cff'], // 7
];

const PATTERNS = [
  (r, c, rows) => true,                                                       // 전체
  (r, c, rows) => Math.abs(c - 4.5) <= r + 0.6,                               // 피라미드
  (r, c, rows) => (r + c) % 2 === 0 || r === 0,                               // 체커
  (r, c, rows) => Math.abs(c - 4.5) + Math.abs(r - (rows - 1) / 2) * 1.4 <= 5.2, // 다이아몬드
  (r, c, rows) => c % 3 !== 2,                                                // 기둥
  (r, c, rows) => r === 0 || r === rows - 1 || c === 0 || c === 9 || (r % 2 === 0 && c % 2 === 1), // 요새
  (r, c, rows) => Math.abs(c - 4.5) >= r * 0.8 - 0.5,                         // V자
];

function buildStage(stage) {
  // 1스테이지는 3줄(30개)로 가볍게 시작, 이후 2스테이지마다 한 줄씩 증가
  const rows = stage === 1 ? 3 : Math.min(4 + Math.floor((stage - 1) / 2), 9);
  const pattern = stage === 1 ? PATTERNS[0] : PATTERNS[(stage - 1) % PATTERNS.length];
  const maxHp = stageMaxHp(stage);
  const toughChance = stage === 1 ? 0 : Math.min(0.65, 0.18 + stage * 0.04);
  const bw = (W - CFG.sideMargin * 2 - CFG.blockGap * (CFG.cols - 1)) / CFG.cols;

  const blocks = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < CFG.cols; c++) {
      if (!pattern(r, c, rows)) continue;
      let hp = 1;
      if (Math.random() < toughChance) {
        // 위쪽 줄일수록 단단한 블록이 나오기 쉽게
        const topBias = 1 - r / rows;
        hp = clamp(Math.round(rand(2, maxHp) * (0.6 + 0.4 * topBias) + 0.4), 2, maxHp);
      }
      blocks.push({
        x: CFG.sideMargin + c * (bw + CFG.blockGap),
        y: CFG.blockTop + r * (CFG.blockH + CFG.blockGap),
        w: bw, h: CFG.blockH,
        hp, maxHp: hp, alive: true, hitT: 0,
      });
    }
  }
  if (blocks.length < 8) return buildStageFallback(stage);
  return blocks;
}
function buildStageFallback(stage) {
  // 패턴이 너무 빈약할 때 대비
  const saved = PATTERNS[0];
  const bw = (W - CFG.sideMargin * 2 - CFG.blockGap * (CFG.cols - 1)) / CFG.cols;
  const out = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < CFG.cols; c++) {
    if (!saved(r, c, 4)) continue;
    out.push({ x: CFG.sideMargin + c * (bw + CFG.blockGap), y: CFG.blockTop + r * (CFG.blockH + CFG.blockGap),
      w: bw, h: CFG.blockH, hp: 1, maxHp: 1, alive: true, hitT: 0 });
  }
  return out;
}

/* ---------- 스테이지 / 서브 ---------- */
function startStage() {
  game.blocks = buildStage(game.stage);
  game.speed = calcSpeed(game.stage, game.up);
  game.paddle.w = calcPaddleW(game.stage, game.up);
  game.mult = calcMult(game.up);
  game.particles = [];
  game.floaters = [];
  game.bannerT = 2.2;
  serve();
}

function serve() {
  game.mode = 'serve';
  game.balls = [];
  const n = game.up.balls;
  for (let i = 0; i < n; i++) {
    game.balls.push({ x: 0, y: 0, vx: 0, vy: 0, r: 7, trail: [], offset: (i - (n - 1) / 2) * 16 });
  }
  stickBalls();
}

function stickBalls() {
  const p = game.paddle;
  for (const b of game.balls) {
    b.x = clamp(p.x + b.offset, p.x - p.w / 2 + b.r, p.x + p.w / 2 - b.r);
    b.y = p.y - b.r - 1;
  }
}

function launch() {
  if (game.mode !== 'serve') return;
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
  p.x = clamp(p.x, p.w / 2, W - p.w / 2);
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
    if (b.trail.length > 10) b.trail.shift();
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
  if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); Sfx.play('wall'); }
  if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx); Sfx.play('wall'); }
  if (b.y < b.r + 40) { b.y = b.r + 40; b.vy = Math.abs(b.vy); Sfx.play('wall'); }

  // 바닥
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
    Sfx.play('paddle');
  }

  // 블록
  for (const bl of game.blocks) {
    if (!bl.alive) continue;
    const nx = clamp(b.x, bl.x, bl.x + bl.w);
    const ny = clamp(b.y, bl.y, bl.y + bl.h);
    const dx = b.x - nx, dy = b.y - ny;
    if (dx * dx + dy * dy > b.r * b.r) continue;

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

function hitBlock(bl) {
  bl.hp -= game.up.power;
  bl.hitT = 0.15;
  const col = HP_COLORS[Math.min(bl.maxHp, 7)][0];
  if (bl.hp <= 0) {
    bl.alive = false;
    const pts = Math.round(10 * bl.maxHp * game.mult);
    game.score += pts;
    spawnSparks(bl.x + bl.w / 2, bl.y + bl.h / 2, col, 16, 220);
    game.floaters.push({ x: bl.x + bl.w / 2, y: bl.y, text: `+${pts}`, t: 0.8, color: col });
    game.shake = Math.min(6, game.shake + 1.5);
    Sfx.play('break', bl.maxHp);
  } else {
    spawnSparks(bl.x + bl.w / 2, bl.y + bl.h / 2, col, 5, 120);
    Sfx.play('hit');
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
  if (game.score > game.best) {
    game.best = game.score;
    try { localStorage.setItem('cosmicBest', String(game.best)); } catch {}
  }
  document.getElementById('overResult').innerHTML =
    `도달 섹터 <b>${game.stage}</b><br>점수 <b>${game.score.toLocaleString()}</b><br>최고 점수 ${game.best.toLocaleString()}`;
  showOverlay('over');
}

/* ---------- 파티클 ---------- */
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
    p.t -= dt;
  }
  game.particles = game.particles.filter((p) => p.t > 0);
  for (const f of game.floaters) { f.y -= 30 * dt; f.t -= dt; }
  game.floaters = game.floaters.filter((f) => f.t > 0);
  for (const bl of game.blocks) if (bl.hitT > 0) bl.hitT -= dt;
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

  if (game.mode !== 'title') {
    drawBlocks();
    drawPaddle();
    drawBalls();
    drawParticles();
  }
  ctx.restore();

  if (game.mode !== 'title') drawHUD();
  drawMessages();
}

function drawBlocks() {
  for (const bl of game.blocks) {
    if (!bl.alive) continue;
    const [c1, c2] = HP_COLORS[Math.min(bl.maxHp, 7)];
    const ratio = bl.hp / bl.maxHp;
    const g = ctx.createLinearGradient(0, bl.y, 0, bl.y + bl.h);
    g.addColorStop(0, c1); g.addColorStop(1, c2);
    ctx.globalAlpha = 0.45 + 0.55 * ratio;
    ctx.fillStyle = g;
    roundRect(bl.x, bl.y, bl.w, bl.h, 5);
    ctx.fill();
    // 하이라이트
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#fff';
    roundRect(bl.x + 3, bl.y + 2, bl.w - 6, 4, 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    // 피격 플래시
    if (bl.hitT > 0) {
      ctx.fillStyle = `rgba(255,255,255,${bl.hitT * 4})`;
      roundRect(bl.x, bl.y, bl.w, bl.h, 5); ctx.fill();
    }
    // 금 (손상 표현)
    if (ratio < 1) {
      ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.3;
      ctx.beginPath();
      const cx = bl.x + bl.w * 0.35, cy = bl.y + bl.h * 0.5;
      ctx.moveTo(cx - 8, cy - 6); ctx.lineTo(cx, cy); ctx.lineTo(cx + 10, cy - 3);
      if (ratio < 0.5) { ctx.moveTo(cx, cy); ctx.lineTo(cx + 4, cy + 8); ctx.lineTo(cx + 18, cy + 5); }
      ctx.stroke();
    }
    // 체력 숫자
    if (bl.maxHp > 1) {
      ctx.fillStyle = 'rgba(10,10,30,0.85)';
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(bl.hp, bl.x + bl.w / 2, bl.y + bl.h / 2 + 1);
    }
  }
}

function drawPaddle() {
  const p = game.paddle;
  const x = p.x - p.w / 2, y = p.y;
  // 엔진 불꽃
  const flick = 6 + Math.sin(game.t * 40) * 2;
  for (const ex of [x + 12, x + p.w - 12]) {
    const g = ctx.createLinearGradient(0, y + p.h, 0, y + p.h + flick + 6);
    g.addColorStop(0, 'rgba(120,220,255,0.9)'); g.addColorStop(1, 'rgba(120,80,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(ex - 5, y + p.h); ctx.lineTo(ex + 5, y + p.h); ctx.lineTo(ex, y + p.h + flick + 6); ctx.fill();
  }
  ctx.shadowColor = '#3cc8ff'; ctx.shadowBlur = 18;
  const g = ctx.createLinearGradient(0, y, 0, y + p.h);
  g.addColorStop(0, '#d8f6ff'); g.addColorStop(0.5, '#5bb8ff'); g.addColorStop(1, '#2a3fb0');
  ctx.fillStyle = g;
  roundRect(x, y, p.w, p.h, 7); ctx.fill();
  ctx.shadowBlur = 0;
  // 콕핏
  ctx.fillStyle = 'rgba(255,120,240,0.9)';
  roundRect(p.x - 10, y + 3, 20, 5, 2); ctx.fill();
}

function drawBalls() {
  const powerCol = game.up.power > 1 ? '#ffb36b' : '#ffffff';
  for (const b of game.balls) {
    // 꼬리
    b.trail.forEach((t, i) => {
      const a = (i + 1) / b.trail.length;
      ctx.fillStyle = `rgba(140,200,255,${a * 0.35})`;
      ctx.beginPath(); ctx.arc(t.x, t.y, b.r * a, 0, Math.PI * 2); ctx.fill();
    });
    ctx.shadowColor = game.up.power > 1 ? '#ff7a1a' : '#8fe9ff';
    ctx.shadowBlur = 16 + game.up.power * 2;
    ctx.fillStyle = powerCol;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
}

function drawParticles() {
  for (const p of game.particles) {
    ctx.globalAlpha = clamp(p.t / p.max, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 14px monospace';
  for (const f of game.floaters) {
    ctx.globalAlpha = clamp(f.t / 0.8, 0, 1);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

function drawHUD() {
  ctx.fillStyle = 'rgba(5,8,25,0.7)';
  ctx.fillRect(0, 0, W, 40);
  ctx.strokeStyle = 'rgba(120,160,255,0.35)';
  ctx.beginPath(); ctx.moveTo(0, 40); ctx.lineTo(W, 40); ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.font = 'bold 15px monospace';

  ctx.textAlign = 'left';
  ctx.fillStyle = '#8fe9ff';
  ctx.fillText(`SECTOR ${game.stage}`, 14, 20);
  ctx.fillStyle = '#e6ecff';
  ctx.fillText(`SCORE ${game.score.toLocaleString()}`, 130, 20);

  if (game.mult > 1) {
    ctx.fillStyle = '#ff9ab0';
    ctx.fillText(`x${game.mult.toFixed(2)}`, 300, 20);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffe066';
  ctx.fillText(`⚡${game.energy}`, W - 130, 20);

  // 라이프 (작은 함선)
  for (let i = 0; i < game.lives; i++) {
    const lx = W - 20 - i * 30;
    ctx.fillStyle = '#5bb8ff';
    roundRect(lx - 11, 15, 22, 8, 4); ctx.fill();
    ctx.fillStyle = '#ff78f0';
    ctx.fillRect(lx - 3, 17, 6, 3);
  }

  // 공 파워 / 개수 표시
  ctx.textAlign = 'left';
  ctx.font = '12px monospace';
  ctx.fillStyle = 'rgba(230,236,255,0.6)';
  ctx.fillText(`PWR ${game.up.power}  BALL ${game.up.balls}  SPD ${Math.round(game.speed)}`, 380, 20);
}

function drawMessages() {
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if ((game.mode === 'serve' || game.mode === 'play') && game.bannerT > 0) {
    const a = clamp(game.bannerT, 0, 1);
    ctx.globalAlpha = a;
    ctx.font = 'bold 44px sans-serif';
    ctx.fillStyle = '#8fe9ff';
    ctx.shadowColor = '#3cc8ff'; ctx.shadowBlur = 20;
    ctx.fillText(`SECTOR ${game.stage}`, W / 2, H * 0.55);
    ctx.shadowBlur = 0;
    ctx.font = '15px sans-serif';
    ctx.fillStyle = '#c8d4ff';
    ctx.fillText(`블록 최대 체력 ${stageMaxHp(game.stage)}`, W / 2, H * 0.55 + 36);
    ctx.globalAlpha = 1;
  }
  if (game.mode === 'serve') {
    ctx.font = '16px sans-serif';
    ctx.fillStyle = `rgba(230,236,255,${0.55 + 0.45 * Math.sin(game.t * 4)})`;
    ctx.fillText('클릭 또는 SPACE로 발사', W / 2, H - 90);
  }
  if (game.mode === 'clear') {
    ctx.font = 'bold 46px sans-serif';
    ctx.fillStyle = '#ffe066';
    ctx.shadowColor = '#ffb300'; ctx.shadowBlur = 24;
    ctx.fillText('SECTOR CLEAR!', W / 2, H * 0.5);
    ctx.shadowBlur = 0;
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`⚡ 에너지 +${CFG.energyPerClear}`, W / 2, H * 0.5 + 44);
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

function levelText(id) {
  const u = game.up;
  const sgn = (v) => (v > 0 ? `+${v}` : `${v}`);
  if (id === 'paddleUp' || id === 'paddleDown') return `길이 단계 ${sgn(u.paddle)}`;
  if (id === 'speedUp' || id === 'speedDown') return `속도 단계 ${sgn(u.speed)}`;
  if (id === 'ballUp') return `${u.balls} / ${CFG.maxBalls}`;
  if (id === 'powerUp') return `${u.power} / ${CFG.maxPower}`;
  return '';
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
  document.getElementById('labSub').textContent = `섹터 ${game.stage} 클리어 · 다음 목적지: 섹터 ${next}`;
  document.getElementById('labEnergy').textContent = game.energy;

  const pw = calcPaddleW(next, u), pwBase = calcPaddleW(next, { ...u, ...base });
  const sp = calcSpeed(next, u), spBase = calcSpeed(next, { ...u, ...base });
  const mult = calcMult(u);
  const diff = (v, b, invert) => {
    const d = Math.round(v - b);
    if (d === 0) return ['기본값', ''];
    const good = invert ? d < 0 : d > 0;
    return [`기본 ${Math.round(b)} → ${d > 0 ? '+' : ''}${d}`, good ? 'good' : 'bad'];
  };
  const [pwTxt, pwCls] = diff(pw, pwBase, false);
  const [spTxt, spCls] = diff(sp, spBase, true);

  document.getElementById('labStats').innerHTML = `
    <div class="stat"><div class="k">바 길이</div><div class="v">${Math.round(pw)}</div><div class="d ${pwCls}">${pwTxt}</div></div>
    <div class="stat"><div class="k">공 속도</div><div class="v">${Math.round(sp)}</div><div class="d ${spCls}">${spTxt}</div></div>
    <div class="stat"><div class="k">공 개수</div><div class="v">${u.balls}</div><div class="d"></div></div>
    <div class="stat"><div class="k">공 파워</div><div class="v">${u.power}</div><div class="d"></div></div>
    <div class="stat"><div class="k">점수 배율</div><div class="v">x${mult.toFixed(2)}</div><div class="d ${mult > 1 ? 'gold' : ''}">${mult > 1 ? '위험 보너스' : ''}</div></div>
    <div class="stage-note">섹터 ${next} 예보 · 기본 바 길이 ${Math.round(stageBasePaddle(next))} · 기본 공 속도 ${Math.round(stageBaseSpeed(next))} · 블록 최대 체력 <b>${stageMaxHp(next)}</b></div>
  `;

  const cards = document.getElementById('labCards');
  cards.innerHTML = '';
  for (const up of UPGRADES) {
    const [ok, why] = canBuy(up.id);
    const afford = game.energy >= up.cost;
    const tag = up.type === 'risk' ? '<span class="tag">RISK</span>' : up.type === 'major' ? '<span class="tag">CORE</span>' : '';
    const card = document.createElement('div');
    card.className = `card ${up.type}`;
    card.innerHTML = `
      <div class="top"><span class="icon">${up.icon}</span><span class="lv">${levelText(up.id)}</span></div>
      <div class="name">${up.name}${tag}</div>
      <div class="desc">${up.desc}</div>
      <button class="btn buy" ${ok && afford ? '' : 'disabled'}>⚡ ${up.cost}</button>
      <div class="why">${!ok ? why : !afford ? '에너지 부족' : ''}</div>
    `;
    card.querySelector('.buy').addEventListener('click', () => buy(up.id));
    cards.appendChild(card);
  }
  document.getElementById('btnUndo').disabled = labHistory.length === 0;
}

/* ---------- 버튼 ---------- */
function newGame() {
  game.stage = 1;
  game.score = 0;
  game.lives = CFG.startLives;
  game.energy = 0;
  game.up = { paddle: 0, speed: 0, balls: 1, power: 1 };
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
  b.textContent = Sfx.isMuted() ? '🔇' : '🔊';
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

/* ---------- 루프 ---------- */
let last = performance.now();
function loop(now) {
  const dt = Math.min(1 / 30, (now - last) / 1000);
  last = now;
  if (game.mode !== 'paused') update(dt);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// 디버그용 (콘솔에서 game 확인 가능)
window.__game = game;
