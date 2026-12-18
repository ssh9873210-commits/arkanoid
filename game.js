'use strict';

/* =========================================================
 *  COSMIC BREAKER — 초안
 *  흐름: 스테이지(스테이지) → 연구실 → 스테이지 → 연구실 ...
 * ========================================================= */

const W = 800;
const H = 600;
const FRAME = 16;   // 좌우 금속 프레임 두께 (= 벽)

/* ---------- 밸런스 설정 (여기 숫자만 바꿔서 튜닝) ---------- */
const CFG = {
  startLives: 3,
  energyPerClear: 4,

  // 스테이지 진행에 따른 기본값 변화 (한계값 포함)
  baseSpeed: 347,        // 1스테이지 공 속도 (px/s)
  speedPerStage: 12,     // 스테이지당 증가량
  maxStageSpeed: 720,    // 스테이지 진행으로 도달하는 최대 속도
  basePaddle: 150,       // 1스테이지 바 길이 (px)
  paddlePerStage: 6,     // 스테이지당 감소량
  minStagePaddle: 72,    // 스테이지 진행으로 도달하는 최소 길이

  // 업그레이드 1회당 효과
  paddleStep: 8,         // 함선 확장: 바 길이 +8px
  riskPaddleStep: 8,     // 경량화 설계: 바 길이 -8px (위험)
  slowStep: 17,          // 중력 감쇠장: 공 속도 -17
  riskSpeedStep: 16,     // 오버드라이브: 공 속도 +16 (위험)
  riskBonus: 0.02,       // 위험 업그레이드 1단계당 점수 +2%

  // 업그레이드 단계 한계 (- 쪽: 경량화·감쇠장, + 쪽: 확장·오버드라이브)
  paddleLvMin: -6, paddleLvMax: 9,   // 바 길이: 경량화 6회(-48), 확장 9회(+72)
  speedLvMin: -7,  speedLvMax: 8,    // 공 속도: 감쇠장 7회(-119), 오버드라이브 8회(+128)
  maxBalls: 5,
  maxPower: 8,
  maxSpecial: 3,         // 특수 블록 추가 업그레이드 최대 단계 (단계당 스테이지마다 1개)
  specialCostStep: 2,    // 특수 블록 추가 비용: 2 → 4 → 6
  specialPer10: 1,       // 기본 특수 블록: 1~10스테이지 1개, 11~20 2개, 21~30 3개
  maxLaserLv: 8,         // 레이저 냉각 8회: 8초 → 2.4초
  laserCostHighLv: 4,    // 레이저 냉각 5단계부터 비용 2 (그 전은 1)
  bombDmgBonus: 3,       // 폭발 블록 피해 = 공 파워 + 3 (바로 둘레 8칸), 그 바깥 16칸은 공 파워

  // 함선 레이저 (기본 장착, 공 파워와 무관)
  laserBase: 8,          // 발사 주기 (초)
  laserStep: 0.7,        // 레이저 냉각 1단계당 주기 감소 (초)
  laserDmgBase: 2,       // 레이저 기본 피해
  maxLaserDmgLv: 6,      // 레이저 증폭 최대 6회 (피해 +1씩)
  laserShotUnlock: 4,    // 레이저 발사 +1: 레이저 증폭 4단계 이상에서 해금 (1회)

  // 특수 블록
  splitBalls: 5,         // 분열 블록: 공 +5개
  pierceTime: 10,        // 관통 블록 지속 (초)
  laserBlockShots: 10,   // 레이저 블록: 무작위 블록 10개 파괴
  lightTime: 6,          // 광속 블록 지속 (초)
  lightSpeedMul: 3,      // 광속 블록: 공 속도 배수
  lightMaxSpeed: 750,    // 광속 블록 공 속도 한계 (원래 속도보다 느려지지는 않음)
  lightPaddleRatio: 0.605, // 광속 블록: 함선 길이 = 화면 가로 × 0.605 (기존 0.55에서 10% 늘림)
  growTime: 30,          // 확장 블록: 30초 동안 바 길이를 한계치(absPaddleMax)로
  maxBallsOnField: 40,

  // 최종 적용값의 절대 한계
  // 안전용 절대 한계 (업그레이드 범위 안에서는 닿지 않음)
  absPaddleMin: 20, absPaddleMax: 260,
  absSpeedMin: 180, absSpeedMax: 1000,

  // 천장 하강 (10스테이지부터): 시간이 지나면 천장과 블록 전체가 내려옴
  ceilStartStage: 10,
  ceilDelay: 4,          // 발사 후 이 시간(초)이 지나면 시작
  ceilSpeed: 1.25,       // 내려오는 속도 (px/s)
  ceilSpeedPerStage: 0.125, // 10스테이지 이후 스테이지당 추가 속도 (최대 3)
  ceilMinGap: 90,        // 가장 낮은 블록과 함선 사이 최소 간격 (여기서 멈춤)

  // 블록
  cols: 12,              // 맵은 가로 10칸으로 설계, 4스테이지부터 양옆 1칸씩 넓혀 12칸
  blockH: 22,
  blockGap: 3,
  blockTop: 86,          // 천장(y=40)과 46px 띄움: 공이 블록 위로 들어가 천장과 블록 사이를 오가며 연속으로 부수도록
  maxRows: 8,            // 블록 최대 줄 수 → 패들과 최소 약 300px 간격 유지
  sideMargin: 28,
  maxBlockHp: 10,
  finalStage: 30,        // 이 스테이지를 클리어하면 임무 완료
};

/* ---------- 업그레이드 정의 ---------- */
const pct = (v) => Math.round(v * 100);
const UPGRADES = [
  { id: 'paddleUp',   icon: 'grow',   name: '함선 확장',     cost: 1, type: 'normal',
    desc: `바 길이 +${CFG.paddleStep}` },
  { id: 'speedDown',  icon: 'slow',   name: '중력 감쇠장',   cost: 1, type: 'normal',
    desc: `공 속도 −${CFG.slowStep}` },
  { id: 'paddleDown', icon: 'shrink', name: '경량화 설계',   cost: 1, type: 'risk',
    desc: `바 길이 −${CFG.riskPaddleStep}\n획득 점수 +${pct(CFG.riskBonus)}%` },
  { id: 'speedUp',    icon: 'fast',   name: '오버드라이브',  cost: 1, type: 'risk',
    desc: `공 속도 +${CFG.riskSpeedStep}\n획득 점수 +${pct(CFG.riskBonus)}%` },
  { id: 'specialUp',  icon: 'special', name: '특수 블록 추가', cost: 2, type: 'normal',
    desc: '스테이지마다 특수 블록 +1개\n최대 3단계' },
  { id: 'laserUp',    icon: 'laser',  name: '레이저 냉각',   cost: 1, type: 'normal',
    desc: `함선 레이저 주기 −${CFG.laserStep}초\n5단계부터 비용 2` },
  { id: 'laserDmgUp', icon: 'beam',   name: '레이저 증폭',   cost: 3, type: 'normal',
    desc: '함선 레이저 피해 +1' },
  { id: 'laserShotUp', icon: 'beams', name: '레이저 발사 +1', cost: 5, type: 'major',
    desc: `한 번에 레이저 +1발\n레이저 증폭 ${CFG.laserShotUnlock}단계 필요 · 1회` },
  { id: 'ballUp',     icon: 'multi',  name: '플라즈마 분열', cost: 4, type: 'major',
    desc: '발사하는 공 +1개' },
  { id: 'powerUp',    icon: 'power',  name: '코어 증폭',     cost: 5, type: 'major',
    desc: '공 파워 +1\n공 피해 증가' },
];

/* ---------- 유틸 ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const DEG = Math.PI / 180;

/* ---------- 효과음 (Web Audio로 합성, 파일 없음) ---------- */
const Sfx = (() => {
  let ac = null, master = null, sfxBus = null, musBus = null, musFilter = null, echoIn = null, echoDelay = null, noiseBuf = null;
  let muted = (() => { try { return localStorage.getItem('cosmicMuted') === '1'; } catch { return false; } })();
  let musicOn = (() => { try { return localStorage.getItem('cosmicMusic') !== '0'; } catch { return true; } })();
  const lastPlay = {};
  const MASTER = 0.42, MUSIC = 0.4;

  function unlock() {
    try {
      if (!ac) {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        // 마스터 → 컴프레서(소리가 겹쳐도 찢어지지 않게) → 스피커
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -12; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.25;
        master = ac.createGain(); master.gain.value = muted ? 0 : MASTER;
        master.connect(comp).connect(ac.destination);
        sfxBus = ac.createGain(); sfxBus.gain.value = 1; sfxBus.connect(master);
        // 우주 공간 느낌의 에코 (음악 템포에 맞춰 길이가 바뀜)
        echoDelay = ac.createDelay(1.5); echoDelay.delayTime.value = 0.36;
        const fb = ac.createGain(); fb.gain.value = 0.34;
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
        echoDelay.connect(lp).connect(fb).connect(echoDelay);
        const wet = ac.createGain(); wet.gain.value = 0.55; lp.connect(wet).connect(master);
        echoIn = ac.createGain(); echoIn.connect(echoDelay);
        // 음악 버스: 일시정지 때 먹먹하게 만들 필터
        musFilter = ac.createBiquadFilter(); musFilter.type = 'lowpass'; musFilter.frequency.value = 18000;
        musBus = ac.createGain(); musBus.gain.value = 0;
        musBus.connect(musFilter).connect(master);
        // 공용 잡음 버퍼 (2초)
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ac.state === 'suspended' && !document.hidden) ac.resume();
      Music.refresh();
    } catch { ac = null; }
  }

  // 기본 음 하나: 파형, 시작/끝 주파수, 길이, 볼륨, 지연, 옵션(echo: 에코 양, out: 출력 버스, a: 어택)
  function tone(type, f0, f1, dur, vol = 0.5, delay = 0, o = {}) {
    const t = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    if (o.detune) osc.detune.value = o.detune;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (o.a || 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc.connect(g);
    if (o.cut) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.cut; f.Q.value = o.q || 0.7; node = g.connect(f); }
    node.connect(o.out || sfxBus);
    if (o.echo) { const s = ac.createGain(); s.gain.value = o.echo; node.connect(s).connect(echoIn); }
    osc.start(t); osc.stop(t + dur + 0.03);
  }
  // 잡음: 길이, 볼륨, 필터 주파수(f0→f1), 지연, 옵션(type: 필터 종류)
  function noise(dur, vol = 0.4, freq = 1200, delay = 0, o = {}) {
    const t = ac.currentTime + delay;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const f = ac.createBiquadFilter();
    f.type = o.type || 'bandpass'; f.Q.value = o.q || 0.8;
    f.frequency.setValueAtTime(freq, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (o.a || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(o.out || sfxBus);
    if (o.echo) { const s = ac.createGain(); s.gain.value = o.echo; g.connect(s).connect(echoIn); }
    src.start(t, Math.random() * 1.5, dur + 0.05);
  }

  // A 단조 펜타토닉: 연속으로 블록을 깰수록 음이 한 칸씩 올라감 (배경음악과 같은 조)
  const PENTA = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27, 29];
  const hz = (semi, base = 440) => base * Math.pow(2, semi / 12);

  const SOUNDS = {
    launch:  () => { tone('sawtooth', 180, 900, 0.2, 0.18, 0, { cut: 3000 }); noise(0.22, 0.12, 600, 0, { f1: 4000 }); },
    paddle:  (off = 0) => {
      // 둔탁한 받침 소리 + 맞은 위치에 따라 살짝 다른 높이의 '핑'
      tone('sine', 180, 90, 0.09, 0.35);
      tone('triangle', 660 + off * 120, 640 + off * 120, 0.07, 0.12, 0.004);
    },
    wall:    () => { tone('triangle', 900, 760, 0.04, 0.1); noise(0.03, 0.06, 5000); },
    hit:     (tier = 2) => {
      // 단단한 블록일수록 낮고 묵직한 금속음
      const f = 1100 - Math.min(tier, 10) * 75;
      tone('square', f, f * 0.72, 0.06, 0.12, 0, { cut: 4200 });
      tone('sine', f * 2.76, f * 2.7, 0.16, 0.06);
      noise(0.05, 0.16, 3800);
    },
    break:   (hp = 1, chain = 0) => {
      // 크리스털이 깨지는 소리. 연쇄가 이어지면 음계를 따라 올라감
      const f = hz(PENTA[Math.min(chain, PENTA.length - 1)]);
      tone('triangle', f, f * 1.02, 0.16, 0.26, 0, { echo: chain >= 4 ? 0.3 : 0.12 });
      tone('sine', f * 2, f * 2, 0.1, 0.1, 0.012);
      noise(0.09, 0.2, 5200, 0, { type: 'highpass' });
      if (hp >= 4) tone('sine', 140, 60, 0.14, 0.22 + Math.min(hp, 10) * 0.015);
    },
    laser:   () => { tone('sawtooth', 2200, 260, 0.16, 0.16, 0, { cut: 5000 }); tone('square', 1100, 180, 0.13, 0.06); noise(0.08, 0.08, 3000); },
    boom:    () => { tone('sine', 120, 32, 0.6, 0.55); noise(0.55, 0.42, 900, 0, { type: 'lowpass', f1: 120, echo: 0.25 }); noise(0.08, 0.25, 2500); },
    split:   () => { [0, 4, 7].forEach((s, i) => tone('triangle', hz(s + 12), hz(s + 12) * 1.25, 0.1, 0.16, i * 0.045, { echo: 0.2 })); },
    power:   () => { tone('sine', 400, 1600, 0.25, 0.2); tone('triangle', 800, 2400, 0.25, 0.1, 0.05); },
    grow:    () => { tone('triangle', 330, 660, 0.18, 0.18, 0, { echo: 0.2 }); tone('triangle', 495, 990, 0.18, 0.14, 0.08, { echo: 0.25 }); noise(0.3, 0.08, 1500, 0, { f1: 5000 }); },
    pierceOn: () => { tone('sawtooth', 220, 1760, 0.35, 0.12, 0, { cut: 2600 }); noise(0.35, 0.15, 400, 0, { f1: 6000 }); tone('square', 1760, 1760, 0.12, 0.06, 0.3, { echo: 0.3 }); },
    light:   () => { [0, 7, 12, 19, 24].forEach((s, i) => tone('sine', hz(s + 12), hz(s + 12), 0.22, 0.13, i * 0.05, { echo: 0.4 })); noise(0.4, 0.06, 7000, 0, { type: 'highpass' }); },
    energy:  () => { tone('square', hz(14), hz(14), 0.07, 0.2, 0, { cut: 5000 }); tone('square', hz(19), hz(19), 0.22, 0.2, 0.07, { cut: 5000, echo: 0.35 }); },
    score:   () => { [0, 3, 7, 12].forEach((s, i) => tone('triangle', hz(s + 12), hz(s + 12), 0.3, 0.12, i * 0.06, { echo: 0.3 })); },
    pierce:  (hp = 1, chain = 0) => {
      const f = hz(PENTA[Math.min(chain, PENTA.length - 1)]);
      tone('sawtooth', f * 2, f, 0.12, 0.1, 0, { cut: 4000 }); noise(0.1, 0.2, 2500);
    },
    shock:   () => { tone('sine', 180, 50, 0.3, 0.35); noise(0.25, 0.28, 300); },
    lose:    () => { tone('sawtooth', 440, 55, 0.7, 0.25, 0, { cut: 1600 }); noise(0.5, 0.28, 400, 0, { type: 'lowpass', f1: 80 }); tone('sine', 90, 40, 0.5, 0.35); },
    clear:   () => { [0, 3, 7, 12, 15].forEach((s, i) => tone('square', hz(s), hz(s), 0.18, 0.22, i * 0.08, { cut: 3500, echo: 0.3 })); tone('sine', hz(24), hz(24), 0.6, 0.16, 0.42, { echo: 0.4 }); },
    win:     () => {
      // 30스테이지 클리어 팡파르: A단조 → C장조로 밝게 끝남
      [[0, 0], [3, 0.12], [7, 0.24], [12, 0.36]].forEach(([s, d]) => tone('square', hz(s), hz(s), 0.2, 0.12, d, { cut: 3500 }));
      [3, 7, 10, 15].forEach((s) => tone('sawtooth', hz(s), hz(s), 1.6, 0.06, 0.55, { cut: 2600, a: 0.05, echo: 0.3 }));
      [15, 19, 22, 27].forEach((s, i) => tone('triangle', hz(s), hz(s), 0.5, 0.1, 0.55 + i * 0.09, { echo: 0.4 }));
      noise(1.2, 0.08, 8000, 0.55, { type: 'highpass' });
    },
    over:    () => { [7, 3, 0, -5].forEach((s, i) => tone('triangle', hz(s), hz(s) * 0.985, 0.38, 0.22, i * 0.2, { echo: 0.2 })); tone('sine', hz(-24), hz(-26), 1.2, 0.25, 0.8); },
    warp:    () => {
      // 스테이지 진입: 워프 휘파람 + 착지음
      noise(0.7, 0.32, 250, 0, { f1: 5000, q: 4, a: 0.3 });
      tone('sawtooth', 80, 640, 0.7, 0.12, 0, { cut: 1800, a: 0.3 });
      tone('sine', 110, 55, 0.4, 0.3, 0.68);
    },
    ceilWarn: () => { [0, 0.28].forEach((d) => { tone('square', 330, 330, 0.12, 0.08, d, { cut: 1500 }); tone('square', 247, 247, 0.12, 0.08, d + 0.13, { cut: 1500 }); }); tone('sine', 55, 45, 0.9, 0.3); },
    buy:     () => { tone('sine', 660, 1320, 0.12, 0.26); tone('sine', 990, 1980, 0.12, 0.17, 0.05, { echo: 0.2 }); },
    buyBig:  () => { [0, 7, 12, 19].forEach((s, i) => tone('sine', hz(s + 12), hz(s + 12) * 1.5, 0.14, 0.22, i * 0.05, { echo: 0.25 })); },
    deny:    () => { tone('square', 160, 120, 0.15, 0.2, 0, { cut: 1200 }); },
    undo:    () => { tone('sine', 880, 440, 0.12, 0.22); },
    click:   () => { tone('sine', 700, 900, 0.05, 0.18); },
    pause:   () => { tone('sine', 880, 440, 0.14, 0.15); },
    resume:  () => { tone('sine', 440, 880, 0.14, 0.15); },
  };

  function play(name, ...args) {
    if (muted || !ac || ac.state !== 'running') return;
    // 같은 소리가 한 프레임에 여러 번 겹치지 않게
    const now = performance.now();
    if (lastPlay[name] && now - lastPlay[name] < 25) return;
    lastPlay[name] = now;
    try { SOUNDS[name](...args); } catch {}
  }

  /* ---------- 배경음악: 직접 합성하는 신스웨이브 (외부 음원 파일 없음) ----------
   * 화음 진행 Am-F-C-G | F-G-Em-Am (8마디 반복), 장면마다 악기 구성·템포가 달라짐.
   * 게임 중에는 스테이지가 오를수록 빨라지고 드럼·아르페지오가 촘촘해짐. */
  const Music = (() => {
    const PROG = [[57, 1], [53, 0], [48, 0], [55, 0], [53, 0], [55, 0], [52, 1], [57, 1]]; // [근음 MIDI, 단조?]
    const N = (m) => 440 * Math.pow(2, (m - 69) / 12);
    let scene = 'off', cfg = null, timer = null, nextT = 0, step = 0, paused = false;

    function sceneCfg(name, stage = 1) {
      if (name === 'title') return { bpm: 84, pad: 1, arp: 0.5, arpEvery: 4, bass: 0.35, bassPat: 'whole', kick: 0, hat: 0, clap: 0, bell: 1, cut: 1500 };
      if (name === 'lab') return { bpm: 98, pad: 1.1, arp: 0.85, arpEvery: 2, bass: 0.8, bassPat: 'pulse', kick: 0.6, kickPat: 'half', hat: 0.45, hat16: false, clap: 0, bell: 0.7, cut: 2200 };
      // play: 스테이지가 오를수록 강해짐
      const s = Math.min(stage, 30), k = (s - 1) / 29;
      return {
        bpm: Math.min(136, 112 + s * 0.8), pad: 0.55, arp: 0.7, arpEvery: s >= 6 ? 1 : 2,
        bass: 1, bassPat: s >= 10 ? 'drive' : 'eighth', kick: 1, kickPat: 'four', hat: 0.7, hat16: s >= 4,
        clap: s >= 2 ? 1 : 0, fill: s >= 5, bell: 0, cut: 1800 + k * 3200, lead: s >= 15,
      };
    }
    const shouldRun = () => ac && !muted && musicOn && scene !== 'off';

    function set(name, stage) {
      const prev = scene;
      scene = name;
      if (name !== 'off') cfg = sceneCfg(name, stage);
      if (name !== prev && name !== 'off') step = 0;
      refresh(name !== prev);
    }
    function refresh(fresh = false) {
      if (!ac) return;
      const t = ac.currentTime;
      if (shouldRun()) {
        echoDelay.delayTime.setTargetAtTime(Math.min(1.4, (60 / cfg.bpm) * 0.75), t, 0.05);
        if (!timer) { nextT = t + 0.06; timer = setInterval(tick, 25); fresh = true; }
        if (fresh) { musBus.gain.cancelScheduledValues(t); musBus.gain.setValueAtTime(0.0001, t); }
        musBus.gain.setTargetAtTime(paused ? MUSIC * 0.45 : MUSIC, t, fresh ? 0.25 : 0.1);
      } else if (timer) {
        musBus.gain.cancelScheduledValues(t);
        musBus.gain.setTargetAtTime(0.0001, t, 0.15);
        const id = timer; timer = null;
        setTimeout(() => clearInterval(id), 700); // 이미 예약된 음이 자연스럽게 사라질 동안만 더 돌림
      }
    }
    function setPaused(p) {
      paused = p;
      if (!ac) return;
      const t = ac.currentTime;
      musFilter.frequency.setTargetAtTime(p ? 600 : 18000, t, 0.08);
      if (timer) musBus.gain.setTargetAtTime(p ? MUSIC * 0.45 : MUSIC, t, 0.1);
    }

    function tick() {
      if (!ac || ac.state !== 'running' || !cfg) return;
      const ahead = ac.currentTime + 0.14;
      if (nextT < ac.currentTime - 0.3) nextT = ac.currentTime + 0.05; // 탭 전환 등으로 밀렸으면 다시 맞춤
      while (nextT < ahead) {
        try { schedule(step, nextT); } catch {}
        nextT += 60 / cfg.bpm / 4;
        step++;
      }
    }

    // 한 음: 시각 t에 시작
    function note(type, f, t, dur, vol, o = {}) {
      const osc = ac.createOscillator(), g = ac.createGain();
      osc.type = type; osc.frequency.value = f;
      if (o.detune) osc.detune.value = o.detune;
      const a = o.a || 0.005;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + a);
      if (o.sus) g.gain.setValueAtTime(vol, t + dur - (o.rel || 0.1));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      let n = osc.connect(g);
      if (o.cut) {
        const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = o.q || 1;
        fl.frequency.setValueAtTime(o.cut, t);
        if (o.cutEnd) fl.frequency.exponentialRampToValueAtTime(o.cutEnd, t + dur);
        n = g.connect(fl);
      }
      n.connect(musBus);
      if (o.echo) { const s = ac.createGain(); s.gain.value = o.echo; n.connect(s).connect(echoIn); }
      osc.start(t); osc.stop(t + dur + 0.03);
    }
    function drumNoise(t, dur, vol, freq, type, q = 0.8) {
      const src = ac.createBufferSource(); src.buffer = noiseBuf;
      const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ac.createGain();
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(musBus);
      src.start(t, Math.random() * 1.5, dur + 0.02);
    }

    function schedule(s, t) {
      const c = cfg, st = s % 16, bar = Math.floor(s / 16), sixteenth = 60 / c.bpm / 4;
      const [root, minor] = PROG[bar % 8];
      const tri = [0, minor ? 3 : 4, 7];

      // 패드: 마디 첫 박에 화음 (살짝 어긋난 톱니파 두 겹)
      if (c.pad && st === 0) {
        const len = sixteenth * 16;
        for (const iv of tri) for (const dt of [-7, 7]) {
          note('sawtooth', N(root - 12 + iv + 12), t, len + 0.05, 0.022 * c.pad, { detune: dt, a: len * 0.3, sus: true, rel: len * 0.35, cut: c.cut * 0.55 });
        }
      }
      // 베이스
      if (c.bass) {
        const bn = root - 24;
        let hit = false, f = N(bn);
        if (c.bassPat === 'whole') hit = st === 0;
        else if (c.bassPat === 'pulse') hit = st % 4 === 0;
        else if (c.bassPat === 'eighth') { hit = st % 2 === 0; if (st === 6 || st === 14) f = N(bn + 12); }
        else { hit = st % 2 === 0 || st === 3 || st === 11; if (st % 4 === 2) f = N(bn + 12); }
        if (hit) {
          const d = c.bassPat === 'whole' ? sixteenth * 15 : sixteenth * 1.7;
          note('sawtooth', f, t, d, 0.16 * c.bass, { cut: 900, cutEnd: 160, q: 4, sus: c.bassPat === 'whole' });
          note('sine', f, t, d, 0.2 * c.bass, { sus: c.bassPat === 'whole' });
        }
      }
      // 아르페지오: 화음 구성음을 오르내림
      if (c.arp && st % c.arpEvery === 0) {
        const seq = [0, 1, 2, 3, 4, 3, 2, 1];
        const tones = [tri[0], tri[1], tri[2], 12, 12 + tri[1]];
        const i = seq[(st / c.arpEvery + bar) % seq.length];
        note('square', N(root + tones[i]), t, sixteenth * c.arpEvery * 0.9, 0.05 * c.arp, { cut: c.cut, cutEnd: c.cut * 0.4, echo: 0.35 });
      }
      // 리드 멜로디 (15스테이지부터): 두 마디마다 짧은 선율
      if (c.lead && bar % 2 === 1 && [0, 3, 6, 10].includes(st)) {
        const mel = { 0: 12, 3: 10, 6: 7, 10: tri[1] + 12 }[st];
        note('triangle', N(root + 12 + mel), t, sixteenth * 2.6, 0.075, { echo: 0.4 });
      }
      // 반짝이는 종소리 (타이틀·연구실)
      if (c.bell && (st === 0 || st === 10) && (bar % 2 === 0 || st === 10)) {
        const b = st === 0 ? tri[2] + 24 : tri[1] + 24;
        note('sine', N(root + b), t, 0.9, 0.05 * c.bell, { echo: 0.6 });
      }
      // 드럼
      if (c.kick) {
        const kp = c.kickPat === 'half' ? st % 8 === 0 : st % 4 === 0;
        if (kp) {
          const o = ac.createOscillator(), g = ac.createGain();
          o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
          g.gain.setValueAtTime(0.42 * c.kick, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
          o.connect(g).connect(musBus); o.start(t); o.stop(t + 0.32);
        }
      }
      if (c.clap && (st === 4 || st === 12)) {
        drumNoise(t, 0.16, 0.22 * c.clap, 1700, 'bandpass', 1.2);
        drumNoise(t + 0.012, 0.12, 0.12 * c.clap, 3200, 'bandpass', 1);
      }
      if (c.hat) {
        const on = c.hat16 ? true : st % 2 === 0;
        if (on) drumNoise(t, st % 4 === 2 ? 0.07 : 0.03, (st % 4 === 2 ? 0.1 : 0.05) * c.hat, 9000, 'highpass');
      }
      // 8마디 끝 필인 (스네어 연타)
      if (c.fill && bar % 8 === 7 && st >= 12) drumNoise(t, 0.08, 0.1 + (st - 12) * 0.04, 2200, 'bandpass', 1);
    }

    return { set, refresh, setPaused, scene: () => scene };
  })();

  // 탭이 숨으면 오디오도 잠시 멈춤
  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    if (document.hidden) ac.suspend(); else ac.resume();
  });

  function applyMaster() { if (ac) master.gain.setTargetAtTime(muted ? 0 : MASTER, ac.currentTime, 0.03); }
  function toggleMute() {
    muted = !muted;
    try { localStorage.setItem('cosmicMuted', muted ? '1' : '0'); } catch {}
    applyMaster(); Music.refresh();
    return muted;
  }
  function toggleMusic() {
    musicOn = !musicOn;
    try { localStorage.setItem('cosmicMusic', musicOn ? '1' : '0'); } catch {}
    Music.refresh(true);
    return musicOn;
  }
  return {
    unlock, play, toggleMute, toggleMusic,
    isMuted: () => muted, isMusicOn: () => musicOn,
    music: (name, stage) => Music.set(name, stage),
    pauseMusic: (p) => Music.setPaused(p),
    _debug: () => ({ ac, master, musBus, sfxBus, scene: Music.scene() }),
  };
})();

/* ---------- 파생 수치 ---------- */
function stageBaseSpeed(stage) {
  return Math.min(CFG.maxStageSpeed, CFG.baseSpeed + (stage - 1) * CFG.speedPerStage);
}
function stageBasePaddle(stage) {
  return Math.max(CFG.minStagePaddle, CFG.basePaddle - (stage - 1) * CFG.paddlePerStage);
}
// 최종값 = (스테이지 값: 스테이지 한계 적용) + (업그레이드 값: 스테이지 한계와 별개로 그대로 더함)
function upgradePaddle(up) { return up.paddle > 0 ? up.paddle * CFG.paddleStep : up.paddle * CFG.riskPaddleStep; }
function upgradeSpeed(up) { return up.speed < 0 ? up.speed * CFG.slowStep : up.speed * CFG.riskSpeedStep; }
function calcPaddleW(stage, up) {
  return clamp(stageBasePaddle(stage) + upgradePaddle(up), CFG.absPaddleMin, CFG.absPaddleMax);
}
function calcSpeed(stage, up) {
  return clamp(stageBaseSpeed(stage) + upgradeSpeed(up), CFG.absSpeedMin, CFG.absSpeedMax);
}
function laserInterval(up) { return Math.max(2, CFG.laserBase - up.laser * CFG.laserStep); }
function laserDamage(up) { return CFG.laserDmgBase + up.laserDmg; }
function laserShots(up) { return 1 + up.laserShot; }
function stageSpecialCount(stage) { return CFG.specialPer10 * (1 + Math.floor((Math.min(stage, CFG.finalStage) - 1) / 10)); }
// 블록 점수: 체력 1 = 10, 이후 체력 단계마다 +5
function blockScore(bl) { return 10 + 5 * (bl.maxHp - 1); }
function scoreMult() { return game.mult; }
// 광속 블록 효과 중에는 한계를 넘어 빨라짐
function ballSpeed() {
  if (game.fx.lightT <= 0) return game.speed;
  return Math.max(game.speed, Math.min(game.speed * CFG.lightSpeedMul, CFG.lightMaxSpeed));
}
function calcMult(up) {
  return 1 + CFG.riskBonus * (Math.max(0, -up.paddle) + Math.max(0, up.speed));
}
// 스테이지에서 쓸 수 있는 최대 줄 수: 초반은 짧게(1스테이지 2줄, 2스테이지 3줄, 3스테이지 4줄), 이후 2스테이지마다 한 줄씩 (최대 CFG.maxRows)
function stageRows(stage) {
  if (stage <= 3) return stage + 1;
  return Math.min(4 + Math.floor((stage - 3) / 2), CFG.maxRows);
}
// 블록이 장갑 블록(체력 2 이상)으로 나올 확률 (초반은 낮게)
function stageToughChance(stage) {
  if (stage <= 3) return [0, 0, 0.08, 0.14][stage];
  return Math.min(0.8, 0.2 + stage * 0.04);
}
// 일반 블록의 최소 체력: 9스테이지부터 5스테이지마다 +1 (최대 체력보다 1 낮게)
function stageMinHp(stage) {
  return clamp(1 + Math.floor((stage - 4) / 5), 1, Math.max(1, stageMaxHp(stage) - 1));
}
// 블록 최대 등급: 12스테이지까지 2스테이지마다 +1 (7등급), 이후 5스테이지마다 +1 (27스테이지에 10등급)
function stageMaxHp(stage) {
  const hp = stage <= 12 ? 1 + Math.floor(stage / 2) : 7 + Math.floor((stage - 12) / 5);
  return Math.min(CFG.maxBlockHp, hp);
}

function newUpgrades() {
  return { paddle: 0, speed: 0, balls: 1, power: 1, pierce: 0, special: 0, laser: 0, laserDmg: 0, laserShot: 0 };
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
  up: newUpgrades(),
  blocks: [],
  balls: [],
  particles: [],
  floaters: [],
  beams: [],
  fx: { pierceT: 0, lightT: 0, growT: 0 },
  laserT: 0,
  ceil: 40,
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
//  8: 암흑물질 (흑요석 판 + 보라 균열 빛)   9: 적색 반응로 (맥동하는 붉은 코어)   10: 프리즘 결정 (무지개 반사광)
const CRYSTALS = [
  { light: '#c4f5ff', base: '#2fc4f0', dark: '#0a4a86', glow: '#3fd8ff' },
  { light: '#ffc6de', base: '#ee4690', dark: '#730f46', glow: '#ff4f9a' },
  { light: '#e0cbff', base: '#9a5cf5', dark: '#361581', glow: '#a35cff' },
];
const GOLD = { light: '#fff3bf', base: '#f2b632', dark: '#6e4306', glow: '#ffcf3f' };
const PLASMA = { light: '#ffd2f4', base: '#b43ad4', dark: '#2c0841', glow: '#ff5fd2' };
const REACTOR = { light: '#ffd9c9', base: '#e8402a', dark: '#3a0604', glow: '#ff5a2b' };
const VOID = '#b07bff';
const PRISM = '#bffcff';
function blockAccent(bl) {
  const t = Math.min(bl.maxHp, CFG.maxBlockHp);
  if (t === 1) return CRYSTALS[bl.hue % 3].glow;
  if (t <= 3) return '#d6dde8';
  if (t <= 5) return '#7fe9ff';
  if (t === 6) return GOLD.glow;
  if (t === 7) return PLASMA.glow;
  if (t === 8) return VOID;
  if (t === 9) return REACTOR.glow;
  return `hsl(${(game.t * 120) % 360} 100% 75%)`;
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

/* ---------- 블록 배치 ----------
 *  # : 일반 블록 (스테이지에 따라 장갑 블록이 섞임)
 *  @ : 핵심 블록 (그 스테이지의 최대 체력 장갑)
 *  . : 빈칸
 * 1~3스테이지: 손으로 그린 작은 맵 (가로 10칸, 가운데 배치)
 * 4스테이지~ : 모양 생성기 20여 종이 가로 12칸 맵을 만들고, 스테이지 목표 개수까지 모양을 두껍게 키움 */
const EARLY_MAPS = [
  { name: '방어선', map: ['##########', '##########'] },
  { name: '관문', map: ['##.####.##', '##.####.##', '##.####.##'] },
  { name: '지그재그', map: ['##..##..##', '.##..##..#', '..##..##..'] },
  { name: '화살촉', map: ['....##....', '..######..', '##########'] },
  { name: '이중 궤도', map: ['##########', '..........', '##########'] },
  { name: '미니 피라미드', map: ['....##....', '...####...', '..######..', '.###@@###.'] },
  { name: '두 개의 섬', map: ['.###..###.', '#####.####', '#@@##.##@@', '.###..###.'] },
  { name: '파도', map: ['##....##..', '.##..##.##', '..####...#', '...##.....'] },
  { name: '갈라진 벽', map: ['####..####', '####..####', '..........', '###.##.###'] },
];

// 생성기: (R줄, C칸, k=굵기 0~1) → 각 칸이 블록인지 판정하는 함수 cell(r, c) 를 돌려줌 ('#', '@', 또는 false)
const cx0 = (C) => (C - 1) / 2;
const GENERATORS = [
  { name: '고리 성운', fn: (R, C, k) => {
    const n = k < 0.5 ? 2 : 3;
    return (r, c) => {
      const d = Math.hypot((c - cx0(C)) / (C / 2), (r - (R - 1) / 2) / (R / 2));
      if (d < 0.22) return '@';
      return (d * n) % 1 < 0.35 + k * 0.4 && d < 1.05 ? '#' : false;
    };
  } },
  { name: '쌍성', fn: (R, C, k) => (r, c) => {
    const rad = 0.42 + k * 0.25;
    for (const px of [C * 0.25, C * 0.75 - 1]) {
      const d = Math.hypot((c - px) / (C / 4), (r - (R - 1) / 2) / (R / 2));
      if (d < 0.25) return '@';
      if (d < rad + 0.55) return '#';
    }
    return Math.abs(r - (R - 1) / 2) < 0.6 && k > 0.4 ? '#' : false;
  } },
  { name: '사인 물결', fn: (R, C, k) => {
    const ph = rand(0, 6.28), f = rand(0.45, 0.75);
    return (r, c) => Math.abs(r - (R - 1) / 2 - Math.sin(c * f + ph) * (R / 2 - 1)) < 0.7 + k * 1.6 ? '#' : false;
  } },
  { name: '이중 나선', fn: (R, C, k) => {
    const ph = rand(0, 6.28);
    return (r, c) => {
      const y1 = (R - 1) / 2 + Math.sin(c * 0.6 + ph) * (R / 2 - 0.5);
      const y2 = (R - 1) / 2 - Math.sin(c * 0.6 + ph) * (R / 2 - 0.5);
      if (Math.abs(r - y1) < 0.6 && Math.abs(r - y2) < 0.6) return '@';
      return Math.abs(r - y1) < 0.5 + k || Math.abs(r - y2) < 0.5 + k ? '#' : false;
    };
  } },
  { name: '사선 띠', fn: (R, C, k) => {
    const dir = Math.random() < 0.5 ? 1 : -1;
    return (r, c) => (((c + dir * r) % 4) + 4) % 4 < 1 + k * 2 ? '#' : false;
  } },
  { name: '큰 체스판', fn: (R, C, k) => (r, c) => {
    const on = (Math.floor(c / 2) + Math.floor(r / 2)) % 2 === 0;
    return on ? (r % 2 === 0 && c % 2 === 0 ? '@' : '#') : Math.random() < k * 0.6 ? '#' : false;
  } },
  { name: '소행성대', sym: true, fn: (R, C, k) => {
    // 대칭 잡음 → 세포 자동자로 다듬어 덩어리 모양 만들기
    let g = Array.from({ length: R }, () => Array.from({ length: C / 2 }, () => Math.random() < 0.38 + k * 0.25));
    for (let it = 0; it < 2; it++) {
      g = g.map((row, r) => row.map((v, c) => {
        let n = 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const rr = r + dr, cc = c + dc;
          if (rr < 0 || rr >= R) continue;
          const val = cc < 0 ? false : cc >= C / 2 ? g[rr][C - 1 - cc - C / 2] : g[rr][cc];
          if (val) n++;
        }
        return v ? n >= 3 : n >= 5;
      }));
    }
    return (r, c) => (c < C / 2 ? g[r][c] : g[r][C - 1 - c]) ? (Math.random() < 0.12 ? '@' : '#') : false;
  } },
  { name: '피라미드', fn: (R, C, k) => (r, c) => {
    const half = ((r + 1) / R) * (C / 2) + k;
    if (Math.abs(c - cx0(C)) < half) return r === R - 1 && Math.abs(c - cx0(C)) < 1.5 ? '@' : '#';
    return false;
  } },
  { name: '역삼각 함대', fn: (R, C, k) => (r, c) => {
    const half = ((R - r) / R) * (C / 2) + k;
    if (Math.abs(c - cx0(C)) < half) return r === 0 && Math.abs(c - cx0(C)) < 1.5 ? '@' : '#';
    return false;
  } },
  { name: '모래시계', fn: (R, C, k) => (r, c) => {
    const t = Math.abs(r - (R - 1) / 2) / (R / 2);
    return Math.abs(c - cx0(C)) < 1 + t * (C / 2 - 1) + k ? (t < 0.2 ? '@' : '#') : false;
  } },
  { name: '다이아몬드 성단', fn: (R, C, k) => (r, c) => {
    const d = Math.abs(c - cx0(C)) / (C / 2) + Math.abs(r - (R - 1) / 2) / (R / 2);
    if (d < 0.25) return '@';
    return d < 0.7 + k * 0.4 && (d < 0.45 || d > 0.6 - k * 0.3) ? '#' : false;
  } },
  { name: '거꾸로 도시', fn: (R, C, k) => {
    const hts = Array.from({ length: C / 2 }, () => randInt(1, R));
    return (r, c) => {
      const h = hts[c < C / 2 ? c : C - 1 - c];
      return r < Math.min(R, h + Math.round(k * 2)) ? (r === h - 1 ? '@' : '#') : false;
    };
  } },
  { name: '도시 스카이라인', fn: (R, C, k) => {
    const hts = Array.from({ length: C / 2 }, () => randInt(1, R));
    return (r, c) => {
      const h = hts[c < C / 2 ? c : C - 1 - c] + Math.round(k * 2);
      return R - 1 - r < h ? (R - 1 - r === h - 1 ? '@' : '#') : false;
    };
  } },
  { name: '나선 은하', fn: (R, C, k) => {
    const arms = 2, rot = rand(0, 6.28);
    return (r, c) => {
      const x = (c - cx0(C)) / (C / 2), y = (r - (R - 1) / 2) / (R / 2);
      const d = Math.hypot(x, y);
      if (d < 0.2) return '@';
      const a = Math.atan2(y, x) + rot - d * 3.2;
      return ((a * arms) / (Math.PI * 2) % 1 + 1) % 1 < 0.3 + k * 0.35 && d < 1.1 ? '#' : false;
    };
  } },
  { name: '십자 성좌', fn: (R, C, k) => {
    const pts = [[1, 2], [1, 9], [R - 2, 5.5], [Math.floor(R / 2), 2.5], [Math.floor(R / 2), 8.5]];
    return (r, c) => {
      for (const [pr, pc] of pts) {
        const dr = Math.abs(r - pr), dc = Math.abs(c - pc);
        if (dr < 0.6 && dc < 0.6) return '@';
        if ((dr < 0.6 && dc < 1.6 + k) || (dc < 0.6 && dr < 1.4 + k)) return '#';
      }
      return false;
    };
  } },
  { name: '요새', fn: (R, C, k) => (r, c) => {
    const edge = r === 0 || r === R - 1 || c === 0 || c === C - 1;
    const gate = (c === 3 || c === C - 4) && r === R - 1;
    if (edge && !gate) return '#';
    const inner = r >= 2 && r <= R - 3 && c >= 3 && c <= C - 4;
    if (inner) return Math.abs(c - cx0(C)) < 1.5 ? '@' : k > 0.3 ? '#' : false;
    return k > 0.7 && (r === 1 || r === R - 2) ? '#' : false;
  } },
  { name: '갈매기 편대', fn: (R, C, k) => (r, c) => {
    const v = (r + Math.abs(c - cx0(C)) * 0.8) % 3;
    return v < 1 + k ? '#' : false;
  } },
  { name: '격자 정거장', fn: (R, C, k) => (r, c) => {
    if (r % 3 === 0) return '#';
    if (c % 4 === 0 || c % 4 === 3) return k > 0.5 || r % 3 === 1 ? '#' : false;
    return (r % 3 === 1 && c % 4 === 1) ? '@' : false;
  } },
  { name: '포탈', fn: (R, C, k) => (r, c) => {
    const pill = c < 2 + k * 1.5 || c > C - 3 - k * 1.5;
    const arc = Math.abs(Math.hypot((c - cx0(C)) / (C / 2), (r - R) / R) - 0.75) < 0.12 + k * 0.12;
    if (pill) return r === Math.floor(R / 2) ? '@' : '#';
    return arc ? '#' : false;
  } },
  { name: '벽돌 성벽', stagger: true, fn: (R, C, k) => (r, c) => {
    if (r % 2 === 1 && c === C - 1) return false;
    const crack = (r * 7 + c * 3) % (k > 0.5 ? 11 : 5) === 0;
    return crack ? false : (r === 0 ? '@' : '#');
  } },
  { name: '벌집', stagger: true, fn: (R, C, k) => (r, c) => {
    if (r % 2 === 1 && c === C - 1) return false;
    const hole = (c + (r % 4 < 2 ? 0 : 2)) % 4 === 0;
    return hole && k < 0.8 ? false : (r % 4 === 1 && c % 4 === 2 ? '@' : '#');
  } },
];

// 스테이지가 오를수록 블록이 많아짐 (4스테이지 32개 → 스테이지당 +5, 최대 84: 모양이 보이도록 빈칸은 남김)
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function stageTargetBlocks(stage) { return Math.min(84, 32 + (stage - 4) * 5); }

function generateMap(stage) {
  const R = stageRows(stage), C = CFG.cols;
  const recent = game.recentMaps || [];
  let pool = GENERATORS.filter((g) => !recent.includes(g.name));
  const gen = pool[Math.floor(Math.random() * pool.length)];
  game.recentMaps = [gen.name, ...recent].slice(0, 8);
  const target = stageTargetBlocks(stage);

  // 굵기 k를 올려가며 목표 개수에 가까운 모양 찾기
  let grid;
  for (let k = 0; k <= 1.0001; k += 0.1) {
    const cell = gen.fn(R, C, k);
    grid = Array.from({ length: R }, (_, r) => Array.from({ length: C }, (_, c) => cell(r, c) || '.'));
    if (count(grid) >= target * 0.85) break;
  }
  // 그래도 모자라면 기존 블록 옆으로 덧붙여 모양을 두껍게 (좌우 대칭 유지)
  let guard = 0;
  while (count(grid) < target && guard++ < 200) {
    const cand = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < C / 2; c++) {
      if (grid[r][c] !== '.') continue;
      const nb = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].some(([rr, cc]) => rr >= 0 && rr < R && cc >= 0 && cc < C && grid[rr][cc] !== '.');
      if (nb) cand.push([r, c]);
    }
    if (!cand.length) break;
    const [r, c] = cand[Math.floor(Math.random() * cand.length)];
    grid[r][c] = '#';
    if (!gen.stagger) grid[r][C - 1 - c] = '#';
  }
  // 핵심(@) 블록이 너무 많으면 일부만 남김
  const cores = [];
  grid.forEach((row, r) => row.forEach((v, c) => { if (v === '@' && c < C / 2) cores.push([r, c]); }));
  const maxCores = Math.max(1, Math.round(target * 0.04));
  shuffle(cores).slice(maxCores).forEach(([r, c]) => {
    grid[r][c] = '#';
    if (grid[r][C - 1 - c] === '@') grid[r][C - 1 - c] = '#';
  });
  if (Math.random() < 0.5 && !gen.stagger) grid = grid.map((row) => row.reverse());
  return { name: gen.name, grid, stagger: !!gen.stagger };
  function count(g) { return g.reduce((a, row) => a + row.filter((v) => v !== '.').length, 0); }
}

function earlyMap(stage) {
  const maxRows = stageRows(stage);
  let m;
  if (stage === 1) m = EARLY_MAPS[0];
  else {
    const pool = EARLY_MAPS.slice(1).filter((x) => x.map.length <= maxRows && x.map.length >= maxRows - 1);
    m = pool[Math.floor(Math.random() * pool.length)];
  }
  const mirror = stage > 1 && Math.random() < 0.5;
  const grid = m.map.map((line) => [...`.${mirror ? [...line].reverse().join('') : line}.`]);
  return { name: m.name, grid, stagger: false };
}

function buildStage(stage) {
  const picked = stage <= 3 ? earlyMap(stage) : generateMap(stage);
  game.mapName = picked.name;
  const maxHp = stageMaxHp(stage);
  const minHp = stageMinHp(stage);
  const toughChance = stageToughChance(stage);
  const step = CFG.blockGap;
  const bw = (W - CFG.sideMargin * 2 - step * (CFG.cols - 1)) / CFG.cols;
  const rows = picked.grid.length;

  const blocks = [];
  for (let r = 0; r < rows; r++) {
    const shift = picked.stagger && r % 2 === 1 ? (bw + step) / 2 : 0;
    for (let c = 0; c < CFG.cols; c++) {
      const ch = picked.grid[r][c];
      if (ch !== '#' && ch !== '@') continue;
      let hp = minHp;
      if (ch === '@') {
        hp = maxHp;
      } else if (Math.random() < toughChance) {
        // 위쪽 줄일수록 단단한 블록이 나오기 쉽게
        const topBias = 1 - r / rows;
        hp = clamp(Math.round(rand(Math.max(2, minHp), maxHp) * (0.6 + 0.4 * topBias) + 0.4), Math.max(2, minHp), Math.max(2, maxHp));
        if (maxHp < 2) hp = 1;
      }
      blocks.push({
        x: CFG.sideMargin + c * (bw + step) + shift,
        y: CFG.blockTop + r * (CFG.blockH + step),
        w: bw, h: CFG.blockH,
        hp, maxHp: hp, alive: true, hitT: 0, cracks: makeCracks(bw, CFG.blockH), hue: (r + stage) % 3,
      });
    }
  }
  placeSpecials(blocks, Math.min(stageSpecialCount(stage) + game.up.special, Math.floor(blocks.length / 4)));
  return blocks;
}

/* ---------- 특수 블록 ---------- */
// weight: 나올 확률 비중 (에너지 블록은 낮게)
const SPECIALS = {
  bomb:   { name: '폭발',   color: '#ff6a2b', weight: 16 },
  split:  { name: '분열',   color: '#4dffc3', weight: 14 },
  pierce: { name: '관통',   color: '#9fd8ff', weight: 14 },
  laser:  { name: '레이저', color: '#ff3b5c', weight: 14 },
  light:  { name: '광속',   color: '#fff36b', weight: 12 },
  grow:   { name: '확장',   color: '#8dff5a', weight: 14 },
  energy: { name: '에너지', color: '#ffcf3f', weight: 4 },
};
function randomSpecialKind() {
  const kinds = Object.keys(SPECIALS);
  let r = Math.random() * kinds.reduce((a, k) => a + SPECIALS[k].weight, 0);
  for (const k of kinds) { r -= SPECIALS[k].weight; if (r <= 0) return k; }
  return 'split';
}
// 기존 블록 자리를 특수 블록으로 바꿈 (체력 1)
function makeSpecial(bl, kind) {
  bl.special = kind;
  bl.hp = bl.maxHp = 1;
  bl.cracks = makeCracks(bl.w, bl.h);
}
function placeSpecials(blocks, n) {
  const pool = blocks.filter((b) => !b.special);
  for (let i = 0; i < n && pool.length; i++) {
    const bl = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    makeSpecial(bl, randomSpecialKind());
  }
}

function triggerSpecial(bl) {
  const kind = bl.special;
  const sp = SPECIALS[kind];
  const cx = bl.x + bl.w / 2, cy = bl.y + bl.h / 2;
  game.floaters.push({ x: cx, y: cy + 14, text: sp.name, t: 1.1, color: sp.color, big: true });
  switch (kind) {
    case 'bomb':
      bombBlast(bl, game.up.power + CFG.bombDmgBonus, game.up.power, sp.color);
      break;
    case 'split': {
      const room = CFG.maxBallsOnField - game.balls.length;
      for (let i = 0; i < Math.min(CFG.splitBalls, room); i++) {
        const a = (-150 + (120 * i) / Math.max(1, CFG.splitBalls - 1)) * DEG + rand(-0.1, 0.1);
        const sp2 = ballSpeed();
        game.balls.push(newBall({ x: cx, y: cy + bl.h, vx: Math.cos(a) * sp2, vy: Math.abs(Math.sin(a)) * sp2 * (i % 2 ? 1 : -1) }));
      }
      Sfx.play('split');
      break;
    }
    case 'pierce':
      game.fx.pierceT = CFG.pierceTime;
      Sfx.play('pierceOn');
      break;
    case 'laser':
      fireLaser(CFG.laserBlockShots, 999, '#ff3b5c');
      break;
    case 'light':
      game.fx.lightT = CFG.lightTime;
      for (const b of game.balls) normalizeVelocity(b);
      Sfx.play('light');
      break;
    case 'energy':
      game.energy += 1;
      game.floaters.push({ x: cx, y: cy - 6, text: '+1 에너지', t: 1.2, color: sp.color, big: true });
      Sfx.play('energy');
      break;
    case 'grow':
      game.fx.growT = CFG.growTime;
      Sfx.play('grow');
      break;
  }
}

// 폭발 블록: 둘레 8칸(3×3)은 강한 피해, 그 바깥 16칸(5×5 테두리)은 공 파워만큼 피해
// 칸 거리는 블록 중심 간격으로 계산 (엇갈린 줄도 가까운 칸으로 처리)
function bombBlast(src, innerDmg, outerDmg, color) {
  const cx = src.x + src.w / 2, cy = src.y + src.h / 2;
  const colW = src.w + CFG.blockGap, rowH = CFG.blockH + CFG.blockGap;
  game.rings.push({ x: cx, y: cy, r: 6, max: 70, t: 0.35, color, wide: true });
  game.rings.push({ x: cx, y: cy, r: 10, max: 130, t: 0.5, color: '#ffb36b', wide: true });
  spawnSparks(cx, cy, color, 30, 360); spawnSparks(cx, cy, '#fff3c4', 12, 280);
  game.shake = Math.min(12, game.shake + 6);
  Sfx.play('boom');
  const hits = [];
  for (const bl of game.blocks) {
    if (!bl.alive || bl === src) continue;
    const dc = Math.abs(bl.x + bl.w / 2 - cx) / colW;
    const dr = Math.round(Math.abs(bl.y + bl.h / 2 - cy) / rowH);
    if (dr <= 1 && dc <= 1.05) hits.push([bl, innerDmg]);
    else if (dr <= 2 && dc <= 2.05) hits.push([bl, outerDmg]);
  }
  // 먼저 범위를 정한 뒤 피해 (연쇄 폭발이 범위 계산을 바꾸지 않게)
  for (const [bl, dmg] of hits) damageBlock(bl, dmg, 'splash');
}

// 사각 범위 폭발: 가로 rx칸, 세로 ry줄 안의 블록에 피해 dmg
function explode(cx, cy, rxCells, ryCells, dmg, except, color, big) {
  const colW = game.blocks[0] ? game.blocks[0].w + CFG.blockGap : 74;
  const rowH = CFG.blockH + CFG.blockGap;
  const rx = colW * rxCells, ry = rowH * ryCells;
  game.rings.push({ x: cx, y: cy, r: 6, max: big ? 90 : 42, t: big ? 0.45 : 0.3, color, wide: big });
  if (big) { spawnSparks(cx, cy, color, 24, 320); spawnSparks(cx, cy, '#fff3c4', 10, 260); game.shake = Math.min(12, game.shake + 6); }
  else spawnSparks(cx, cy, color, 8, 180);
  Sfx.play(big ? 'boom' : 'shock');
  for (const bl of game.blocks) {
    if (!bl.alive || bl === except) continue;
    const dx = Math.abs(bl.x + bl.w / 2 - cx), dy = Math.abs(bl.y + bl.h / 2 - cy);
    if (dx <= rx && dy <= ry) damageBlock(bl, dmg, 'splash');
  }
}

// 함선 레이저: 무작위 블록 n개에 피해
function fireLaser(n, dmg, color = '#7fe9ff') {
  const alive = game.blocks.filter((b) => b.alive);
  const p = game.paddle;
  for (let i = 0; i < n && alive.length; i++) {
    const bl = alive.splice(Math.floor(Math.random() * alive.length), 1)[0];
    const side = (game.laserSide = -(game.laserSide || 1));
    const x1 = p.x + side * (p.w / 2 - p.h / 2);
    game.beams.push({ x1, y1: p.y, x2: bl.x + bl.w / 2, y2: bl.y + bl.h / 2, t: 0.28, color });
    damageBlock(bl, dmg, 'laser');
  }
  Sfx.play('laser');
}

/* ---------- 스테이지 / 서브 ---------- */
function startStage() {
  game.blocks = buildStage(game.stage);
  game.speed = calcSpeed(game.stage, game.up);
  game.paddle.baseW = game.paddle.w = calcPaddleW(game.stage, game.up);
  game.mult = calcMult(game.up);
  game.particles = [];
  game.floaters = [];
  game.rings = [];
  game.beams = [];
  game.fx = { pierceT: 0, lightT: 0, growT: 0 };
  game.laserT = laserInterval(game.up);
  game.ceil = 40;
  game.ceilT = 0;
  game.ceilMoving = false;
  game.ceilWarned = false;
  game.bannerT = 2.4;
  Sfx.music('play', game.stage);
  Sfx.play('warp');
  serve();
}

function serve() {
  game.mode = 'serve';
  game.chain = 0;
  game.balls = [];
  const n = game.up.balls;
  for (let i = 0; i < n; i++) {
    game.balls.push(newBall({ offset: (i - (n - 1) / 2) * 16 }));
  }
  stickBalls();
}

function newBall(o) {
  return { x: 0, y: 0, vx: 0, vy: 0, r: 7.5, trail: [], offset: 0, pierce: game.up.pierce, inside: new Set(), ...o };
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
  // 공 1개: 거의 위로(±10°). 2개 이상: 공마다 위쪽 ±60° 안에서 완전히 무작위 방향
  game.balls.forEach((b) => {
    const ang = (n > 1 ? rand(-60, 60) : rand(-10, 10)) * DEG;
    b.vx = Math.sin(ang) * ballSpeed();
    b.vy = -Math.cos(ang) * ballSpeed();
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
  if (e.code === 'KeyB') { Sfx.toggleMusic(); updateMuteBtn(); }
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
    Sfx.play('pause'); Sfx.pauseMusic(true);
    showOverlay('pause');
  } else if (game.mode === 'paused') {
    game.mode = game.prevMode;
    Sfx.play('resume'); Sfx.pauseMusic(false);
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
    else {
      updateEffects(dt);
      updateBalls(dt);
    }
  }
  for (const bm of game.beams) bm.t -= dt;
  game.beams = game.beams.filter((bm) => bm.t > 0);

  if (game.mode === 'clear') {
    game.clearT -= dt;
    if (game.clearT <= 0) { if (game.stage >= CFG.finalStage) gameOver(true); else openLab(); }
  }
}

function updateEffects(dt) {
  const fx = game.fx;
  if (fx.pierceT > 0) {
    fx.pierceT = Math.max(0, fx.pierceT - dt);
    for (const b of game.balls) {
      if (Math.random() < 0.8) {
        game.particles.push({ x: b.x + rand(-4, 4), y: b.y + rand(-4, 4), vx: -b.vx * 0.08 + rand(-30, 30), vy: -b.vy * 0.08 + rand(-30, 30),
          t: rand(0.25, 0.5), max: 0.5, color: Math.random() < 0.5 ? '#7fe9ff' : '#c08bff', s: rand(1.5, 3) });
      }
    }
  }
  if (fx.growT > 0) fx.growT = Math.max(0, fx.growT - dt);
  if (fx.lightT > 0) {
    fx.lightT = Math.max(0, fx.lightT - dt);
    if (fx.lightT === 0) for (const b of game.balls) normalizeVelocity(b);  // 원래 속도로
  }
  updateCeiling(dt);
  // 함선 기본 레이저
  game.laserT -= dt;
  if (game.laserT <= 0) {
    game.laserT = laserInterval(game.up);
    fireLaser(laserShots(game.up), laserDamage(game.up));
  }
}

function updateCeiling(dt) {
  game.ceilMoving = false;
  if (game.stage < CFG.ceilStartStage) return;
  game.ceilT += dt;
  if (game.ceilT < CFG.ceilDelay) return;
  let lowest = 0;
  for (const bl of game.blocks) if (bl.alive) lowest = Math.max(lowest, bl.y + bl.h);
  if (lowest >= game.paddle.y - CFG.ceilMinGap) return;
  const v = Math.min(3, CFG.ceilSpeed + (game.stage - CFG.ceilStartStage) * CFG.ceilSpeedPerStage);
  const dy = Math.min(v * dt, game.paddle.y - CFG.ceilMinGap - lowest);
  game.ceil += dy;
  for (const bl of game.blocks) bl.y += dy;
  game.ceilMoving = true;
  if (!game.ceilWarned) { game.ceilWarned = true; Sfx.play('ceilWarn'); }
}

function updatePaddle(dt) {
  const p = game.paddle;
  // 광속 블록: 화면 가로의 60.5%까지 확장 (한계 무시) / 확장 블록: 한계치 길이
  const base = p.baseW || p.w;
  const targetW = game.fx.lightT > 0 ? W * CFG.lightPaddleRatio
    : game.fx.growT > 0 ? Math.max(base, CFG.absPaddleMax) : base;
  p.w += (targetW - p.w) * Math.min(1, dt * 8);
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
  const sp = ballSpeed();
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
  if (b.y < b.r + game.ceil) { b.y = b.r + game.ceil; b.vy = Math.abs(b.vy); Sfx.play('wall'); }

  // 바닥
  if (game.god && b.y + b.r > H) { b.y = H - b.r; b.vy = -Math.abs(b.vy); Sfx.play('wall'); }
  if (b.y - b.r > H) { b.dead = true; return true; }

  // 패들
  const p = game.paddle;
  if (b.vy > 0 && b.y + b.r >= p.y && b.y - b.r <= p.y + p.h &&
      b.x >= p.x - p.w / 2 - b.r && b.x <= p.x + p.w / 2 + b.r) {
    const off = clamp((b.x - p.x) / (p.w / 2), -1, 1);
    const ang = off * 62 * DEG;
    b.vx = Math.sin(ang) * ballSpeed();
    b.vy = -Math.cos(ang) * ballSpeed();
    b.y = p.y - b.r;
    spawnSparks(b.x, p.y, '#8fe9ff', 6, 120);
    b.pierce = game.up.pierce;
    game.chain = 0;
    Sfx.play('paddle', off);
  }

  // 블록
  const passAll = game.fx.pierceT > 0;   // 관통 블록 효과: 모든 블록을 뚫고 지나감
  for (const bl of game.blocks) {
    if (!bl.alive) continue;
    const nx = clamp(b.x, bl.x, bl.x + bl.w);
    const ny = clamp(b.y, bl.y, bl.y + bl.h);
    const dx = b.x - nx, dy = b.y - ny;
    if (dx * dx + dy * dy > b.r * b.r) { b.inside.delete(bl); continue; }

    // 관통: 튕기지 않고 지나감 (블록마다 한 번만 피해)
    if (passAll || b.pierce > 0 || b.inside.has(bl)) {
      if (b.inside.has(bl)) continue;
      b.inside.add(bl);
      if (!passAll) b.pierce--;
      game.rings.push({ x: b.x, y: b.y, r: 4, max: passAll ? 34 : 24, t: 0.25, color: passAll ? '#c08bff' : '#9fd8ff', wide: passAll });
      if (passAll) spawnShards(b.x, b.y, '#9fd8ff', 3);
      ballHit(b, bl, true);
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
    ballHit(b, bl, false);
    break; // 한 스텝에 블록 하나만
  }
  return false;
}

// 공이 블록을 때림: 공 파워만큼 피해 + (폭발탄) 작은 폭발
function ballHit(b, bl, pierced) {
  const cx = bl.x + bl.w / 2, cy = bl.y + bl.h / 2;
  damageBlock(bl, game.up.power, pierced ? 'pierce' : 'ball');
}

// 블록에 피해. src: ball | pierce | splash | laser
function damageBlock(bl, dmg, src) {
  if (!bl.alive) return;
  bl.hp -= dmg;
  bl.hitT = 0.15;
  const col = bl.special ? SPECIALS[bl.special].color : blockAccent(bl);
  const cx = bl.x + bl.w / 2, cy = bl.y + bl.h / 2;
  if (src !== 'splash') game.rings.push({ x: cx, y: cy, r: 4, max: bl.hp <= 0 ? 34 : 20, t: 0.28, color: col });
  if (bl.hp <= 0) {
    bl.alive = false;
    const gain = blockScore(bl) * scoreMult();
    game.scoreF = (game.scoreF || 0) + gain;
    game.score = Math.floor(game.scoreF);
    const pts = Math.round(gain);
    spawnShards(cx, cy, col, 10);
    spawnSparks(cx, cy, '#ffffff', 6, 240);
    spawnSparks(cx, cy, col, 10, 200);
    game.floaters.push({ x: cx, y: bl.y, text: `+${pts}`, t: 0.8, color: col });
    game.shake = Math.min(8, game.shake + 1.4);
    Sfx.play(src === 'pierce' ? 'pierce' : 'break', bl.maxHp, game.chain || 0);
    if (src !== 'splash' && src !== 'laser') game.chain = (game.chain || 0) + 1;
    if (bl.special) triggerSpecial(bl);
  } else {
    // 장갑에 튕기는 금속 불꽃
    spawnSparks(cx, cy, '#ffe7a8', 8, 220);
    spawnShards(cx, cy, '#aab4c4', 2);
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
  Sfx.music('off');
  Sfx.play('clear');
  game.balls.forEach((b) => spawnSparks(b.x, b.y, '#ffe066', 20, 260));
}

function gameOver(win = false) {
  game.mode = 'over';
  Sfx.music('off');
  Sfx.play(win ? 'win' : 'over');
  const t = document.getElementById('overTitle');
  t.textContent = win ? 'MISSION COMPLETE' : 'MISSION FAILED';
  t.classList.toggle('danger', !win);
  t.classList.toggle('win', win);
  if (!game.cheated && game.score > game.best) {
    game.best = game.score;
    try { localStorage.setItem('cosmicBest', String(game.best)); } catch {}
  }
  document.getElementById('overResult').innerHTML =
    `<div><span>${win ? '클리어' : '도달 스테이지'}</span><b>${win ? `${CFG.finalStage}/${CFG.finalStage}` : game.stage}</b></div>
     <div><span>점수</span><b>${game.score.toLocaleString()}</b></div>
     <div><span>최고 점수</span><b>${game.best.toLocaleString()}</b></div>` +
    (game.cheated ? '<p class="note">관리자 모드를 사용해 최고 점수에 기록되지 않았어요.</p>' : '');
  document.getElementById('bestScore').textContent = game.best.toLocaleString();
  Ranking.submit(game.score, game.cheated);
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
    drawCeiling();
    drawBlocks();
    drawPaddle();
    drawRings();
    drawBeams();
    drawBalls();
    drawParticles();
  }
  ctx.restore();

  if (game.mode !== 'title') drawHUD();
  drawMessages();
}

// 내려오는 천장: 경고 줄무늬 금속판 + 붉은 네온 가장자리
function drawCeiling() {
  const h = game.ceil - 40;
  if (h <= 0.5) return;
  ctx.save();
  const g = ctx.createLinearGradient(0, 40, 0, game.ceil);
  g.addColorStop(0, '#0c0f1a'); g.addColorStop(1, '#2a3048');
  ctx.fillStyle = g; ctx.fillRect(FRAME, 40, W - FRAME * 2, h);
  ctx.beginPath(); ctx.rect(FRAME, Math.max(40, game.ceil - 10), W - FRAME * 2, Math.min(10, h)); ctx.clip();
  ctx.fillStyle = '#ffb02e';
  for (let x = FRAME - 20; x < W; x += 20) { ctx.beginPath(); ctx.moveTo(x, game.ceil); ctx.lineTo(x + 10, game.ceil - 10); ctx.lineTo(x + 18, game.ceil - 10); ctx.lineTo(x + 8, game.ceil); ctx.fill(); }
  ctx.restore();
  ctx.save();
  ctx.shadowColor = '#ff3b5c'; ctx.shadowBlur = 10;
  ctx.fillStyle = game.ceilMoving && Math.sin(game.t * 8) > 0 ? '#ff7a8f' : '#ff3b5c';
  ctx.fillRect(FRAME, game.ceil - 2, W - FRAME * 2, 2);
  ctx.restore();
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
  const key = `${tier}-${tier === 1 ? hue : 0}-${Math.round(w)}x${h}`;  // tier 자리에 특수 블록 종류가 올 수도 있음
  let cv = spriteCache.get(key);
  if (cv) return cv;
  cv = document.createElement('canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = (w + PAD * 2) * dpr; cv.height = (h + PAD * 2) * dpr;
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  c.translate(PAD, PAD);
  if (typeof tier === 'string') paintSpecial(c, w, h, tier);
  else if (tier === 1) paintCrystal(c, w, h, CRYSTALS[hue % 3], false);
  else if (tier <= 3) paintSteel(c, w, h, tier === 3);
  else if (tier <= 5) paintHeavy(c, w, h, tier === 5);
  else if (tier === 6) paintCrystal(c, w, h, GOLD, 'gem');
  else if (tier === 7) paintCrystal(c, w, h, PLASMA, 'core');
  else if (tier === 8) paintVoid(c, w, h);
  else if (tier === 9) paintCrystal(c, w, h, REACTOR, 'reactor');
  else paintPrism(c, w, h);
  spriteCache.set(key, cv);
  return cv;
}

// 특수 블록: 어두운 유리판 + 종류별 네온 테두리와 아이콘
function paintSpecial(c, w, h, kind) {
  const col = SPECIALS[kind].color;
  c.save(); c.shadowColor = col; c.shadowBlur = 14;
  chamfer(c, 0, 0, w, h, 5); c.fillStyle = '#0a0c18'; c.fill();
  c.restore();
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, mix(col, '#0a0c18', 0.55)); g.addColorStop(1, '#090a14');
  chamfer(c, 1.5, 1.5, w - 3, h - 3, 4); c.fillStyle = g; c.fill();
  c.strokeStyle = col; c.lineWidth = 1.6; chamfer(c, 1, 1, w - 2, h - 2, 4.5); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 1; chamfer(c, 3.5, 3.5, w - 7, h - 7, 2.5); c.stroke();
  // 아이콘
  const cx = w / 2, cy = h / 2;
  c.save();
  c.shadowColor = col; c.shadowBlur = 8;
  c.strokeStyle = '#ffffff'; c.fillStyle = '#ffffff'; c.lineWidth = 1.8; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath();
  if (kind === 'bomb') {
    c.arc(cx - 1, cy + 1, 5, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.moveTo(cx + 2, cy - 3); c.quadraticCurveTo(cx + 5, cy - 7, cx + 8, cy - 5); c.stroke();
  } else if (kind === 'split') {
    for (const [ox, oy] of [[-7, 2], [0, -3], [7, 2]]) { c.beginPath(); c.arc(cx + ox, cy + oy, 2.6, 0, Math.PI * 2); c.fill(); }
  } else if (kind === 'pierce') {
    c.moveTo(cx - 11, cy); c.lineTo(cx + 10, cy); c.moveTo(cx + 5, cy - 4); c.lineTo(cx + 10, cy); c.lineTo(cx + 5, cy + 4);
    c.moveTo(cx - 2, cy - 6); c.lineTo(cx - 2, cy + 6); c.stroke();
  } else if (kind === 'laser') {
    c.moveTo(cx, cy - 7); c.lineTo(cx, cy + 7); c.moveTo(cx - 5, cy - 4); c.lineTo(cx - 5, cy + 4); c.moveTo(cx + 5, cy - 4); c.lineTo(cx + 5, cy + 4); c.stroke();
  } else if (kind === 'light') {
    c.moveTo(cx - 10, cy - 5); c.lineTo(cx - 3, cy); c.lineTo(cx - 10, cy + 5); c.moveTo(cx - 1, cy - 5); c.lineTo(cx + 6, cy); c.lineTo(cx - 1, cy + 5); c.stroke();
  } else if (kind === 'energy') {
    c.moveTo(cx + 2, cy - 7); c.lineTo(cx - 4, cy + 1); c.lineTo(cx, cy + 1); c.lineTo(cx - 2, cy + 7); c.lineTo(cx + 4, cy - 1); c.lineTo(cx, cy - 1); c.closePath(); c.fill();
  } else if (kind === 'grow') {
    c.moveTo(cx - 11, cy); c.lineTo(cx + 11, cy);
    c.moveTo(cx - 7, cy - 4); c.lineTo(cx - 11, cy); c.lineTo(cx - 7, cy + 4);
    c.moveTo(cx + 7, cy - 4); c.lineTo(cx + 11, cy); c.lineTo(cx + 7, cy + 4); c.stroke();
  }
  c.restore();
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
  } else if (extra === 'reactor') {
    // 반응로: 육각 격벽 안의 흰 코어
    const cx = w / 2, cy = h / 2;
    c.save(); c.strokeStyle = 'rgba(40,0,0,0.75)'; c.lineWidth = 2;
    c.beginPath();
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; c[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * 9, cy + Math.sin(a) * 7); }
    c.closePath(); c.stroke();
    c.restore();
    const rg = c.createRadialGradient(cx, cy, 0, cx, cy, 8);
    rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.45, '#ffb36b'); rg.addColorStop(1, 'rgba(255,90,43,0)');
    c.fillStyle = rg; c.fillRect(cx - 9, cy - 9, 18, 18);
    c.fillStyle = 'rgba(30,0,0,0.6)'; c.fillRect(4, h / 2 - 0.6, w * 0.25, 1.2); c.fillRect(w * 0.75 - 4, h / 2 - 0.6, w * 0.25, 1.2);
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

// 암흑물질 (8): 흑요석 판, 비스듬한 면, 보라 빛 균열
function paintVoid(c, w, h) {
  const k = 5;
  c.save(); c.shadowColor = VOID; c.shadowBlur = 12;
  chamfer(c, 0, 0, w, h, k); c.fillStyle = '#05030a'; c.fill();
  c.restore();
  let g = c.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#3a2a55'); g.addColorStop(0.35, '#120c1e'); g.addColorStop(0.7, '#1c1330'); g.addColorStop(1, '#07050c');
  chamfer(c, 1, 1, w - 2, h - 2, k - 0.5); c.fillStyle = g; c.fill();
  c.save(); chamfer(c, 1, 1, w - 2, h - 2, k - 0.5); c.clip();
  c.fillStyle = 'rgba(255,255,255,0.07)';
  c.beginPath(); c.moveTo(0, 0); c.lineTo(w * 0.45, 0); c.lineTo(w * 0.3, h); c.lineTo(0, h); c.fill();
  c.strokeStyle = 'rgba(200,160,255,0.18)'; c.lineWidth = 1;
  c.beginPath(); c.moveTo(w * 0.45, 0); c.lineTo(w * 0.3, h); c.moveTo(w * 0.7, 0); c.lineTo(w * 0.62, h); c.stroke();
  // 균열 빛
  c.shadowColor = VOID; c.shadowBlur = 8; c.strokeStyle = '#d6b8ff'; c.lineWidth = 1.2;
  c.beginPath(); c.moveTo(w * 0.18, h * 0.2); c.lineTo(w * 0.36, h * 0.55); c.lineTo(w * 0.5, h * 0.45); c.lineTo(w * 0.66, h * 0.8); c.lineTo(w * 0.84, h * 0.6); c.stroke();
  c.restore();
  c.strokeStyle = VOID; c.lineWidth = 1.2; chamfer(c, 0.6, 0.6, w - 1.2, h - 1.2, k); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 0.8; chamfer(c, 3, 3, w - 6, h - 6, 2.5); c.stroke();
}

// 프리즘 결정 (10): 흰 유리 판 + 대각선 면 (무지개 반사광은 drawBlock에서 움직이며 그림)
function paintPrism(c, w, h) {
  const k = 5;
  c.save(); c.shadowColor = PRISM; c.shadowBlur = 14;
  chamfer(c, 0, 0, w, h, k); c.fillStyle = '#1b2440'; c.fill();
  c.restore();
  let g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#c9d6ff'); g.addColorStop(1, '#5d6aa8');
  chamfer(c, 0, 0, w, h, k); c.fillStyle = g; c.fill();
  const i = 3;
  g = c.createLinearGradient(0, i, w, h - i);
  g.addColorStop(0, '#e8f6ff'); g.addColorStop(0.5, '#a9b8ef'); g.addColorStop(1, '#e6dcff');
  chamfer(c, i, i, w - i * 2, h - i * 2, 3); c.fillStyle = g; c.fill();
  c.save(); chamfer(c, i, i, w - i * 2, h - i * 2, 3); c.clip();
  c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 1;
  c.beginPath();
  for (const fx of [0.2, 0.42, 0.64, 0.86]) { c.moveTo(w * fx, i); c.lineTo(w * fx - h * 0.6, h - i); }
  c.stroke();
  c.restore();
  c.strokeStyle = '#ffffff'; c.lineWidth = 1; chamfer(c, 0.5, 0.5, w - 1, h - 1, k); c.stroke();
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
  const tier = Math.min(bl.maxHp, CFG.maxBlockHp);
  const dmg = 1 - bl.hp / bl.maxHp;
  const w = bl.w, h = bl.h;
  let x = bl.x, y = bl.y;
  if (bl.hitT > 0) { x += rand(-1, 1) * bl.hitT * 12; y += rand(-1, 1) * bl.hitT * 6; }

  ctx.drawImage(blockSprite(bl.special || tier, bl.hue, w, h), x - PAD, y - PAD, w + PAD * 2, h + PAD * 2);
  if (bl.special) {
    // 특수 블록은 테두리가 맥동
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.35 * Math.sin(game.t * 5 + bl.x * 0.05);
    ctx.strokeStyle = SPECIALS[bl.special].color; ctx.lineWidth = 2;
    chamfer(ctx, x - 1.5, y - 1.5, w + 3, h + 3, 6); ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(x, y);

  // 골드 코어: 반짝임
  if (tier === 6 && !bl.special) {
    const a = 0.5 + 0.5 * Math.sin(game.t * 3 + bl.x * 0.1);
    drawSparkle(w * 0.22, h * 0.35, 3, a, '#fffbe6');
    drawSparkle(w * 0.8, h * 0.65, 2.5, 1 - a, '#fffbe6');
  }
  // 플라즈마: 전기 방전
  if (tier === 7 && !bl.special && Math.random() < 0.6) {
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

  // 반응로: 코어가 맥동
  if (tier === 9 && !bl.special) {
    const a = 0.35 + 0.35 * Math.sin(game.t * 6 + bl.x * 0.07);
    ctx.globalCompositeOperation = 'lighter';
    const rg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, 16);
    rg.addColorStop(0, `rgba(255,170,110,${a})`); rg.addColorStop(1, 'rgba(255,60,30,0)');
    ctx.fillStyle = rg; ctx.fillRect(w / 2 - 16, 0, 32, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  // 프리즘: 무지개 반사광이 판 위를 흐름
  if (tier === 10 && !bl.special) {
    ctx.save();
    chamfer(ctx, 2, 2, w - 4, h - 4, 3); ctx.clip();
    ctx.globalCompositeOperation = 'overlay';
    const off = ((game.t * 40 + bl.x) % (w * 2)) - w;
    const g = ctx.createLinearGradient(off, 0, off + w, h);
    ['#ff4f9a', '#ffcf3f', '#4dffc3', '#3fd8ff', '#a35cff', '#ff4f9a'].forEach((col, k, arr) => g.addColorStop(k / (arr.length - 1), col));
    ctx.fillStyle = g; ctx.globalAlpha = 0.85; ctx.fillRect(0, 0, w, h);
    ctx.restore();
    if (Math.random() < 0.04) spawnSparks(bl.x + rand(4, w - 4), bl.y + rand(2, h - 2), '#ffffff', 1, 40);
  }

  // 손상: 어두워지고, 안쪽에서 빛이 새는 금이 단계적으로 늘어남
  if (dmg > 0) {
    chamfer(ctx, 0, 0, w, h, 5);
    ctx.fillStyle = `rgba(0,0,0,${dmg * 0.3})`; ctx.fill();
    const glow = tier === 1 || tier === 10 ? '#ffffff' : tier === 8 ? '#d6b8ff' : tier === 9 ? '#ffb36b' : tier >= 6 ? '#fff3c0' : '#ffc46b';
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
  // 가운데 슬롯은 레이저 충전 게이지 (가득 차면 발사)
  const charge = game.mode === 'play' ? clamp(1 - game.laserT / laserInterval(game.up), 0, 1) : 0;
  const gw = Math.max(sh - 3, (sw - 4) * charge);
  ctx.save(); ctx.shadowColor = trim; ctx.shadowBlur = 10;
  roundRect(p.x - sw / 2 + 2, y + h / 2 - sh / 2 + 1.5, gw, sh - 3, (sh - 3) / 2);
  ctx.fillStyle = charge > 0.92 ? '#ffffff' : trimLight; ctx.fill();
  ctx.restore();

  // 윗면 하이라이트
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(x0 + h * 0.9, y + 1.6, w - h * 1.8, 1);
}

// 크롬 에너지 구체 + 혜성 꼬리
//  관통 블록 효과 중: 하늘색 / 광속: 노란 꼬리 / 관통탄 충전: 공 둘레 링 / 폭발탄: 주황 코어
// 관통 블록 효과 중: 보라·시안 위상 혜성 (잔상, 회전하는 에너지 고리, 방전)
function drawPhaseBall(b) {
  const t = game.t;
  const ending = game.fx.pierceT < 2 && Math.sin(t * 30) > 0;   // 끝나기 2초 전 깜빡임
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // 꼬리: 시안 → 보라 그라데이션 리본
  const tl = b.trail.length;
  ctx.lineCap = 'round';
  for (let i = 1; i < tl; i++) {
    const a = i / tl;
    ctx.strokeStyle = `rgba(${Math.round(170 - 60 * a)},${Math.round(90 + 150 * a)},255,${a * 0.55})`;
    ctx.lineWidth = b.r * 2.6 * a;
    ctx.beginPath(); ctx.moveTo(b.trail[i - 1].x, b.trail[i - 1].y); ctx.lineTo(b.trail[i].x, b.trail[i].y); ctx.stroke();
  }
  // 잔상
  for (let i = 0; i < tl; i += 4) {
    const a = (i + 1) / tl;
    ctx.globalAlpha = a * 0.35;
    ctx.strokeStyle = '#c08bff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(b.trail[i].x, b.trail[i].y, b.r * (0.8 + a * 0.4), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.globalAlpha = ending ? 0.5 : 1;
  // 큰 블룸
  const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 4.2);
  g.addColorStop(0, 'rgba(220,240,255,0.9)'); g.addColorStop(0.3, 'rgba(120,170,255,0.45)'); g.addColorStop(1, 'rgba(150,80,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 4.2, 0, Math.PI * 2); ctx.fill();
  // 원자처럼 도는 에너지 고리 2개
  ctx.lineWidth = 1.6;
  for (let k = 0; k < 2; k++) {
    ctx.strokeStyle = k ? '#c08bff' : '#7fe9ff';
    ctx.beginPath();
    ctx.ellipse(b.x, b.y, b.r * 2.1, b.r * 0.75, t * (k ? -4 : 5) + k * 1.2, 0, Math.PI * 2);
    ctx.stroke();
  }
  // 방전
  if (Math.random() < 0.7) {
    ctx.strokeStyle = 'rgba(230,220,255,0.9)'; ctx.lineWidth = 1;
    const a = Math.random() * Math.PI * 2;
    let x = b.x + Math.cos(a) * b.r, y = b.y + Math.sin(a) * b.r;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let s2 = 0; s2 < 3; s2++) { x += Math.cos(a) * 6 + rand(-4, 4); y += Math.sin(a) * 6 + rand(-4, 4); ctx.lineTo(x, y); }
    ctx.stroke();
  }
  ctx.restore();
  // 백열 코어
  const og = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
  og.addColorStop(0, '#ffffff'); og.addColorStop(0.55, '#dff4ff'); og.addColorStop(1, '#8a6bff');
  ctx.fillStyle = og; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
}

function drawBalls() {
  const passAll = game.fx.pierceT > 0, light = game.fx.lightT > 0;
  const trailRGB = light ? '255,240,120' : passAll ? '170,225,255' : '90,215,255';
  const glow = light ? '#fff36b' : passAll ? '#bfe6ff' : '#50d2ff';
  for (const b of game.balls) {
    if (passAll) { drawPhaseBall(b); continue; }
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

    const bloom = ctx.createRadialGradient(b.x, b.y, b.r * 0.6, b.x, b.y, b.r * (passAll ? 3.4 : 2.6));
    bloom.addColorStop(0, glow + '99'); bloom.addColorStop(1, glow + '00');
    ctx.fillStyle = bloom; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (passAll ? 3.4 : 2.6), 0, Math.PI * 2); ctx.fill();

    const og = ctx.createRadialGradient(b.x - b.r * 0.4, b.y - b.r * 0.45, b.r * 0.1, b.x, b.y, b.r);
    og.addColorStop(0, '#ffffff');
    og.addColorStop(0.45, '#d8e2f0');
    og.addColorStop(1, '#5f6d86');
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#9ff0ff'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r - 0.4, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.ellipse(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.28, b.r * 0.16, -0.6, 0, Math.PI * 2); ctx.fill();

    if (b.pierce > 0 && !passAll && game.mode === 'play') {
      ctx.strokeStyle = '#bfe6ff'; ctx.lineWidth = 1.6;
      const a0 = game.t * 8;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 4, a0, a0 + 1.4); ctx.stroke();
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 4, a0 + Math.PI, a0 + Math.PI + 1.4); ctx.stroke();
      if (b.pierce > 1) {   // 관통 2회 충전: 바깥 고리 하나 더
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 7.5, -a0, -a0 + 1.0); ctx.stroke();
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 7.5, -a0 + Math.PI, -a0 + Math.PI + 1.0); ctx.stroke();
      }
    }
  }
}

function drawBeams() {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (const bm of game.beams) {
    const a = clamp(bm.t / 0.28, 0, 1);
    ctx.globalAlpha = a;
    ctx.strokeStyle = bm.color; ctx.lineWidth = 7 * a;
    ctx.beginPath(); ctx.moveTo(bm.x1, bm.y1); ctx.lineTo(bm.x2, bm.y2); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2 * a;
    ctx.beginPath(); ctx.moveTo(bm.x1, bm.y1); ctx.lineTo(bm.x2, bm.y2); ctx.stroke();
  }
  ctx.restore();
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
    ctx.font = f.big ? `800 15px ${FONT_K}` : `700 13px ${FONT_D}`;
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

  // 왼쪽: 스테이지
  ctx.textAlign = 'left';
  ctx.font = `600 9px ${FONT_D}`;
  ctx.fillStyle = 'rgba(143,233,255,0.6)';
  ctx.fillText('STAGE', 16, 15);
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
  drawEffectChips();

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

// 진행 중인 특수 효과 표시 (상단 바 아래)
function drawEffectChips() {
  const chips = [];
  if (game.fx.pierceT > 0) chips.push([`관통 ${Math.ceil(game.fx.pierceT)}`, SPECIALS.pierce.color]);
  if (game.fx.lightT > 0) chips.push([`광속 ${Math.ceil(game.fx.lightT)}`, SPECIALS.light.color]);
  if (game.fx.growT > 0) chips.push([`확장 ${Math.ceil(game.fx.growT)}`, SPECIALS.grow.color]);
  ctx.font = `700 11px ${FONT_K}`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  let x = FRAME + 8;
  const cy = game.ceil + 9;
  for (const [txt, col] of chips) {
    const tw = ctx.measureText(txt).width + 16;
    chamfer(ctx, x, cy, tw, 18, 4);
    ctx.fillStyle = 'rgba(8,10,24,0.85)'; ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = col; ctx.fillText(txt, x + 8, cy + 9.5);
    x += tw + 6;
  }
  ctx.textBaseline = 'alphabetic';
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
    ctx.fillText(game.stage >= CFG.finalStage ? 'FINAL STAGE' : `STAGE ${game.stage}`, W / 2, H * 0.55 + 4);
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
    ctx.fillText(game.stage >= CFG.finalStage ? 'ALL STAGES CLEAR' : 'STAGE CLEAR', W / 2, H * 0.5);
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
  fitPanels();
}

// 화면이 낮은 기기(태블릿 세로, 오락실 창 등)에서 패널이 잘리지 않도록, 넘치면 패널 전체를 비율대로 줄임
function fitPanels() {
  const wrap = document.getElementById('wrap');
  const availH = wrap.clientHeight * 0.96, availW = wrap.clientWidth * 0.96;
  for (const o of overlays) {
    const ov = document.getElementById(o);
    if (!ov.classList.contains('show')) continue;
    const panel = ov.querySelector('.panel');
    panel.style.zoom = '';
    panel.style.maxHeight = 'none';
    const h = panel.scrollHeight, w = panel.offsetWidth;
    const z = Math.max(0.55, Math.min(1, availH / h, availW / w));
    panel.style.zoom = z < 0.995 ? String(z) : '';
    // 최소 비율로도 넘치면 패널 안에서 스크롤
    panel.style.maxHeight = h * z > availH ? `${Math.floor(availH / z)}px` : '';
  }
}
window.addEventListener('resize', () => fitPanels());
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fitPanels());
function hideOverlays() { showOverlay(null); }

/* ---------- 연구실 ---------- */
let labHistory = [];

// 업그레이드 현재 비용 (특수 블록 추가: 2 → 4 → 6, 레이저 냉각: 5단계부터 2)
function costOf(up) {
  if (up.id === 'specialUp') return up.cost + CFG.specialCostStep * game.up.special;
  if (up.id === 'laserUp') return game.up.laser >= CFG.laserCostHighLv ? 2 : 1;
  return up.cost;
}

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
    case 'laserDmgUp':
      if (u.laserDmg >= CFG.maxLaserDmgLv) return [false, '최대 단계'];
      return [true, ''];
    case 'laserShotUp':
      if (u.laserShot >= 1) return [false, '최대 단계'];
      if (u.laserDmg < CFG.laserShotUnlock) return [false, `레이저 증폭 ${CFG.laserShotUnlock}단계 필요`];
      return [true, ''];
    case 'specialUp':
      if (u.special >= CFG.maxSpecial) return [false, '최대 단계'];
      return [true, ''];
    case 'laserUp':
      if (u.laser >= CFG.maxLaserLv) return [false, '최대 단계'];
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
  if (id === 'laserDmgUp') u.laserDmg++;
  if (id === 'laserShotUp') u.laserShot++;
  if (id === 'specialUp') u.special++;
  if (id === 'laserUp') u.laser++;
}

// 업그레이드 아이콘 (SVG)
const ICONS = {
  grow:   '<path d="M3 12h18M3 12l4-4M3 12l4 4M21 12l-4-4M21 12l-4 4"/>',
  shrink: '<path d="M2 12h7M22 12h-7M9 12l-3-3M9 12l-3 3M15 12l3-3M15 12l3 3"/>',
  slow:   '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  fast:   '<path d="M4 6l7 6-7 6M13 6l7 6-7 6"/>',
  special: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M12 9.5l1 2 2 .3-1.5 1.4.4 2.1-1.9-1-1.9 1 .4-2.1L9 11.8l2-.3z"/>',
  laser:  '<path d="M12 22v-6M8 22l1-6M16 22l-1-6M12 12V2M9 5l3-3 3 3"/>',
  pierce: '<path d="M2 12h17M14 7l5 5-5 5M9 4v16"/>',
  beam:   '<path d="M12 22v-7M12 11V2M8 6l4-4 4 4"/><circle cx="12" cy="13" r="2"/>',
  beams:  '<path d="M8 22V10M16 22V10M8 6V2M16 6V2M5 5l3-3 3 3M13 5l3-3 3 3"/>',
  blast:  '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3"/>',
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
  if (id === 'laserDmgUp') return [`피해 ${laserDamage(u)}`, pips(u.laserDmg, CFG.maxLaserDmgLv)];
  if (id === 'laserShotUp') return [`${laserShots(u)}발`, pips(u.laserShot, 1)];
  if (id === 'specialUp') return [`${u.special} / ${CFG.maxSpecial}`, pips(u.special, CFG.maxSpecial)];
  if (id === 'laserUp') return [`${laserInterval(u).toFixed(1)}초`, pips(u.laser, CFG.maxLaserLv)];
  return ['', ''];
}

function buy(id) {
  const up = UPGRADES.find((x) => x.id === id);
  const [ok] = canBuy(id);
  if (!ok) { Sfx.play('deny'); return; }
  const cost = costOf(up);
  if (game.energy < cost) {
    const el = document.querySelector('.energy');
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    Sfx.play('deny');
    return;
  }
  labHistory.push({ up: { ...game.up }, energy: game.energy });
  game.energy -= cost;
  applyUpgrade(id);
  Sfx.play(cost >= 5 ? 'buyBig' : 'buy');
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
  Sfx.music('lab');
  labHistory = [];
  renderLab();
  showOverlay('lab');
}

function renderLab() {
  requestAnimationFrame(fitPanels);
  const next = game.stage + 1;
  const u = game.up;
  const base = { paddle: 0, speed: 0 };
  document.getElementById('labSub').textContent = `스테이지 ${game.stage} 클리어 · 다음 목적지 스테이지 ${next}`;
  document.getElementById('labEnergy').textContent = game.energy;

  const pw = calcPaddleW(next, u), pwBase = calcPaddleW(next, { ...u, ...base });
  const sp = calcSpeed(next, u), spBase = calcSpeed(next, { ...u, ...base });
  const mult = calcMult(u);
  const diff = (v, b, invert) => {
    const d = Math.round(v - b);
    if (d === 0) return ['기본값', ''];
    const good = invert ? d < 0 : d > 0;
    return [`기본 ${Math.round(b)} 대비 ${d > 0 ? '+' : '−'}${Math.abs(d)}`, good ? 'good' : 'bad'];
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
    `<span class="fc-title">스테이지 ${next} 예보</span>` +
    [
      ['기본 바 길이', Math.round(stageBasePaddle(next))],
      ['기본 공 속도', Math.round(stageBaseSpeed(next))],
      ['최대 장갑', `<b>${stageMaxHp(next)}</b>등급`],
      ['함선 레이저', `${laserInterval(u).toFixed(1)}초마다 피해 ${laserDamage(u)}${laserShots(u) > 1 ? ` × ${laserShots(u)}발` : ''}`],
      ['특수 블록', `${stageSpecialCount(next) + u.special}개`],
    ].map(([k, v]) => `<span class="fc-item">${k} <em>${v}</em></span>`).join('');

  const cards = document.getElementById('labCards');
  cards.innerHTML = UPGRADES.map((up) => {
    const [ok, why] = canBuy(up.id);
    const cost = costOf(up);
    const afford = game.energy >= cost;
    const [lvTxt, track] = levelInfo(up.id);
    const tag = up.type === 'risk' ? '<span class="tag">RISK</span>' : up.type === 'major' ? '<span class="tag">CORE</span>' : '';
    return `
      <div class="card ${up.type} ${!ok && /필요/.test(why) ? 'locked' : ''}">
        <div class="top"><span class="badge">${svg(up.icon)}</span><div><div class="name">${up.name}${tag}</div><div class="desc">${up.desc.split('\n').map((t, i) => `<span class="${i ? 'd2' : 'd1'}">${t}</span>`).join('')}</div></div></div>
        <div class="lvrow">${track}<span class="lv">${lvTxt}</span></div>
        <button class="btn buy" data-id="${up.id}" ${ok && afford ? '' : 'disabled'}>${svg('bolt', 'b')} ${cost}</button>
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
  game.score = 0; game.scoreF = 0;
  game.lives = CFG.startLives;
  game.energy = 0;
  game.up = newUpgrades();
  game.cheated = false;
  game.god = false;
  game.paddle.x = W / 2; game.paddle.targetX = W / 2;
  hideOverlays();
  startStage();
}

document.getElementById('startForm').addEventListener('submit', (e) => {
  e.preventDefault();
  Sfx.unlock();
  if (!Ranking.takeNick()) return;
  document.activeElement && document.activeElement.blur();
  Sfx.play('launch');
  newGame();
});
document.getElementById('btnRetry').addEventListener('click', newGame);
document.getElementById('btnTitle').addEventListener('click', () => { hideOverlays(); game.mode = 'title'; Sfx.music('title'); showOverlay('title'); Ranking.load(); });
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
  const m = document.getElementById('btnMusic');
  m.classList.toggle('off', !Sfx.isMusicOn());
  m.title = Sfx.isMusicOn() ? '배경음악 끄기 (B)' : '배경음악 켜기 (B)';
  m.setAttribute('aria-pressed', String(Sfx.isMusicOn()));
}
document.getElementById('btnMusic').addEventListener('click', (e) => {
  Sfx.unlock(); Sfx.toggleMusic(); updateMuteBtn(); Sfx.play('click');
  e.currentTarget.blur();
});
document.getElementById('btnMute').addEventListener('click', (e) => {
  Sfx.unlock(); Sfx.toggleMute(); updateMuteBtn(); Sfx.play('click');
  e.currentTarget.blur();
});
// 모든 버튼 클릭 시 오디오 활성화
document.addEventListener('pointerdown', () => Sfx.unlock(), true);
document.addEventListener('keydown', () => Sfx.unlock(), true);
Sfx.music('title'); // 첫 클릭·키 입력 때 소리가 켜지면서 타이틀 음악 시작
updateMuteBtn();

document.getElementById('bestScore').textContent = game.best.toLocaleString();

/* ---------- 온라인 랭킹 (Supabase) ----------
 * 테이블 public.cosmic_ranking (nickname 고유, score). 누구나 읽기만 가능 (RLS).
 * 등록은 cosmic_submit 함수로만: 같은 닉네임은 더 높은 점수일 때만 갱신돼 닉네임당 최고 기록 하나만 남음.
 * 아래 키는 공개용(publishable) 키라서 페이지에 넣어도 됩니다. */
const Ranking = (() => {
  const BASE = 'https://mmkkbcdmeskwqnppwwiq.supabase.co/rest/v1';
  const URL = BASE + '/cosmic_ranking';
  const KEY = 'sb_publishable_-S2JA3OLbPDFqUEW_0lzpw_rvQ-G5Sh';
  const TOP = 15;
  const headers = { apikey: KEY, 'Content-Type': 'application/json' };
  const list = document.getElementById('rankList');
  const status = document.getElementById('rankStatus');
  const nameIn = document.getElementById('nickName');
  const nickMsg = document.getElementById('nickMsg');
  const NICK_HINT = nickMsg.textContent;
  const msg = document.getElementById('rankMsg');
  let nick = '', lastMine = null, seq = 0;

  try { nameIn.value = localStorage.getItem('cosmicNick') || ''; } catch {}
  nameIn.addEventListener('input', () => { nickMsg.textContent = NICK_HINT; nickMsg.className = 'nick-msg'; });

  // 출격 전에 닉네임 확정 (비어 있으면 출격 막음)
  function takeNick() {
    const v = nameIn.value.trim().slice(0, 12);
    if (!v) {
      nickMsg.textContent = '닉네임을 입력해야 출격할 수 있어요.';
      nickMsg.className = 'nick-msg bad';
      nameIn.focus();
      return false;
    }
    nick = nameIn.value = v;
    try { localStorage.setItem('cosmicNick', v); } catch {}
    return true;
  }

  async function req(path, opt = {}) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const r = await fetch(URL + path, { ...opt, headers: { ...headers, ...(opt.headers || {}) }, signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r;
    } finally { clearTimeout(timer); }
  }

  function render(rows) {
    list.replaceChildren(...Array.from({ length: TOP }, (_, i) => {
      const row = rows[i];
      const li = document.createElement('li');
      if (i < 3) li.className = 'top' + (i + 1);
      const rk = document.createElement('span'); rk.className = 'rk'; rk.textContent = i + 1;
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = row ? row.nickname : '—';
      const sc = document.createElement('span'); sc.className = 'sc'; sc.textContent = row ? Number(row.score).toLocaleString() : '';
      if (!row) li.classList.add('empty');
      if (row && lastMine && row.nickname === lastMine.nickname && row.score === lastMine.score) li.classList.add('mine');
      li.append(rk, nm, sc);
      return li;
    }));
  }

  async function load() {
    status.textContent = '불러오는 중…';
    try {
      const r = await req(`?select=nickname,score&order=score.desc,created_at.asc&limit=${TOP}`);
      const rows = await r.json();
      render(rows);
      status.textContent = rows.length ? '' : '아직 기록이 없어요. 첫 번째 주인공이 되어 보세요!';
      return rows;
    } catch {
      render([]);
      status.textContent = '랭킹 서버에 연결할 수 없어요.';
      return null;
    }
  }

  // 게임이 끝나면 출격 때 정한 닉네임으로 자동 등록 (닉네임당 최고 점수만 남음)
  async function submit(score, cheated) {
    const my = ++seq;
    msg.className = 'rank-msg';
    if (cheated) { msg.textContent = '관리자 모드를 사용한 기록은 랭킹에 등록할 수 없어요.'; return; }
    if (!nick || score <= 0) { msg.textContent = ''; return; }
    msg.textContent = `${nick} 님의 기록을 등록하는 중…`;
    try {
      const r = await rpc('cosmic_submit', { p_nickname: nick, p_score: score });
      if (my !== seq) return;
      lastMine = { nickname: nick, score: Number(r.best) };
      const best = Number(r.best).toLocaleString();
      if (r.previous == null) msg.textContent = `${nick} 님 첫 기록 등록! 현재 ${r.rank}위입니다.`;
      else if (r.improved) msg.textContent = `${nick} 님 최고 기록 갱신! 현재 ${r.rank}위입니다.`;
      else msg.textContent = `${nick} 님의 최고 기록 ${best}점이 그대로 남아요. (현재 ${r.rank}위)`;
      msg.className = 'rank-msg good';
      load();
    } catch {
      if (my !== seq) return;
      msg.textContent = '랭킹 서버에 연결하지 못해 기록을 등록하지 못했어요.';
      msg.className = 'rank-msg bad';
    }
  }

  // ---- 호스트 전용: 서버의 PIN 확인 함수(cosmic_host_*)를 거쳐서만 삭제됨 ----
  async function rpc(name, body) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch(`${BASE}/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(body), signal: ctl.signal });
      if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
      return r.json();
    } finally { clearTimeout(timer); }
  }
  async function fetchTop() {
    const r = await req(`?select=id,nickname,score,created_at&order=score.desc,created_at.asc&limit=${TOP}`);
    return r.json();
  }
  const host = {
    check: (pin) => rpc('cosmic_host_check', { p_pin: pin }),
    remove: (pin, id) => rpc('cosmic_host_delete', { p_pin: pin, p_id: id }),
    clear: (pin) => rpc('cosmic_host_clear', { p_pin: pin }),
  };

  load();
  return { load, takeNick, submit, fetchTop, host };
})();

/* ---------- 관리자 모드 (호스트 주소로 열었을 때만: ` 키 또는 오른쪽 위 렌치 버튼) ---------- */
const HOST_MODE = (() => {
  try {
    const q = new URLSearchParams(location.search);
    return q.has('host') || location.hash.replace('#', '').toLowerCase() === 'host';
  } catch { return false; }
})();
const Admin = (() => {
  const el = document.getElementById('admin');
  const UP_ROWS = [
    ['paddle', '바 길이 단계', CFG.paddleLvMin, CFG.paddleLvMax],
    ['speed', '공 속도 단계', CFG.speedLvMin, CFG.speedLvMax],
    ['balls', '공 개수', 1, CFG.maxBalls],
    ['power', '공 파워', 1, CFG.maxPower],
    ['special', '특수 블록 추가', 0, CFG.maxSpecial],
    ['laser', '레이저 냉각', 0, CFG.maxLaserLv],
    ['laserDmg', '레이저 증폭', 0, CFG.maxLaserDmgLv],
    ['laserShot', '레이저 발사 +1', 0, 1],
  ];

  function mark() { game.cheated = true; }

  /* 랭킹 관리: 서버에 저장된 호스트 PIN을 알아야 삭제 가능 (관리자 버튼을 숨기는 것만으로는 보안이 안 되므로) */
  const esc = (v) => String(v).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const rk = { pin: '', unlocked: false, rows: null, msg: '', bad: false, busy: false, arm: null };
  try { rk.pin = sessionStorage.getItem('cosmicHostPin') || ''; rk.unlocked = !!rk.pin; } catch {}

  function renderRank() {
    const box = document.getElementById('adRank');
    if (!box) return;
    const msg = rk.msg ? `<p class="rk-msg ${rk.bad ? 'bad' : ''}">${esc(rk.msg)}</p>` : '';
    if (!rk.unlocked) {
      box.innerHTML = `
        <h4>랭킹 관리</h4>
        <div class="row">
          <input id="adPin" type="password" placeholder="호스트 PIN" autocomplete="off" value="${esc(rk.pin)}" />
          <button class="go" data-a="rkUnlock" ${rk.busy ? 'disabled' : ''}>잠금 해제</button>
        </div>${msg}`;
      return;
    }
    const rows = rk.rows;
    const list = !rows ? '<p class="rk-msg">불러오는 중…</p>'
      : !rows.length ? '<p class="rk-msg">등록된 기록이 없어요.</p>'
      : `<ol class="rk-list">${rows.map((r, i) => `
          <li><span class="n">${i + 1}</span><span class="nm">${esc(r.nickname)}</span><span class="sc">${Number(r.score).toLocaleString()}</span>
          <button data-a="rkDel" data-k="${Number(r.id)}" class="${rk.arm === String(r.id) ? 'danger' : ''}" ${rk.busy ? 'disabled' : ''}>${rk.arm === String(r.id) ? '정말 삭제' : '삭제'}</button></li>`).join('')}</ol>`;
    box.innerHTML = `
      <h4>랭킹 관리 <span class="sub-h">TOP ${rows ? rows.length : ''}</span></h4>
      ${list}${msg}
      <div class="grid">
        <button data-a="rkReload" ${rk.busy ? 'disabled' : ''}>새로고침</button>
        <button data-a="rkClear" class="${rk.arm === 'all' ? 'danger' : ''}" ${rk.busy || !rows || !rows.length ? 'disabled' : ''}>${rk.arm === 'all' ? '정말 전체 삭제' : '전체 삭제'}</button>
        <button data-a="rkLock">잠금</button>
      </div>`;
  }
  const LOCK_MSG = 'PIN을 여러 번 틀려 10분 동안 잠겼어요. 잠시 후 다시 시도해 주세요.';
  function setRankMsg(text, bad = false) { rk.msg = text; rk.bad = bad; }
  async function rankReload() {
    rk.rows = null; renderRank();
    try { rk.rows = await Ranking.fetchTop(); }
    catch { rk.rows = []; setRankMsg('랭킹 서버에 연결할 수 없어요.', true); }
    renderRank();
  }
  async function rankAct(a, k) {
    if (rk.busy) return;
    if (a === 'rkLock') {
      rk.unlocked = false; rk.pin = ''; rk.rows = null; rk.arm = null; setRankMsg('');
      try { sessionStorage.removeItem('cosmicHostPin'); } catch {}
      renderRank(); return;
    }
    if (a === 'rkReload') { rk.arm = null; rankReload(); return; }
    // 삭제는 두 번 눌러야 실행
    const target = a === 'rkClear' ? 'all' : a === 'rkDel' ? String(k) : null;
    if (target && rk.arm !== target) { rk.arm = target; renderRank(); return; }
    rk.busy = true; rk.arm = null; setRankMsg('');
    let reload = false;
    try {
      if (a === 'rkUnlock') {
        const pin = (document.getElementById('adPin')?.value || '').trim();
        rk.pin = pin;
        setRankMsg('확인 중…'); renderRank();
        const st = await Ranking.host.check(pin);
        if (st === 1) {
          rk.unlocked = true; setRankMsg(''); reload = true;
          try { sessionStorage.setItem('cosmicHostPin', pin); } catch {}
        } else setRankMsg(st === 2 ? LOCK_MSG : 'PIN이 맞지 않아요. (5번 틀리면 10분 잠김)', true);
      } else if (a === 'rkDel') {
        const n = await Ranking.host.remove(rk.pin, Number(k));
        if (n < 0) throw { pin: n };
        setRankMsg('기록을 삭제했어요.'); reload = true;
      } else if (a === 'rkClear') {
        const n = await Ranking.host.clear(rk.pin);
        if (n < 0) throw { pin: n };
        setRankMsg(`기록 ${n}개를 모두 삭제했어요.`); reload = true;
      }
    } catch (e) {
      const pinBad = e && e.pin < 0;
      setRankMsg(!pinBad ? '서버에 연결할 수 없어요.' : e.pin === -2 ? LOCK_MSG : 'PIN이 맞지 않아요. 다시 잠금 해제해 주세요.', true);
      if (pinBad) { rk.unlocked = false; try { sessionStorage.removeItem('cosmicHostPin'); } catch {} }
    } finally {
      rk.busy = false;
    }
    if (reload && rk.unlocked) { await rankReload(); Ranking.load(); } else renderRank();
  }

  // 업그레이드 변경을 진행 중인 스테이지에 바로 반영
  function applyLive() {
    game.speed = calcSpeed(game.stage, game.up);
    game.paddle.baseW = calcPaddleW(game.stage, game.up);
    game.mult = calcMult(game.up);
    game.laserT = Math.min(game.laserT, laserInterval(game.up));
    for (const b of game.balls) b.pierce = game.up.pierce;
    for (const b of game.balls) if (b.vx || b.vy) normalizeVelocity(b);
    if (game.mode === 'serve') serve();
    if (game.mode === 'lab') renderLab();
  }

  function goStage(n) {
    mark();
    game.stage = clamp(Math.round(n) || 1, 1, CFG.finalStage);
    if (game.mode === 'title' || game.mode === 'over') {
      game.score = 0; game.scoreF = 0;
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
    for (let i = 1; i <= CFG.finalStage; i++) {
      rows.push(`<tr class="${i === st ? 'cur' : ''}" data-stage="${i}">
        <td>${i}</td><td>${Math.round(stageBaseSpeed(i))}</td><td>${Math.round(stageBasePaddle(i))}</td>
        <td>${stageMaxHp(i)}</td><td>${stageRows(i)}</td><td>${Math.round(stageToughChance(i) * 100)}%</td></tr>`);
    }
    el.innerHTML = `
      <header><b>관리자 모드</b><span class="hint">열려 있는 동안 게임 정지</span><button class="x" data-a="close" aria-label="닫기">×</button></header>

      <section>
        <h4>스테이지 이동</h4>
        <div class="row">
          <button data-a="stage-" aria-label="이전 스테이지">−</button>
          <input id="adStage" type="number" min="1" max="${CFG.finalStage}" value="${st}" />
          <button data-a="stage+" aria-label="다음 스테이지">+</button>
          <button class="go" data-a="go">이 스테이지 시작</button>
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
        <h4>특수 블록 시험 (무작위 블록 1개를 바꿈)</h4>
        <div class="grid sp">
          ${Object.keys(SPECIALS).map((k) => `<button data-a="sp" data-k="${k}" style="border-color:${SPECIALS[k].color};color:${SPECIALS[k].color}">${SPECIALS[k].name}</button>`).join('')}
          <button data-a="laserNow">레이저 발사</button>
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

      <section id="adRank"></section>

      <section>
        <h4>현재 적용값 · 스테이지 ${st}</h4>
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
        <h4>스테이지별 기본값 (행을 누르면 이동)</h4>
        <div class="scroll">
          <table>
            <thead><tr><th>스테이지</th><th>공 속도</th><th>바 길이</th><th>최대 체력</th><th>최대 줄</th><th>장갑 확률</th></tr></thead>
            <tbody>${rows.join('')}</tbody>
          </table>
        </div>
      </section>
    `;
    renderRank();
  }

  function act(a, k) {
    const inp = document.getElementById('adStage');
    switch (a) {
      case 'close': close(); return;
      case 'stage-': inp.value = Math.max(1, (+inp.value || 1) - 1); return;
      case 'stage+': inp.value = Math.min(CFG.finalStage, (+inp.value || 1) + 1); return;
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
      case 'sp': {
        const pool = game.blocks.filter((b) => b.alive && !b.special);
        if ((game.mode === 'serve' || game.mode === 'play') && pool.length) {
          mark();
          makeSpecial(pool[Math.floor(Math.random() * pool.length)], k);
        }
        break;
      }
      case 'laserNow':
        if (game.mode === 'serve' || game.mode === 'play') { mark(); fireLaser(laserShots(game.up), laserDamage(game.up)); }
        break;
      case 'reset':
        mark();
        game.up = newUpgrades();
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
    if (b && b.dataset.a.startsWith('rk')) { Sfx.play('click'); rankAct(b.dataset.a, b.dataset.k); return; }
    if (b) act(b.dataset.a, b.dataset.k);
  });
  el.addEventListener('keydown', (e) => {
    if (e.target.id === 'adStage' && e.key === 'Enter') { goStage(+e.target.value); render(); }
    if (e.target.id === 'adPin' && e.key === 'Enter') { e.preventDefault(); rankAct('rkUnlock'); }
    if (e.key === 'Escape' || e.code === 'Backquote') { e.preventDefault(); close(); }
  });

  function open() {
    game.adminOpen = true; render(); el.classList.add('show');
    if (rk.unlocked) rankReload();
  }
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
  // 관리자 모드는 주소에 host 를 붙여 연 경우에만 사용 가능 (예: index.html?host 또는 주소 끝에 #host)
  // 일반 접속에서는 버튼·단축키가 모두 사라짐. 랭킹 삭제는 이와 별개로 서버에서 PIN을 확인함
  setAllowed(HOST_MODE);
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

// 디버그용 (호스트 주소로 열었을 때만 콘솔에서 game 확인 가능)
if (HOST_MODE) window.__game = game;
