// Player page logic (iPad) — join, answer, watch your score.
(function () {
  'use strict';
  var socket = io();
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

  // Sounds only play after a user gesture (browser autoplay rule).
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

  var myId = null;
  var myName = '';
  var myAvatar = null;
  var myScore = 0;
  var answeredThisQuestion = false;
  var timerInterval = null;
  var currentMode = 'name';

  // ---- Avatar picker ----
  // 12 animals to choose from (game-data.js). One is pre-picked at
  // random so a kid who just taps "Join Game" still gets an avatar.
  var AVATARS = (window.QuranGameData && QuranGameData.AVATARS) || [];
  var selectedAvatar = AVATARS.length ? QuranGameData.randomAvatar() : null;

  function renderAvatarGrid() {
    var grid = $('avatarGrid');
    if (!grid) return;
    grid.innerHTML = '';
    AVATARS.forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'avatar-pick' + (a.emoji === selectedAvatar ? ' selected' : '');
      b.textContent = a.emoji;
      b.title = a.name;
      b.setAttribute('aria-label', 'Pick the ' + a.name);
      b.addEventListener('click', function () {
        selectedAvatar = a.emoji;
        renderAvatarGrid();
      });
      grid.appendChild(b);
    });
  }
  renderAvatarGrid();

  // ---- Memory Match state ----
  var memBoard = null; // array of {pairId, kind, label}
  var memFlipped = []; // indices face-up this turn
  var memMatched = {}; // index -> true
  var memLock = false;
  var memPairs = 0;
  var memFlips = 0;
  var memRound = 0;

  function show(id) {
    ['joinBox', 'waitingBox', 'playBox', 'memoryBox', 'overBox'].forEach(function (s) {
      $(s).classList.toggle('hidden', s !== id);
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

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
      var you = s.id === myId ? ' (you!)' : '';
      var right = (s.pairs !== undefined)
        ? s.pairs + ' pairs · ' + s.flips + ' flips' + (s.finished ? ' ✅' : '')
        : s.score + ' pts';
      var key = s.id || s.name;
      var val = (s.pairs !== undefined) ? s.pairs : s.score;
      var changed = prevScores[key] !== undefined && val > prevScores[key];
      prevScores[key] = val;
      var avatar = s.avatar ? s.avatar + ' ' : '';
      li.innerHTML = '<span><span class="medal">' + medal(i) + '</span>' +
        avatar + escapeHtml(s.name) + you + '</span><span' + (changed ? ' class="score-pop"' : '') + '>' + right + '</span>';
      listEl.appendChild(li);
    });
  }

  function doJoin() {
    var name = $('nameInput').value.trim();
    if (!name) {
      $('joinError').textContent = 'Please type your name first! 😊';
      return;
    }
    myName = name;
    socket.emit('player:join', { name: name, avatar: selectedAvatar });
  }

  $('joinBtn').addEventListener('click', doJoin);
  $('nameInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') doJoin();
  });

  socket.on('joined', function (data) {
    myId = data.id;
    myName = data.name;
    myAvatar = data.avatar || selectedAvatar;
    $('myName').textContent = (myAvatar ? myAvatar + ' ' : '') + myName;
    $('myAvatar').textContent = myAvatar || '';
    show('waitingBox');
  });

  socket.on('error-message', function (msg) {
    $('joinError').textContent = msg;
  });

  socket.on('players', function (scores) {
    renderScores($('waitingPlayers'), scores);
    if (!$('playBox').classList.contains('hidden')) renderScores($('scores'), scores);
  });

  socket.on('game-created', function () {
    // A new game was created — back to waiting.
    myScore = 0;
    $('myScore').textContent = '0';
    resetMemory();
    if (myId) show('waitingBox');
  });

  // ---------- Memory Match ----------
  function resetMemory() {
    memBoard = null;
    memFlipped = [];
    memMatched = {};
    memLock = false;
    memPairs = 0;
    memFlips = 0;
    memRound += 1;
    $('memoryGrid').innerHTML = '';
    $('memDone').classList.add('hidden');
    updateMemoryStats();
  }

  function updateMemoryStats() {
    $('memPairs').textContent = memPairs;
    $('memFlips').textContent = memFlips;
  }

  function renderMemoryBoard() {
    var grid = $('memoryGrid');
    grid.innerHTML = '';
    memBoard.forEach(function (card, i) {
      // 3D flip card: front shows 🌙, back shows the letter/name.
      var wrap = document.createElement('div');
      wrap.id = 'memCard' + i;
      wrap.className = 'memory-card' + (memMatched[i] ? ' flipped matched' : '');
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
      wrap.addEventListener('click', function () { flipCard(i); });
      wrap.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flipCard(i); }
      });
      grid.appendChild(wrap);
    });
  }

  function flipCard(i) {
    if (!memBoard || memLock) return;
    if (memMatched[i] || memFlipped.indexOf(i) !== -1) return;
    if (memFlipped.length >= 2) return;
    memFlipped.push(i);
    var el = $('memCard' + i);
    if (el) el.classList.add('flipped');
    Fx.sounds.flip();
    socket.emit('memory:flip', { cardIndex: i });
    if (memFlipped.length === 2) memLock = true;
  }

  socket.on('memory:start', function () {
    show('memoryBox');
  });

  socket.on('memory:board', function (data) {
    memBoard = data.cards;
    memFlipped = [];
    memMatched = {};
    memLock = false;
    memPairs = 0;
    memFlips = 0;
    memRound += 1;
    $('memDone').classList.add('hidden');
    renderMemoryBoard();
    updateMemoryStats();
  });

  socket.on('memory:state', function (data) {
    // Reconnected mid-game — restore matched cards and stats.
    memPairs = data.pairs;
    memFlips = data.flips;
    data.matched.forEach(function (i) { memMatched[i] = true; });
    renderMemoryBoard();
    updateMemoryStats();
    if (data.finished) {
      $('memDone').classList.remove('hidden');
      $('memDone').textContent = '🎉 You found all 8 pairs in ' + data.flips + ' flips! Amazing!';
    }
  });

  socket.on('memory:match', function (data) {
    memLock = false;
    memPairs = data.pairs;
    memFlips = data.flips;
    data.indices.forEach(function (i) {
      memMatched[i] = true;
      var el = $('memCard' + i);
      if (el) el.classList.add('matched');
    });
    Fx.sounds.correct();
    memFlipped = [];
    updateMemoryStats();
  });

  socket.on('memory:nomatch', function (data) {
    memFlips = data.flips;
    memPairs = data.pairs;
    updateMemoryStats();
    Fx.sounds.wrong();
    var idx = data.indices.slice();
    var round = memRound;
    idx.forEach(function (i) {
      var el = $('memCard' + i);
      if (el) el.classList.add('wrong-flip');
    });
    setTimeout(function () {
      if (round !== memRound) return; // new game started meanwhile
      idx.forEach(function (i) {
        var el = $('memCard' + i);
        if (el && !memMatched[i]) {
          el.classList.remove('flipped');
          el.classList.remove('wrong-flip');
        }
      });
      memFlipped = [];
      memLock = false;
    }, 900);
  });

  socket.on('memory:finished', function (data) {
    $('memDone').classList.remove('hidden');
    $('memDone').textContent = '🎉 You found all 8 pairs in ' + data.flips + ' flips! Amazing!';
    Fx.confetti($('confettiLayer'));
    Fx.sounds.fanfare();
  });

  socket.on('question', function (data) {
    answeredThisQuestion = false;
    currentMode = data.mode || 'name';
    show('playBox');
    $('qCount').textContent = 'Question ' + data.number + ' of ' + data.total;
    $('qLabel').textContent = currentMode === 'speed'
      ? '⚡ Quick! Tap the name — fast taps earn more!'
      : data.question.promptType === 'english'
        ? 'Which letter is this? 👇'
        : data.question.promptType === 'odd'
          ? 'Which letter is the odd one out? 👇'
          : 'Tap the right answer! 👇';
    var promptEl = $('qPrompt');
    promptEl.textContent = data.question.prompt;
    promptEl.classList.toggle('english', data.question.promptType === 'english');
    Fx.retrigger(promptEl, 'anim-pop');
    Fx.retrigger($('qLabel'), 'anim-slide');
    $('myResult').classList.add('hidden');

    var box = $('options');
    box.innerHTML = '';
    data.question.options.forEach(function (opt, i) {
      var b = document.createElement('button');
      b.className = 'option-btn' + (data.question.promptType === 'english' ? ' arabic' : '');
      b.textContent = opt;
      b.addEventListener('click', function () {
        if (answeredThisQuestion) return;
        answeredThisQuestion = true;
        socket.emit('player:answer', { answerIndex: i });
        box.querySelectorAll('button').forEach(function (btn) { btn.disabled = true; });
        b.classList.add('picked');
      });
      box.appendChild(b);
    });
    startTimer(data.seconds);
  });

  socket.on('answer-received', function (data) {
    var oldScore = myScore;
    myScore += data.points;
    Fx.countUp($('myScore'), oldScore, myScore);
    var r = $('myResult');
    r.classList.remove('hidden');
    // The button this player tapped is marked 'picked'.
    var picked = $('options').querySelector('.picked');
    if (data.correct) {
      if (picked) picked.classList.add('anim-bounce');
      Fx.confetti($('confettiLayer'));
      Fx.sounds.correct();
      r.textContent = '✅ Correct! +' + data.points + ' points!';
      r.className = 'reveal-banner good';
    } else {
      if (picked) picked.classList.add('anim-shake');
      Fx.sounds.wrong();
      r.textContent = '❌ Oops — not that one. Wait for the answer!';
      r.className = 'reveal-banner bad';
    }
  });

  socket.on('reveal', function (data) {
    stopTimer();
    $('timerFill').style.width = '0%';
    renderScores($('scores'), data.scores);
    // Highlight the correct option on the player's buttons.
    var buttons = $('options').querySelectorAll('button');
    buttons.forEach(function (b, i) {
      if (i === data.correctIndex) { b.classList.add('correct'); b.classList.add('anim-bounce'); }
      else if (b.classList.contains('picked')) b.classList.add('wrong');
    });
    var r = $('myResult');
    if (answeredThisQuestion && r.classList.contains('hidden') === false) {
      // keep the personal result, append the right answer if they were wrong
      if (r.className.indexOf('bad') !== -1) {
        r.textContent = '❌ The answer was ' + data.correctLabel + '.';
      }
    } else if (!answeredThisQuestion) {
      r.classList.remove('hidden');
      r.textContent = '⏰ Time! The answer was ' + data.correctLabel + '.';
      r.className = 'reveal-banner bad';
    }
    if (data.extra) {
      // D3's extra is the word's name; Odd One Out's extra is the reason why.
      r.textContent += currentMode === 'odd'
        ? ' ' + data.extra
        : ' The word is "' + data.extra + '" 🌟';
    }
  });

  socket.on('game-over', function (data) {
    stopTimer();
    show('overBox');
    Fx.confetti($('confettiLayer'));
    Fx.sounds.fanfare();
    $('winnerAvatarPlayer').textContent = data.winner && data.winner.avatar ? data.winner.avatar : '';
    $('winnerText').textContent = data.winnerText || (data.winner
      ? '🎉 ' + (data.winner.avatar ? data.winner.avatar + ' ' : '') + data.winner.name + ' wins with ' + data.winner.score + ' points!'
      : 'Game over!');
    Fx.retrigger($('winnerText'), 'winner-pop');
    var rank = data.scores.findIndex(function (s) { return s.id === myId; });
    $('myRank').textContent = rank >= 0
      ? 'You finished #' + (rank + 1) + ' with ' + myScore + ' points! 🌟'
      : 'You scored ' + myScore + ' points! 🌟';
    Fx.retrigger($('myRank'), 'anim-slide');
    renderScores($('finalScores'), data.scores);
  });

  $('playAgainBtn').addEventListener('click', function () {
    // Back to waiting — the host creates the next game.
    show('waitingBox');
  });

  socket.on('game-reset', function () {
    myScore = 0;
    $('myScore').textContent = '0';
    resetMemory();
    show('joinBox');
  });

  function startTimer(seconds) {
    stopTimer();
    var remaining = seconds;
    $('timerFill').style.width = '100%';
    $('playBox').classList.remove('timer-low');
    timerInterval = setInterval(function () {
      remaining -= 1;
      $('timerFill').style.width = Math.max(0, (remaining / seconds) * 100) + '%';
      // Speed round: tick each second; bar turns red and pulses under 3s.
      if (currentMode === 'speed' && remaining > 0) Fx.sounds.tick();
      $('playBox').classList.toggle('timer-low', currentMode === 'speed' && remaining <= 3 && remaining > 0);
      if (remaining <= 0) stopTimer();
    }, 1000);
  }
  function stopTimer() {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
    $('playBox').classList.remove('timer-low');
  }
})();
