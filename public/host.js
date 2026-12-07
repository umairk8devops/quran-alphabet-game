// Host page logic — multiplayer (Socket.IO) + single-player mode.
(function () {
  'use strict';
  var socket = io();
  socket.emit('host:join');

  var $ = function (id) { return document.getElementById(id); };

  // GameFx (public/fx.js) — sounds, confetti, score count-up. Fall back
  // to silent no-ops if it failed to load, so the game never breaks.
  var Fx = window.GameFx || {
    sounds: {
      unlock: function () {}, setMuted: function () {}, isMuted: function () { return false; },
      click: function () {}, flip: function () {}, correct: function () {}, wrong: function () {},
      tick: function () {}, fanfare: function () {}
    },
    confetti: function () {},
    countUp: function (el, from, to) { if (el) el.textContent = String(to); },
    retrigger: function () {}
  };

  // Sounds only play after a user gesture (browser autoplay rule) —
  // unlock the audio context on the first tap/keypress.
  document.addEventListener('pointerdown', function () { Fx.sounds.unlock(); }, { passive: true });
  document.addEventListener('keydown', function () { Fx.sounds.unlock(); });
  // Little pop on every button tap.
  document.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('button')) Fx.sounds.click();
  });

  // Mute toggle (choice remembered for the session by fx.js).
  var muteBtn = $('muteBtn');
  function refreshMuteBtn() {
    muteBtn.textContent = Fx.sounds.isMuted() ? '🔇 Sound: Off' : '🔊 Sound: On';
  }
  muteBtn.addEventListener('click', function () {
    Fx.sounds.setMuted(!Fx.sounds.isMuted());
    refreshMuteBtn();
  });
  refreshMuteBtn();

  var difficultyEl = $('difficulty');
  var modeEl = $('mode');
  var modeWrap = $('modeWrap');
  var numQEl = $('numQuestions');

  var currentQuestion = null; // { prompt, promptType, options }
  var correctIndex = null;
  var timerInterval = null;

  // Mode list comes from the shared catalog (game-data.js) and changes
  // with the difficulty — D1 has 6 modes, D2 has 2, D3 has 1.
  function refreshMode() {
    var d = parseInt(difficultyEl.value, 10);
    var list = QuranGameData.MODES.filter(function (m) { return m.difficulty === d; });
    var current = modeEl.value;
    modeEl.innerHTML = '';
    list.forEach(function (m) {
      var o = document.createElement('option');
      o.value = m.id;
      o.textContent = m.label;
      modeEl.appendChild(o);
    });
    modeEl.value = list.some(function (m) { return m.id === current; }) ? current : list[0].id;
    modeWrap.style.display = '';
  }
  difficultyEl.addEventListener('change', refreshMode);
  refreshMode();

  function show(id) {
    ['setup', 'lobby', 'game', 'memoryGame', 'solo', 'soloMemory', 'over'].forEach(function (s) {
      $(s).classList.toggle('hidden', s !== id);
    });
  }

  // ---------- join info ----------
  fetch('/api/info').then(function (r) { return r.json(); }).then(function (info) {
    $('joinUrl').textContent = info.joinUrl + '  (this PC: ' + info.lanIp + ')';
  }).catch(function () {
    $('joinUrl').textContent = 'Open http://<this-PC-IP>:3000/join on the iPad';
  });

  // ---------- multiplayer setup ----------
  $('createBtn').addEventListener('click', function () {
    socket.emit('host:create', {
      difficulty: parseInt(difficultyEl.value, 10),
      mode: modeEl.value,
      numQuestions: parseInt(numQEl.value, 10)
    });
  });

  $('cancelBtn').addEventListener('click', function () {
    socket.emit('host:reset');
    show('setup');
  });

  $('startBtn').addEventListener('click', function () {
    $('lobbyError').textContent = '';
    socket.emit('host:start');
  });

  $('nextBtn').addEventListener('click', function () {
    $('nextBtn').classList.add('hidden');
    socket.emit('host:next');
  });

  $('againBtn').addEventListener('click', function () {
    show('setup');
  });

  function medal(i) {
    return i === 0 ? '🥇 ' : i === 1 ? '🥈 ' : i === 2 ? '🥉 ' : (i + 1) + '. ';
  }

  // Remember each player's last value so a score that just went up
  // gets a little pop on the scoreboard.
  var prevScores = {}; // id-or-name -> points (or pairs for Memory Match)

  function renderScores(listEl, scores) {
    listEl.innerHTML = '';
    scores.forEach(function (s, i) {
      var li = document.createElement('li');
      if (i < 3) li.className = 'rank-' + (i + 1);
      // Memory Match entries carry pairs/flips instead of plain points.
      var right = (s.pairs !== undefined)
        ? s.pairs + ' pairs · ' + s.flips + ' flips' + (s.finished ? ' ✅' : '')
        : s.score + ' pts';
      var key = s.id || s.name;
      var val = (s.pairs !== undefined) ? s.pairs : s.score;
      var changed = prevScores[key] !== undefined && val > prevScores[key];
      prevScores[key] = val;
      var avatar = s.avatar ? s.avatar + ' ' : '';
      li.innerHTML = '<span><span class="medal">' + medal(i) + '</span>' +
        avatar + escapeHtml(s.name) + '</span><span' + (changed ? ' class="score-pop"' : '') + '>' + right + '</span>';
      listEl.appendChild(li);
    });
    if (!scores.length) {
      listEl.innerHTML = '<li>No players yet — scan the QR code!</li>';
    }
  }

  // ---------- live status panel ----------
  // Shows what each kid is doing on their iPad right now — thinking,
  // answered, right/wrong after the reveal, or pairs/flips in Memory
  // Match. Updates live over Socket.IO, no refresh needed.
  function renderLiveStatus(data) {
    [$('liveStatus'), $('memoryLiveStatus')].forEach(function (listEl) {
      if (!listEl) return;
      listEl.innerHTML = '';
      data.players.forEach(function (p) {
        var li = document.createElement('li');
        var dot = (p.status === 'thinking' || p.status === 'playing')
          ? '<span class="status-dot"></span>' : '';
        var scoreText = (p.pairs !== undefined)
          ? p.pairs + ' pairs · ' + p.flips + ' flips'
          : p.score + ' pts';
        var avatar = p.avatar ? p.avatar + ' ' : '';
        li.innerHTML = '<span>' + avatar + escapeHtml(p.name) + '</span>' +
          '<span class="status-' + p.status + '">' + dot + escapeHtml(p.detail) + '</span>' +
          '<span>' + scoreText + '</span>';
        listEl.appendChild(li);
      });
      if (!data.players.length) {
        listEl.innerHTML = '<li>No players yet.</li>';
      }
    });
  }

  socket.on('live-status', renderLiveStatus);

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function questionLabel(difficulty, mode, promptType) {
    if (mode === 'find') return 'Which letter is this? 👇';
    if (mode === 'next') return 'What comes next? 👇';
    if (mode === 'odd') return 'Which letter is the odd one out? 👇';
    if (mode === 'join') return 'Which joined form do these letters make? 👇';
    if (mode === 'speed') return '⚡ Quick! What is this letter called? 👇';
    if (difficulty === 2) return 'Which two letters are joined here? 👇';
    if (difficulty === 3) return 'Which three letters make this word? 👇';
    return 'What is this letter called? 👇';
  }

  var gameMeta = { difficulty: 1, mode: 'name' };

  socket.on('game-created', function (data) {
    gameMeta = data;
    $('playerCount').textContent = '0';
    renderScores($('lobbyPlayers'), []);
    show('lobby');
  });

  // Scores as of the last 'players' event — snapshotted at each question
  // so the reveal can tell whether anyone scored (confetti + chime).
  var lastScores = [];
  var scoresAtQuestion = [];

  socket.on('players', function (scores) {
    lastScores = scores.map(function (s) { return { id: s.id, score: s.score }; });
    $('playerCount').textContent = scores.length;
    renderScores($('lobbyPlayers'), scores);
    if (!$('game').classList.contains('hidden')) renderScores($('scores'), scores);
  });

  socket.on('error-message', function (msg) {
    $('lobbyError').textContent = msg;
  });

  socket.on('question', function (data) {
    currentQuestion = data.question;
    correctIndex = null;
    scoresAtQuestion = lastScores.slice();
    show('game');
    $('qCount').textContent = 'Question ' + data.number + ' of ' + data.total;
    $('qLabel').textContent = questionLabel(gameMeta.difficulty, gameMeta.mode, data.question.promptType);
    var promptEl = $('qPrompt');
    promptEl.textContent = data.question.prompt;
    promptEl.classList.toggle('english', data.question.promptType === 'english');
    Fx.retrigger(promptEl, 'anim-pop');
    Fx.retrigger($('qLabel'), 'anim-slide');
    $('revealBox').classList.add('hidden');
    $('hostOptions').classList.add('hidden');
    $('nextBtn').classList.add('hidden');
    startTimer(data.seconds);
  });

  socket.on('host-question', function (data) {
    correctIndex = data.correctIndex;
  });

  socket.on('reveal', function (data) {
    stopTimer();
    $('timerFill').style.width = '0%';
    var box = $('revealBox');
    box.classList.remove('hidden');
    $('revealText').textContent = '✅ Answer: ' + data.correctLabel;
    // D3's extra is the word's name; Odd One Out's extra is the reason why.
    $('revealExtra').textContent = data.extra
      ? (gameMeta.mode === 'odd' ? data.extra + ' 💡' : 'The word is "' + data.extra + '" 🌟')
      : '';
    renderScores($('scores'), data.scores);
    // If anyone scored this question, celebrate on the host screen too.
    var anyoneScored = data.scores.some(function (s) {
      var before = null;
      scoresAtQuestion.forEach(function (b) { if (b.id === s.id) before = b; });
      return before && s.score > before.score;
    });
    if (anyoneScored) {
      Fx.confetti($('confettiLayer'));
      Fx.sounds.correct();
    }
    Fx.retrigger($('revealText'), 'anim-pop');
    $('nextBtn').classList.remove('hidden');
  });

  // ---------- multiplayer Memory Match (host view) ----------
  socket.on('memory:start', function () {
    show('memoryGame');
    renderScores($('memoryScores'), []);
  });

  socket.on('memory:scores', function (data) {
    renderScores($('memoryScores'), data.scores);
  });

  $('memoryEndBtn').addEventListener('click', function () {
    socket.emit('host:end');
  });

  socket.on('game-over', function (data) {
    stopTimer();
    show('over');
    Fx.confetti($('confettiLayer'));
    Fx.sounds.fanfare();
    $('winnerAvatar').textContent = data.winner && data.winner.avatar ? data.winner.avatar : '';
    $('winnerText').textContent = data.winnerText || (data.winner
      ? '🎉 ' + (data.winner.avatar ? data.winner.avatar + ' ' : '') + data.winner.name + ' wins with ' + data.winner.score + ' points!'
      : 'Game over!');
    Fx.retrigger($('winnerText'), 'winner-pop');
    renderScores($('finalScores'), data.scores);
  });

  socket.on('game-reset', function () {
    show('setup');
  });

  function startTimer(seconds) {
    stopTimer();
    var remaining = seconds;
    $('timerFill').style.width = '100%';
    $('game').classList.remove('timer-low');
    timerInterval = setInterval(function () {
      remaining -= 1;
      $('timerFill').style.width = Math.max(0, (remaining / seconds) * 100) + '%';
      // Speed round: tick each second; bar turns red and pulses under 3s.
      if (gameMeta.mode === 'speed' && remaining > 0) Fx.sounds.tick();
      $('game').classList.toggle('timer-low', gameMeta.mode === 'speed' && remaining <= 3 && remaining > 0);
      if (remaining <= 0) stopTimer();
    }, 1000);
  }
  function stopTimer() {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
    $('game').classList.remove('timer-low');
  }

  // ---------- single-player mode (runs fully on this PC) ----------
  var solo = null; // { questions, index, score, difficulty, mode, qStart }

  $('soloBtn').addEventListener('click', function () {
    var mode = modeEl.value;
    if (mode === 'memory') {
      startSoloMemory();
      return;
    }
    var difficulty = parseInt(difficultyEl.value, 10);
    var count = parseInt(numQEl.value, 10);
    solo = {
      difficulty: difficulty,
      mode: mode,
      questions: QuranGameData.makeRound(difficulty, mode, count),
      index: 0,
      score: 0,
      qStart: 0
    };
    show('solo');
    renderSoloQuestion();
  });

  $('soloQuitBtn').addEventListener('click', function () {
    stopSoloTimer();
    solo = null;
    show('setup');
  });

  $('soloNextBtn').addEventListener('click', function () {
    solo.index += 1;
    if (solo.index >= solo.questions.length) {
      endSolo();
    } else {
      renderSoloQuestion();
    }
  });

  // Speed round solo: 5-second countdown per question. Run out of time
  // and the question counts as wrong.
  var soloTimerInterval = null;
  function startSoloTimer() {
    stopSoloTimer();
    if (!solo || solo.mode !== 'speed') {
      $('soloTimerBar').classList.add('hidden');
      return;
    }
    var bar = $('soloTimerBar');
    bar.classList.remove('hidden');
    var fill = $('soloTimerFill');
    var remaining = 5;
    fill.style.width = '100%';
    $('solo').classList.remove('timer-low');
    soloTimerInterval = setInterval(function () {
      remaining -= 1;
      fill.style.width = Math.max(0, (remaining / 5) * 100) + '%';
      // Speed round countdown: tick each second, bar pulses red under 3s.
      if (remaining > 0) Fx.sounds.tick();
      $('solo').classList.toggle('timer-low', remaining <= 3 && remaining > 0);
      if (remaining <= 0) { stopSoloTimer(); soloTimeout(); }
    }, 1000);
  }
  function stopSoloTimer() {
    if (soloTimerInterval) { clearInterval(soloTimerInterval); soloTimerInterval = null; }
    $('solo').classList.remove('timer-low');
  }

  function soloTimeout() {
    if (!solo) return;
    var q = solo.questions[solo.index];
    var buttons = $('soloOptions').querySelectorAll('button');
    buttons.forEach(function (b) { b.disabled = true; });
    buttons[q.correctIndex].classList.add('correct');
    Fx.sounds.wrong();
    var reveal = $('soloReveal');
    reveal.classList.remove('hidden');
    reveal.textContent = '⏰ Too slow! The answer was ' + q.correctLabel + '.';
    reveal.className = 'reveal-banner bad';
    $('soloNextBtn').classList.remove('hidden');
  }

  function renderSoloQuestion() {
    var q = solo.questions[solo.index];
    solo.qStart = Date.now();
    $('soloCount').textContent = 'Question ' + (solo.index + 1) + ' of ' + solo.questions.length +
      '   •   Score: ' + solo.score;
    $('soloLabel').textContent = questionLabel(solo.difficulty, solo.mode, q.promptType);
    var promptEl = $('soloPrompt');
    promptEl.textContent = q.prompt;
    promptEl.classList.toggle('english', q.promptType === 'english');
    Fx.retrigger(promptEl, 'anim-pop');
    Fx.retrigger($('soloLabel'), 'anim-slide');
    $('soloReveal').classList.add('hidden');
    $('soloNextBtn').classList.add('hidden');
    $('soloScore').textContent = solo.score;

    var box = $('soloOptions');
    box.innerHTML = '';
    q.options.forEach(function (opt, i) {
      var b = document.createElement('button');
      b.className = 'option-btn' + (q.promptType === 'english' ? ' arabic' : '');
      b.textContent = opt;
      b.addEventListener('click', function () { answerSolo(i, q, b); });
      box.appendChild(b);
    });
    startSoloTimer();
  }

  function answerSolo(i, q, btn) {
    stopSoloTimer();
    var buttons = $('soloOptions').querySelectorAll('button');
    buttons.forEach(function (b) { b.disabled = true; });
    var correct = i === q.correctIndex;
    btn.classList.add(correct ? 'correct' : 'wrong');
    buttons[q.correctIndex].classList.add('correct');
    var reveal = $('soloReveal');
    reveal.classList.remove('hidden');
    var extra = '';
    if (q.extra) {
      extra = solo.mode === 'odd' ? ' ' + q.extra : ' The word is "' + q.extra + '".';
    }
    if (correct) {
      // Speed round: points scale with how fast you tap.
      var points = solo.mode === 'speed'
        ? 10 + QuranGameData.speedRoundBonus(Date.now() - solo.qStart)
        : 10;
      var oldScore = solo.score;
      solo.score += points;
      btn.classList.add('anim-bounce');
      Fx.confetti($('confettiLayer'));
      Fx.sounds.correct();
      Fx.countUp($('soloScore'), oldScore, solo.score);
      reveal.textContent = '✅ Correct! +' + points + ' points!' + extra;
      reveal.className = 'reveal-banner good';
    } else {
      btn.classList.add('anim-shake');
      Fx.sounds.wrong();
      reveal.textContent = '❌ Not quite — the answer is ' + q.correctLabel + '.' + extra;
      reveal.className = 'reveal-banner bad';
    }
    $('soloCount').textContent = 'Question ' + (solo.index + 1) + ' of ' + solo.questions.length +
      '   •   Score: ' + solo.score;
    $('soloNextBtn').classList.remove('hidden');
  }

  function endSolo() {
    stopSoloTimer();
    show('over');
    Fx.confetti($('confettiLayer'));
    Fx.sounds.fanfare();
    $('winnerAvatar').textContent = '';
    $('winnerText').textContent = '🎉 You scored ' + solo.score + ' out of ' +
      (solo.questions.length * 10) + ' points! Great job!';
    Fx.retrigger($('winnerText'), 'winner-pop');
    renderScores($('finalScores'), [{ name: 'You', score: solo.score }]);
    solo = null;
  }

  // ---------- single-player Memory Match (runs fully on this PC) ----------
  var soloMem = null; // { board, flipped: [], matched: {}, pairs, flips, lock, round }
  var soloMemRound = 0;

  function startSoloMemory() {
    soloMemRound += 1;
    soloMem = {
      board: QuranGameData.makeMemoryBoard(),
      flipped: [],
      matched: {},
      pairs: 0,
      flips: 0,
      lock: false,
      round: soloMemRound
    };
    show('soloMemory');
    $('soloMemDone').classList.add('hidden');
    $('soloMemNewBtn').classList.add('hidden');
    renderSoloMemoryBoard();
    updateSoloMemStats();
  }

  function renderSoloMemoryBoard() {
    var grid = $('soloMemGrid');
    grid.innerHTML = '';
    soloMem.board.forEach(function (card, i) {
      // 3D flip card: front shows 🌙, back shows the letter/name.
      var wrap = document.createElement('div');
      wrap.id = 'soloMemCard' + i;
      wrap.className = 'memory-card';
      wrap.setAttribute('tabindex', '0');
      wrap.setAttribute('role', 'button');
      var inner = document.createElement('div');
      inner.className = 'memory-card-inner';
      var front = document.createElement('div');
      front.className = 'memory-card-face memory-card-front';
      front.textContent = '🌙';
      var back = document.createElement('div');
      back.className = 'memory-card-face memory-card-back' + (card.kind === 'ar' ? ' arabic' : '');
      back.textContent = card.label;
      inner.appendChild(front);
      inner.appendChild(back);
      wrap.appendChild(inner);
      wrap.addEventListener('click', function () { flipSoloMem(i); });
      wrap.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flipSoloMem(i); }
      });
      grid.appendChild(wrap);
    });
  }

  function updateSoloMemStats() {
    $('soloMemPairs').textContent = soloMem.pairs;
    $('soloMemFlips').textContent = soloMem.flips;
  }

  function flipSoloMem(i) {
    if (!soloMem || soloMem.lock) return;
    if (soloMem.matched[i] || soloMem.flipped.indexOf(i) !== -1) return;
    if (soloMem.flipped.length >= 2) return;
    soloMem.flipped.push(i);
    var el = $('soloMemCard' + i);
    if (el) el.classList.add('flipped');
    Fx.sounds.flip();
    if (soloMem.flipped.length === 2) {
      soloMem.lock = true;
      soloMem.flips += 1;
      updateSoloMemStats();
      var a = soloMem.flipped[0], b = soloMem.flipped[1];
      var round = soloMem.round;
      if (soloMem.board[a].pairId === soloMem.board[b].pairId) {
        soloMem.matched[a] = true;
        soloMem.matched[b] = true;
        soloMem.pairs += 1;
        [a, b].forEach(function (idx) { $('soloMemCard' + idx).classList.add('matched'); });
        Fx.sounds.correct();
        soloMem.flipped = [];
        soloMem.lock = false;
        updateSoloMemStats();
        if (soloMem.pairs >= 8) {
          $('soloMemDone').classList.remove('hidden');
          $('soloMemDone').textContent = '🎉 You matched all 8 pairs in ' + soloMem.flips + ' flips! Amazing!';
          $('soloMemNewBtn').classList.remove('hidden');
          Fx.confetti($('confettiLayer'));
          Fx.sounds.fanfare();
        }
      } else {
        Fx.sounds.wrong();
        [a, b].forEach(function (idx) { $('soloMemCard' + idx).classList.add('wrong-flip'); });
        setTimeout(function () {
          if (!soloMem || soloMem.round !== round) return; // game restarted meanwhile
          [a, b].forEach(function (idx) {
            var card = $('soloMemCard' + idx);
            if (card) {
              card.classList.remove('flipped');
              card.classList.remove('wrong-flip');
            }
          });
          soloMem.flipped = [];
          soloMem.lock = false;
        }, 900);
      }
    }
  }

  $('soloMemNewBtn').addEventListener('click', startSoloMemory);
  $('soloMemQuitBtn').addEventListener('click', function () {
    soloMem = null;
    show('setup');
  });
})();
