/* 아기 거북 모으기 — 게임 본체
 * 거북 데이터(생김새·스펙·필살기)는 js/species.js 에 있다.
 */
(function () {
  "use strict";

  var SPECIES = window.TURTLE_SPECIES || [];
  var BY_ID = {};
  SPECIES.forEach(function (s, i) { s.index = i; BY_ID[s.id] = s; });

  var GAME_TIME = 60;
  var BABY_COUNT = 6;
  var COMBO_WINDOW = 4;
  var WAVE_LABEL = ["", "보통", "조금 어려움", "어려움", "극상"];
  var ITEM_INFO = {
    petal: { name: "꽃잎 폭탄", desc: "주변 가재 기절" },
    leaf: { name: "나뭇잎 유도탄", desc: "가재를 쫓아가 기절" },
    shield: { name: "연꽃 방패", desc: "한 번 막아줘" }
  };

  /* ---------------- 저장: 고른 거북, 최고 기록 ---------------- */
  var SAVE_KEY = "turtle-dream:save:v1";
  var save = { selected: SPECIES[0].id, record: { score: 0, count: 0, sp: "" } };
  try {
    var raw = window.localStorage.getItem(SAVE_KEY);
    var loaded = raw ? JSON.parse(raw) : null;
    if (loaded && typeof loaded === "object") {
      if (typeof loaded.selected === "string" && BY_ID[loaded.selected]) save.selected = loaded.selected;
      if (loaded.record && typeof loaded.record.score === "number") save.record = loaded.record;
    }
  } catch (e) { /* 저장소를 못 쓰면 이번 접속 동안만 기억한다 */ }
  function writeSave() {
    try { window.localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ }
  }

  /* ---------------- DOM ---------------- */
  function $(id) { return document.getElementById(id); }
  var canvas = $("game");
  var stage = $("stage");
  var mainCtx = canvas.getContext("2d");
  var ctx = mainCtx; // 도감·선택 카드의 작은 캔버스를 그릴 때 잠깐 바꿔 쓴다

  var timeChip = $("timeChip"), timeVal = $("timeVal"), timeBar = $("timeBar");
  var countVal = $("countVal"), scoreVal = $("scoreVal"), bestVal = $("bestVal");
  var slowPill = $("slowPill"), statusPill = $("statusPill");
  var heartsVal = $("heartsVal"), armorVal = $("armorVal"), waveVal = $("waveVal");
  var comboPill = $("comboPill"), comboVal = $("comboVal"), comboBar = $("comboBar");
  var itemBtn = $("itemBtn");
  var skillBtn = $("skillBtn"), skillName = $("skillName"), skillGauge = $("skillGauge"), skillSub = $("skillSub");
  var joystick = $("joystick"), joystickKnob = $("joystickKnob");
  var startOverlay = $("startOverlay"), endOverlay = $("endOverlay"), startBest = $("startBest");
  var picker = $("picker"), pickInfo = $("pickInfo");
  var codexEl = $("codex"), codexGrid = $("codexGrid"), codexCount = $("codexCount");
  var codexDetail = $("codexDetail"), detailBody = $("detailBody");

  /* ---------------- 상태 ---------------- */
  var W = 800, H = 520; // 캔버스 CSS 픽셀 크기
  var state = "ready"; // ready | playing | done
  var timeLeft = GAME_TIME;
  var score = 0, collected = 0;
  var elapsed = 0, runTime = 0;
  var goldenTimer = 0; // 다음 황금 아기까지 남은 초
  var shake = 0;
  var wave = 1, hearts = 3;
  var combo = 0, comboTimer = 0;
  var invuln = 0, hurtFlash = 0;
  var itemHeld = null, itemOnField = null, itemTimer = 6, shieldOn = false;
  var announcedLeaf = false, announcedShield = false;
  var run = newRun();

  var player = {
    x: 400, y: 300, angle: -Math.PI / 2, r: 34, walk: 0, moving: 0, inPuddle: false,
    sp: BY_ID[save.selected], armorHits: 0, eatCd: 0
  };
  var skill = { gauge: 0, active: null, t: 0, ringT: 0 };

  var babies = [];
  var golden = null;
  var flyers = [];      // 바구니로 날아가는 아기
  var floaters = [];    // 떠오르는 글자
  var sparkles = [];
  var ripples = [];
  var crabs = [];       // 가재 (변수 이름은 예전 그대로)
  var projectiles = []; // 나뭇잎 유도탄
  var shockwaves = [];  // 꽃잎 폭탄 파동
  var rings = [];       // 연못의 부름 물결
  var trail = [];       // 미끄럼 질주 잔상
  var jaws = [];        // 한입 물기 턱
  var babyQueue = [];   // 가재에게 잡힌 아기가 다시 나타나기까지
  var crabQueue = [];   // 잡아먹힌 가재가 다시 나타나기까지
  var huntRot = 0, huntRotT = 6;

  function newRun() {
    return { golden: 0, stuns: 0, eaten: 0, lost: 0, maxCombo: 0, skills: 0 };
  }

  // 물웅덩이 (W/H 비율 좌표)
  var puddles = [
    { fx: 0.20, fy: 0.74, frx: 0.155, fry: 0.115, seed: 1.7 },
    { fx: 0.80, fy: 0.26, frx: 0.145, fry: 0.105, seed: 4.2 },
    { fx: 0.63, fy: 0.80, frx: 0.105, fry: 0.080, seed: 2.9 }
  ];

  function seededRand(seed) {
    var s = seed;
    return function () {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }
  var decor = [];
  (function () {
    var rnd = seededRand(20261212);
    var i;
    for (i = 0; i < 90; i++) decor.push({ kind: "grass", fx: rnd(), fy: rnd(), s: 0.7 + rnd() * 0.8, lean: rnd() * 0.6 - 0.3 });
    for (i = 0; i < 26; i++) decor.push({ kind: "flower", fx: rnd(), fy: rnd(), s: 0.8 + rnd() * 0.7, hue: Math.floor(rnd() * 4) });
    for (i = 0; i < 14; i++) decor.push({ kind: "pebble", fx: rnd(), fy: rnd(), s: 0.6 + rnd() * 1.1 });
    for (i = 0; i < 22; i++) decor.push({ kind: "firefly", fx: rnd(), fy: rnd(), s: 0.6 + rnd() * 0.9, ph: rnd() * Math.PI * 2 });
  })();

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function unit() { return clamp(Math.min(W, H) / 520, 0.72, 1.15); }
  function angleDiff(a, b) {
    var d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }
  function stats() { return player.sp.play; }

  function puddleAt(x, y) {
    for (var i = 0; i < puddles.length; i++) {
      var p = puddles[i];
      var dx = (x - p.fx * W) / (p.frx * W);
      var dy = (y - p.fy * H) / (p.fry * H);
      if (dx * dx + dy * dy < 1) return p;
    }
    return null;
  }

  function spawnBaby(isGolden) {
    var r = (isGolden ? 19 : 15 + Math.random() * 4) * unit();
    var x = W / 2, y = H / 2, tries = 0;
    do {
      x = 40 + Math.random() * (W - 80);
      y = 40 + Math.random() * (H - 80);
      tries++;
    } while (tries < 40 && (dist2(x, y, player.x, player.y) < 150 * 150 || puddleAt(x, y)));
    return {
      x: x, y: y, r: r,
      angle: Math.random() * Math.PI * 2,
      speed: (isGolden ? 58 : 36 + Math.random() * 28) * unit() * (1 + (wave - 1) * 0.16),
      turn: 0.6 + Math.random() * 1.6,
      walk: Math.random() * 10,
      pop: 0,
      golden: !!isGolden,
      life: isGolden ? 7 : Infinity
    };
  }

  function spawnCrab() {
    // 플레이어와 먼 가장자리에서 들어온다
    var edge = Math.floor(Math.random() * 4);
    var x = edge === 0 ? -30 : edge === 1 ? W + 30 : Math.random() * W;
    var y = edge === 2 ? -30 : edge === 3 ? H + 30 : Math.random() * H;
    if (dist2(x, y, player.x, player.y) < 220 * 220) { x = W - x; y = H - y; }
    return {
      x: x, y: y, r: 27 * unit(),
      angle: Math.atan2(player.y - y, player.x - x),
      walk: Math.random() * 10, stun: 0, grazeCd: 0,
      wobble: Math.random() * Math.PI * 2,
      hunt: false, eatPause: 0
    };
  }

  function spawnItem() {
    var pool = ["petal", "petal"];
    if (score >= 1000) pool.push("leaf", "leaf");
    if (score >= 2500 && !shieldOn) pool.push("shield");
    var kind = pool[Math.floor(Math.random() * pool.length)];
    var x = W / 2, y = H / 2, tries = 0;
    do {
      x = 56 + Math.random() * (W - 112);
      y = 56 + Math.random() * (H - 112);
      tries++;
    } while (tries < 40 && (dist2(x, y, player.x, player.y) < 130 * 130 || puddleAt(x, y)));
    itemOnField = { kind: kind, x: x, y: y, r: 21 * unit(), pop: 0, life: 12 };
    floaters.push({ x: x, y: y - 34, text: ITEM_INFO[kind].name + " 등장!", t: 0, gold: true });
  }

  function resetField() {
    player.x = W / 2;
    player.y = H * 0.55;
    player.angle = -Math.PI / 2;
    player.r = 34 * unit();
    babies = [];
    for (var i = 0; i < BABY_COUNT; i++) babies.push(spawnBaby(false));
    golden = null;
    crabs = [];
    flyers = []; floaters = []; sparkles = []; ripples = [];
    projectiles = []; shockwaves = [];
    rings = []; trail = []; jaws = [];
    babyQueue = []; crabQueue = [];
    itemOnField = null;
  }

  /* ---------------- 크기 ---------------- */
  function resize() {
    var nw = Math.max(280, stage.clientWidth);
    var nh = Math.max(320, stage.clientHeight);
    if (Math.abs(nw - W) > 1 || Math.abs(nh - H) > 1) {
      var sx = nw / W, sy = nh / H;
      player.x *= sx; player.y *= sy;
      babies.forEach(function (b) { b.x *= sx; b.y *= sy; });
      crabs.forEach(function (c) { c.x *= sx; c.y *= sy; });
      if (golden) { golden.x *= sx; golden.y *= sy; }
      if (itemOnField) { itemOnField.x *= sx; itemOnField.y *= sy; }
      W = nw; H = nh;
      player.r = 34 * unit();
    }
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    mainCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
  window.addEventListener("resize", resize);
  window.addEventListener("load", resize);
  resize();
  resetField();

  /* ---------------- 소리 (작게, 없어도 됨) ---------------- */
  var audioCtx = null;
  function ensureAudio() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
    } catch (e) { audioCtx = null; }
  }
  function pop(gold) {
    if (!audioCtx) return;
    var t = audioCtx.currentTime;
    var notes = gold ? [880, 1174.7, 1568] : [620 + Math.random() * 140];
    notes.forEach(function (f, i) {
      var o = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(f, t + i * 0.07);
      o.frequency.exponentialRampToValueAtTime(f * 1.5, t + i * 0.07 + 0.09);
      g.gain.setValueAtTime(0.0001, t + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.07 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.07 + 0.16);
      o.connect(g).connect(audioCtx.destination);
      o.start(t + i * 0.07);
      o.stop(t + i * 0.07 + 0.18);
    });
  }
  function tone(freq, dur, type, vol, slideTo) {
    if (!audioCtx) return;
    var t = audioCtx.currentTime;
    var o = audioCtx.createOscillator();
    var g = audioCtx.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.1, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }

  /* ---------------- 입력 ---------------- */
  var keys = {};
  // 컨트롤 패드는 게임 화면 아래에 있어서 엄지가 거북을 가리지 않는다
  var joy = { active: false, id: null, dx: 0, dy: 0, mag: 0 };
  var codexOpen = false;

  window.addEventListener("keydown", function (e) {
    var k = (e.key || "").toLowerCase();
    if (codexOpen) {
      if (k === "escape") {
        e.preventDefault();
        if (!codexDetail.hidden) hideDetail(); else closeCodex();
      }
      return;
    }
    var onControl = e.target && e.target.closest && e.target.closest("button, summary, a, input, select, textarea");
    if (state === "playing") {
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].indexOf(k) >= 0) e.preventDefault();
      keys[k] = true;
      if (k === " " && !e.repeat) useItem();
      if ((k === "e" || k === "shift") && !e.repeat) useSkill();
      return;
    }
    if (state === "ready" && !onControl && (k === "arrowleft" || k === "arrowright")) {
      e.preventDefault();
      cyclePick(k === "arrowleft" ? -1 : 1);
      return;
    }
    if ((k === "enter" || k === " ") && !onControl) {
      e.preventDefault();
      startGame();
    }
  });
  window.addEventListener("keyup", function (e) { keys[(e.key || "").toLowerCase()] = false; });
  // 다른 창으로 가면 눌려 있던 키를 놓은 것으로 친다 (거북이 혼자 계속 걷지 않게)
  window.addEventListener("blur", function () { keys = {}; resetJoy(); });

  function updateJoy(e) {
    var rect = joystick.getBoundingClientRect();
    var cx = rect.left + rect.width / 2;
    var cy = rect.top + rect.height / 2;
    var maxR = rect.width / 2 - 28; // 손잡이가 움직이는 반지름
    var dx = e.clientX - cx;
    var dy = e.clientY - cy;
    var d = Math.hypot(dx, dy);
    if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; d = maxR; }
    joy.mag = maxR > 0 ? d / maxR : 0;
    if (d > 0.001) { joy.dx = dx / d; joy.dy = dy / d; } else { joy.dx = 0; joy.dy = 0; }
    joystickKnob.style.transform = "translate(" + dx + "px," + dy + "px)";
  }
  function resetJoy() {
    joy.active = false; joy.id = null;
    joy.dx = 0; joy.dy = 0; joy.mag = 0;
    joystick.classList.remove("active");
    joystickKnob.style.transform = "translate(0px,0px)";
  }
  joystick.addEventListener("pointerdown", function (e) {
    if (joy.active) return;
    joy.active = true; joy.id = e.pointerId;
    joystick.classList.add("active");
    try { joystick.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    updateJoy(e);
    e.preventDefault();
  });
  joystick.addEventListener("pointermove", function (e) {
    if (!joy.active || e.pointerId !== joy.id) return;
    updateJoy(e);
    e.preventDefault();
  });
  function endJoy(e) { if (e.pointerId === joy.id) resetJoy(); }
  joystick.addEventListener("pointerup", endJoy);
  joystick.addEventListener("pointercancel", endJoy);
  joystick.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });

  /* ---------------- 게임 흐름 ---------------- */
  function startGame() {
    ensureAudio();
    closeCodex();
    state = "playing";
    timeLeft = GAME_TIME;
    score = 0; collected = 0;
    runTime = 0; wave = 1; hearts = 3;
    combo = 0; comboTimer = 0;
    invuln = 0; hurtFlash = 0; shake = 0;
    itemHeld = null; itemTimer = 5; shieldOn = false;
    announcedLeaf = false; announcedShield = false;
    goldenTimer = 7 + Math.random() * 5;
    huntRot = 0; huntRotT = 6;
    run = newRun();
    player.sp = BY_ID[save.selected];
    player.armorHits = 0;
    player.eatCd = 0;
    skill.gauge = 0; skill.active = null; skill.t = 0;
    startOverlay.hidden = true;
    endOverlay.hidden = true;
    statusPill.hidden = false;
    resetField();
    crabs.push(spawnCrab());
    floaters.push({ x: W / 2, y: H * 0.3, text: "웨이브 1 — 심술 가재 등장!", t: 0, gold: true });
    updateItemBtn();
    updateSkillBtn();
    updateHud(true);
    canvas.focus({ preventScroll: true });
  }

  function endGame(reason) {
    if (state !== "playing") return;
    state = "done";
    resetJoy();
    skill.active = null;
    updateItemBtn();
    updateSkillBtn();
    comboPill.classList.remove("show");
    $("endTitle").textContent = reason === "caught" ? "가재한테 잡혔어!" : "시간 끝!";
    var isRecord = score > (save.record.score || 0);
    if (isRecord) save.record = { score: score, count: collected, sp: player.sp.id };
    writeSave();
    $("resultCount").textContent = collected;
    var scoreText = "점수 <b>" + score + "점</b> · " + player.sp.name;
    if (run.golden > 0) scoreText += " · 황금 아기 " + run.golden + "마리";
    $("resultScore").innerHTML = scoreText;
    var statLine = "웨이브 " + wave + "까지 · 최대 " + run.maxCombo + "콤보 · 가재 기절 " + run.stuns + "번";
    if (run.eaten > 0) statLine += " · 가재 냠냠 " + run.eaten + "마리";
    if (run.lost > 0) statLine += " · 뺏긴 아기 " + run.lost + "마리";
    $("resultStats").textContent = statLine;
    $("warmLine").textContent = warmLine();
    $("newRecord").hidden = !isRecord || score === 0;
    $("endBest").innerHTML = recordLine();
    endOverlay.hidden = false;
    updateHud(true);
    for (var i = 0; i < 26; i++) {
      sparkles.push({
        x: player.x + (Math.random() - 0.5) * 220,
        y: player.y - 30 - Math.random() * 120,
        vx: (Math.random() - 0.5) * 40,
        vy: -20 - Math.random() * 50,
        t: 0, life: 1.4 + Math.random(), gold: Math.random() < 0.5
      });
    }
  }

  function recordLine() {
    var r = save.record;
    if (!r || !r.score) return "";
    var who = BY_ID[r.sp] ? " · " + BY_ID[r.sp].name : "";
    return "최고 기록은 <b>" + r.score + "점</b> (" + r.count + "마리" + who + ")이야";
  }

  function warmLine() {
    if (collected === 0) return "아기들이 오늘은 술래잡기가 더 좋은가 봐. 한 번만 더 해보자.";
    if (collected < 8) return "바구니에 옹기종기 모이기 시작했어. 가재를 따돌리면서 콤보를 이어가봐.";
    if (collected < 14) return "바구니가 복작복작해. 아기 거북들이 등에 딱 붙었네.";
    if (collected < 20) return "대단해! 가재들을 전부 따돌리고 연못가 아기들을 다 모았어.";
    return "완벽해. 오늘 밤은 바구니 가득 아기 거북 꿈을 꾸겠다.";
  }

  function backToStart() {
    state = "ready";
    endOverlay.hidden = true;
    startOverlay.hidden = false;
    statusPill.hidden = true;
    resetField();
    refreshPicker();
    updateHud(true);
    updateSkillBtn();
  }

  $("startBtn").addEventListener("click", startGame);
  $("retryBtn").addEventListener("click", startGame);
  $("changeBtn").addEventListener("click", backToStart);
  $("codexBtn").addEventListener("click", openCodex);
  $("codexBtn2").addEventListener("click", openCodex);
  $("codexClose").addEventListener("click", closeCodex);
  $("detailClose").addEventListener("click", hideDetail);
  codexEl.addEventListener("click", function (e) { if (e.target === codexEl) closeCodex(); });
  codexDetail.addEventListener("click", function (e) { if (e.target === codexDetail) hideDetail(); });
  itemBtn.addEventListener("click", function () { useItem(); });
  skillBtn.addEventListener("click", function () { useSkill(); });

  /* ---------------- 거북 고르기 ---------------- */
  function buildPicker() {
    picker.innerHTML = "";
    SPECIES.forEach(function (sp) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "pick";
      b.setAttribute("role", "radio");
      b.dataset.id = sp.id;
      var cv = document.createElement("canvas");
      cv.setAttribute("aria-hidden", "true");
      b.appendChild(cv);
      var nm = document.createElement("span");
      nm.className = "pick-name";
      nm.textContent = sp.name;
      b.appendChild(nm);
      var rl = document.createElement("span");
      rl.className = "pick-role";
      rl.textContent = sp.play.role;
      b.appendChild(rl);
      b.addEventListener("click", function () { selectSpecies(sp.id); });
      picker.appendChild(b);
      drawMini(cv, sp, 60);
    });
    refreshPicker();
  }

  function refreshPicker() {
    Array.prototype.forEach.call(picker.children, function (b) {
      var on = b.dataset.id === save.selected;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", on ? "true" : "false");
    });
    var sp = BY_ID[save.selected];
    pickInfo.innerHTML = "";
    statRows(sp).forEach(function (row) { pickInfo.appendChild(row); });
  }

  function infoRow(label, text) {
    var div = document.createElement("div");
    div.className = "pi-row";
    var b = document.createElement("b");
    b.textContent = label;
    div.appendChild(b);
    div.appendChild(document.createTextNode(text));
    return div;
  }
  function statRows(sp) {
    var P = sp.play;
    var heartText = P.armor > 1 ? "3개 (" + P.armor + "번 맞아야 1개 깎임)" : "3개";
    return [
      infoRow("속도", P.speed.toFixed(1) + "배 · 하트 " + heartText),
      infoRow("고유 능력", P.passiveName + " — " + P.passiveDesc),
      infoRow("필살기", P.skillName + " — " + P.skillDesc + " (아기 " + P.gauge + "마리로 충전)")
    ];
  }

  function selectSpecies(id) {
    if (!BY_ID[id]) return;
    save.selected = id;
    writeSave();
    player.sp = BY_ID[id];
    refreshPicker();
    updateSkillBtn();
    updateHud(true);
  }
  function cyclePick(dir) {
    var i = BY_ID[save.selected].index;
    selectSpecies(SPECIES[(i + dir + SPECIES.length) % SPECIES.length].id);
  }

  /* ---------------- 거북 도감 ---------------- */
  function openCodex() {
    codexOpen = true;
    codexEl.hidden = false;
    renderCodex();
    $("codexClose").focus();
  }
  function closeCodex() {
    if (!codexOpen) return;
    codexOpen = false;
    codexEl.hidden = true;
    hideDetail();
  }
  function renderCodex() {
    codexCount.innerHTML = "<b>" + SPECIES.length + "</b>종";
    codexGrid.innerHTML = "";
    SPECIES.forEach(function (sp) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "codex-card";
      var no = document.createElement("span");
      no.className = "no";
      no.textContent = "No." + ("0" + (sp.index + 1)).slice(-2);
      card.appendChild(no);
      var badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = sp.play.role;
      card.appendChild(badge);
      var cv = document.createElement("canvas");
      cv.setAttribute("aria-hidden", "true");
      card.appendChild(cv);
      var nm = document.createElement("span");
      nm.className = "nm";
      nm.textContent = sp.name;
      card.appendChild(nm);
      var sci = document.createElement("span");
      sci.className = "sci";
      sci.textContent = sp.sci;
      card.appendChild(sci);
      card.addEventListener("click", function () { showDetail(sp); });
      codexGrid.appendChild(card);
      drawMini(cv, sp, 84);
    });
  }
  function showDetail(sp) {
    detailBody.innerHTML = "";
    var cv = document.createElement("canvas");
    cv.setAttribute("aria-hidden", "true");
    detailBody.appendChild(cv);
    drawMini(cv, sp, 150);

    var no = document.createElement("p");
    no.className = "detail-no";
    no.textContent = "No." + ("0" + (sp.index + 1)).slice(-2) + " · " + sp.play.role;
    detailBody.appendChild(no);
    var h = document.createElement("h3");
    h.id = "detailTitle";
    h.textContent = sp.name;
    detailBody.appendChild(h);
    var sci = document.createElement("p");
    sci.className = "detail-sci";
    sci.textContent = sp.sci;
    detailBody.appendChild(sci);

    var dl = document.createElement("dl");
    dl.className = "detail-rows";
    [["사는 곳", sp.habitat], ["크기", sp.size]].forEach(function (pair) {
      var dt = document.createElement("dt"); dt.textContent = pair[0];
      var dd = document.createElement("dd"); dd.textContent = pair[1];
      dl.appendChild(dt); dl.appendChild(dd);
    });
    detailBody.appendChild(dl);

    var fact = document.createElement("p");
    fact.className = "detail-fact";
    fact.textContent = sp.fact;
    detailBody.appendChild(fact);

    var box = document.createElement("div");
    box.className = "detail-box";
    statRows(sp).forEach(function (row) { box.appendChild(row); });
    detailBody.appendChild(box);

    var pick = document.createElement("button");
    pick.type = "button";
    pick.className = "big-btn small";
    var chosen = save.selected === sp.id;
    pick.textContent = chosen ? "지금 고른 거북이야" : "이 거북으로 하기";
    pick.disabled = chosen || state === "playing";
    pick.addEventListener("click", function () {
      selectSpecies(sp.id);
      if (state === "done") backToStart();
      closeCodex();
    });
    detailBody.appendChild(pick);

    codexDetail.hidden = false;
    $("detailClose").focus();
  }
  function hideDetail() {
    if (codexDetail.hidden) return;
    codexDetail.hidden = true;
    if (codexOpen) $("codexClose").focus();
  }

  /* ---------------- 버튼 표시 ---------------- */
  function updateItemBtn() {
    if (state === "playing" && itemHeld) {
      itemBtn.disabled = false;
      itemBtn.innerHTML = ITEM_INFO[itemHeld].name + "<small>" + ITEM_INFO[itemHeld].desc + " · 스페이스</small>";
    } else {
      itemBtn.disabled = true;
      itemBtn.innerHTML = "아이템 없음<small>획득하면 사용</small>";
    }
  }

  function updateSkillBtn() {
    var P = stats();
    skillName.textContent = P.skillName;
    var playing = state === "playing";
    var gauge = playing ? skill.gauge : 0;
    skillGauge.style.width = clamp(gauge / P.gauge, 0, 1) * 100 + "%";
    var ready = playing && skill.gauge >= P.gauge && !skill.active;
    skillBtn.disabled = !ready;
    skillBtn.classList.toggle("ready", ready);
    skillBtn.classList.toggle("active", playing && !!skill.active);
    if (playing && skill.active) skillSub.textContent = "발동 중!";
    else if (ready) skillSub.textContent = "눌러서 사용 · E키";
    else skillSub.textContent = "아기 " + Math.min(gauge, P.gauge) + "/" + P.gauge + " · E키";
  }

  /* ---------------- 가재 · 아이템 · 필살기 ---------------- */
  function stunCrab(c, seconds, award) {
    var fresh = c.stun <= 0;
    if (fresh && award) {
      score += 200;
      run.stuns++;
      floaters.push({ x: c.x, y: c.y - 36, text: "가재 기절! +200", t: 0, gold: true });
    }
    c.stun = Math.max(c.stun, seconds);
    updateHud(false);
    return fresh;
  }

  function eatCrab(c) {
    var idx = crabs.indexOf(c);
    if (idx < 0) return;
    crabs.splice(idx, 1);
    crabQueue.push(4); // 4초 뒤 새 가재가 들어온다
    score += 300;
    run.eaten++;
    floaters.push({ x: c.x, y: c.y - 30, text: "냠! 가재 +300", t: 0, gold: true });
    for (var i = 0; i < 12; i++) {
      sparkles.push({
        x: c.x, y: c.y,
        vx: (Math.random() - 0.5) * 220, vy: (Math.random() - 0.5) * 220,
        t: 0, life: 0.5 + Math.random() * 0.4, color: "#e46a4c"
      });
    }
    tone(196, 0.16, "square", 0.08, 98);
    updateHud(false);
  }

  function babyCaught(c, b) {
    run.lost++;
    if (b.golden) {
      golden = null;
      goldenTimer = 9 + Math.random() * 6;
    } else {
      var i = babies.indexOf(b);
      if (i >= 0) babies.splice(i, 1);
      babyQueue.push(2.5);
    }
    c.eatPause = 0.9;
    floaters.push({ x: b.x, y: b.y - 24, text: "아기가 잡혀갔어!", t: 0, red: true });
    for (var k = 0; k < 8; k++) {
      sparkles.push({
        x: b.x, y: b.y,
        vx: (Math.random() - 0.5) * 120, vy: -20 - Math.random() * 60,
        t: 0, life: 0.6, color: "#e2603f"
      });
    }
    tone(330, 0.28, "square", 0.05, 165);
  }

  function nearestBaby(c) {
    var best = null, bd = Infinity;
    babies.forEach(function (b) {
      if (b.pop < 0.6) return;
      var d = dist2(b.x, b.y, c.x, c.y);
      if (d < bd) { bd = d; best = b; }
    });
    if (golden && golden.pop >= 0.6 && dist2(golden.x, golden.y, c.x, c.y) < bd) best = golden;
    return best;
  }

  function useItem() {
    if (state !== "playing" || !itemHeld) return;
    var kind = itemHeld;
    itemHeld = null;
    updateItemBtn();
    if (kind === "petal") {
      shockwaves.push({ x: player.x, y: player.y, t: 0, maxR: 200 * unit() });
      tone(520, 0.35, "triangle", 0.14, 140);
      crabs.forEach(function (c) {
        var d = Math.hypot(c.x - player.x, c.y - player.y);
        if (d < 200 * unit() + c.r) {
          stunCrab(c, 3.5, true);
          var a = Math.atan2(c.y - player.y, c.x - player.x);
          c.x += Math.cos(a) * 46; c.y += Math.sin(a) * 46;
        }
      });
      for (var i = 0; i < 18; i++) {
        sparkles.push({
          x: player.x, y: player.y,
          vx: (Math.random() - 0.5) * 320, vy: (Math.random() - 0.5) * 320,
          t: 0, life: 0.8 + Math.random() * 0.5, gold: false
        });
      }
    } else if (kind === "leaf") {
      var target = null, bestD = Infinity;
      crabs.forEach(function (c) {
        var d = dist2(c.x, c.y, player.x, player.y);
        if (c.stun <= 0 && d < bestD) { bestD = d; target = c; }
      });
      projectiles.push({
        x: player.x, y: player.y,
        angle: player.angle, target: target, life: 3
      });
      tone(900, 0.25, "sine", 0.1, 1500);
    } else if (kind === "shield") {
      shieldOn = true;
      floaters.push({ x: player.x, y: player.y - 52, text: "연꽃 방패 켜졌어!", t: 0, gold: true });
      tone(660, 0.3, "sine", 0.12, 990);
    }
  }

  function useSkill() {
    var P = stats();
    if (state !== "playing" || skill.active || skill.gauge < P.gauge) return;
    skill.gauge = 0;
    run.skills++;
    floaters.push({ x: player.x, y: player.y - 58, text: P.skillName + "!", t: 0, gold: true });
    if (P.skill === "call") {
      skill.active = "call"; skill.t = 4; skill.ringT = 0;
      tone(392, 0.5, "sine", 0.12, 784);
    } else if (P.skill === "shell") {
      skill.active = "shell"; skill.t = 4;
      tone(294, 0.35, "triangle", 0.13, 196);
    } else if (P.skill === "dash") {
      skill.active = "dash"; skill.t = 1.6;
      tone(523, 0.3, "sawtooth", 0.07, 1046);
    } else if (P.skill === "bite") {
      doBite();
    }
    updateSkillBtn();
  }

  function doBite() {
    var range = 250 * unit();
    // 가장 가까운 가재 쪽으로 몸을 돌린 다음 문다
    var nearest = null, nd = Infinity;
    crabs.forEach(function (c) {
      var d = dist2(c.x, c.y, player.x, player.y);
      if (d < nd) { nd = d; nearest = c; }
    });
    if (nearest && Math.sqrt(nd) < range + 80) {
      player.angle = Math.atan2(nearest.y - player.y, nearest.x - player.x);
    }
    var eaten = 0;
    crabs.slice().forEach(function (c) {
      var dx = c.x - player.x, dy = c.y - player.y;
      var d = Math.hypot(dx, dy);
      var diff = Math.abs(angleDiff(Math.atan2(dy, dx), player.angle));
      if (d < range + c.r && (diff < 1.25 || d < player.r + c.r)) { eatCrab(c); eaten++; }
    });
    jaws.push({ x: player.x, y: player.y, angle: player.angle, range: range, t: 0 });
    if (eaten === 0) floaters.push({ x: player.x, y: player.y - 30, text: "헛물었어!", t: 0, red: true });
    shake = Math.max(shake, 0.6);
    tone(150, 0.3, "sawtooth", 0.1, 80);
  }

  /* ---------------- HUD ---------------- */
  var lastHud = {};
  function updateHud(force) {
    var t = Math.max(0, Math.ceil(timeLeft));
    if (force || lastHud.t !== t) { timeVal.textContent = t; lastHud.t = t; }
    if (force || lastHud.c !== collected) { countVal.textContent = collected; lastHud.c = collected; }
    if (force || lastHud.s !== score) { scoreVal.textContent = score; lastHud.s = score; }
    var bestText = save.record.score > 0 ? save.record.score + "점" : "아직 없어";
    if (force || lastHud.b !== bestText) { bestVal.textContent = bestText; lastHud.b = bestText; }
    var heartsText = "";
    for (var hi = 0; hi < 3; hi++) heartsText += hi < hearts ? "♥" : "♡";
    if (force || lastHud.h !== heartsText) { heartsVal.textContent = heartsText; lastHud.h = heartsText; }
    var P = stats();
    var armorText = "";
    if (P.armor > 1) {
      for (var ai = 0; ai < P.armor; ai++) armorText += ai < P.armor - player.armorHits ? "◆" : "◇";
    }
    if (force || lastHud.a !== armorText) {
      armorVal.textContent = armorText;
      armorVal.hidden = !armorText;
      lastHud.a = armorText;
    }
    var waveText = "웨이브 " + wave + " · " + WAVE_LABEL[Math.min(wave, 4)];
    if (force || lastHud.w !== waveText) { waveVal.textContent = waveText; lastHud.w = waveText; }
    if (state === "playing" && combo >= 2 && comboTimer > 0) {
      comboPill.classList.add("show");
      comboVal.textContent = combo + "콤보 ×" + comboMultiplier();
      comboBar.style.width = clamp((comboTimer / COMBO_WINDOW) * 100, 0, 100) + "%";
    } else {
      comboPill.classList.remove("show");
    }
    timeBar.style.width = clamp((timeLeft / GAME_TIME) * 100, 0, 100) + "%";
    timeChip.classList.toggle("low", state === "playing" && timeLeft <= 10);
    var line = recordLine();
    startBest.hidden = !line;
    if (line) startBest.innerHTML = line;
  }

  /* ---------------- 업데이트 ---------------- */
  function steer(angle, target, dt) {
    return angle + angleDiff(target, angle) * Math.min(1, dt * 3.5);
  }

  function moveBaby(b, dt) {
    b.pop = Math.min(1, b.pop + dt * 3.2);
    b.turn -= dt;
    if (b.turn <= 0) {
      b.turn = 0.7 + Math.random() * 1.8;
      b.angle += (Math.random() - 0.5) * 2.2;
    }
    // 가장자리에서 돌아선다
    var m = 46;
    if (b.x < m) b.angle = steer(b.angle, 0, dt);
    if (b.x > W - m) b.angle = steer(b.angle, Math.PI, dt);
    if (b.y < m) b.angle = steer(b.angle, Math.PI / 2, dt);
    if (b.y > H - m) b.angle = steer(b.angle, -Math.PI / 2, dt);
    // 웅덩이는 대체로 피한다
    if (puddleAt(b.x, b.y)) b.angle += dt * 2.4;

    var boost = 1;
    if (state === "playing") {
      if (skill.active === "call") {
        // 연못의 부름: 아기들이 큰 거북에게 헤엄쳐 온다
        b.angle = steer(b.angle, Math.atan2(player.y - b.y, player.x - b.x), dt * 3);
        boost = Math.max(1.6, (150 * unit()) / Math.max(1, b.speed));
      } else {
        // 부끄럼쟁이 아기들은 큰 거북이 다가오면 달아난다
        var pd = Math.hypot(b.x - player.x, b.y - player.y);
        var fleeR = (b.golden ? 150 : 105) * unit();
        if (pd < fleeR && pd > 1) {
          b.angle = steer(b.angle, Math.atan2(b.y - player.y, b.x - player.x), dt * 2.2);
          boost = b.golden ? 1.55 : 1.4;
        }
        // 사냥 가재도 피한다
        crabs.forEach(function (c) {
          if (!c.hunt || c.stun > 0) return;
          var hd = Math.hypot(b.x - c.x, b.y - c.y);
          if (hd < 95 * unit() && hd > 1) {
            b.angle = steer(b.angle, Math.atan2(b.y - c.y, b.x - c.x), dt * 2.2);
            boost = Math.max(boost, 1.3);
          }
        });
      }
    }
    var sp = b.speed * boost * (0.75 + 0.25 * Math.sin(elapsed * 1.3 + b.walk));
    b.x += Math.cos(b.angle) * sp * dt;
    b.y += Math.sin(b.angle) * sp * dt;
    b.x = clamp(b.x, b.r, W - b.r);
    b.y = clamp(b.y, b.r, H - b.r);
    b.walk += dt * 7;
  }

  function comboMultiplier() {
    return 1 + Math.floor(Math.max(0, combo - 1) / 3);
  }

  function collect(b) {
    collected++;
    combo = comboTimer > 0 ? combo + 1 : 1;
    comboTimer = COMBO_WINDOW;
    if (combo > run.maxCombo) run.maxCombo = combo;
    var mult = comboMultiplier();
    if (b.golden) {
      var gpts = 300 * mult;
      score += gpts;
      run.golden++;
      timeLeft += 3;
      floaters.push({ x: b.x, y: b.y - 26, text: "+" + gpts + " · 시간 +3초", t: 0, gold: true });
      golden = null;
      goldenTimer = 10 + Math.random() * 6;
    } else {
      var pts = 100 * mult;
      score += pts;
      floaters.push({
        x: b.x, y: b.y - 22,
        text: mult > 1 ? "+" + pts + " (" + combo + "콤보!)" : "+" + pts,
        t: 0, gold: mult > 1
      });
      var idx = babies.indexOf(b);
      if (idx >= 0) babies[idx] = spawnBaby(false);
    }
    // 필살기 게이지 (발동 중에 담은 아기는 충전되지 않아서 필살기를 연달아 쓸 수 없다)
    var need = stats().gauge;
    if (!skill.active && skill.gauge < need) {
      skill.gauge = Math.min(need, skill.gauge + (b.golden ? 2 : 1));
      if (skill.gauge >= need) {
        floaters.push({ x: player.x, y: player.y - 70, text: "필살기 준비 완료!", t: 0, gold: true });
        tone(988, 0.25, "sine", 0.1, 1318);
      }
      updateSkillBtn();
    }
    if (!announcedLeaf && score >= 1000) {
      announcedLeaf = true;
      floaters.push({ x: W / 2, y: H * 0.24, text: "1000점! 나뭇잎 유도탄 해금", t: 0, gold: true });
    }
    if (!announcedShield && score >= 2500) {
      announcedShield = true;
      floaters.push({ x: W / 2, y: H * 0.24, text: "2500점! 연꽃 방패 해금", t: 0, gold: true });
    }
    flyers.push({ x: b.x, y: b.y, r: b.r, angle: b.angle, t: 0, golden: b.golden });
    for (var i = 0; i < (b.golden ? 16 : 8); i++) {
      sparkles.push({
        x: b.x, y: b.y,
        vx: (Math.random() - 0.5) * 130,
        vy: -30 - Math.random() * 90,
        t: 0, life: 0.7 + Math.random() * 0.6, gold: b.golden
      });
    }
    pop(b.golden);
    updateHud(false);
  }

  function update(dt) {
    elapsed += dt;

    // 아기들은 화면 뒤에서도 늘 돌아다닌다
    babies.forEach(function (b) { moveBaby(b, dt); });
    if (golden) {
      moveBaby(golden, dt);
      if (state === "playing") {
        golden.life -= dt;
        if (golden.life <= 0) {
          golden = null;
          goldenTimer = 9 + Math.random() * 6;
        }
      }
    }

    if (state === "playing") {
      timeLeft -= dt;
      runTime += dt;
      invuln = Math.max(0, invuln - dt);
      player.eatCd = Math.max(0, player.eatCd - dt);
      if (comboTimer > 0) {
        comboTimer -= dt;
        if (comboTimer <= 0) combo = 0;
      }
      if (skill.active) {
        skill.t -= dt;
        if (skill.t <= 0) { skill.active = null; updateSkillBtn(); }
      }
      if (timeLeft <= 0) {
        timeLeft = 0;
        updateHud(false);
        endGame("time");
      }
    }

    if (state === "playing") {
      updatePlaying(dt);
    } else {
      slowPill.classList.remove("show");
      player.moving = Math.max(0, player.moving - dt * 4);
    }

    // 효과
    flyers = flyers.filter(function (f) { f.t += dt * 2.4; return f.t < 1; });
    floaters = floaters.filter(function (f) { f.t += dt; f.y -= dt * 34; return f.t < 1.15; });
    sparkles = sparkles.filter(function (s) {
      s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 130 * dt;
      return s.t < s.life;
    });
    ripples = ripples.filter(function (r) { r.t += dt * 1.6; return r.t < 1; });
    shockwaves = shockwaves.filter(function (s) { s.t += dt * 2.2; return s.t < 1; });
    rings = rings.filter(function (g) { g.t += dt * 1.3; return g.t < 1; });
    trail = trail.filter(function (p) { p.t += dt * 3; return p.t < 1; });
    jaws = jaws.filter(function (j) { j.t += dt * 2; return j.t < 1; });
    projectiles = projectiles.filter(function (p) {
      p.life -= dt;
      if (p.target && p.target.stun <= 0 && crabs.indexOf(p.target) >= 0) {
        p.angle = steer(p.angle, Math.atan2(p.target.y - p.y, p.target.x - p.x), dt * 3.2);
      }
      var spd = 430 * unit();
      p.x += Math.cos(p.angle) * spd * dt;
      p.y += Math.sin(p.angle) * spd * dt;
      if (Math.random() < dt * 24) {
        sparkles.push({ x: p.x, y: p.y, vx: 0, vy: 18, t: 0, life: 0.45, gold: false });
      }
      var hit = false;
      crabs.forEach(function (c) {
        if (!hit && c.stun <= 0 && dist2(p.x, p.y, c.x, c.y) < Math.pow(c.r + 14, 2)) {
          stunCrab(c, 4, true);
          hit = true;
          tone(1046, 0.25, "triangle", 0.12, 1568);
        }
      });
      return !hit && p.life > 0 && p.x > -50 && p.x < W + 50 && p.y > -50 && p.y < H + 50;
    });
    shake = Math.max(0, shake - dt * 3);
    hurtFlash = Math.max(0, hurtFlash - dt * 2.4);
  }

  function updatePlaying(dt) {
    var P = stats();
    var u = unit();

    // 웨이브: 20초마다 가재가 한 마리씩 늘고 모두 빨라진다
    var newWave = Math.min(4, 1 + Math.floor(runTime / 20));
    if (newWave > wave) {
      wave = newWave;
      while (crabs.length + crabQueue.length < wave) crabs.push(spawnCrab());
      var msg = wave === 3 ? "웨이브 3! 사냥 가재가 아기를 노려"
        : wave === 4 ? "웨이브 4 · 극상! 가재들이 아기를 사냥해"
        : "웨이브 " + wave + "! 가재가 늘었어";
      floaters.push({ x: W / 2, y: H * 0.3, text: msg, t: 0, gold: wave < 3, red: wave >= 3 });
      tone(440, 0.3, "triangle", 0.12, 660);
      huntRotT = 6;
    }

    // 잡힌 아기, 먹힌 가재가 돌아오는 시간
    babyQueue = babyQueue.map(function (t) { return t - dt; }).filter(function (t) {
      if (t <= 0) { babies.push(spawnBaby(false)); return false; }
      return true;
    });
    crabQueue = crabQueue.map(function (t) { return t - dt; }).filter(function (t) {
      if (t <= 0) {
        if (crabs.length < wave) crabs.push(spawnCrab());
        return false;
      }
      return true;
    });

    // 아이템 (빈손일 때만 나와서, 줍는 게 선택이 된다)
    if (!itemOnField && !itemHeld) {
      itemTimer -= dt;
      if (itemTimer <= 0) spawnItem();
    }
    if (itemOnField) {
      itemOnField.pop = Math.min(1, itemOnField.pop + dt * 3);
      itemOnField.life -= dt;
      if (itemOnField.life <= 0) {
        itemOnField = null;
        itemTimer = 6 + Math.random() * 5;
      } else if (dist2(player.x, player.y, itemOnField.x, itemOnField.y) < Math.pow(player.r + itemOnField.r, 2)) {
        itemHeld = itemOnField.kind;
        floaters.push({ x: player.x, y: player.y - 52, text: ITEM_INFO[itemHeld].name + " 획득! 버튼으로 사용", t: 0, gold: true });
        itemOnField = null;
        itemTimer = 7 + Math.random() * 5;
        updateItemBtn();
        tone(784, 0.22, "sine", 0.12, 1175);
      }
    }

    // 황금 아기
    if (!golden) {
      goldenTimer -= dt;
      if (goldenTimer <= 0) {
        golden = spawnBaby(true);
        floaters.push({ x: golden.x, y: golden.y - 34, text: "황금 아기 등장!", t: 0, gold: true });
      }
    }

    // 플레이어 이동
    var vx = 0, vy = 0;
    if (keys["arrowleft"] || keys["a"]) vx -= 1;
    if (keys["arrowright"] || keys["d"]) vx += 1;
    if (keys["arrowup"] || keys["w"]) vy -= 1;
    if (keys["arrowdown"] || keys["s"]) vy += 1;
    var usingJoy = false;
    if (joy.active && joy.mag > 0.14) { vx = joy.dx; vy = joy.dy; usingJoy = true; }
    var mag = Math.hypot(vx, vy);
    if (skill.active === "dash" && mag === 0) {
      // 질주 중에는 손을 떼도 바라보는 쪽으로 미끄러진다
      vx = Math.cos(player.angle); vy = Math.sin(player.angle); mag = 1; usingJoy = false;
    }
    player.inPuddle = !!puddleAt(player.x, player.y);
    var speed = clamp(Math.min(W, H) * 0.56, 215, 335) * P.speed;
    if (player.inPuddle) speed *= P.puddle || 0.44;
    if (skill.active === "dash") speed *= 2;
    if (skill.active === "shell") speed *= 0.7;
    if (mag > 0) {
      vx /= mag; vy /= mag;
      player.angle = steer(player.angle, Math.atan2(vy, vx), dt * (skill.active === "dash" ? 4.5 : 3.2));
      // 패드를 멀리 밀수록 빠르다
      var ease = usingJoy ? clamp((joy.mag - 0.14) / 0.86, 0.25, 1) : 1;
      player.x += vx * speed * ease * dt;
      player.y += vy * speed * ease * dt;
      player.moving = Math.min(1, player.moving + dt * 6);
      player.walk += dt * (player.inPuddle ? 6 : 11);
      if (player.inPuddle && Math.random() < dt * 9) {
        ripples.push({ x: player.x + (Math.random() - 0.5) * 30, y: player.y + player.r * 0.5, t: 0 });
      }
    } else {
      player.moving = Math.max(0, player.moving - dt * 6);
    }
    player.x = clamp(player.x, player.r, W - player.r);
    player.y = clamp(player.y, player.r, H - player.r);
    slowPill.classList.toggle("show", player.inPuddle && mag > 0 && !P.puddle);

    // 필살기 효과
    if (skill.active === "dash") {
      trail.push({ x: player.x, y: player.y, angle: player.angle, walk: player.walk, t: 0 });
    } else if (skill.active === "call") {
      skill.ringT -= dt;
      if (skill.ringT <= 0) {
        rings.push({ x: player.x, y: player.y, t: 0 });
        skill.ringT = 0.38;
      }
    }

    // 아기 담기
    var reach = player.r * 0.92;
    babies.slice().forEach(function (b) {
      if (b.pop > 0.5 && dist2(player.x, player.y, b.x, b.y) < Math.pow(reach + b.r * 0.8, 2)) collect(b);
    });
    if (golden && golden.pop > 0.5 &&
        dist2(player.x, player.y, golden.x, golden.y) < Math.pow(reach + golden.r * 0.8, 2)) {
      collect(golden);
    }

    // 사냥 가재: 웨이브 3에서 1마리, 극상(웨이브 4)에선 절반이 아기를 노린다. 6초마다 번갈아 맡는다
    var hunters = wave >= 4 ? Math.ceil(crabs.length / 2) : wave >= 3 ? 1 : 0;
    hunters = Math.min(hunters, crabs.length);
    huntRotT -= dt;
    if (huntRotT <= 0) { huntRot++; huntRotT = 6; }
    crabs.forEach(function (c) { c.hunt = false; });
    for (var h = 0; h < hunters; h++) crabs[(huntRot + h) % crabs.length].hunt = true;

    // 가재 이동: 웅덩이에선 가재도 느려져서 유인하는 게 진짜 전략이 된다
    crabs.slice().forEach(function (c) {
      c.grazeCd = Math.max(0, c.grazeCd - dt);
      if (c.stun > 0) { c.stun -= dt; return; }
      if (c.eatPause > 0) { c.eatPause -= dt; return; }
      var target = c.hunt ? nearestBaby(c) : null;
      var tx = target ? target.x : player.x;
      var ty = target ? target.y : player.y;
      var want = Math.atan2(ty - c.y, tx - c.x) + Math.sin(elapsed * 2.2 + c.wobble) * (target ? 0.12 : 0.22);
      c.angle = steer(c.angle, want, dt * (target ? 2.2 : 1.6));
      var cs = (92 + (wave - 1) * 26) * u * (puddleAt(c.x, c.y) ? 0.42 : 1) * (target ? 0.9 : 1);
      c.x += Math.cos(c.angle) * cs * dt;
      c.y += Math.sin(c.angle) * cs * dt;
      c.x = clamp(c.x, -40, W + 40);
      c.y = clamp(c.y, -40, H + 40);
      c.walk += dt * 9;
      if (puddleAt(c.x, c.y) && Math.random() < dt * 7) ripples.push({ x: c.x, y: c.y + c.r * 0.5, t: 0 });
      if (target && dist2(c.x, c.y, target.x, target.y) < Math.pow(c.r * 0.75 + target.r, 2)) babyCaught(c, target);
    });
    // 가재끼리 한 덩어리로 뭉치지 않게
    for (var ci = 0; ci < crabs.length; ci++) {
      for (var cj = ci + 1; cj < crabs.length; cj++) {
        var a1 = crabs[ci], a2 = crabs[cj];
        var sx2 = a2.x - a1.x, sy2 = a2.y - a1.y;
        var sd = Math.hypot(sx2, sy2), minD = (a1.r + a2.r) * 1.15;
        if (sd > 0.01 && sd < minD) {
          var push = (minD - sd) / 2;
          a1.x -= (sx2 / sd) * push; a1.y -= (sy2 / sd) * push;
          a2.x += (sx2 / sd) * push; a2.y += (sy2 / sd) * push;
        }
      }
    }

    // 가재와 부딪힘
    crabs.slice().forEach(function (c) {
      if (state !== "playing") return;
      var d = Math.hypot(c.x - player.x, c.y - player.y);
      var hitD = player.r * 0.82 + c.r * 0.8;
      if (d < hitD) {
        // 늑대거북: 쿨타임이 차 있으면 가재를 잡아먹는다
        if (P.eat && player.eatCd <= 0) {
          eatCrab(c);
          player.eatCd = P.eat;
          return;
        }
        if (c.stun > 0) return;
        var away = Math.atan2(player.y - c.y, player.x - c.x);
        if (skill.active === "shell" || skill.active === "dash") {
          stunCrab(c, 3, true);
          c.x -= Math.cos(away) * 70; c.y -= Math.sin(away) * 70;
          for (var s = 0; s < 8; s++) {
            sparkles.push({ x: c.x, y: c.y, vx: (Math.random() - 0.5) * 200, vy: (Math.random() - 0.5) * 200, t: 0, life: 0.5, gold: true });
          }
          tone(698, 0.2, "triangle", 0.1, 1046);
          return;
        }
        if (invuln > 0) return;
        if (shieldOn) {
          shieldOn = false;
          invuln = 1.4;
          stunCrab(c, 3, true);
          c.x -= Math.cos(away) * 60; c.y -= Math.sin(away) * 60;
          floaters.push({ x: player.x, y: player.y - 54, text: "방패가 막아줬어!", t: 0, gold: true });
          tone(587, 0.3, "triangle", 0.13, 880);
        } else if (P.armor > 1 && player.armorHits + 1 < P.armor) {
          // 동부상자거북: 첫 번째 공격은 껍질이 받아낸다
          player.armorHits++;
          invuln = 1.4;
          shake = Math.max(shake, 0.5);
          player.x = clamp(player.x + Math.cos(away) * 60, player.r, W - player.r);
          player.y = clamp(player.y + Math.sin(away) * 60, player.r, H - player.r);
          c.stun = Math.max(c.stun, 0.9);
          floaters.push({ x: player.x, y: player.y - 54, text: "껍질이 막았어! 한 번 더 맞으면 하트 -1", t: 0, gold: true });
          tone(392, 0.25, "triangle", 0.1, 294);
        } else {
          player.armorHits = 0;
          hearts--;
          combo = 0; comboTimer = 0;
          invuln = 1.8;
          hurtFlash = 1;
          shake = 1;
          player.x = clamp(player.x + Math.cos(away) * 74, player.r, W - player.r);
          player.y = clamp(player.y + Math.sin(away) * 74, player.r, H - player.r);
          c.stun = Math.max(c.stun, 0.9);
          floaters.push({
            x: player.x, y: player.y - 54,
            text: hearts > 0 ? "아야! 하트 " + hearts + "개 남았어" : "아야!",
            t: 0, gold: false
          });
          tone(220, 0.35, "sawtooth", 0.09, 110);
          if (hearts <= 0) endGame("caught");
        }
        updateHud(true);
      } else if (d < hitD + 30 * u && c.stun <= 0 && c.grazeCd <= 0 && player.moving > 0.4 && invuln <= 0) {
        // 아슬아슬하게 스치면 보너스
        c.grazeCd = 2.5;
        score += 50;
        comboTimer = Math.max(comboTimer, 1.6);
        floaters.push({ x: player.x, y: player.y - 48, text: "아슬아슬! +50", t: 0, gold: true });
        tone(1318, 0.16, "sine", 0.08, 1760);
        updateHud(false);
      }
    });
    updateHud(false);
  }

  /* ---------------- 그리기: 배경 ---------------- */
  function ellipse(x, y, rx, ry, rot) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot || 0, 0, Math.PI * 2);
  }

  function drawMeadow() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#8fc47a");
    g.addColorStop(0.55, "#74b264");
    g.addColorStop(1, "#5da355");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = "#ffffff";
    for (var i = 0; i < 6; i += 2) ctx.fillRect((W / 6) * i, 0, W / 6, H);
    ctx.restore();

    var sun = ctx.createRadialGradient(W * 0.88, -H * 0.15, 10, W * 0.88, -H * 0.15, W * 0.85);
    sun.addColorStop(0, "rgba(255, 205, 120, 0.5)");
    sun.addColorStop(1, "rgba(255, 205, 120, 0)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, W, H);

    drawPuddles();

    var u = unit();
    decor.forEach(function (d) {
      var x = d.fx * W, y = d.fy * H;
      if (d.kind === "grass") {
        ctx.strokeStyle = "rgba(46, 110, 52, 0.55)";
        ctx.lineWidth = 1.6 * u;
        ctx.lineCap = "round";
        for (var k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.moveTo(x + k * 3 * u, y);
          ctx.quadraticCurveTo(x + k * 4 * u + d.lean * 6 * u, y - 7 * d.s * u, x + k * 6 * u + d.lean * 10 * u, y - 12 * d.s * u);
          ctx.stroke();
        }
      } else if (d.kind === "flower") {
        var colors = ["#ffb7c9", "#fff3b0", "#ffffff", "#ffc48f"];
        ctx.fillStyle = colors[d.hue];
        for (var p = 0; p < 5; p++) {
          var a = (p / 5) * Math.PI * 2;
          ellipse(x + Math.cos(a) * 3.4 * d.s * u, y + Math.sin(a) * 3.4 * d.s * u, 2.8 * d.s * u, 2.8 * d.s * u);
          ctx.fill();
        }
        ctx.fillStyle = "#f2a541";
        ellipse(x, y, 2.2 * d.s * u, 2.2 * d.s * u);
        ctx.fill();
      } else if (d.kind === "pebble") {
        ctx.fillStyle = "rgba(150, 160, 145, 0.8)";
        ellipse(x, y, 6 * d.s * u, 4 * d.s * u, 0.4);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.35)";
        ellipse(x - 2 * u, y - 1.5 * u, 2.4 * d.s * u, 1.4 * d.s * u, 0.4);
        ctx.fill();
      }
    });

    drawReeds();
  }

  function drawPuddles() {
    puddles.forEach(function (p, idx) {
      var x = p.fx * W, y = p.fy * H, rx = p.frx * W, ry = p.fry * H;
      ctx.fillStyle = "rgba(226, 205, 158, 0.85)";
      ellipse(x, y, rx * 1.09, ry * 1.14);
      ctx.fill();
      var g = ctx.createRadialGradient(x - rx * 0.3, y - ry * 0.4, 4, x, y, rx);
      g.addColorStop(0, "#a8dcf2");
      g.addColorStop(0.6, "#6db8dd");
      g.addColorStop(1, "#4d96c4");
      ctx.fillStyle = g;
      ellipse(x, y, rx, ry);
      ctx.fill();
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = "#ffffff";
      ctx.lineCap = "round";
      for (var i = 0; i < 3; i++) {
        var yy = y - ry * 0.35 + i * ry * 0.34;
        var wob = Math.sin(elapsed * 1.6 + p.seed + i * 2) * rx * 0.05;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(x - rx * (0.42 - i * 0.08) + wob, yy);
        ctx.lineTo(x + rx * (0.05 - i * 0.04) + wob, yy);
        ctx.stroke();
      }
      ctx.restore();
      var lx = x + rx * 0.45, ly = y + ry * 0.3, lr = Math.min(rx, ry) * 0.34;
      ctx.fillStyle = "#4f9d63";
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.arc(lx, ly, lr, 0.5, Math.PI * 2 - 0.5);
      ctx.closePath();
      ctx.fill();
      if (idx === 0) {
        ctx.fillStyle = "#ffb7c9";
        for (var q = 0; q < 5; q++) {
          var a = (q / 5) * Math.PI * 2;
          ellipse(lx + Math.cos(a) * lr * 0.32, ly - lr * 0.25 + Math.sin(a) * lr * 0.32, lr * 0.3, lr * 0.3);
          ctx.fill();
        }
        ctx.fillStyle = "#f7c948";
        ellipse(lx, ly - lr * 0.25, lr * 0.22, lr * 0.22);
        ctx.fill();
      }
    });

    ripples.forEach(function (r) {
      ctx.save();
      ctx.globalAlpha = 0.55 * (1 - r.t);
      ctx.strokeStyle = "#eaf7ff";
      ctx.lineWidth = 2;
      ellipse(r.x, r.y, 8 + r.t * 30, 4 + r.t * 13);
      ctx.stroke();
      ctx.restore();
    });
  }

  function drawReeds() {
    var u = unit();
    [0.03, 0.97].forEach(function (fx, si) {
      var baseX = fx * W;
      for (var i = 0; i < 5; i++) {
        var x = baseX + (si === 0 ? 1 : -1) * i * 9 * u;
        var hgt = (52 + ((i * 37) % 30)) * u;
        var sway = Math.sin(elapsed * 1.2 + i * 1.4 + si * 3) * 4 * u;
        ctx.strokeStyle = "#3e7d46";
        ctx.lineWidth = 3 * u;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x, H);
        ctx.quadraticCurveTo(x + sway * 0.4, H - hgt * 0.6, x + sway, H - hgt);
        ctx.stroke();
        if (i % 2 === 0) {
          ctx.fillStyle = "#8a5a33";
          ellipse(x + sway, H - hgt - 7 * u, 3.6 * u, 10 * u, sway * 0.01);
          ctx.fill();
        }
      }
    });
  }

  /* ---------------- 그리기: 거북 ---------------- */
  var GOLD = { shell: "#f2a541", dark: "#d97f26", light: "#ffc65c", skin: "#f7c948", skinDark: "#e0a81e", pat: "#c96f1c" };
  var DEFAULT_LOOK = {
    body: "pond", shell: "#4f9d63", dark: "#3a7d4a", light: "#67b877",
    skin: "#8fce7e", skinDark: "#6db45f", pattern: "scutes", pat: "#3a7d4a"
  };
  // 등딱지 칸의 가운데 (등딱지 반지름 비율)
  var SCUTE_POS = [[0.4, 0], [-0.05, 0], [-0.5, 0], [0.2, -0.52], [0.2, 0.52], [-0.32, -0.52], [-0.32, 0.52]];

  // opts: look, golden, walk, moving, scale, basket, closed(껍질 닫기), cracked, noShadow
  function drawTurtle(x, y, r, angle, opts) {
    opts = opts || {};
    var L = opts.look || DEFAULT_LOOK;
    var C = opts.golden ? GOLD : L;
    var walk = opts.walk || 0;
    var moving = opts.moving == null ? 1 : opts.moving;
    var scale = opts.scale == null ? 1 : opts.scale;
    var bob = Math.sin(walk * 2) * r * 0.03 * moving;

    ctx.save();
    ctx.translate(x, y + bob);
    ctx.scale(scale, scale);
    if (!opts.noShadow) {
      ctx.fillStyle = "rgba(30, 70, 35, 0.28)";
      ellipse(0, r * 0.78 - bob, r * 1.02, r * 0.34);
      ctx.fill();
    }
    ctx.rotate(angle);
    if (!opts.closed) {
      drawLimbs(L, C, r, walk, moving);
      drawTail(L, C, r);
      drawHead(L, C, r, !!opts.golden);
    }
    drawShell(L, C, r, opts);
    if (opts.basket) drawBasket(r, C);
    ctx.restore();
  }

  function drawLimbs(L, C, r, walk, moving) {
    ctx.fillStyle = C.skinDark;
    if (L.body === "land") {
      // 육지거북: 굵고 둥근 코끼리 발
      [[0.56, -0.7], [0.56, 0.7], [-0.56, -0.7], [-0.56, 0.7]].forEach(function (f, i) {
        var swing = Math.sin(walk + (i % 2 === 0 ? 0 : Math.PI)) * r * 0.13 * moving;
        ellipse(f[0] * r + swing, f[1] * r, r * 0.26, r * 0.24);
        ctx.fill();
      });
    } else {
      [[0.62, -0.72], [0.62, 0.72], [-0.62, -0.72], [-0.62, 0.72]].forEach(function (f, i) {
        var swing = Math.sin(walk + (i % 2 === 0 ? 0 : Math.PI)) * r * 0.16 * moving;
        ellipse(f[0] * r + swing, f[1] * r, r * 0.30, r * 0.20, f[1] > 0 ? 0.5 : -0.5);
        ctx.fill();
      });
    }
  }

  function drawTail(L, C, r) {
    ctx.fillStyle = C.skin;
    ctx.beginPath();
    if (L.tail === "long") {
      ctx.moveTo(-r * 0.86, -r * 0.15);
      ctx.lineTo(-r * 1.55, 0);
      ctx.lineTo(-r * 0.86, r * 0.15);
      ctx.closePath();
      ctx.fill();
      // 꼬리 위 뾰족한 돌기
      ctx.fillStyle = C.skinDark;
      for (var i = 0; i < 3; i++) {
        var tx = -r * (1.0 + i * 0.16);
        ctx.beginPath();
        ctx.moveTo(tx + r * 0.06, 0);
        ctx.lineTo(tx - r * 0.05, -r * 0.055);
        ctx.lineTo(tx - r * 0.05, r * 0.055);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.moveTo(-r * 0.92, -r * 0.16);
      ctx.lineTo(-r * 1.22, 0);
      ctx.lineTo(-r * 0.92, r * 0.16);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawHead(L, C, r, golden) {
    var hr = r * (L.body === "land" ? 0.35 : 0.40);
    var hx = r * (L.body === "land" ? 0.98 : 1.02);
    if (L.head === "big") {
      hr *= L.headScale || 1.35;
      hx += hr * 0.18;
    }
    ctx.fillStyle = C.skin;
    ellipse(hx, 0, hr, hr * 0.9);
    ctx.fill();
    if (!golden) drawMarks(L, hx, hr);
    // 볼
    ctx.fillStyle = "rgba(255, 150, 150, 0.65)";
    ellipse(hx + hr * 0.25, -hr * 0.6, hr * 0.32, hr * 0.22);
    ctx.fill();
    ellipse(hx + hr * 0.25, hr * 0.6, hr * 0.32, hr * 0.22);
    ctx.fill();
    // 눈
    ctx.fillStyle = "#26392b";
    ellipse(hx + hr * 0.45, -hr * 0.375, hr * 0.16, hr * 0.21);
    ctx.fill();
    ellipse(hx + hr * 0.45, hr * 0.375, hr * 0.16, hr * 0.21);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ellipse(hx + hr * 0.51, -hr * 0.44, hr * 0.062, hr * 0.075);
    ctx.fill();
    ellipse(hx + hr * 0.51, hr * 0.31, hr * 0.062, hr * 0.075);
    ctx.fill();
    // 웃는 입
    ctx.strokeStyle = "#3c5a40";
    ctx.lineWidth = Math.max(1, hr * 0.11);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(hx + hr * 0.6, 0, hr * 0.32, -0.7, 0.7);
    ctx.stroke();
  }

  function drawMarks(L, hx, hr) {
    (L.marks || []).forEach(function (m) {
      if (m === "red") {
        // 붉은귀거북의 빨간 귀
        ctx.fillStyle = "#e0392b";
        ellipse(hx - hr * 0.38, -hr * 0.6, hr * 0.42, hr * 0.15, 0.12);
        ctx.fill();
        ellipse(hx - hr * 0.38, hr * 0.6, hr * 0.42, hr * 0.15, -0.12);
        ctx.fill();
      } else if (m === "yellow") {
        ctx.strokeStyle = "rgba(240, 220, 100, 0.9)";
        ctx.lineWidth = Math.max(1, hr * 0.09);
        ctx.lineCap = "round";
        [-0.3, 0, 0.3].forEach(function (k) {
          ctx.beginPath();
          ctx.moveTo(hx - hr * 0.95, k * hr);
          ctx.lineTo(hx + hr * (k === 0 ? 0.15 : 0.35), k * hr * 0.9);
          ctx.stroke();
        });
      } else if (m === "spots") {
        ctx.fillStyle = L.markColor || "#f2c94a";
        [[-0.5, -0.45], [-0.2, 0.5], [-0.6, 0.2], [0.05, -0.62], [-0.15, -0.1]].forEach(function (p) {
          ellipse(hx + p[0] * hr, p[1] * hr, hr * 0.1, hr * 0.1);
          ctx.fill();
        });
      }
    });
  }

  function shellSize(L, r) {
    if (L.body === "land") return { rx: r * 0.96, ry: r * 0.88 };
    return { rx: r, ry: r * 0.84 };
  }

  function drawShell(L, C, r, opts) {
    var S = shellSize(L, r);
    var k = opts.closed ? 1.06 : 1;
    var rx = S.rx * k, ry = S.ry * k;
    if (L.edge === "spiky") {
      // 등딱지 뒤쪽 톱니
      ctx.fillStyle = C.dark;
      for (var a = Math.PI * 0.55; a <= Math.PI * 1.451; a += Math.PI * 0.1) {
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - 0.12) * rx * 0.96, Math.sin(a - 0.12) * ry * 0.96);
        ctx.lineTo(Math.cos(a) * rx * 1.13, Math.sin(a) * ry * 1.13);
        ctx.lineTo(Math.cos(a + 0.12) * rx * 0.96, Math.sin(a + 0.12) * ry * 0.96);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.fillStyle = C.dark;
    ellipse(0, 0, rx, ry);
    ctx.fill();
    var sx = rx * 0.9, sy = ry * 0.88, ox = -r * 0.04;
    if (L.body === "land") {
      // 둥글게 솟은 등: 가운데가 밝다
      var g = ctx.createRadialGradient(ox - sx * 0.25, -sy * 0.25, r * 0.05, ox, 0, sx);
      g.addColorStop(0, C.light);
      g.addColorStop(0.65, C.shell);
      g.addColorStop(1, C.dark);
      ctx.fillStyle = g;
      ellipse(ox, 0, sx, sy);
      ctx.fill();
    } else {
      ctx.fillStyle = C.shell;
      ellipse(ox, 0, sx, sy);
      ctx.fill();
      ctx.fillStyle = C.light;
      ellipse(-r * 0.1, 0, rx * 0.66, ry * 0.62);
      ctx.fill();
    }
    drawPattern(L, C, sx, sy, ox, r);
    if (opts.cracked) {
      // 한 번 맞아서 금이 간 껍질
      ctx.save();
      ctx.strokeStyle = "rgba(255, 245, 225, 0.85)";
      ctx.lineWidth = Math.max(1.4, r * 0.05);
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(ox + sx * 0.15, -sy * 0.85);
      ctx.lineTo(ox - sx * 0.02, -sy * 0.4);
      ctx.lineTo(ox + sx * 0.12, -sy * 0.1);
      ctx.lineTo(ox - sx * 0.08, sy * 0.25);
      ctx.lineTo(ox + sx * 0.05, sy * 0.55);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ellipse(-r * 0.34, -r * 0.34, r * 0.26, r * 0.13, -0.6);
    ctx.fill();
  }

  function drawPattern(L, C, sx, sy, ox, r) {
    var p = L.pattern || "scutes";
    var P = C.pat || C.dark;
    var A = ctx.globalAlpha; // 깜빡임 같은 바깥 투명도를 지킨다
    ctx.save();
    ellipse(ox, 0, sx, sy);
    ctx.clip();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (p === "scutes") {
      ctx.strokeStyle = P;
      ctx.globalAlpha = A * 0.55;
      ctx.lineWidth = Math.max(1.2, r * 0.05);
      ellipse(ox - r * 0.06, 0, r * 0.38, r * 0.30);
      ctx.stroke();
      [[0.42, -0.34], [0.42, 0.34], [-0.55, -0.36], [-0.55, 0.36], [0.05, -0.55], [0.05, 0.55]].forEach(function (s) {
        ellipse(s[0] * r - r * 0.05, s[1] * r, r * 0.15, r * 0.12);
        ctx.stroke();
      });
    } else if (p === "ridges") {
      // 등줄기 세 줄 (남생이·늑대거북)
      ctx.strokeStyle = P;
      ctx.globalAlpha = A * 0.75;
      ctx.lineWidth = Math.max(1.4, r * 0.065);
      [-0.42, 0, 0.42].forEach(function (q) {
        ctx.beginPath();
        ctx.moveTo(ox - sx * 0.8, q * sy * 0.8);
        ctx.quadraticCurveTo(ox, q * sy * 1.05, ox + sx * 0.75, q * sy * 0.7);
        ctx.stroke();
      });
      ctx.fillStyle = P;
      for (var n = 0; n < 4; n++) {
        ellipse(ox + sx * (0.5 - n * 0.36), 0, r * 0.07, r * 0.05);
        ctx.fill();
      }
    } else {
      SCUTE_POS.forEach(function (q, qi) {
        var x = ox + q[0] * sx, y = q[1] * sy;
        var sr = r * (q[1] === 0 ? 0.2 : 0.17);
        if (p === "blotch") {
          ctx.fillStyle = P;
          ctx.globalAlpha = A * 0.85;
          ellipse(x, y, sr * 0.62, sr * 0.5, qi);
          ctx.fill();
        } else if (p === "lines") {
          ctx.strokeStyle = P;
          ctx.globalAlpha = A * 0.8;
          ctx.lineWidth = Math.max(1.1, r * 0.045);
          for (var k = -1; k <= 1; k++) {
            ctx.beginPath();
            ctx.moveTo(x - sr * 0.5, y + k * sr * 0.45);
            ctx.quadraticCurveTo(x, y + k * sr * 0.45 - sr * 0.3, x + sr * 0.6, y + k * sr * 0.45);
            ctx.stroke();
          }
        }
      });
      // 칸 사이 이음매
      ctx.globalAlpha = A * 0.35;
      ctx.strokeStyle = C.dark;
      ctx.lineWidth = Math.max(1, r * 0.03);
      SCUTE_POS.forEach(function (q) {
        ellipse(ox + q[0] * sx, q[1] * sy, r * (q[1] === 0 ? 0.25 : 0.22), r * (q[1] === 0 ? 0.2 : 0.18));
        ctx.stroke();
      });
    }
    ctx.restore();
  }

  function drawBasket(r, C) {
    // 큰 거북 등에 멘 동그란 바구니, 담은 아기들이 고개를 내민다
    var br = r * 0.54;
    ctx.save();
    ctx.translate(-r * 0.14, 0);
    ctx.fillStyle = "#c08a4e";
    ellipse(0, 0, br, br * 0.94);
    ctx.fill();
    ctx.strokeStyle = "rgba(122, 79, 38, 0.55)";
    ctx.lineWidth = Math.max(1.2, r * 0.04);
    [0.88, 0.72].forEach(function (f) {
      ellipse(0, 0, br * f, br * 0.94 * f);
      ctx.stroke();
    });
    for (var v = 0; v < 10; v++) {
      var a = (v / 10) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * br * 0.62, Math.sin(a) * br * 0.58);
      ctx.lineTo(Math.cos(a) * br * 0.97, Math.sin(a) * br * 0.91);
      ctx.stroke();
    }
    ctx.fillStyle = "#7d5527";
    ellipse(0, 0, br * 0.66, br * 0.62);
    ctx.fill();
    ctx.fillStyle = "#96682f";
    ellipse(0, 0, br * 0.56, br * 0.52);
    ctx.fill();
    var peek = Math.min(collected, 4);
    var offsets = [[-0.20, -0.18], [0.18, -0.20], [-0.16, 0.20], [0.20, 0.18]];
    for (var i = 0; i < peek; i++) {
      var ox = offsets[i][0] * r, oy = offsets[i][1] * r;
      var wob = Math.sin(elapsed * 3 + i * 1.7) * r * 0.02;
      ctx.fillStyle = C.skin;
      ellipse(ox, oy + wob, r * 0.165, r * 0.155);
      ctx.fill();
      ctx.fillStyle = "#26392b";
      ellipse(ox + r * 0.05, oy + wob - r * 0.05, r * 0.027, r * 0.035);
      ctx.fill();
      ellipse(ox + r * 0.05, oy + wob + r * 0.05, r * 0.027, r * 0.035);
      ctx.fill();
      ctx.fillStyle = "rgba(255,150,150,0.7)";
      ellipse(ox - r * 0.04, oy + wob - r * 0.105, r * 0.05, r * 0.038);
      ctx.fill();
      ellipse(ox - r * 0.04, oy + wob + r * 0.105, r * 0.05, r * 0.038);
      ctx.fill();
    }
    ctx.strokeStyle = "#a97c50";
    ctx.lineWidth = Math.max(2.5, r * 0.09);
    ellipse(0, 0, br * 0.97, br * 0.91);
    ctx.stroke();
    ctx.restore();
  }

  function drawBaby(b) {
    // 들판의 아기들은 지금 고른 거북의 아기 모습이다
    var look = player.sp.look;
    var popScale = 0.4 + 0.6 * (1 - Math.pow(1 - b.pop, 3));
    if (b.golden) {
      var blink = b.life < 2 ? (Math.sin(elapsed * 14) > 0 ? 1 : 0.35) : 1;
      ctx.save();
      ctx.globalAlpha = blink;
      var pulse = 1 + Math.sin(elapsed * 5) * 0.12;
      ctx.strokeStyle = "rgba(247, 201, 72, 0.85)";
      ctx.lineWidth = 3;
      ellipse(b.x, b.y, b.r * 1.55 * pulse, b.r * 1.3 * pulse);
      ctx.stroke();
      ctx.fillStyle = "rgba(255, 220, 120, 0.30)";
      ellipse(b.x, b.y, b.r * 1.7 * pulse, b.r * 1.45 * pulse);
      ctx.fill();
      drawTurtle(b.x, b.y, b.r, b.angle, { look: look, golden: true, walk: b.walk, scale: popScale });
      drawStar(b.x, b.y - b.r * 1.7 + Math.sin(elapsed * 4) * 3, b.r * 0.42, elapsed * 2);
      ctx.restore();
    } else {
      drawTurtle(b.x, b.y, b.r, b.angle, { look: look, walk: b.walk, scale: popScale });
    }
  }

  function drawStar(x, y, r, rot, fill, stroke) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = fill || "#ffd94d";
    ctx.strokeStyle = stroke || "#e0a81e";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var rad = i % 2 === 0 ? r : r * 0.45;
      var a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      var px = Math.cos(a) * rad, py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /* ---------------- 그리기: 가재 ---------------- */
  var CRAY = { body: "#c4472f", dark: "#8e2f1f", light: "#e46a4c", belly: "#d9583a" };
  function drawCrab(c) {
    var r = c.r * 0.84;
    var stun = c.stun > 0;
    var hunting = c.hunt && !stun && state === "playing";
    ctx.save();
    ctx.translate(c.x, c.y);
    if (hunting) {
      var pulse = 1 + Math.sin(elapsed * 8) * 0.08;
      ctx.fillStyle = "rgba(255, 70, 40, 0.16)";
      ellipse(0, 0, r * 1.75 * pulse, r * 1.45 * pulse);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(30, 70, 35, 0.26)";
    ellipse(0, r * 0.7, r * 1.35, r * 0.34);
    ctx.fill();
    ctx.rotate(c.angle);
    var sw = stun ? 0 : Math.sin(c.walk) * r * 0.1;
    ctx.lineCap = "round";
    // 더듬이
    ctx.strokeStyle = CRAY.dark;
    ctx.lineWidth = Math.max(1.1, r * 0.045);
    [-1, 1].forEach(function (s) {
      var wav = stun ? 0 : Math.sin(elapsed * 3 + s) * 0.15;
      ctx.beginPath();
      ctx.moveTo(r * 0.85, s * r * 0.1);
      ctx.quadraticCurveTo(r * 1.5, s * r * (0.35 + wav), r * 1.95, s * r * (0.95 + wav));
      ctx.stroke();
    });
    // 걷는 다리
    ctx.lineWidth = Math.max(1.5, r * 0.075);
    for (var i = 0; i < 4; i++) {
      var lx = r * (0.5 - i * 0.18), s2 = i % 2 === 0 ? sw : -sw;
      ctx.beginPath(); ctx.moveTo(lx, -r * 0.22); ctx.lineTo(lx - r * 0.1 + s2, -r * 0.6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(lx, r * 0.22); ctx.lineTo(lx - r * 0.1 - s2, r * 0.6); ctx.stroke();
    }
    // 집게발
    var snap = stun ? 0.08 : 0.22 + Math.sin(c.walk * 1.6) * 0.18;
    [-1, 1].forEach(function (s) {
      ctx.strokeStyle = CRAY.body;
      ctx.lineWidth = Math.max(2.4, r * 0.15);
      ctx.beginPath();
      ctx.moveTo(r * 0.6, s * r * 0.2);
      ctx.quadraticCurveTo(r * 0.95, s * r * 0.62, r * 1.18, s * r * 0.5);
      ctx.stroke();
      ctx.save();
      ctx.translate(r * 1.3, s * r * 0.48);
      ctx.rotate(-s * 0.2);
      ctx.fillStyle = CRAY.body;
      ellipse(0, 0, r * 0.3, r * 0.19);
      ctx.fill();
      ctx.fillStyle = CRAY.light;
      ctx.save(); ctx.translate(r * 0.2, 0); ctx.rotate(-snap);
      ellipse(r * 0.22, -r * 0.05, r * 0.25, r * 0.075); ctx.fill();
      ctx.restore();
      ctx.save(); ctx.translate(r * 0.2, 0); ctx.rotate(snap);
      ellipse(r * 0.22, r * 0.05, r * 0.25, r * 0.075); ctx.fill();
      ctx.restore();
      ctx.restore();
    });
    // 꼬리 부채
    ctx.fillStyle = CRAY.light;
    ellipse(-r * 1.25, 0, r * 0.17, r * 0.1); ctx.fill();
    ellipse(-r * 1.18, -r * 0.15, r * 0.15, r * 0.08, 0.5); ctx.fill();
    ellipse(-r * 1.18, r * 0.15, r * 0.15, r * 0.08, -0.5); ctx.fill();
    // 배 마디
    ctx.strokeStyle = CRAY.dark;
    ctx.lineWidth = Math.max(1, r * 0.04);
    for (var k = 3; k >= 0; k--) {
      ctx.fillStyle = k % 2 ? CRAY.body : CRAY.belly;
      ellipse(-r * (0.2 + k * 0.24), 0, r * (0.25 - k * 0.025), r * (0.3 - k * 0.04));
      ctx.fill();
      ctx.stroke();
    }
    // 머리가슴
    ctx.fillStyle = CRAY.body;
    ellipse(r * 0.38, 0, r * 0.52, r * 0.33);
    ctx.fill();
    ctx.fillStyle = CRAY.dark;
    ctx.beginPath();
    ctx.moveTo(r * 0.85, -r * 0.07);
    ctx.lineTo(r * 1.08, 0);
    ctx.lineTo(r * 0.85, r * 0.07);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ellipse(r * 0.28, -r * 0.12, r * 0.3, r * 0.09, -0.15);
    ctx.fill();
    // 눈 (사냥 중이면 빨갛게)
    [-1, 1].forEach(function (s) {
      var ex = r * 0.78, ey = s * r * 0.17;
      ctx.fillStyle = "#ffffff";
      ellipse(ex, ey, r * 0.12, r * 0.12);
      ctx.fill();
      if (stun) {
        ctx.strokeStyle = "#26392b";
        ctx.lineWidth = Math.max(1.4, r * 0.05);
        var er = r * 0.07;
        ctx.beginPath();
        ctx.moveTo(ex - er, ey - er); ctx.lineTo(ex + er, ey + er);
        ctx.moveTo(ex + er, ey - er); ctx.lineTo(ex - er, ey + er);
        ctx.stroke();
      } else {
        ctx.fillStyle = hunting ? "#ff2a1a" : "#26392b";
        ellipse(ex + r * 0.04, ey, r * 0.06, r * 0.06);
        ctx.fill();
        ctx.strokeStyle = "#6e2116";
        ctx.lineWidth = Math.max(1.6, r * 0.07);
        ctx.beginPath();
        ctx.moveTo(ex - r * 0.1, s * r * 0.3);
        ctx.lineTo(ex + r * 0.12, s * r * 0.2);
        ctx.stroke();
      }
    });
    ctx.restore();
    if (stun) {
      for (var s3 = 0; s3 < 3; s3++) {
        var sa = elapsed * 4 + (s3 / 3) * Math.PI * 2;
        drawStar(c.x + Math.cos(sa) * c.r * 0.75, c.y - c.r * 1.05 + Math.sin(sa) * c.r * 0.22, c.r * 0.3, sa);
      }
    } else if (hunting) {
      ctx.save();
      ctx.font = '20px "Jua", sans-serif';
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(80, 20, 10, 0.8)";
      ctx.strokeText("!", c.x, c.y - c.r * 1.25);
      ctx.fillStyle = "#ff6a4a";
      ctx.fillText("!", c.x, c.y - c.r * 1.25);
      ctx.restore();
    }
  }

  function drawItem(it) {
    var bobY = Math.sin(elapsed * 3.4) * 4;
    var blink = it.life < 2.5 ? (Math.sin(elapsed * 12) > 0 ? 1 : 0.35) : 1;
    ctx.save();
    ctx.globalAlpha = blink;
    ctx.translate(it.x, it.y + bobY);
    var sc = 0.4 + 0.6 * (1 - Math.pow(1 - it.pop, 3));
    ctx.scale(sc, sc);
    ctx.fillStyle = "rgba(30, 70, 35, 0.25)";
    ellipse(0, it.r * 1.05 - bobY, it.r * 0.8, it.r * 0.26);
    ctx.fill();
    var pulse = 1 + Math.sin(elapsed * 5) * 0.08;
    ctx.fillStyle = "rgba(255, 248, 226, 0.95)";
    ellipse(0, 0, it.r * pulse, it.r * pulse);
    ctx.fill();
    ctx.strokeStyle = "#f2a541";
    ctx.lineWidth = 3;
    ellipse(0, 0, it.r * pulse, it.r * pulse);
    ctx.stroke();
    var r = it.r;
    if (it.kind === "petal") {
      ctx.fillStyle = "#f2a7c3";
      for (var p = 0; p < 6; p++) {
        var a = (p / 6) * Math.PI * 2 + elapsed * 0.8;
        ellipse(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42, r * 0.34, r * 0.22, a);
        ctx.fill();
      }
      ctx.fillStyle = "#f7c948";
      ellipse(0, 0, r * 0.26, r * 0.26);
      ctx.fill();
    } else if (it.kind === "leaf") {
      ctx.rotate(-0.6 + Math.sin(elapsed * 3) * 0.15);
      ctx.fillStyle = "#4f9d63";
      ctx.beginPath();
      ctx.moveTo(-r * 0.62, r * 0.62);
      ctx.quadraticCurveTo(-r * 0.55, -r * 0.55, r * 0.66, -r * 0.66);
      ctx.quadraticCurveTo(r * 0.55, r * 0.55, -r * 0.62, r * 0.62);
      ctx.fill();
      ctx.strokeStyle = "#35704a";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, r * 0.55);
      ctx.quadraticCurveTo(0, 0, r * 0.58, -r * 0.58);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#e58bb1";
      [-0.85, -0.42, 0, 0.42, 0.85].forEach(function (tilt) {
        ctx.save();
        ctx.rotate(tilt);
        ctx.beginPath();
        ctx.moveTo(0, r * 0.5);
        ctx.quadraticCurveTo(-r * 0.34, -r * 0.1, 0, -r * 0.68);
        ctx.quadraticCurveTo(r * 0.34, -r * 0.1, 0, r * 0.5);
        ctx.fill();
        ctx.restore();
      });
      ctx.fillStyle = "#f7c948";
      ellipse(0, r * 0.28, r * 0.2, r * 0.16);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ---------------- 그리기: 필살기 · 효과 ---------------- */
  function drawPlayerFx() {
    var P = stats();
    if (state !== "playing") return;
    // 껍질 닫기: 회전하는 금빛 육각 방패
    if (skill.active === "shell") {
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(elapsed * 1.5);
      var hr = player.r * 1.55 * (1 + Math.sin(elapsed * 6) * 0.04);
      ctx.beginPath();
      for (var h = 0; h < 6; h++) {
        var a = (h / 6) * Math.PI * 2;
        if (h === 0) ctx.moveTo(Math.cos(a) * hr, Math.sin(a) * hr);
        else ctx.lineTo(Math.cos(a) * hr, Math.sin(a) * hr);
      }
      ctx.closePath();
      ctx.fillStyle = "rgba(255, 214, 120, 0.18)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 200, 90, 0.95)";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();
    }
    // 연꽃 방패
    if (shieldOn) {
      ctx.save();
      var sp2 = 1 + Math.sin(elapsed * 4) * 0.05;
      ctx.strokeStyle = "rgba(229, 139, 177, 0.9)";
      ctx.lineWidth = 3.5;
      ellipse(player.x, player.y, player.r * 1.45 * sp2, player.r * 1.28 * sp2);
      ctx.stroke();
      ctx.fillStyle = "rgba(242, 167, 195, 0.16)";
      ellipse(player.x, player.y, player.r * 1.45 * sp2, player.r * 1.28 * sp2);
      ctx.fill();
      ctx.restore();
    }
    // 늑대거북: 사냥 준비 고리 (준비되면 점선이 돌고, 쿨타임 중엔 차오른다)
    if (P.eat) {
      ctx.save();
      ctx.translate(player.x, player.y);
      var er = player.r * 1.32;
      ctx.lineWidth = 3;
      if (player.eatCd <= 0) {
        ctx.setLineDash([7, 6]);
        ctx.lineDashOffset = -elapsed * 20;
        ctx.strokeStyle = "rgba(255, 120, 60, 0.9)";
        ellipse(0, 0, er, er * 0.9);
        ctx.stroke();
      } else {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
        ctx.beginPath();
        ctx.arc(0, 0, er, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - player.eatCd / P.eat));
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawTrail() {
    // 미끄럼 질주 잔상
    trail.forEach(function (p, i) {
      if (i % 2) return;
      ctx.save();
      ctx.globalAlpha = 0.3 * (1 - p.t);
      drawTurtle(p.x, p.y, player.r, p.angle, { look: player.sp.look, walk: p.walk, noShadow: true });
      ctx.restore();
    });
    if (skill.active === "dash" && state === "playing") {
      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      for (var i = 0; i < 4; i++) {
        var off = (i - 1.5) * player.r * 0.45;
        var bx = player.x - Math.cos(player.angle) * player.r * (1.4 + (i % 2) * 0.4);
        var by = player.y - Math.sin(player.angle) * player.r * (1.4 + (i % 2) * 0.4);
        var nx = -Math.sin(player.angle) * off, ny = Math.cos(player.angle) * off;
        ctx.beginPath();
        ctx.moveTo(bx + nx, by + ny);
        ctx.lineTo(bx + nx - Math.cos(player.angle) * player.r * 0.9, by + ny - Math.sin(player.angle) * player.r * 0.9);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawEffects() {
    // 꽃잎 폭탄 파동
    shockwaves.forEach(function (s) {
      ctx.save();
      ctx.globalAlpha = 0.75 * (1 - s.t);
      ctx.strokeStyle = "#f2a7c3";
      ctx.lineWidth = 7 * (1 - s.t) + 2;
      ellipse(s.x, s.y, s.maxR * s.t, s.maxR * 0.82 * s.t);
      ctx.stroke();
      ctx.strokeStyle = "#ffd94d";
      ctx.lineWidth = 3;
      ellipse(s.x, s.y, s.maxR * 0.8 * s.t, s.maxR * 0.66 * s.t);
      ctx.stroke();
      ctx.restore();
    });

    // 연못의 부름 물결
    rings.forEach(function (g) {
      ctx.save();
      ctx.globalAlpha = 0.7 * (1 - g.t);
      ctx.strokeStyle = "#a6e0ff";
      ctx.lineWidth = 3 + 3 * (1 - g.t);
      var rr = 240 * unit() * g.t;
      ellipse(g.x, g.y, rr, rr * 0.82);
      ctx.stroke();
      ctx.restore();
    });

    // 한입 물기: 부채꼴과 닫히는 큰 턱
    jaws.forEach(function (j) {
      var t = j.t;
      ctx.save();
      ctx.translate(j.x, j.y);
      ctx.rotate(j.angle);
      ctx.globalAlpha = 0.28 * (1 - t);
      ctx.fillStyle = "#ff9a4d";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, j.range * Math.min(1, t * 4), -1.25, 1.25);
      ctx.closePath();
      ctx.fill();
      var close = Math.min(1, t / 0.3);
      var J = j.range * 0.3, cx = j.range * 0.5;
      ctx.globalAlpha = t < 0.6 ? 1 : (1 - t) / 0.4;
      [-1, 1].forEach(function (s) {
        ctx.save();
        ctx.translate(cx - J, 0);
        ctx.rotate(s * 0.85 * (1 - close));
        ctx.fillStyle = "#6e6a4a";
        ctx.strokeStyle = "#3d3622";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(J, s * J * 0.75, J * 2.1, s * J * 0.05);
        ctx.lineTo(0, s * J * 0.02);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#fffaf0";
        for (var q = 0; q < 5; q++) {
          var tx = J * (0.35 + q * 0.33);
          ctx.beginPath();
          ctx.moveTo(tx - J * 0.09, s * J * 0.03);
          ctx.lineTo(tx, -s * J * 0.14);
          ctx.lineTo(tx + J * 0.09, s * J * 0.03);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      });
      ctx.restore();
    });

    // 나뭇잎 유도탄
    projectiles.forEach(function (p) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle + Math.PI / 4);
      var r = 17 * unit();
      ctx.fillStyle = "#4f9d63";
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, r * 0.7);
      ctx.quadraticCurveTo(-r * 0.6, -r * 0.6, r * 0.75, -r * 0.75);
      ctx.quadraticCurveTo(r * 0.6, r * 0.6, -r * 0.7, r * 0.7);
      ctx.fill();
      ctx.strokeStyle = "#35704a";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.62, r * 0.62);
      ctx.quadraticCurveTo(0, 0, r * 0.66, -r * 0.66);
      ctx.stroke();
      ctx.restore();
    });

    // 바구니로 날아가는 아기
    flyers.forEach(function (f) {
      var t = f.t;
      var ease = 1 - Math.pow(1 - t, 2);
      var bx = player.x - Math.cos(player.angle) * player.r * 0.14;
      var by = player.y - Math.sin(player.angle) * player.r * 0.14;
      var x = f.x + (bx - f.x) * ease;
      var y = f.y + (by - f.y) * ease - Math.sin(t * Math.PI) * 46;
      drawTurtle(x, y, f.r, f.angle + t * 2.5, {
        look: player.sp.look, golden: f.golden, walk: elapsed * 10, scale: 1 - t * 0.55
      });
    });

    sparkles.forEach(function (s) {
      var a = 1 - s.t / s.life;
      ctx.save();
      ctx.globalAlpha = a;
      drawStar(s.x, s.y, 5 + 4 * a, s.t * 5, s.color, s.color ? "rgba(90, 30, 20, 0.6)" : null);
      ctx.restore();
    });

    floaters.forEach(function (f) {
      var a = f.t < 0.15 ? f.t / 0.15 : 1 - Math.max(0, (f.t - 0.75) / 0.4);
      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.font = (f.gold || f.red ? "21px" : "19px") + ' "Jua", sans-serif';
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = f.red ? "rgba(90, 24, 16, 0.8)" : "rgba(38, 74, 46, 0.75)";
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.red ? "#ffb4a2" : f.gold ? "#ffd94d" : "#ffffff";
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    });

    // 저녁 빛 속 반딧불
    decor.forEach(function (d) {
      if (d.kind !== "firefly") return;
      var x = d.fx * W + Math.sin(elapsed * 0.5 + d.ph) * 22;
      var y = d.fy * H + Math.cos(elapsed * 0.4 + d.ph * 1.7) * 14;
      var glow = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 1.8 + d.ph * 3), 2);
      ctx.save();
      ctx.globalAlpha = glow * 0.8;
      ctx.fillStyle = "#ffe9a3";
      ellipse(x, y, 2.4 * d.s, 2.4 * d.s);
      ctx.fill();
      ctx.globalAlpha = glow * 0.25;
      ellipse(x, y, 6 * d.s, 6 * d.s);
      ctx.fill();
      ctx.restore();
    });

    var v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
    v.addColorStop(0, "rgba(20, 50, 35, 0)");
    v.addColorStop(1, "rgba(20, 50, 35, 0.30)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (shake > 0) {
      ctx.translate((Math.random() - 0.5) * 14 * shake, (Math.random() - 0.5) * 14 * shake);
    }
    drawMeadow();
    if (itemOnField) drawItem(itemOnField);
    babies.forEach(drawBaby);
    if (golden) drawBaby(golden);
    crabs.forEach(drawCrab);
    drawTrail();
    // 가재에게 맞은 뒤 무적 시간에는 깜빡인다
    var blinkAlpha = invuln > 0 && state === "playing" ? (Math.sin(elapsed * 22) > 0 ? 0.45 : 0.9) : 1;
    ctx.save();
    ctx.globalAlpha = blinkAlpha;
    drawTurtle(player.x, player.y, player.r, player.angle, {
      look: player.sp.look,
      walk: player.walk,
      moving: player.moving,
      basket: true,
      closed: state === "playing" && skill.active === "shell",
      cracked: state === "playing" && player.armorHits > 0
    });
    ctx.restore();
    drawPlayerFx();
    drawEffects();
    ctx.restore();
    if (hurtFlash > 0) {
      ctx.fillStyle = "rgba(217, 83, 79," + (0.28 * hurtFlash) + ")";
      ctx.fillRect(0, 0, W, H);
    }
  }

  // 고르기 카드·도감용 작은 그림
  function drawMini(cv, sp, size) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(size * dpr);
    cv.height = Math.round(size * dpr);
    var c2 = cv.getContext("2d");
    c2.setTransform(dpr, 0, 0, dpr, 0, 0);
    c2.clearRect(0, 0, size, size);
    var prev = ctx;
    ctx = c2;
    var r = size * 0.25;
    drawTurtle(size / 2, size / 2 + r * 0.1, r, -Math.PI / 2, { look: sp.look, walk: 0.6, moving: 0 });
    ctx = prev;
  }

  /* ---------------- 메인 루프 ---------------- */
  buildPicker();
  updateItemBtn();
  updateSkillBtn();
  updateHud(true);

  var last = performance.now();
  function frame(now) {
    var dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
