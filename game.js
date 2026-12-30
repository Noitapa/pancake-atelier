(function () {
  'use strict';

  const STORAGE_KEY = 'pancake-atelier.history.v1';
  const N_MIN = 3;
  const N_MAX = 12;
  const N_DEFAULT = 6;
  const MAX_HISTORY = 300;
  const SPATULA_TIP = { x: 6, y: 45 };

  const els = {};
  const state = {
    phase: 'setup',
    n: N_DEFAULT,
    initial: [],
    stack: [],
    moves: 0,
    optimal: null,
    elapsedMs: 0,
    startedAt: 0,
    timerId: null,
    session: 0,
    activeGap: null,
    activeSource: null,
    flipSource: null,
    geometry: null,
    recordKey: null,
    lastResult: null,
    storageOK: true,
    deletePending: null,
    deleteTimer: null,
    resizePending: false,
    layoutRaf: 0,
    lastPointerAt: -1e9,
    lastPointer: { x: 0, y: 0, inside: false, type: 'mouse' },
    startOverlayTimer: null,
    winTimers: []
  };

  let historyRecords = [];
  let storageNoticeShown = false;
  let drawerOpen = null;
  let lastDrawerTrigger = null;
  const drawerHideTimers = { history: 0, rules: 0 };
  let confirmOpen = false;
  let confirmState = null;
  let lastModalFocus = null;

  const spatulaPos = { x: 0, y: 0, tx: 0, ty: 0, visible: false, raf: 0, initialized: false };

  /* ------------------------------------------------------------------------
     基础工具
     ------------------------------------------------------------------------ */

  function $(id) {
    return document.getElementById(id);
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function clampN(value) {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return N_DEFAULT;
    return clamp(n, N_MIN, N_MAX);
  }

  function levelFor(n) {
    if (n <= 4) return { key: 'light', label: '轻食' };
    if (n <= 7) return { key: 'classic', label: '经典' };
    if (n <= 10) return { key: 'advanced', label: '进阶' };
    return { key: 'master', label: '大师' };
  }

  function makeKey(n, arr) {
    return n + ':' + arr.join('-');
  }

  function rangeText(from, to) {
    const out = [];
    for (let v = from; v <= to; v++) out.push(String(v));
    return out.join(' · ');
  }

  function formatInitial(arr) {
    return arr.join(' · ');
  }

  function formatClock(ms) {
    const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return pad2(minutes) + ':' + pad2(seconds);
  }

  function formatDateTime(ts) {
    const d = new Date(Number(ts) || Date.now());
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function randomInt(max) {
    if (max <= 0) return 0;
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      const limit = Math.floor(0x100000000 / max) * max;
      const buf = new Uint32Array(1);
      let value;
      do {
        window.crypto.getRandomValues(buf);
        value = buf[0];
      } while (value >= limit);
      return value % max;
    }
    return Math.floor(Math.random() * max);
  }

  function isValidPermutation(arr, n) {
    if (!Array.isArray(arr) || arr.length !== n) return false;
    const seen = new Set();
    for (let i = 0; i < arr.length; i++) {
      const v = Number(arr[i]);
      if (!Number.isInteger(v) || v < 1 || v > n || seen.has(v)) return false;
      seen.add(v);
    }
    return true;
  }

  function isSolved(stack) {
    for (let i = 0; i < stack.length; i++) {
      if (stack[i] !== i + 1) return false;
    }
    return true;
  }

  /* ------------------------------------------------------------------------
     DOM 缓存
     ------------------------------------------------------------------------ */

  function cacheDom() {
    els.app = document.querySelector('.app');
    els.historyCount = $('historyCount');
    els.rulesBtn = $('rulesBtn');
    els.historyBtn = $('historyBtn');
    els.targetTower = $('targetTower');
    els.targetN = $('targetN');
    els.sceneTiles = $('sceneTiles');
    els.storageNote = $('storageNote');
    els.bestRuleNote = $('bestRuleNote');
    els.modePill = $('modePill');
    els.modeText = $('modeText');
    els.hudMoves = $('hudMoves');
    els.hudTimer = $('hudTimer');
    els.hudGoal = $('hudGoal');
    els.stageCaption = $('stageCaption');

    els.stage = $('stage');
    els.playfield = $('playfield');
    els.board = $('board');
    els.stackShadow = $('stackShadow');
    els.pancakeStack = $('pancakeStack');
    els.flipLayer = $('flipLayer');
    els.gapIndicator = $('gapIndicator');
    els.gapTag = $('gapTag');
    els.gapTagText = $('gapTagText');
    els.gapLayer = $('gapLayer');
    els.steamLayer = $('steamLayer');
    els.fxLayer = $('fxLayer');
    els.spatula = $('spatula');
    els.spatulaSwing = $('spatulaSwing');

    els.startOverlay = $('startOverlay');
    els.startRulesBtn = $('startRulesBtn');
    els.startHistoryBtn = $('startHistoryBtn');
    els.startHistoryCount = $('startHistoryCount');
    els.nPickerLabel = $('nPickerLabel');
    els.nDifficulty = $('nDifficulty');
    els.nMinus = $('nMinus');
    els.nPlus = $('nPlus');
    els.nValue = $('nValue');
    els.nRange = $('nRange');
    els.nQuickButtons = Array.from(document.querySelectorAll('.n-quick button'));
    els.startBtn = $('startBtn');
    els.startBtnMeta = $('startBtnMeta');

    els.winBurst = $('winBurst');
    els.winBurstSub = $('winBurstSub');
    els.winDock = $('winDock');
    els.winDockTitle = $('winDockTitle');
    els.winDockMeta = $('winDockMeta');
    els.dockReplayBtn = $('dockReplayBtn');
    els.dockNewBtn = $('dockNewBtn');

    els.ticketStatus = $('ticketStatus');
    els.ticketTitle = $('ticketTitle');
    els.ticketBody = $('ticketBody');
    els.orderGoal = $('orderGoal');
    els.orderInitial = $('orderInitial');
    els.ticketMoves = $('ticketMoves');
    els.ticketOptimal = $('ticketOptimal');
    els.ticketBest = $('ticketBest');
    els.ticketFootnote = $('ticketFootnote');

    els.resultBox = $('resultBox');
    els.resultTitle = $('resultTitle');
    els.resultSummary = $('resultSummary');
    els.resMoves = $('resMoves');
    els.resOptimal = $('resOptimal');
    els.resTime = $('resTime');
    els.resBest = $('resBest');
    els.resultFlag = $('resultFlag');
    els.resultCompletedAt = $('resultCompletedAt');

    els.playControls = $('playControls');
    els.restartBtn = $('restartBtn');
    els.abandonBtn = $('abandonBtn');
    els.controlsHint = $('controlsHint');
    els.resultControls = $('resultControls');
    els.newGameBtn = $('newGameBtn');
    els.replaySameBtn = $('replaySameBtn');
    els.backToSetupBtn = $('backToSetupBtn');

    els.scrim = $('scrim');
    els.historyDrawer = $('historyDrawer');
    els.rulesDrawer = $('rulesDrawer');
    els.histCount = $('histCount');
    els.histPlays = $('histPlays');
    els.histPerfect = $('histPerfect');
    els.clearHistoryBtn = $('clearHistoryBtn');
    els.historyList = $('historyList');
    els.historyNote = $('historyNote');
    els.drawerCloseButtons = Array.from(document.querySelectorAll('[data-close-drawer]'));

    els.confirmModal = $('confirmModal');
    els.confirmMark = $('confirmMark');
    els.confirmKicker = $('confirmKicker');
    els.confirmTitle = $('confirmTitle');
    els.confirmMessage = $('confirmMessage');
    els.confirmOkBtn = $('confirmOkBtn');
    els.confirmCancelBtn = $('confirmCancelBtn');
    els.confirmCard = els.confirmModal.querySelector('.modal-card');

    els.toastRegion = $('toastRegion');
    els.liveRegion = $('liveRegion');
  }

  /* ------------------------------------------------------------------------
     煎饼排序理论最少步数（IDA* + 相邻对启发式）
     - 每次翻面最多只能新接上一对相邻数（含底部哨兵 N+1），
       因此 h = N - 已相邻对数 是可采纳下界。
     ------------------------------------------------------------------------ */

  function solvePancake(initial) {
    const n = initial.length;
    const a = new Int16Array(n + 1);
    for (let i = 0; i < n; i++) a[i] = initial[i];
    a[n] = n + 1;

    function adjacencyCount() {
      let count = 0;
      for (let i = 0; i < n; i++) {
        const d = a[i] - a[i + 1];
        if (d === 1 || d === -1) count++;
      }
      return count;
    }

    function reversePrefix(k) {
      let i = 0;
      let j = k - 1;
      while (i < j) {
        const t = a[i];
        a[i] = a[j];
        a[j] = t;
        i++;
        j--;
      }
    }

    function dfs(g, bound, lastK) {
      const h = n - adjacencyCount();
      const f = g + h;
      if (f > bound) return f;
      if (h === 0) return -1;

      let min = 1e9;
      const first = a[0];
      const good = [];
      const bad = [];

      for (let k = n; k >= 2; k--) {
        if (k === lastK) continue;
        let createsAdjacency;
        if (k === n) createsAdjacency = first === n;
        else createsAdjacency = Math.abs(first - a[k]) === 1;
        if (createsAdjacency) good.push(k);
        else bad.push(k);
      }

      for (let pass = 0; pass < 2; pass++) {
        const list = pass === 0 ? good : bad;
        for (let idx = 0; idx < list.length; idx++) {
          const k = list[idx];
          reversePrefix(k);
          const r = dfs(g + 1, bound, k);
          reversePrefix(k);
          if (r === -1) return -1;
          if (r < min) min = r;
        }
      }
      return min;
    }

    if (isSolved(initial)) return 0;

    let bound = n - adjacencyCount();
    for (let guard = 0; guard < 64; guard++) {
      const r = dfs(0, bound, 0);
      if (r === -1) return bound;
      if (r >= 1e9) return bound;
      bound = r;
    }
    return bound;
  }

  /* ------------------------------------------------------------------------
     历史记录：读写、校验、排序
     ------------------------------------------------------------------------ */

  function sortHistory() {
    historyRecords.sort(function (a, b) {
      return (b.lastCompletedAt || 0) - (a.lastCompletedAt || 0);
    });
  }

  function sanitizeRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const n = Number(raw.n);
    if (!Number.isInteger(n) || n < N_MIN || n > N_MAX) return null;
    if (!Array.isArray(raw.initial) || raw.initial.length !== n) return null;
    const initial = raw.initial.map(Number);
    if (!isValidPermutation(initial, n)) return null;

    const lastMovesRaw = Number(raw.lastMoves);
    const bestMovesRaw = Number(raw.bestMoves);
    let lastMoves = Number.isInteger(lastMovesRaw) && lastMovesRaw >= 0 ? lastMovesRaw : 0;
    let bestMoves = Number.isInteger(bestMovesRaw) && bestMovesRaw >= 0 ? bestMovesRaw : lastMoves;
    let lastTimeMs = Number.isFinite(Number(raw.lastTimeMs)) && Number(raw.lastTimeMs) >= 0 ? Math.round(Number(raw.lastTimeMs)) : 0;
    let bestTimeMs = Number.isFinite(Number(raw.bestTimeMs)) && Number(raw.bestTimeMs) >= 0 ? Math.round(Number(raw.bestTimeMs)) : lastTimeMs;
    if (lastMoves < bestMoves) {
      bestMoves = lastMoves;
      bestTimeMs = lastTimeMs;
    } else if (lastMoves === bestMoves && lastTimeMs < bestTimeMs) {
      bestTimeMs = lastTimeMs;
    }

    const now = Date.now();
    const firstCompletedAt = Number.isFinite(Number(raw.firstCompletedAt)) && Number(raw.firstCompletedAt) > 0 ? Number(raw.firstCompletedAt) : now;
    const lastCompletedAt = Number.isFinite(Number(raw.lastCompletedAt)) && Number(raw.lastCompletedAt) > 0 ? Number(raw.lastCompletedAt) : firstCompletedAt;
    const bestAt = Number.isFinite(Number(raw.bestAt)) && Number(raw.bestAt) > 0 ? Number(raw.bestAt) : lastCompletedAt;
    const playsRaw = Number(raw.plays);
    const plays = Number.isInteger(playsRaw) && playsRaw >= 1 ? playsRaw : 1;
    const optRaw = Number(raw.optimal);
    const optimal = Number.isInteger(optRaw) && optRaw >= 0 && optRaw <= 60 ? optRaw : solvePancake(initial);

    return {
      id: makeKey(n, initial),
      n: n,
      initial: initial,
      optimal: optimal,
      bestMoves: bestMoves,
      bestTimeMs: bestTimeMs,
      lastMoves: lastMoves,
      lastTimeMs: lastTimeMs,
      plays: plays,
      firstCompletedAt: firstCompletedAt,
      lastCompletedAt: lastCompletedAt,
      bestAt: bestAt
    };
  }

  function loadHistoryFromStorage() {
    let raw;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (err) {
      state.storageOK = false;
      return [];
    }
    state.storageOK = true;
    if (!raw) return [];

    let data;
    try {
      data = JSON.parse(raw);
    } catch (err) {
      return [];
    }
    const list = Array.isArray(data) ? data : (data && Array.isArray(data.records) ? data.records : []);
    const seen = new Set();
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const rec = sanitizeRecord(list[i]);
      if (rec && !seen.has(rec.id)) {
        seen.add(rec.id);
        out.push(rec);
      }
      if (out.length >= MAX_HISTORY) break;
    }
    out.sort(function (a, b) {
      return (b.lastCompletedAt || 0) - (a.lastCompletedAt || 0);
    });
    return out;
  }

  function saveHistory() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, records: historyRecords }));
      if (!state.storageOK) {
        state.storageOK = true;
        updateStorageNotes();
      }
      return true;
    } catch (err) {
      state.storageOK = false;
      updateStorageNotes();
      if (!storageNoticeShown) {
        storageNoticeShown = true;
        showToast('浏览器存储不可用，档案仅在本次页面保留', { duration: 3800 });
      }
      return false;
    }
  }

  function updateStorageNotes() {
    if (!els.storageNote) return;
    if (state.storageOK) {
      els.storageNote.textContent = '记录只保存在这台设备的浏览器里';
      els.historyNote.textContent = '历史记录保存在这台设备的浏览器中。每个初始排列只占一条，重玩会刷新最佳成绩。';
      els.bestRuleNote.textContent = '最佳成绩：步数更少优先，同歩数比用时';
    } else {
      els.storageNote.textContent = '浏览器存储不可用，档案仅在本次页面保留';
      els.historyNote.textContent = '浏览器存储不可用：本次新档案只保留在当前页面，关闭或刷新后会消失。';
      els.bestRuleNote.textContent = '当前为临时档案：关闭页面后不会保留';
    }
  }

  function findRecord(key) {
    for (let i = 0; i < historyRecords.length; i++) {
      if (historyRecords[i].id === key) return historyRecords[i];
    }
    return null;
  }

  function updateHistoryBadges() {
    const count = historyRecords.length;
    els.historyCount.textContent = String(count);
    els.startHistoryCount.textContent = String(count);
    els.historyCount.setAttribute('aria-label', '历史记录共 ' + count + ' 条');
  }

  /* ------------------------------------------------------------------------
     生成排列
     ------------------------------------------------------------------------ */

  function generatePuzzle(n) {
    const avoid = new Set();
    for (let i = 0; i < historyRecords.length; i++) {
      if (historyRecords[i].n === n) avoid.add(historyRecords[i].id);
    }
    const solvedId = makeKey(n, Array.from({ length: n }, function (_, i) { return i + 1; }));
    let fallback = null;

    for (let attempt = 0; attempt < 180; attempt++) {
      const p = Array.from({ length: n }, function (_, i) { return i + 1; });
      for (let i = n - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        const t = p[i];
        p[i] = p[j];
        p[j] = t;
      }
      const id = makeKey(n, p);
      if (id === solvedId) continue;
      if (!fallback) fallback = p.slice();
      if (!avoid.has(id)) return p;
    }
    if (fallback) return fallback;

    const p = Array.from({ length: n }, function (_, i) { return i + 1; });
    const t = p[0];
    p[0] = p[1];
    p[1] = t;
    return p;
  }

  /* ------------------------------------------------------------------------
     数量选择、目标蓝图与界面文案
     ------------------------------------------------------------------------ */

  function updatePickerUI() {
    const n = state.n;
    const lv = levelFor(n);
    const locked = state.phase !== 'setup';

    els.nValue.textContent = String(n);
    els.nRange.value = String(n);
    els.nRange.style.setProperty('--fill', (((n - N_MIN) / (N_MAX - N_MIN)) * 100).toFixed(2) + '%');
    els.nRange.disabled = locked;
    els.nMinus.disabled = locked || n <= N_MIN;
    els.nPlus.disabled = locked || n >= N_MAX;
    els.nRange.setAttribute('aria-valuetext', n + ' 张，' + lv.label);
    els.nDifficulty.textContent = lv.label + ' · ' + n + ' 张';
    els.nDifficulty.dataset.level = lv.key;
    els.startBtnMeta.textContent = n + ' 张 · ' + lv.label;
    els.startBtn.disabled = locked;

    for (let i = 0; i < els.nQuickButtons.length; i++) {
      const btn = els.nQuickButtons[i];
      const v = Number(btn.dataset.n);
      btn.disabled = locked;
      btn.setAttribute('aria-pressed', v === n ? 'true' : 'false');
    }
  }

  function renderTargetTower(n) {
    let html = '';
    for (let v = 1; v <= n; v++) {
      const frac = 0.42 + 0.58 * ((v - 1) / (n - 1));
      html += '<div class="tower-row"><span class="tower-bar" style="--w:' + (frac * 100).toFixed(2) + '%"></span><span class="tower-num">' + v + '</span></div>';
    }
    els.targetTower.innerHTML = html;
    els.targetTower.classList.toggle('is-dense', n >= 10);
  }

  function syncNLabels() {
    updatePickerUI();
    renderTargetTower(state.n);
    els.targetN.textContent = String(state.n);
    els.orderGoal.textContent = rangeText(1, state.n);
    els.hudGoal.textContent = '顶 1 · 底 ' + state.n;
  }

  function setN(value) {
    if (state.phase !== 'setup') return;
    state.n = clampN(value);
    syncNLabels();
    updateSetupTicket();
  }

  function updateSetupTicket() {
    els.orderInitial.textContent = '等待开火';
    els.ticketMoves.textContent = '0';
    els.ticketOptimal.textContent = '—';
    els.ticketBest.textContent = '—';
    els.ticketFootnote.textContent = '移动锅铲，金色落点会告诉你这一铲会翻起几张。';
  }

  function updateTicketLive() {
    if (state.phase === 'setup') {
      updateSetupTicket();
      return;
    }
    if (state.phase === 'won') return;

    const rec = findRecord(state.recordKey);
    els.orderInitial.textContent = formatInitial(state.initial);
    els.ticketMoves.textContent = String(state.moves);
    els.ticketOptimal.textContent = state.optimal == null ? '—' : state.optimal + ' 步';
    els.ticketBest.textContent = rec ? rec.bestMoves + ' 步' : '尚无';

    if (state.phase === 'flipping') {
      els.ticketFootnote.textContent = '翻面中，落稳后更新排列与步数。';
    } else if (rec) {
      els.ticketFootnote.textContent = '历史最佳 ' + rec.bestMoves + ' 步；重玩同一排列只会刷新这条档案。';
    } else {
      els.ticketFootnote.textContent = '移动锅铲，金色落点会告诉你这一铲会翻起几张。';
    }
  }

  const CAPTIONS = {
    setup: '选好张数，开始后移动锅铲寻找缝隙；按 <kbd>Tab</kbd> 再按 <kbd>Enter</kbd> 也能落铲。',
    playing: '移动锅铲找到缝隙，单击翻起上方全部煎饼；底边缝隙可翻整摞。按 <kbd>Tab</kbd> 再按 <kbd>Enter</kbd> 也能落铲。',
    flipping: '正在翻面……落稳之前，锅铲先歇一会儿。',
    won: '金塔已叠成！可以再来一局新排列，或重玩这一摞刷新最佳。'
  };

  function syncPhaseUI() {
    const phase = state.phase;
    const modeMap = {
      setup: ['idle', '等待开火'],
      playing: ['playing', '正在掌勺'],
      flipping: ['busy', '翻面中…'],
      won: ['won', '出餐成功']
    };
    const mode = modeMap[phase] || modeMap.setup;

    els.stage.dataset.phase = phase;
    els.modePill.dataset.mode = mode[0];
    els.modeText.textContent = mode[1];
    els.hudMoves.textContent = String(state.moves);
    els.hudGoal.textContent = '顶 1 · 底 ' + state.n;
    els.hudTimer.textContent = phase === 'setup' ? '00:00' : formatClock(state.elapsedMs);

    let status = 'idle';
    let statusLabel = '待开火';
    if (phase === 'won') {
      status = 'won';
      statusLabel = '已出餐';
    } else if (phase === 'playing' || phase === 'flipping') {
      status = 'playing';
      statusLabel = phase === 'flipping' ? '翻面中' : '进行中';
    }
    els.ticketStatus.dataset.status = status;
    els.ticketStatus.textContent = statusLabel;
    els.ticketTitle.textContent = phase === 'won' ? '金塔叠成' : '叠成金塔';

    const isWon = phase === 'won';
    els.ticketBody.hidden = isWon;
    els.resultBox.hidden = !isWon;
    els.playControls.hidden = isWon;
    els.resultControls.hidden = !isWon;
    els.restartBtn.disabled = phase !== 'playing';
    els.abandonBtn.disabled = phase !== 'playing';

    let hint = '';
    if (phase === 'setup') hint = '开始后可重新开始或放弃本局';
    else if (phase === 'flipping') hint = '翻面中，请稍候…';
    else if (phase === 'won') hint = '';
    else hint = state.moves > 0 ? '重新开始或放弃前会先向你确认' : '本局尚未翻面，可随时重新开始';
    els.controlsHint.textContent = hint;

    els.stageCaption.innerHTML = CAPTIONS[phase] || CAPTIONS.setup;

    if (phase === 'setup' || phase === 'won') {
      hideSpatula();
    }

    updateGapInteractivity();
    updatePickerUI();
    if (phase !== 'won') updateTicketLive();
  }

  function updateGapInteractivity() {
    const active = state.phase === 'playing';
    for (let i = 0; i < els.gapLayer.children.length; i++) {
      const btn = els.gapLayer.children[i];
      btn.tabIndex = active ? 0 : -1;
      btn.setAttribute('aria-disabled', active ? 'false' : 'true');
    }
  }

  /* ------------------------------------------------------------------------
     场景瓷砖（一次性生成的静态装饰）
     ------------------------------------------------------------------------ */

  function buildSceneTiles() {
    let html = '';
    const patterns = [0, 1, 0, 3, 0, 2, 1, 0, 4, 0, 1, 3];
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 12; c++) {
        let tone = patterns[(c + r * 5 + ((r * c) % 4)) % patterns.length];
        const special = (r * 7 + c * 11 + ((r + 2) * (c + 3)) % 7) % 17;
        if (special === 0) tone = 5;
        else if (special === 1) tone = 2;
        else if (special === 2) tone = 4;
        else if (special === 3) tone = 3;
        const rot = (((r * 5 + c * 3) % 9) - 4) * 0.1;
        html += '<span class="tile tile-' + tone + '" style="--rot:' + rot.toFixed(2) + 'deg"></span>';
      }
    }
    els.sceneTiles.innerHTML = html;
  }

  /* ------------------------------------------------------------------------
     几何布局
     ------------------------------------------------------------------------ */

  function computeGeometry(n, W, H) {
    const maxW = Math.max(168, Math.min(332, W - 86));
    const minW = maxW * 0.48;
    const topReserve = Math.min(156, Math.max(134, H * 0.23));
    const bottomReserve = Math.max(72, H * 0.125);
    const baseY = H - bottomReserve;
    const availH = baseY - topReserve;
    const idealSlot = Math.min(74, Math.max(56, H * 0.11));
    const slotH = Math.min(idealSlot, availH / n);
    const gap = Math.max(3.4, Math.min(8, slotH * 0.13));
    const h = slotH - gap;
    const topY = baseY - n * slotH;
    const labelSize = Math.min(28, Math.max(22, slotH * 0.48));
    const butterSize = Math.min(24, Math.max(14, slotH * 0.34));
    const edge = Math.max(2, Math.min(5, h * 0.12));
    const centerX = W / 2 - Math.min(18, W * 0.03);
    const boardW = Math.min(W - 28, maxW + 112);
    const boardH = Math.min(48, Math.max(38, H * 0.075));
    const boardLeft = W / 2 - boardW / 2;
    const activeTop = topY - 6;
    const activeBottom = H;

    function widthOf(value) {
      return maxW * (0.48 + 0.52 * ((value - 1) / (n - 1)));
    }

    function seamY(k) {
      return topY + k * slotH - gap / 2;
    }

    return {
      W: W,
      H: H,
      n: n,
      maxW: maxW,
      minW: minW,
      centerX: centerX,
      topY: topY,
      baseY: baseY,
      slotH: slotH,
      gap: gap,
      h: h,
      labelSize: labelSize,
      butterSize: butterSize,
      edge: edge,
      boardW: boardW,
      boardH: boardH,
      boardLeft: boardLeft,
      topReserve: topReserve,
      bottomReserve: bottomReserve,
      activeTop: activeTop,
      activeBottom: activeBottom,
      widthOf: widthOf,
      seamY: seamY
    };
  }

  function gapForY(y) {
    const g = state.geometry;
    if (!g) return null;
    if (y < g.activeTop || y > g.activeBottom) return null;
    let bestK = null;
    let bestDist = Infinity;
    for (let k = 2; k <= state.n; k++) {
      const d = Math.abs(y - g.seamY(k));
      if (d < bestDist) {
        bestDist = d;
        bestK = k;
      }
    }
    return bestK;
  }

  function positionStackShadow(width) {
    const g = state.geometry;
    if (!g) return;
    els.stackShadow.style.left = (g.centerX - width / 2).toFixed(2) + 'px';
    els.stackShadow.style.top = (g.baseY - 15).toFixed(2) + 'px';
    els.stackShadow.style.width = width.toFixed(2) + 'px';
  }

  function applyStaticLayout() {
    const g = state.geometry;
    if (!g) return;
    els.board.style.left = g.boardLeft.toFixed(2) + 'px';
    els.board.style.top = g.baseY.toFixed(2) + 'px';
    els.board.style.width = g.boardW.toFixed(2) + 'px';
    els.board.style.height = g.boardH.toFixed(2) + 'px';

    els.playfield.style.setProperty('--label-size', g.labelSize.toFixed(2) + 'px');
    els.playfield.style.setProperty('--butter-size', g.butterSize.toFixed(2) + 'px');
    els.playfield.style.setProperty('--edge', g.edge.toFixed(2) + 'px');

    els.steamLayer.style.setProperty('--steam-x', g.centerX.toFixed(2) + 'px');
    els.steamLayer.style.setProperty('--steam-y', (g.topY - 6).toFixed(2) + 'px');

    const wBottom = state.stack.length ? g.widthOf(state.stack[state.stack.length - 1]) : g.maxW;
    positionStackShadow(wBottom + 46);
  }

  function refreshGeometry() {
    const W = els.playfield.clientWidth;
    const H = els.playfield.clientHeight;
    if (!W || !H) return false;
    state.geometry = computeGeometry(state.n, W, H);
    return true;
  }

  /* ------------------------------------------------------------------------
     煎饼元素与栈渲染（DOM 顺序 = 从顶到底的视觉顺序）
     ------------------------------------------------------------------------ */

  function createPancakeEl(value, options) {
    const g = state.geometry;
    const clone = !!(options && options.clone);
    const isTop = !!(options && options.isTop);
    const w = g.widthOf(value);

    const el = document.createElement('div');
    el.className = 'pancake' + (clone ? ' flip-clone' : '');
    el.dataset.value = String(value);
    el.style.setProperty('--w', w.toFixed(2) + 'px');
    el.style.setProperty('--h', g.h.toFixed(2) + 'px');

    const a = (value * 37 + 11) % 100;
    const b = (value * 23 + 7) % 100;
    const c = (value * 53 + 19) % 100;
    el.style.setProperty('--s1x', (12 + a * 0.68).toFixed(1) + '%');
    el.style.setProperty('--s1y', (28 + b * 0.36).toFixed(1) + '%');
    el.style.setProperty('--s2x', (12 + c * 0.72).toFixed(1) + '%');
    el.style.setProperty('--s2y', (34 + a * 0.3).toFixed(1) + '%');
    el.style.setProperty('--s3x', (18 + b * 0.64).toFixed(1) + '%');
    el.style.setProperty('--s3y', (24 + c * 0.22).toFixed(1) + '%');

    const slab = document.createElement('span');
    slab.className = 'pancake-slab';
    el.appendChild(slab);

    if (isTop) {
      const butter = document.createElement('span');
      butter.className = 'butter';
      el.appendChild(butter);
    }

    const label = document.createElement('span');
    label.className = 'pancake-label';
    label.textContent = String(value);
    el.appendChild(label);

    return el;
  }

  function renderStack(options) {
    const opts = options || {};
    const g = state.geometry;
    const n = state.stack.length;
    if (!g || !n) return;

    const frag = document.createDocumentFragment();
    for (let i = 0; i < n; i++) {
      const value = state.stack[i];
      const el = createPancakeEl(value, { isTop: i === 0, clone: false });
      const w = g.widthOf(value);
      el.style.left = (g.centerX - w / 2).toFixed(2) + 'px';
      el.style.top = (g.topY + i * g.slotH).toFixed(2) + 'px';
      el.style.zIndex = String(n - i + 2);
      frag.appendChild(el);
    }
    els.pancakeStack.replaceChildren(frag);
    els.pancakeStack.setAttribute('aria-label', '当前煎饼堆，从顶端到底端为：' + state.stack.join('、'));
    positionStackShadow(g.widthOf(state.stack[n - 1]) + 46);

    if (opts.labelFade && !prefersReducedMotion()) {
      const labels = els.pancakeStack.querySelectorAll('.pancake-label');
      for (let i = 0; i < labels.length; i++) {
        const label = labels[i];
        label.animate([
          { opacity: 0, transform: 'translateY(-50%) scale(.82)' },
          { opacity: 1, transform: 'translateY(-50%) scale(1)' }
        ], {
          duration: 220,
          delay: 30 + Math.min(i, 8) * 14,
          easing: 'cubic-bezier(.2,1.2,.4,1)',
          fill: 'backwards'
        });
      }
    }
  }

  function animateStackIntro() {
    if (prefersReducedMotion()) return;
    const pancakes = els.pancakeStack.querySelectorAll('.pancake');
    for (let i = 0; i < pancakes.length; i++) {
      const el = pancakes[i];
      el.animate([
        { transform: 'translate3d(0,-26px,0) scale(.94)', opacity: 0 },
        { transform: 'translate3d(0,3px,0) scale(1.01)', opacity: 1, offset: 0.72 },
        { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 }
      ], {
        duration: 470,
        delay: 40 + i * 36,
        easing: 'cubic-bezier(.2,.85,.25,1)',
        fill: 'backwards'
      });
    }
    if (els.stackShadow.animate) {
      els.stackShadow.animate([
        { opacity: 0, transform: 'scaleX(.72)' },
        { opacity: 1, transform: 'scaleX(1)' }
      ], { duration: 520, delay: 120, easing: 'ease-out', fill: 'backwards' });
    }
  }

  /* ------------------------------------------------------------------------
     缝隙命中区与金线落铲指示
     ------------------------------------------------------------------------ */

  function buildGapLayer() {
    const g = state.geometry;
    const n = state.n;
    if (!g) return;

    const expected = Math.max(0, n - 1);
    if (els.gapLayer.children.length !== expected) {
      const frag = document.createDocumentFragment();
      for (let k = 2; k <= n; k++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'gap-zone';
        btn.dataset.k = String(k);
        btn.setAttribute('aria-label', gapAriaLabel(k));
        frag.appendChild(btn);
      }
      els.gapLayer.replaceChildren(frag);
    }

    const seams = [];
    for (let k = 2; k <= n; k++) seams.push(g.seamY(k));

    for (let idx = 0; idx < expected; idx++) {
      const k = idx + 2;
      const btn = els.gapLayer.children[idx];
      const top = idx === 0 ? g.activeTop : (seams[idx - 1] + seams[idx]) / 2;
      const bottom = idx === expected - 1 ? g.activeBottom : (seams[idx] + seams[idx + 1]) / 2;
      btn.dataset.k = String(k);
      btn.setAttribute('aria-label', gapAriaLabel(k));
      btn.style.top = top.toFixed(2) + 'px';
      btn.style.height = Math.max(8, bottom - top).toFixed(2) + 'px';
      btn.tabIndex = state.phase === 'playing' ? 0 : -1;
      btn.setAttribute('aria-disabled', state.phase === 'playing' ? 'false' : 'true');
    }
  }

  function gapAriaLabel(k) {
    if (k >= state.n) return '最底部缝隙：翻起全部 ' + state.n + ' 张煎饼';
    return '第 ' + k + ' 张下方的缝隙：翻起上方 ' + k + ' 张煎饼';
  }

  function indicatorSpanFor(k) {
    const g = state.geometry;
    const n = state.stack.length;
    if (!g || !n) return 160;
    const above = state.stack[k - 1];
    let widest = g.widthOf(above);
    if (k < n) widest = Math.max(widest, g.widthOf(state.stack[k]));
    return Math.min(g.W - 22, Math.max(156, widest + 68));
  }

  function positionIndicator(k) {
    const g = state.geometry;
    if (!g) return;
    const span = indicatorSpanFor(k);
    els.gapIndicator.style.left = (g.centerX - span / 2).toFixed(2) + 'px';
    els.gapIndicator.style.top = g.seamY(k).toFixed(2) + 'px';
    els.gapIndicator.style.width = span.toFixed(2) + 'px';
    els.gapIndicator.dataset.k = String(k);
    els.gapIndicator.dataset.kind = k >= state.n ? 'all' : 'part';
    els.gapTagText.textContent = k >= state.n ? '翻起全部 ' + k + ' 张' : '翻起上方 ' + k + ' 张';
  }

  function updateIndicatorForActive() {
    if (state.activeGap != null && state.phase === 'playing') {
      positionIndicator(state.activeGap);
      els.gapIndicator.classList.add('is-visible');
      els.stage.classList.add('has-target');
    } else {
      els.gapIndicator.classList.remove('is-visible');
      els.stage.classList.remove('has-target');
    }
  }

  function pulseTag() {
    const tag = els.gapTag;
    tag.classList.remove('is-popping');
    void tag.offsetWidth;
    tag.classList.add('is-popping');
  }

  function setActiveGap(k, source) {
    if (state.phase !== 'playing') return;
    const g = state.geometry;
    if (!g || k < 2 || k > state.n) return;
    const changed = state.activeGap !== k;
    state.activeGap = k;
    state.activeSource = source || 'pointer';
    positionIndicator(k);
    els.gapIndicator.classList.add('is-visible');
    els.stage.classList.add('has-target');
    if (changed) pulseTag();

    if (state.activeSource === 'keyboard' || state.activeSource === 'touch') {
      const span = indicatorSpanFor(k);
      setSpatulaTarget(g.centerX - span / 2 - 18, g.seamY(k), true, true);
    }
  }

  function clearActiveGap() {
    if (state.phase === 'flipping') return;
    state.activeGap = null;
    state.activeSource = null;
    els.gapIndicator.classList.remove('is-visible');
    els.stage.classList.remove('has-target');
  }

  function syncHoverFromPointer() {
    if (state.phase !== 'playing') return;
    const p = state.lastPointer;
    if (!p.inside || p.type === 'touch') return;
    const k = gapForY(p.y);
    if (k) {
      if (state.activeGap !== k || state.activeSource !== 'pointer') {
        setActiveGap(k, 'pointer');
      }
    } else if (state.activeGap != null && state.activeSource === 'pointer') {
      clearActiveGap();
    }
  }

  /* ------------------------------------------------------------------------
     锅铲光标
     ------------------------------------------------------------------------ */

  function kickSpatula() {
    if (!spatulaPos.visible) return;
    if (!spatulaPos.raf) spatulaPos.raf = requestAnimationFrame(spatulaLoop);
  }

  function setSpatulaTarget(x, y, show, snap) {
    spatulaPos.tx = x;
    spatulaPos.ty = y;
    if (!show) return;
    if (state.phase === 'setup' || state.phase === 'won') return;
    if (!spatulaPos.initialized || snap || prefersReducedMotion()) {
      spatulaPos.x = x;
      spatulaPos.y = y;
      spatulaPos.initialized = true;
      applySpatulaTransform();
    }
    spatulaPos.visible = true;
    els.spatula.classList.add('is-visible');
    kickSpatula();
  }

  function applySpatulaTransform() {
    els.spatula.style.transform = 'translate3d(' + (spatulaPos.x - SPATULA_TIP.x).toFixed(2) + 'px,' + (spatulaPos.y - SPATULA_TIP.y).toFixed(2) + 'px,0)';
  }

  function spatulaLoop() {
    spatulaPos.raf = 0;
    if (!spatulaPos.visible) return;
    const dx = spatulaPos.tx - spatulaPos.x;
    const dy = spatulaPos.ty - spatulaPos.y;
    if (prefersReducedMotion() || Math.abs(dx) + Math.abs(dy) < 0.25) {
      spatulaPos.x = spatulaPos.tx;
      spatulaPos.y = spatulaPos.ty;
    } else {
      spatulaPos.x += dx * 0.28;
      spatulaPos.y += dy * 0.28;
    }
    applySpatulaTransform();
    if (Math.abs(spatulaPos.tx - spatulaPos.x) + Math.abs(spatulaPos.ty - spatulaPos.y) > 0.2) {
      spatulaPos.raf = requestAnimationFrame(spatulaLoop);
    }
  }

  function hideSpatula() {
    spatulaPos.visible = false;
    if (spatulaPos.raf) {
      cancelAnimationFrame(spatulaPos.raf);
      spatulaPos.raf = 0;
    }
    if (els.spatula) els.spatula.classList.remove('is-visible');
  }

  function animateSpatulaForFlip(duration, lift) {
    if (!els.spatulaSwing.animate || prefersReducedMotion()) return;
    try {
      els.spatulaSwing.animate([
        { transform: 'rotate(-7deg) translate3d(0,0,0)' },
        { transform: 'rotate(2deg) translate3d(-12px, 7px, 0)', offset: 0.16 },
        { transform: 'rotate(20deg) translate3d(-26px, ' + (-lift * 0.42).toFixed(1) + 'px, 0)', offset: 0.42 },
        { transform: 'rotate(6deg) translate3d(-18px, -6px, 0)', offset: 0.72 },
        { transform: 'rotate(-7deg) translate3d(0,0,0)' }
      ], { duration: duration, easing: 'ease-in-out' });
    } catch (err) {
      /* 动画失败不影响逻辑 */
    }
  }

  /* ------------------------------------------------------------------------
     指针事件
     ------------------------------------------------------------------------ */

  function updatePointerFromEvent(e) {
    const r = els.playfield.getBoundingClientRect();
    state.lastPointer.x = e.clientX - r.left;
    state.lastPointer.y = e.clientY - r.top;
    state.lastPointer.type = e.pointerType || 'mouse';
    state.lastPointer.inside = true;
  }

  function onPlayfieldPointerMove(e) {
    if (state.phase !== 'playing' && state.phase !== 'flipping') return;
    state.lastPointerAt = performance.now();
    updatePointerFromEvent(e);
    if (e.pointerType === 'touch') return;
    setSpatulaTarget(state.lastPointer.x, state.lastPointer.y, true, false);
    if (state.phase === 'playing') syncHoverFromPointer();
  }

  function onPlayfieldPointerLeave(e) {
    state.lastPointer.inside = false;
    const src = state.activeSource;
    if (state.phase === 'playing' && (src === 'pointer' || src === 'touch')) {
      clearActiveGap();
    }
    if ((e && e.pointerType === 'touch') || state.phase === 'playing' || state.phase === 'flipping') {
      if (!(state.phase === 'playing' && state.activeSource === 'keyboard')) hideSpatula();
    }
  }

  /* ------------------------------------------------------------------------
     翻面
     ------------------------------------------------------------------------ */

  function flipAt(k) {
    if (state.phase !== 'playing') return;
    if (!Number.isInteger(k) || k < 2 || k > state.n) return;
    if (!state.geometry) return;
    if (els.pancakeStack.children.length !== state.n) return;

    const session = state.session;
    state.flipSource = state.activeSource;
    state.phase = 'flipping';
    state.activeGap = null;
    state.activeSource = null;
    els.gapIndicator.classList.remove('is-visible');
    els.stage.classList.remove('has-target');

    syncPhaseUI();
    announce('正在翻起上方 ' + k + ' 张煎饼。');

    runFlipAnimation(k, session).catch(function () {
      /* 即使动画 API 异常，也保证把棋盘落到正确状态 */
      if (state.session === session && state.phase === 'flipping') finalizeFlip(k, session);
    });
  }

  function runFlipAnimation(k, session) {
    const g = state.geometry;
    const reduced = prefersReducedMotion();
    const duration = reduced ? 220 : 820 + Math.min(k, 8) * 16;
    const stackEls = Array.prototype.slice.call(els.pancakeStack.children);
    const prefix = stackEls.slice(0, k);

    els.flipLayer.replaceChildren();

    let widest = 0;
    for (let i = 0; i < k; i++) widest = Math.max(widest, g.widthOf(state.stack[i]));
    const blockW = widest + 8;
    const blockH = k * g.slotH - g.gap;

    const cluster = document.createElement('div');
    cluster.className = 'flip-cluster';
    cluster.style.left = (g.centerX - blockW / 2).toFixed(2) + 'px';
    cluster.style.top = g.topY.toFixed(2) + 'px';
    cluster.style.width = blockW.toFixed(2) + 'px';
    cluster.style.height = blockH.toFixed(2) + 'px';

    for (let i = 0; i < k; i++) {
      const value = state.stack[i];
      const w = g.widthOf(value);
      const clone = createPancakeEl(value, { index: i, isTop: i === 0, clone: true });
      clone.style.left = ((blockW - w) / 2).toFixed(2) + 'px';
      clone.style.top = (i * g.slotH).toFixed(2) + 'px';
      clone.style.zIndex = String(k - i);
      clone.style.setProperty('--depth', (i * 0.6).toFixed(2));
      cluster.appendChild(clone);
    }

    const shade = document.createElement('span');
    shade.className = 'flip-shade';
    shade.style.transform = 'translateZ(24px)';
    cluster.appendChild(shade);

    els.flipLayer.appendChild(cluster);
    for (let i = 0; i < prefix.length; i++) prefix[i].classList.add('is-ghost');

    const lift = Math.min(62, 30 + k * 3.2);

    if (!reduced) {
      animateSpatulaForFlip(duration, lift);

      for (let i = k; i < stackEls.length; i++) {
        stackEls[i].animate([
          { transform: 'translate3d(0,0,0)' },
          { transform: 'translate3d(0,1.5px,0)', offset: 0.45 },
          { transform: 'translate3d(0,0,0)' }
        ], { duration: duration + 60, easing: 'ease-in-out' });
      }

      if (els.stackShadow.animate) {
        els.stackShadow.animate([
          { transform: 'scaleX(1)', opacity: 1 },
          { transform: 'scaleX(.78)', opacity: 0.55, offset: 0.35 },
          { transform: 'scaleX(.9)', opacity: 0.7, offset: 0.7 },
          { transform: 'scaleX(1)', opacity: 1 }
        ], { duration: duration, easing: 'ease-in-out' });
      }

      if (shade.animate) {
        shade.animate([
          { opacity: 0 },
          { opacity: 0.24, offset: 0.48 },
          { opacity: 0.08, offset: 0.72 },
          { opacity: 0 }
        ], { duration: duration, easing: 'ease-in-out' });
      }
    }

    let frames;
    if (reduced) {
      frames = [
        { transform: 'translate3d(0,0,0) scale(1)', opacity: 1, offset: 0 },
        { transform: 'translate3d(0,-6px,0) scale(.98)', opacity: 0.3, offset: 0.5 },
        { transform: 'translate3d(0,0,0) scale(1)', opacity: 1, offset: 1 }
      ];
    } else {
      frames = [
        {
          transform: 'perspective(1300px) translate3d(0,0,0) rotateX(0deg) scale(1)',
          offset: 0,
          easing: 'cubic-bezier(.18,.74,.28,1)'
        },
        {
          transform: 'perspective(1300px) translate3d(-4px,' + (-lift).toFixed(2) + 'px,0) rotateX(10deg) scale(1.016)',
          offset: 0.2,
          easing: 'cubic-bezier(.36,.04,.34,1)'
        },
        {
          transform: 'perspective(1300px) translate3d(-2px,' + (-lift - 4).toFixed(2) + 'px,0) rotateX(186deg) scale(1.03)',
          offset: 0.64,
          easing: 'cubic-bezier(.3,.02,.22,1)'
        },
        {
          transform: 'perspective(1300px) translate3d(0,' + (-9).toFixed(2) + 'px,0) rotateX(176deg) scale(1.012)',
          offset: 0.84,
          easing: 'cubic-bezier(.3,.68,.3,1)'
        },
        {
          transform: 'perspective(1300px) translate3d(0,0,0) rotateX(180deg) scale(1)',
          offset: 1
        }
      ];
    }

    let anim = null;
    try {
      anim = cluster.animate(frames, { duration: duration, easing: 'linear', fill: 'both' });
    } catch (err) {
      anim = null;
    }

    if (!anim || !anim.finished) {
      return new Promise(function (resolve) {
        setTimeout(resolve, duration);
      }).then(function () {
        if (state.session === session) finalizeFlip(k, session);
      });
    }

    return anim.finished.catch(function () {}).then(function () {
      if (state.session === session) finalizeFlip(k, session);
    });
  }

  function finalizeFlip(k, session) {
    if (state.session !== session || state.phase !== 'flipping') return;

    els.flipLayer.replaceChildren();

    if (state.resizePending) {
      state.resizePending = false;
      refreshGeometry();
      applyStaticLayout();
    }

    state.stack = state.stack.slice(0, k).reverse().concat(state.stack.slice(k));
    state.moves += 1;

    renderStack({ labelFade: true });
    buildGapLayer();

    if (!prefersReducedMotion() && els.stackShadow.animate) {
      els.stackShadow.animate([
        { transform: 'scaleX(.84)', opacity: 0.55 },
        { transform: 'scaleX(1.02)', opacity: 1, offset: 0.65 },
        { transform: 'scaleX(1)', opacity: 1 }
      ], { duration: 360, easing: 'cubic-bezier(.2,.9,.3,1.1)' });
    }

    if (isSolved(state.stack)) {
      state.elapsedMs = Math.max(0, performance.now() - state.startedAt);
      stopTimer();
      state.phase = 'won';
      const result = buildCompletionResult();
      state.lastResult = result;
      syncPhaseUI();
      showWin(result);
      return;
    }

    state.phase = 'playing';
    syncPhaseUI();

    const flipSource = state.flipSource;
    state.flipSource = null;

    if (flipSource === 'keyboard') {
      const active = document.activeElement;
      const zone = active && active.closest ? active.closest('.gap-zone') : null;
      if (zone && els.gapLayer.contains(zone)) {
        setActiveGap(Number(zone.dataset.k), 'keyboard');
      } else if (state.lastPointer.inside && state.lastPointer.type !== 'touch') {
        syncHoverFromPointer();
      } else {
        updateIndicatorForActive();
      }
    } else if (state.lastPointer.inside && state.lastPointer.type !== 'touch') {
      syncHoverFromPointer();
    } else {
      state.activeGap = null;
      state.activeSource = null;
      updateIndicatorForActive();
      hideSpatula();
    }

    announce('翻起上方 ' + k + ' 张。当前从顶到底为 ' + state.stack.join('、') + '。已翻面 ' + state.moves + ' 次。');
  }

  /* ------------------------------------------------------------------------
     计时与公告
     ------------------------------------------------------------------------ */

  function startTimer() {
    stopTimer();
    state.timerId = setInterval(tickTimer, 200);
    tickTimer();
  }

  function stopTimer() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function tickTimer() {
    if (state.phase !== 'playing' && state.phase !== 'flipping') return;
    state.elapsedMs = Math.max(0, performance.now() - state.startedAt);
    els.hudTimer.textContent = formatClock(state.elapsedMs);
  }

  function announce(message) {
    els.liveRegion.textContent = '';
    requestAnimationFrame(function () {
      els.liveRegion.textContent = message;
    });
  }

  function showToast(message, options) {
    const opts = options || {};
    if (!els.toastRegion) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    els.toastRegion.appendChild(el);
    while (els.toastRegion.children.length > 3) {
      els.toastRegion.firstElementChild.remove();
    }
    const duration = opts.duration || 2800;
    setTimeout(function () {
      el.classList.add('is-leaving');
      setTimeout(function () { el.remove(); }, 270);
    }, duration);
  }

  /* ------------------------------------------------------------------------
     结算、记录更新与庆祝
     ------------------------------------------------------------------------ */

  function buildCompletionResult() {
    const now = Date.now();
    const key = state.recordKey;
    const moves = state.moves;
    const timeMs = Math.max(0, Math.round(state.elapsedMs));
    const optimal = state.optimal;
    let rec = findRecord(key);
    let isFirst = false;
    let newBest = false;
    let prevBest = null;
    let outcome = 'kept';

    if (!rec) {
      rec = {
        id: key,
        n: state.n,
        initial: state.initial.slice(),
        optimal: optimal,
        bestMoves: moves,
        bestTimeMs: timeMs,
        lastMoves: moves,
        lastTimeMs: timeMs,
        plays: 1,
        firstCompletedAt: now,
        lastCompletedAt: now,
        bestAt: now
      };
      historyRecords.unshift(rec);
      isFirst = true;
      newBest = true;
      outcome = 'first';
    } else {
      prevBest = rec.bestMoves;
      rec.plays = (rec.plays || 0) + 1;
      rec.lastMoves = moves;
      rec.lastTimeMs = timeMs;
      rec.lastCompletedAt = now;
      rec.optimal = optimal;
      if (moves < rec.bestMoves) {
        rec.bestMoves = moves;
        rec.bestTimeMs = timeMs;
        rec.bestAt = now;
        newBest = true;
        outcome = 'fewer';
      } else if (moves === rec.bestMoves && timeMs < rec.bestTimeMs) {
        rec.bestMoves = moves;
        rec.bestTimeMs = timeMs;
        rec.bestAt = now;
        newBest = true;
        outcome = 'faster';
      } else if (moves === rec.bestMoves) {
        outcome = 'tied';
      } else {
        outcome = 'kept';
      }
    }

    if (!isFirst) {
      const idx = historyRecords.indexOf(rec);
      if (idx > 0) {
        historyRecords.splice(idx, 1);
        historyRecords.unshift(rec);
      }
    }
    if (historyRecords.length > MAX_HISTORY) historyRecords.length = MAX_HISTORY;

    const saved = saveHistory();
    sortHistory();

    const perfect = moves === optimal;
    let flag;
    if (isFirst) {
      flag = perfect ? '首次收录 · 理论最优出餐' : '首次收录 · 创下本排列最佳';
    } else if (outcome === 'fewer') {
      flag = '新纪录 · 比原最佳少 ' + (prevBest - moves) + ' 步' + (perfect ? ' · 理论最优' : '');
    } else if (outcome === 'faster') {
      flag = '新纪录 · 步数追平，用时更短' + (perfect ? ' · 理论最优' : '');
    } else if (outcome === 'tied') {
      flag = '追平历史最佳 ' + rec.bestMoves + ' 步' + (perfect ? ' · 理论最优' : '');
    } else {
      flag = '历史最佳保持 ' + rec.bestMoves + ' 步' + (perfect ? ' · 本次达到理论最优' : '');
    }

    return {
      rec: rec,
      moves: moves,
      timeMs: timeMs,
      optimal: optimal,
      perfect: perfect,
      isFirst: isFirst,
      newBest: newBest,
      prevBest: prevBest,
      outcome: outcome,
      flag: flag,
      completedAt: now,
      saved: saved
    };
  }

  function clearWinEffects() {
    for (let i = 0; i < state.winTimers.length; i++) clearTimeout(state.winTimers[i]);
    state.winTimers = [];
    els.stage.classList.remove('is-celebrating');
    els.winBurst.classList.remove('is-showing');
    els.winDock.hidden = true;
    els.fxLayer.replaceChildren();
  }

  function showWin(result) {
    const rec = result.rec;
    const reduced = prefersReducedMotion();

    els.ticketBody.hidden = true;
    els.resultBox.hidden = false;
    els.resultTitle.textContent = result.newBest
      ? (result.isFirst ? '首次出餐，漂亮！' : '刷新最佳，漂亮！')
      : (result.moves === rec.bestMoves ? '稳稳出餐，漂亮！' : '金塔叠成，漂亮！');
    els.resultSummary.textContent = result.perfect
      ? '以 ' + result.moves + ' 步叠成金塔，正好是这道排列的理论最少步数。'
      : '以 ' + result.moves + ' 步叠成金塔，比理论最少多 ' + (result.moves - result.optimal) + ' 步，下次还能更利落。';
    els.resMoves.textContent = result.moves + ' 步';
    els.resOptimal.textContent = result.optimal + ' 步';
    els.resTime.textContent = formatClock(result.timeMs);
    els.resBest.textContent = rec.bestMoves + ' 步 · ' + formatClock(rec.bestTimeMs);
    els.resultFlag.textContent = result.flag;
    els.resultCompletedAt.textContent = '完成于 ' + formatDateTime(result.completedAt) + ' · 已成功挑战 ' + rec.plays + ' 次';

    els.winDock.hidden = false;
    els.winDockTitle.textContent = result.newBest
      ? (result.isFirst ? '首次收录 · 新纪录' : '刷新最佳成绩')
      : (result.perfect ? '最优出餐' : '出餐成功');
    els.winDockMeta.textContent = result.moves + ' 步 · ' + formatClock(result.timeMs) + (result.perfect ? ' · 理论最少' : '');
    els.winBurstSub.textContent = result.perfect
      ? result.moves + ' 步 · 完美出餐'
      : result.moves + ' 步 · 金黄出餐';

    els.winBurst.classList.remove('is-showing');
    void els.winBurst.offsetWidth;
    els.winBurst.classList.add('is-showing');
    els.stage.classList.add('is-celebrating');

    spawnConfetti();

    state.winTimers.push(setTimeout(function () {
      els.winBurst.classList.remove('is-showing');
    }, reduced ? 1700 : 2150));
    state.winTimers.push(setTimeout(function () {
      els.stage.classList.remove('is-celebrating');
    }, 3300));

    updateHistoryBadges();
    if (drawerOpen === 'history') renderHistoryDrawer();

    let announceText = '叠成啦！本次翻面 ' + result.moves + ' 次，用时 ' + formatClock(result.timeMs) + '。' + result.flag + '。';
    if (!result.saved) announceText += ' 浏览器存储不可用，本次记录仅在当前页面保留。';
    announce(announceText);
  }

  function spawnConfetti() {
    if (prefersReducedMotion()) return;
    const g = state.geometry;
    if (!g) return;

    const kinds = [
      'fx-star',
      'fx-star is-small',
      'fx-star is-cream',
      'fx-pancake',
      'fx-pancake is-mini',
      'fx-berry',
      'fx-berry is-red',
      'fx-leaf',
      'fx-butter',
      'fx-ribbon',
      'fx-ribbon is-alt'
    ];
    const count = g.W < 480 ? 20 : (g.W < 700 ? 30 : 38);
    const startY = g.topY + Math.max(26, Math.min(70, (g.baseY - g.topY) * 0.16));
    const fall = g.H - startY + 50;

    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      el.className = 'fx-particle ' + kinds[i % kinds.length];
      const sx = g.centerX + rand(-0.1, 0.1) * g.maxW;
      const sy = startY + rand(-6, 20);
      el.style.left = sx.toFixed(1) + 'px';
      el.style.top = sy.toFixed(1) + 'px';
      els.fxLayer.appendChild(el);

      const dir = i % 2 === 0 ? -1 : 1;
      const dx = dir * rand(0.16, 0.56) * g.W + rand(-22, 22);
      const up = -rand(46, 118) * Math.max(0.75, Math.min(1.2, g.H / 580));
      const rot = rand(-560, 560);
      const scale = rand(0.78, 1.16);
      const duration = Math.round(rand(2100, 3050));

      if (!el.animate) {
        els.fxLayer.appendChild(el);
        continue;
      }
      const anim = el.animate([
        {
          transform: 'translate3d(0,0,0) scale(.35) rotate(0deg)',
          opacity: 0,
          easing: 'cubic-bezier(.16,.75,.3,1)'
        },
        {
          transform: 'translate3d(' + (dx * 0.26).toFixed(1) + 'px,' + up.toFixed(1) + 'px,0) scale(' + scale.toFixed(2) + ') rotate(' + (rot * 0.16).toFixed(1) + 'deg)',
          opacity: 1,
          offset: 0.14,
          easing: 'cubic-bezier(.32,0,.52,1)'
        },
        {
          transform: 'translate3d(' + (dx * 0.68).toFixed(1) + 'px,' + (up * 0.46).toFixed(1) + 'px,0) scale(' + scale.toFixed(2) + ') rotate(' + (rot * 0.54).toFixed(1) + 'deg)',
          opacity: 1,
          offset: 0.54,
          easing: 'cubic-bezier(.36,.05,.68,.62)'
        },
        {
          transform: 'translate3d(' + dx.toFixed(1) + 'px,' + fall.toFixed(1) + 'px,0) scale(' + (scale * 0.86).toFixed(2) + ') rotate(' + rot.toFixed(1) + 'deg)',
          opacity: 0
        }
      ], {
        duration: duration,
        delay: Math.round(i * 9 + rand(0, 130)),
        easing: 'linear',
        fill: 'backwards'
      });
      anim.finished.catch(function () {}).then(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      });
    }
  }

  /* ------------------------------------------------------------------------
     游戏流程：开始 / 重开 / 放弃 / 新一局
     ------------------------------------------------------------------------ */

  function startGame(initialArr, options) {
    const opts = options || {};
    const session = ++state.session;

    stopTimer();
    clearWinEffects();
    closeDrawer({ restoreFocus: false, instant: true });
    els.flipLayer.replaceChildren();
    els.pancakeStack.replaceChildren();
    els.gapLayer.replaceChildren();
    els.fxLayer.replaceChildren();
    els.gapIndicator.classList.remove('is-visible');
    els.stage.classList.remove('has-target', 'is-celebrating');
    hideSpatula();
    spatulaPos.initialized = false;

    let n;
    let arr;
    if (Array.isArray(initialArr)) {
      n = initialArr.length;
      arr = initialArr.map(Number);
      if (n < N_MIN || n > N_MAX || !isValidPermutation(arr, n)) {
        n = state.n;
        arr = generatePuzzle(n);
      }
    } else {
      n = state.n;
      arr = generatePuzzle(n);
    }

    state.n = n;
    state.initial = arr.slice();
    state.stack = arr.slice();
    state.moves = 0;
    state.optimal = solvePancake(arr);
    state.recordKey = makeKey(n, arr);
    state.elapsedMs = 0;
    state.activeGap = null;
    state.activeSource = null;
    state.flipSource = null;
    state.lastResult = null;
    state.resizePending = false;
    state.lastPointer.inside = false;
    state.phase = 'playing';

    clearDeletePending();
    els.ticketBody.hidden = false;
    els.resultBox.hidden = true;
    hideStartOverlay();
    syncNLabels();

    if (!refreshGeometry()) {
      /* 极端情况下布局尚未就绪，等下一帧重试 */
      requestAnimationFrame(function () {
        if (state.session !== session) return;
        layoutPlayfield();
      });
    }
    applyStaticLayout();
    renderStack();
    buildGapLayer();
    animateStackIntro();

    state.startedAt = performance.now();
    startTimer();
    syncPhaseUI();

    try {
      els.playfield.focus({ preventScroll: true });
    } catch (err) {
      /* 忽略不支持 preventScroll 的旧浏览器 */
    }

    const intro = (opts.source === 'history' ? '已摆好历史排列。' : '新的一局。') +
      state.n + ' 张煎饼，从顶到底的初始排列是 ' + arr.join('、') + '。参考最少 ' + state.optimal + ' 步。移动鼠标或锅铲选择缝隙。';
    announce(intro);
  }

  function resetCurrentGame() {
    if (state.phase !== 'playing' && state.phase !== 'won') return;
    if (!state.initial.length) return;
    const session = ++state.session;

    stopTimer();
    clearWinEffects();
    closeDrawer({ restoreFocus: false, instant: true });
    els.flipLayer.replaceChildren();
    els.fxLayer.replaceChildren();
    hideSpatula();
    spatulaPos.initialized = false;
    state.lastPointer.inside = false;
    clearDeletePending();

    state.stack = state.initial.slice();
    state.moves = 0;
    state.elapsedMs = 0;
    state.activeGap = null;
    state.activeSource = null;
    state.flipSource = null;
    state.lastResult = null;
    state.resizePending = false;
    state.phase = 'playing';

    if (!refreshGeometry()) {
      requestAnimationFrame(function () {
        if (state.session !== session) return;
        layoutPlayfield();
      });
    }
    applyStaticLayout();
    renderStack();
    buildGapLayer();
    animateStackIntro();

    state.startedAt = performance.now();
    startTimer();
    syncPhaseUI();

    try {
      els.playfield.focus({ preventScroll: true });
    } catch (err) {
      /* noop */
    }
    showToast('已重新摆好这一摞，翻面与计时清零');
    announce('已重新摆好同一排列，翻面与计时清零。参考最少 ' + state.optimal + ' 步。');
  }

  function goToSetup() {
    const session = ++state.session;
    stopTimer();
    clearWinEffects();
    closeDrawer({ restoreFocus: false, instant: true });
    els.flipLayer.replaceChildren();
    els.pancakeStack.replaceChildren();
    els.gapLayer.replaceChildren();
    els.fxLayer.replaceChildren();
    els.gapIndicator.classList.remove('is-visible');
    els.stage.classList.remove('has-target', 'is-celebrating');
    hideSpatula();
    spatulaPos.initialized = false;
    clearDeletePending();

    state.phase = 'setup';
    state.stack = [];
    state.initial = [];
    state.moves = 0;
    state.optimal = null;
    state.elapsedMs = 0;
    state.recordKey = null;
    state.lastResult = null;
    state.activeGap = null;
    state.activeSource = null;
    state.flipSource = null;
    state.lastPointer.inside = false;
    state.resizePending = false;

    if (refreshGeometry()) applyStaticLayout();
    syncPhaseUI();
    showStartOverlay(false);

    try {
      els.startBtn.focus({ preventScroll: true });
    } catch (err) {
      /* noop */
    }
    announce('已回到设置，可以选择煎饼张数。');
    if (state.session !== session) return;
  }

  function showStartOverlay(immediate) {
    clearTimeout(state.startOverlayTimer);
    els.startOverlay.hidden = false;
    els.startOverlay.classList.remove('is-leaving');
    if (!immediate) {
      els.startOverlay.style.opacity = '0';
      void els.startOverlay.offsetWidth;
      els.startOverlay.style.opacity = '';
    }
  }

  function hideStartOverlay() {
    clearTimeout(state.startOverlayTimer);
    els.startOverlay.classList.add('is-leaving');
    els.startOverlay.style.opacity = '';
    state.startOverlayTimer = setTimeout(function () {
      if (state.phase !== 'setup') {
        els.startOverlay.hidden = true;
        els.startOverlay.classList.remove('is-leaving');
      }
    }, 330);
  }

  function layoutPlayfield() {
    if (state.phase === 'flipping') {
      state.resizePending = true;
      return;
    }
    if (!refreshGeometry()) return;
    applyStaticLayout();

    if (state.stack.length) {
      renderStack();
      buildGapLayer();
      updateGapInteractivity();
      if (state.phase === 'playing') {
        if (state.activeGap != null && state.activeSource === 'keyboard') {
          positionIndicator(state.activeGap);
          els.gapIndicator.classList.add('is-visible');
          els.stage.classList.add('has-target');
        } else if (state.lastPointer.inside && state.lastPointer.type !== 'touch') {
          syncHoverFromPointer();
        } else {
          updateIndicatorForActive();
        }
      } else {
        updateIndicatorForActive();
      }
    } else {
      els.pancakeStack.replaceChildren();
      els.pancakeStack.setAttribute('aria-label', '煎饼堆尚未开始');
      els.gapLayer.replaceChildren();
      els.gapIndicator.classList.remove('is-visible');
      els.stage.classList.remove('has-target');
    }
    updateSteamVisibility();
  }

  function updateSteamVisibility() {
    /* 蒸汽显隐完全由阶段 CSS 控制；这里保留钩子以便将来扩展 */
  }

  function scheduleLayout() {
    if (state.layoutRaf) return;
    state.layoutRaf = requestAnimationFrame(function () {
      state.layoutRaf = 0;
      layoutPlayfield();
    });
  }

  function handleResizeSignal() {
    if (state.phase === 'flipping') {
      state.resizePending = true;
      return;
    }
    scheduleLayout();
  }

  /* ------------------------------------------------------------------------
     确认弹窗
     ------------------------------------------------------------------------ */

  function openConfirm(options) {
    if (confirmOpen) return;
    const opts = options || {};
    lastModalFocus = document.activeElement;
    confirmState = { onConfirm: typeof opts.onConfirm === 'function' ? opts.onConfirm : null };
    els.confirmKicker.textContent = opts.kicker || '请确认';
    els.confirmTitle.textContent = opts.title || '确认操作';
    els.confirmMessage.textContent = opts.message || '';
    els.confirmOkBtn.textContent = opts.confirmLabel || '确认';
    els.confirmCancelBtn.textContent = opts.cancelLabel || '取消';
    els.confirmMark.textContent = opts.mark || '!';
    const danger = opts.danger !== false;
    els.confirmMark.classList.toggle('is-danger', danger);
    els.confirmOkBtn.classList.toggle('btn-danger', danger);
    els.confirmOkBtn.classList.toggle('btn-primary', !danger);

    confirmOpen = true;
    els.confirmModal.hidden = false;
    void els.confirmModal.offsetWidth;
    els.confirmModal.classList.add('is-open');
    updateInertState();
    requestAnimationFrame(function () {
      if (confirmOpen) els.confirmCancelBtn.focus({ preventScroll: true });
    });
  }

  function closeConfirm(confirmed) {
    if (!confirmOpen) return;
    const cb = confirmState ? confirmState.onConfirm : null;
    confirmState = null;
    confirmOpen = false;
    els.confirmModal.classList.remove('is-open');
    setTimeout(function () {
      if (!confirmOpen) els.confirmModal.hidden = true;
    }, 210);
    updateInertState();

    if (confirmed && cb) {
      try {
        cb();
      } catch (err) {
        /* 回调出错不应让焦点和弹窗状态卡住 */
      }
    }

    let target = null;
    const activeNow = document.activeElement;
    if (activeNow && activeNow !== document.body && document.contains(activeNow) && !activeNow.disabled && activeNow.offsetParent !== null && !els.confirmModal.contains(activeNow)) {
      // 确认后的回调（如回到设置、重新摆盘）已把焦点放到合适的控件上
      target = activeNow;
    } else {
      target = lastModalFocus;
      if (!target || !document.contains(target) || target.disabled || target.offsetParent === null) {
        const activeDrawer = drawerOpen === 'history' ? els.historyDrawer : (drawerOpen === 'rules' ? els.rulesDrawer : null);
        target = activeDrawer ? activeDrawer.querySelector('[data-close-drawer]') : null;
      }
      if (!target || !document.contains(target) || target.disabled || target.offsetParent === null) {
        target = (state.phase === 'setup' && !els.startOverlay.hidden && !els.startBtn.disabled) ? els.startBtn : els.historyBtn;
      }
    }
    lastModalFocus = null;
    if (target && target.focus) {
      try { target.focus({ preventScroll: true }); } catch (err) { /* noop */ }
    }
  }

  /* ------------------------------------------------------------------------
     抽屉：历史记录与玩法说明
     ------------------------------------------------------------------------ */

  function drawerEl(kind) {
    return kind === 'history' ? els.historyDrawer : els.rulesDrawer;
  }

  function activeDrawerEl() {
    return drawerOpen ? drawerEl(drawerOpen) : null;
  }

  function setInert(el, value) {
    if (!el) return;
    if (value) el.setAttribute('inert', '');
    else el.removeAttribute('inert');
  }

  function updateInertState() {
    setInert(els.app, Boolean(drawerOpen) || confirmOpen);
    setInert(els.historyDrawer, confirmOpen);
    setInert(els.rulesDrawer, confirmOpen);
    setInert(els.scrim, confirmOpen);
    document.body.classList.toggle('is-locked', Boolean(drawerOpen) || confirmOpen);
  }

  function openDrawer(kind, trigger) {
    if (confirmOpen) return;
    if (drawerOpen) closeDrawer({ restoreFocus: false, instant: true });
    lastDrawerTrigger = trigger || document.activeElement;
    drawerOpen = kind;
    const drawer = drawerEl(kind);
    clearTimeout(drawerHideTimers[kind]);

    if (kind === 'history') {
      clearDeletePending();
      renderHistoryDrawer();
    }

    els.scrim.hidden = false;
    drawer.hidden = false;
    void drawer.offsetWidth;
    els.scrim.classList.add('is-open');
    drawer.classList.add('is-open');
    updateInertState();

    requestAnimationFrame(function () {
      if (drawerOpen !== kind) return;
      const closeBtn = drawer.querySelector('[data-close-drawer]');
      if (closeBtn) closeBtn.focus({ preventScroll: true });
    });
  }

  function closeDrawer(options) {
    const opts = options || {};
    const kind = drawerOpen;
    if (!kind) return;
    const drawer = drawerEl(kind);
    const trigger = lastDrawerTrigger;
    drawerOpen = null;
    lastDrawerTrigger = null;
    clearDeletePending();

    drawer.classList.remove('is-open');
    els.scrim.classList.remove('is-open');
    clearTimeout(drawerHideTimers[kind]);
    if (opts.instant) {
      drawer.hidden = true;
      els.scrim.hidden = true;
    } else {
      drawerHideTimers[kind] = setTimeout(function () {
        if (drawerOpen !== kind) {
          drawer.hidden = true;
          if (!drawerOpen) els.scrim.hidden = true;
        }
      }, 320);
    }
    updateInertState();

    if (opts.restoreFocus !== false) {
      let target = trigger;
      if (!target || !document.contains(target) || target.disabled || target.offsetParent === null) target = els.historyBtn;
      if (target && target.focus) {
        try { target.focus({ preventScroll: true }); } catch (err) { /* noop */ }
      }
    }
  }

  /* ------------------------------------------------------------------------
     历史记录渲染与操作
     ------------------------------------------------------------------------ */

  function clearDeletePending() {
    if (state.deleteTimer) {
      clearTimeout(state.deleteTimer);
      state.deleteTimer = 0;
    }
    state.deletePending = null;
  }

  function renderHistoryDrawer() {
    const count = historyRecords.length;
    let plays = 0;
    let perfect = 0;
    for (let i = 0; i < historyRecords.length; i++) {
      plays += historyRecords[i].plays || 0;
      if (historyRecords[i].optimal != null && historyRecords[i].bestMoves === historyRecords[i].optimal) perfect++;
    }
    els.histCount.textContent = String(count);
    els.histPlays.textContent = String(plays);
    els.histPerfect.textContent = String(perfect);
    els.clearHistoryBtn.disabled = count === 0;

    if (state.deletePending && !findRecord(state.deletePending)) state.deletePending = null;

    const scrollTop = els.historyList.scrollTop;
    if (!count) {
      els.historyList.innerHTML =
        '<div class="history-empty">' +
          '<div class="empty-art" aria-hidden="true"><span></span><span></span><span></span></div>' +
          '<h3>档案还是空的</h3>' +
          '<p>第一次把煎饼叠成金塔后，这道排列、最佳步数、用时和完成时间就会自动收进来。</p>' +
          '<button class="btn btn-small btn-secondary" type="button" data-action="close-history">去摊一摞</button>' +
        '</div>';
      els.historyList.scrollTop = 0;
      return;
    }

    let html = '';
    for (let i = 0; i < count; i++) {
      const r = historyRecords[i];
      const confirming = state.deletePending === r.id;
      const isPerfect = r.optimal != null && r.bestMoves === r.optimal;
      let chips = '';
      for (let j = 0; j < r.initial.length; j++) {
        chips += '<span class="history-chip">' + r.initial[j] + '</span>';
      }
      html +=
        '<article class="history-item" data-id="' + r.id + '">' +
          '<div class="history-top">' +
            '<span class="history-size">' + r.n + ' 张 · 自顶到底</span>' +
            '<div class="history-order" aria-label="初始排列从顶到底：' + r.initial.join('、') + '">' + chips + '</div>' +
            (isPerfect ? '<span class="history-perfect"><svg class="icon" aria-hidden="true"><use href="#icon-spark"></use></svg>理论最优</span>' : '') +
          '</div>' +
          '<div class="history-stats">' +
            '<div><span>最佳成绩</span><strong>' + r.bestMoves + ' 步</strong></div>' +
            '<div><span>参考最少</span><strong>' + (r.optimal != null ? r.optimal : '—') + ' 步</strong></div>' +
            '<div><span>最近一次</span><strong>' + r.lastMoves + ' 步</strong></div>' +
            '<div><span>最近用时</span><strong>' + formatClock(r.lastTimeMs) + '</strong></div>' +
          '</div>' +
          '<div class="history-meta">' +
            '<span>最佳用时 <b>' + formatClock(r.bestTimeMs) + '</b></span><i>·</i>' +
            '<span>完成于 <b>' + formatDateTime(r.lastCompletedAt) + '</b></span><i>·</i>' +
            '<span>已挑战 <b>' + r.plays + '</b> 次</span>' +
          '</div>' +
          '<div class="history-actions">' +
            '<button class="btn btn-small btn-primary js-replay" type="button" data-action="replay">再挑战</button>' +
            '<button class="btn btn-small btn-ghost-danger js-delete' + (confirming ? ' is-confirming' : '') + '" type="button" data-action="delete" aria-label="' + (confirming ? '再点一次确认删除此记录' : '删除这条记录') + '">' + (confirming ? '再点一次确认' : '删除') + '</button>' +
          '</div>' +
        '</article>';
    }
    els.historyList.innerHTML = html;
    els.historyList.scrollTop = scrollTop;
  }

  function refreshHistorySurfaces() {
    updateHistoryBadges();
    if (drawerOpen === 'history') renderHistoryDrawer();
    if (state.phase !== 'won') updateTicketLive();
  }

  function handleHistoryListClick(e) {
    const btn = e.target.closest ? e.target.closest('button[data-action]') : null;
    if (!btn || !els.historyList.contains(btn)) return;
    const action = btn.dataset.action;

    if (action === 'close-history') {
      closeDrawer();
      return;
    }

    const item = btn.closest('.history-item');
    if (!item) return;
    const id = item.dataset.id;
    const rec = findRecord(id);
    if (!rec) return;

    if (action === 'replay') {
      const initial = rec.initial.slice();
      closeDrawer({ restoreFocus: false, instant: true });
      startGame(initial, { source: 'history' });
      showToast('历史排列已上锅，计时开始');
      return;
    }

    if (action === 'delete') {
      if (state.deletePending === id) {
        clearDeletePending();
        historyRecords = historyRecords.filter(function (r) { return r.id !== id; });
        saveHistory();
        renderHistoryDrawer();
        refreshHistorySurfaces();
        showToast('已删除这条出餐档案');
        if (!historyRecords.length) {
          const emptyBtn = els.historyList.querySelector('button[data-action="close-history"]');
          if (emptyBtn) emptyBtn.focus({ preventScroll: true });
        }
      } else {
        clearDeletePending();
        state.deletePending = id;
        state.deleteTimer = setTimeout(function () {
          state.deletePending = null;
          state.deleteTimer = 0;
          if (drawerOpen === 'history') renderHistoryDrawer();
        }, 3600);
        renderHistoryDrawer();
        const buttons = els.historyList.querySelectorAll('.history-item');
        for (let i = 0; i < buttons.length; i++) {
          if (buttons[i].dataset.id === id) {
            const del = buttons[i].querySelector('.js-delete');
            if (del) del.focus({ preventScroll: true });
            break;
          }
        }
      }
    }
  }

  function promptClearHistory() {
    if (!historyRecords.length) return;
    openConfirm({
      kicker: '清空全部档案',
      mark: '清',
      title: '清空全部出餐档案？',
      message: '将永久删除 ' + historyRecords.length + ' 条历史记录与其中的最佳成绩，此操作无法撤销。',
      confirmLabel: '确认清空',
      cancelLabel: '保留档案',
      danger: true,
      onConfirm: function () {
        historyRecords = [];
        clearDeletePending();
        saveHistory();
        renderHistoryDrawer();
        refreshHistorySurfaces();
        showToast('已清空全部出餐档案');
      }
    });
  }

  /* ------------------------------------------------------------------------
     焦点陷阱与键盘
     ------------------------------------------------------------------------ */

  function getFocusable(container) {
    const nodes = container.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])');
    const out = [];
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (el.getClientRects().length > 0 && !el.closest('[hidden]')) out.push(el);
    }
    return out;
  }

  function trapFocus(container, e) {
    const list = getFocusable(container);
    if (!list.length) {
      e.preventDefault();
      if (container.focus) container.focus();
      return;
    }
    const first = list[0];
    const last = list[list.length - 1];
    const active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !container.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || !container.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }

  function onDocumentKeydown(e) {
    if (confirmOpen) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeConfirm(false);
      } else if (e.key === 'Tab') {
        trapFocus(els.confirmCard, e);
      }
      return;
    }
    if (drawerOpen) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDrawer();
      } else if (e.key === 'Tab') {
        const drawer = activeDrawerEl();
        if (drawer) trapFocus(drawer, e);
      }
    }
  }

  /* ------------------------------------------------------------------------
     初始操作
     ------------------------------------------------------------------------ */

  function onRestartClick() {
    if (state.phase !== 'playing') return;
    if (state.moves === 0) {
      resetCurrentGame();
      return;
    }
    openConfirm({
      kicker: '重整旗鼓',
      mark: '重',
      title: '重新开始这一摞？',
      message: '当前翻面步数和计时会清零，初始排列保持不变；本局尚未成功，不会写入档案。',
      confirmLabel: '重新开始',
      cancelLabel: '继续掌勺',
      danger: false,
      onConfirm: resetCurrentGame
    });
  }

  function onAbandonClick() {
    if (state.phase !== 'playing') return;
    if (state.moves === 0) {
      goToSetup();
      return;
    }
    openConfirm({
      kicker: '放下锅铲',
      mark: '舍',
      title: '要放弃这一局吗？',
      message: '放弃后本局不计入出餐档案，已翻的步数和用时也不会保留；你可以回到设置重新选择张数。',
      confirmLabel: '放弃本局',
      cancelLabel: '继续掌勺',
      danger: true,
      onConfirm: goToSetup
    });
  }

  function bindEvents() {
    /* 顶部导航与开始页入口 */
    els.rulesBtn.addEventListener('click', function (e) { openDrawer('rules', e.currentTarget); });
    els.historyBtn.addEventListener('click', function (e) { openDrawer('history', e.currentTarget); });
    els.startRulesBtn.addEventListener('click', function (e) { openDrawer('rules', e.currentTarget); });
    els.startHistoryBtn.addEventListener('click', function (e) { openDrawer('history', e.currentTarget); });
    for (let i = 0; i < els.drawerCloseButtons.length; i++) {
      els.drawerCloseButtons[i].addEventListener('click', function () { closeDrawer(); });
    }
    els.scrim.addEventListener('click', function () {
      if (confirmOpen) return;
      closeDrawer();
    });

    /* 数量选择 */
    els.nMinus.addEventListener('click', function () {
      if (state.phase === 'setup') setN(state.n - 1);
    });
    els.nPlus.addEventListener('click', function () {
      if (state.phase === 'setup') setN(state.n + 1);
    });
    els.nRange.addEventListener('input', function () {
      if (state.phase === 'setup') setN(Number(els.nRange.value));
    });
    for (let i = 0; i < els.nQuickButtons.length; i++) {
      els.nQuickButtons[i].addEventListener('click', function (e) {
        if (state.phase === 'setup') setN(Number(e.currentTarget.dataset.n));
      });
    }
    els.startBtn.addEventListener('click', function () {
      if (state.phase !== 'setup') return;
      startGame(null, { source: 'new' });
    });

    /* 操作台指针与缝隙 */
    els.playfield.addEventListener('pointerenter', function (e) {
      state.lastPointerAt = performance.now();
      if (state.phase === 'playing' || state.phase === 'flipping') {
        updatePointerFromEvent(e);
        if (e.pointerType !== 'touch') {
          setSpatulaTarget(state.lastPointer.x, state.lastPointer.y, true, false);
          if (state.phase === 'playing') syncHoverFromPointer();
        }
      }
    });
    els.playfield.addEventListener('pointermove', onPlayfieldPointerMove);
    els.playfield.addEventListener('pointerleave', onPlayfieldPointerLeave);
    els.playfield.addEventListener('pointercancel', function (e) {
      if (state.activeSource === 'touch') {
        state.lastPointer.inside = false;
        clearActiveGap();
      }
      if (e.pointerType === 'touch') hideSpatula();
    });

    els.gapLayer.addEventListener('pointerdown', function (e) {
      state.lastPointerAt = performance.now();
      const zone = e.target.closest ? e.target.closest('.gap-zone') : null;
      if (!zone || state.phase !== 'playing') return;
      if (e.pointerType === 'touch') {
        state.lastPointer.type = 'touch';
        setActiveGap(Number(zone.dataset.k), 'touch');
      }
    });

    els.gapLayer.addEventListener('click', function (e) {
      const zone = e.target.closest ? e.target.closest('.gap-zone') : null;
      if (!zone) return;
      if (state.phase !== 'playing') return;
      flipAt(Number(zone.dataset.k));
    });

    els.gapLayer.addEventListener('focusin', function (e) {
      const zone = e.target.closest ? e.target.closest('.gap-zone') : null;
      if (!zone || state.phase !== 'playing') return;
      if (performance.now() - state.lastPointerAt < 420) return;
      setActiveGap(Number(zone.dataset.k), 'keyboard');
    });

    els.gapLayer.addEventListener('focusout', function (e) {
      const zone = e.target.closest ? e.target.closest('.gap-zone') : null;
      if (!zone) return;
      if (state.activeSource === 'keyboard' && state.phase === 'playing') {
        const next = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('.gap-zone') : null;
        if (!next) {
          state.activeGap = null;
          state.activeSource = null;
          els.gapIndicator.classList.remove('is-visible');
          els.stage.classList.remove('has-target');
        }
      }
    });

    /* 右侧与结算操作 */
    els.restartBtn.addEventListener('click', onRestartClick);
    els.abandonBtn.addEventListener('click', onAbandonClick);
    els.newGameBtn.addEventListener('click', function () {
      if (state.phase !== 'won') return;
      startGame(null, { source: 'new' });
    });
    els.dockNewBtn.addEventListener('click', function () {
      if (state.phase !== 'won') return;
      startGame(null, { source: 'new' });
    });
    els.replaySameBtn.addEventListener('click', function () {
      if (state.phase !== 'won') return;
      resetCurrentGame();
    });
    els.dockReplayBtn.addEventListener('click', function () {
      if (state.phase !== 'won') return;
      resetCurrentGame();
    });
    els.backToSetupBtn.addEventListener('click', function () {
      if (state.phase !== 'won') return;
      goToSetup();
    });

    /* 历史记录 */
    els.historyList.addEventListener('click', handleHistoryListClick);
    els.clearHistoryBtn.addEventListener('click', promptClearHistory);

    /* 确认弹窗 */
    els.confirmCancelBtn.addEventListener('click', function () { closeConfirm(false); });
    els.confirmOkBtn.addEventListener('click', function () { closeConfirm(true); });
    const backdrop = els.confirmModal.querySelector('[data-confirm-cancel]');
    if (backdrop) backdrop.addEventListener('click', function () { closeConfirm(false); });

    /* 全局键盘 */
    document.addEventListener('keydown', onDocumentKeydown);

    /* 自适应布局 */
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(function () { handleResizeSignal(); });
      ro.observe(els.playfield);
    }
    window.addEventListener('resize', handleResizeSignal);
    window.addEventListener('orientationchange', handleResizeSignal);
    if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
      document.fonts.ready.then(function () { handleResizeSignal(); }).catch(function () {});
    }
  }

  function init() {
    cacheDom();
    buildSceneTiles();

    historyRecords = loadHistoryFromStorage();
    updateStorageNotes();
    updateHistoryBadges();

    state.phase = 'setup';
    state.n = N_DEFAULT;
    syncNLabels();
    updateSetupTicket();
    bindEvents();
    syncPhaseUI();
    showStartOverlay(true);

    requestAnimationFrame(function () {
      layoutPlayfield();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
