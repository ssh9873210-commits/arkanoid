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
  baseSpeed: 340,        // 1스테이지 공 속도 (px/s)
  speedPerStage: 12,     // 스테이지당 증가량
  maxStageSpeed: 560,    // 스테이지 진행으로 도달하는 최대 속도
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
  absSpeedMin: 220, absSpeedMax: 760,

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
  { id: 'paddleUp',   icon: 'grow', name: '함선 확장',       cost: 1, type: 'normal',
    desc: `바 길이 +${CFG.paddleStep}` },
  { id: 'speedDown',  icon: 'slow', name: '중력 감쇠장',     cost: 1, type: 'normal',
    desc: `공 속도 -${Math.round(CFG.speedStepPct * 100)}%` },
  { id: 'paddleDown', icon: 'shrink', name: '경량화 설계',      cost: 1, type: 'risk',
    desc: `바 길이 -${CFG.paddleStep}, 획득 점수 +${Math.round(CFG.riskBonus * 100)}%` },
  { id: 'speedUp',    icon: 'fast', name: '오버드라이브',     cost: 1, type: 'risk',
    desc: `공 속도 +${Math.round(CFG.speedStepPct * 100)}%, 획득 점수 +${Math.round(CFG.riskBonus * 100)}%` },
  { id: 'ballUp',     icon: 'multi', name: '플라즈마 분열',    cost: 5, type: 'major',
    desc: '발사하는 공의 개수 +1' },
  { id: 'powerUp',    icon: 'power', name: '코어 증폭',        cost: 5, type: 'major',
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
// 1스테이지는 3줄(30개)로 가볍게 시작, 이후 2스테이지마다 한 줄씩 증가
function stageRows(stage) {
  return stage === 1 ? 3 : Math.min(4 + Math.floor((stage - 1) / 2), 9);
}
// 블록이 장갑 블록(체력 2 이상)으로 나올 확률
function stageToughChance(stage) {
  return stage === 1 ? 0 : Math.min(0.65, 0.18 + stage * 0.04);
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
  const rows = stageRows(stage);
  const pattern = stage === 1 ? PATTERNS[0] : PATTERNS[(stage - 1) % PATTERNS.length];
  const maxHp = stageMaxHp(stage);
  const toughChance = stageToughChance(stage);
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
        hp, maxHp: hp, alive: true, hitT: 0, cracks: makeCracks(bw, CFG.blockH),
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
      w: bw, h: CFG.blockH, hp: 1, maxHp: 1, alive: true, hitT: 0, cracks: makeCracks(bw, CFG.blockH) });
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
    // 장갑에 튕기는 금속 불꽃
    spawnSparks(bl.x + bl.w / 2, bl.y + bl.h / 2, '#fff3c4', 7, 200);
    spawnSparks(bl.x + bl.w / 2, bl.y + bl.h / 2, col, 3, 90);
    Sfx.play('hit', bl.maxHp);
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
  for (const bl of game.blocks) if (bl.alive) drawBlock(bl);
}

// 체력(등급)별 외형
//  1: 반투명 에너지 결정
//  2+: 금속 프레임 + 장갑판 (등급이 오를수록 프레임이 두꺼워짐)
//  3+: 모서리 리벳 / 4+: 장갑판 이음새 / 5+: 경고 줄무늬 / 6+: 외곽 에너지 테두리 / 7: 번쩍이는 광택
function drawBlock(bl) {
  const tier = Math.min(bl.maxHp, 7);
  const [c1, c2] = HP_COLORS[tier];
  const dmg = 1 - bl.hp / bl.maxHp;
  const w = bl.w, h = bl.h;
  let x = bl.x, y = bl.y;
  if (bl.hitT > 0) { x += rand(-1, 1) * bl.hitT * 12; y += rand(-1, 1) * bl.hitT * 6; }

  ctx.save();
  ctx.translate(x, y);

  if (tier === 1) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, c1); g.addColorStop(1, c2);
    ctx.globalAlpha = 0.88;
    ctx.fillStyle = g;
    roundRect(0, 0, w, h, 7); ctx.fill();
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = '#ffffff';
    roundRect(4, 2.5, w - 8, 4, 2); ctx.fill();
    ctx.globalAlpha = 1;
  } else {
    const frame = Math.min(2 + tier * 0.5, 5);
    // 외곽 금속 프레임
    const fg = ctx.createLinearGradient(0, 0, 0, h);
    fg.addColorStop(0, mix(c2, '#c8d0e0', 0.35));
    fg.addColorStop(1, mix(c2, '#05060c', 0.7));
    ctx.fillStyle = fg;
    roundRect(0, 0, w, h, 3); ctx.fill();
    // 안쪽 장갑판 (금속 느낌이 나도록 회색을 살짝 섞음)
    const ix = frame, iy = frame * 0.8, iw = w - frame * 2, ih = h - frame * 1.6;
    const pg = ctx.createLinearGradient(0, iy, 0, iy + ih);
    pg.addColorStop(0, mix(c1, '#e8ecf5', 0.15));
    pg.addColorStop(0.55, c2);
    pg.addColorStop(1, mix(c2, '#05060c', 0.35));
    ctx.fillStyle = pg;
    ctx.fillRect(ix, iy, iw, ih);
    // 베벨 (빛 받는 면 / 그림자 면)
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.moveTo(ix, iy + ih); ctx.lineTo(ix, iy); ctx.lineTo(ix + iw, iy); ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.moveTo(ix + iw, iy); ctx.lineTo(ix + iw, iy + ih); ctx.lineTo(ix, iy + ih); ctx.stroke();

    ctx.save();
    ctx.beginPath(); ctx.rect(ix, iy, iw, ih); ctx.clip();
    if (tier >= 5) {
      ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 3;
      ctx.beginPath();
      for (let sx = -h; sx < w + h; sx += 9) { ctx.moveTo(sx, iy + ih); ctx.lineTo(sx + ih, iy); }
      ctx.stroke();
    }
    if (tier === 7) {
      const sweep = ((game.t * 0.6 + bl.x / W) % 1.6) * (w + 60) - 30;
      const sg = ctx.createLinearGradient(sweep - 14, 0, sweep + 14, 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.55)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg; ctx.fillRect(ix, iy, iw, ih);
    }
    ctx.restore();

    if (tier >= 4) {
      for (const sx of tier >= 6 ? [w / 3, (w * 2) / 3] : [w / 2]) {
        ctx.strokeStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath(); ctx.moveTo(sx, iy + 1); ctx.lineTo(sx, iy + ih - 1); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.beginPath(); ctx.moveTo(sx + 1, iy + 1); ctx.lineTo(sx + 1, iy + ih - 1); ctx.stroke();
      }
    }
    if (tier >= 3) {
      const rv = [[ix + 3, iy + 3], [ix + iw - 3, iy + 3], [ix + 3, iy + ih - 3], [ix + iw - 3, iy + ih - 3]];
      for (const [rx, ry] of rv) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.beginPath(); ctx.arc(rx + 0.5, ry + 0.5, 1.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#eef2ff';
        ctx.beginPath(); ctx.arc(rx, ry, 1.3, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (tier >= 6) {
      ctx.strokeStyle = c1; ctx.globalAlpha = 0.55 + 0.25 * Math.sin(game.t * 3 + bl.x);
      ctx.lineWidth = 1.5;
      roundRect(-0.5, -0.5, w + 1, h + 1, 3); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // 손상: 어두워지고, 금이 단계적으로 늘어남
  if (dmg > 0) {
    ctx.fillStyle = `rgba(0,0,0,${dmg * 0.35})`;
    roundRect(0, 0, w, h, tier === 1 ? 7 : 3); ctx.fill();
    const shown = Math.ceil(dmg * bl.cracks.length);
    for (let i = 0; i < shown; i++) {
      const pts = bl.cracks[i];
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); pts.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.7;
      ctx.beginPath(); pts.forEach(([px, py], k) => (k ? ctx.lineTo(px + 0.8, py + 0.8) : ctx.moveTo(px + 0.8, py + 0.8))); ctx.stroke();
    }
  }

  if (bl.hitT > 0) {
    ctx.fillStyle = `rgba(255,255,255,${bl.hitT * 3.5})`;
    roundRect(0, 0, w, h, tier === 1 ? 7 : 3); ctx.fill();
  }
  ctx.restore();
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
  g.addColorStop(0, 'rgba(6,9,28,0.95)'); g.addColorStop(1, 'rgba(10,14,40,0.8)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 40);

  // 블록 진행도 바
  const total = game.blocks.length || 1;
  const left = game.blocks.filter((b) => b.alive).length;
  const prog = 1 - left / total;
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fillRect(0, 40, W, 3);
  const pg = ctx.createLinearGradient(0, 0, W, 0);
  pg.addColorStop(0, '#38d6ff'); pg.addColorStop(1, '#ff5fd2');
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
        <div class="top"><span class="badge">${svg(up.icon)}</span><div><div class="name">${up.name}${tag}</div><div class="desc">${up.desc}</div></div></div>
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
            <thead><tr><th>섹터</th><th>공 속도</th><th>바 길이</th><th>최대 체력</th><th>줄</th><th>장갑 확률</th></tr></thead>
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
  function toggle() { game.adminOpen ? close() : open(); }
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
