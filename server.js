// Quran Alphabet Game — server
// Host on PC, kids join from iPads on the same Wi-Fi by scanning a QR code.
// No database — everything lives in memory.
const os = require('os');
const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { makeRound, makeMemoryBoard, speedBonus, speedRoundBonus, isValidMode, randomAvatar, isValidAvatar } = require('./game-data');

const PORT = process.env.PORT || 3000;
const QUESTION_SECONDS = parseInt(process.env.QUESTION_SECONDS || '20', 10); // time allowed per question
const REVEAL_SECONDS = parseInt(process.env.REVEAL_SECONDS || '5', 10);    // pause showing the correct answer before next question

// ---- find this PC's LAN IP so iPads on the same Wi-Fi can reach it ----
function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return 'localhost';
}
const LAN_IP = getLanIp();
const JOIN_URL = `http://${LAN_IP}:${PORT}/join`;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// Shared question data — also used by the host page for single-player mode.
app.get('/game-data.js', (req, res) => {
  res.type('application/javascript');
  res.sendFile(path.join(__dirname, 'game-data.js'));
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/join', (req, res) => res.sendFile(path.join(__dirname, 'public', 'join.html')));

app.get('/api/info', (req, res) => {
  res.json({ joinUrl: JOIN_URL, lanIp: LAN_IP, port: PORT });
});

// QR code image for the join URL (used by the host page).
app.get('/qr.png', async (req, res) => {
  try {
    const png = await QRCode.toBuffer(JOIN_URL, { width: 300, margin: 1 });
    res.type('png').send(png);
  } catch (e) {
    res.status(500).send('Could not make QR code');
  }
});

// ---------------- game state ----------------
let game = null; // { difficulty, mode, numQuestions, questions, qIndex,
//   players: Map<socketId, {name, score, avatar}>, answers: {socketId: {...}},
//   phase: 'lobby'|'question'|'reveal'|'memory'|'over', questionStart, timer, revealTimer,
//   kind: 'quiz'|'memory', questionSeconds, revealSeconds,
//   memory: { players: {socketId: {board, flipped, matched, pairs, flips, finished}}} }

function newGame(difficulty, mode, numQuestions) {
  const kind = mode === 'memory' ? 'memory' : 'quiz';
  return {
    difficulty,
    mode,
    numQuestions,
    kind,
    // Speed round: letters flash — 5s per question, 2s reveal.
    questionSeconds: mode === 'speed' ? Math.min(5, QUESTION_SECONDS) : QUESTION_SECONDS,
    revealSeconds: mode === 'speed' ? Math.min(2, REVEAL_SECONDS) : REVEAL_SECONDS,
    questions: kind === 'quiz' ? makeRound(difficulty, mode, numQuestions) : null,
    qIndex: -1,
    players: new Map(),
    answers: {},
    phase: 'lobby',
    questionStart: 0,
    timer: null,
    revealTimer: null,
    memory: kind === 'memory' ? { players: {} } : null
  };
}

function sortedScores() {
  if (!game) return [];
  return [...game.players.entries()]
    .map(([id, p]) => ({ id, name: p.name, avatar: p.avatar, score: p.score }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

// ---- Live host status panel ----
// One row per player: avatar, name, what they're doing right now
// (thinking… / answered ✓ / ✅ correct / ❌ wrong / finished), score,
// and for Memory Match pairs + flips. Hosts get it live over Socket.IO.
function liveStatusRows() {
  if (!game) return [];
  if (game.kind === 'memory') {
    return memorySortedScores().map((s) => ({
      id: s.id, name: s.name, avatar: s.avatar,
      status: s.finished ? 'done' : 'playing',
      detail: s.finished ? '✅ finished!' : '🔍 flipping…',
      score: s.pairs, pairs: s.pairs, flips: s.flips, finished: s.finished
    }));
  }
  return sortedScores().map((s) => {
    const a = game.answers[s.id];
    let status, detail;
    if (game.phase === 'reveal') {
      if (a) {
        status = a.correct ? 'correct' : 'wrong';
        detail = a.correct ? '✅ correct' : '❌ wrong';
      } else {
        status = 'no-answer';
        detail = '⏰ no answer';
      }
    } else if (game.phase === 'question') {
      if (a) { status = 'answered'; detail = 'answered ✓'; }
      else { status = 'thinking'; detail = 'thinking…'; }
    } else if (game.phase === 'over') {
      status = 'done'; detail = 'finished';
    } else {
      status = 'joined'; detail = 'joined 👍';
    }
    return { id: s.id, name: s.name, avatar: s.avatar, status, detail, score: s.score };
  });
}

function broadcastLiveStatus() {
  if (!game) return;
  io.to('hosts').emit('live-status', {
    phase: game.phase,
    kind: game.kind,
    players: liveStatusRows()
  });
}

function clearTimers() {
  if (!game) return;
  if (game.timer) { clearTimeout(game.timer); game.timer = null; }
  if (game.revealTimer) { clearTimeout(game.revealTimer); game.revealTimer = null; }
}

// Strip the correct answer before sending a question to players.
function publicQuestion(q) {
  return {
    prompt: q.prompt,
    promptType: q.promptType,
    options: q.options
  };
}

function sendQuestion() {
  game.qIndex += 1;
  const q = game.questions[game.qIndex];
  game.answers = {};
  game.phase = 'question';
  game.questionStart = Date.now();

  io.emit('question', {
    number: game.qIndex + 1,
    total: game.numQuestions,
    mode: game.mode,
    question: publicQuestion(q),
    seconds: game.questionSeconds
  });
  // The host also gets the correct answer (so it can show it on reveal).
  io.to('hosts').emit('host-question', { correctIndex: q.correctIndex });
  // Host status panel: everyone is thinking at question start.
  broadcastLiveStatus();

  game.timer = setTimeout(reveal, game.questionSeconds * 1000);
}

function reveal() {
  if (!game || game.phase !== 'question') return;
  clearTimers();
  game.phase = 'reveal';
  const q = game.questions[game.qIndex];

  const results = {};
  for (const [id, p] of game.players.entries()) {
    const a = game.answers[id];
    results[id] = a
      ? { answerIndex: a.answerIndex, correct: a.correct, points: a.points }
      : { answerIndex: null, correct: false, points: 0 };
  }

  io.emit('reveal', {
    correctIndex: q.correctIndex,
    correctLabel: q.correctLabel,
    extra: q.extra || '',
    scores: sortedScores(),
    results
  });
  // Host status panel: show ✅ / ❌ for this question.
  broadcastLiveStatus();

  game.revealTimer = setTimeout(() => {
    if (game.qIndex + 1 >= game.numQuestions) {
      endGame();
    } else {
      sendQuestion();
    }
  }, game.revealSeconds * 1000);
}

function endGame() {
  clearTimers();
  game.phase = 'over';
  const scores = sortedScores();
  io.emit('game-over', {
    scores,
    winner: scores.length ? scores[0] : null
  });
  broadcastLiveStatus();
}

// ---------------- Memory Match ----------------
function startMemory() {
  game.phase = 'memory';
  game.memory = { players: {} };
  for (const id of game.players.keys()) dealMemoryBoard(id);
  io.emit('memory:start', { players: sortedScores() });
  broadcastMemoryScores();
  broadcastLiveStatus();
}

function dealMemoryBoard(socketId) {
  const board = makeMemoryBoard();
  game.memory.players[socketId] = {
    board, flipped: [], matched: [], pairs: 0, flips: 0, finished: false
  };
  io.to(socketId).emit('memory:board', { cards: board });
}

function memorySortedScores() {
  return [...game.players.entries()]
    .map(([id, p]) => {
      const m = game.memory.players[id] || { pairs: 0, flips: 0, finished: false };
      return { id, name: p.name, avatar: p.avatar, score: m.pairs, pairs: m.pairs, flips: m.flips, finished: m.finished };
    })
    // Most pairs wins; fewest flips breaks a tie; then name.
    .sort((a, b) => b.pairs - a.pairs || a.flips - b.flips || a.name.localeCompare(b.name));
}

function broadcastMemoryScores() {
  io.to('hosts').emit('memory:scores', { scores: memorySortedScores() });
}

function endMemoryGame() {
  clearTimers();
  game.phase = 'over';
  const scores = memorySortedScores();
  const winner = scores.length ? scores[0] : null;
  io.emit('game-over', {
    scores,
    winner,
    winnerText: winner
      ? '🎉 ' + (winner.avatar ? winner.avatar + ' ' : '') + winner.name + ' wins with ' + winner.pairs + ' pairs in ' + winner.flips + ' flips!'
      : 'Game over!'
  });
  broadcastLiveStatus();
}

function checkMemoryAllFinished() {
  const ids = [...game.players.keys()];
  if (ids.length && ids.every((id) => (game.memory.players[id] || {}).finished)) {
    endMemoryGame();
  }
}

// ---------------- sockets ----------------
io.on('connection', (socket) => {
  // Send current state so a reloaded host/player page can re-sync.
  if (game) {
    socket.emit('state', {
      phase: game.phase,
      difficulty: game.difficulty,
      mode: game.mode,
      numQuestions: game.numQuestions,
      qIndex: game.qIndex,
      scores: sortedScores(),
      players: sortedScores()
    });
    if (game.phase === 'question') {
      const q = game.questions[game.qIndex];
      const elapsed = Math.floor((Date.now() - game.questionStart) / 1000);
      socket.emit('question', {
        number: game.qIndex + 1,
        total: game.numQuestions,
        mode: game.mode,
        question: publicQuestion(q),
        seconds: Math.max(1, game.questionSeconds - elapsed)
      });
    }
    if (game.phase === 'memory') {
      const m = game.memory.players[socket.id];
      if (m) {
        socket.emit('memory:start', { players: sortedScores() });
        socket.emit('memory:board', { cards: m.board });
        socket.emit('memory:state', {
          matched: m.matched, pairs: m.pairs, flips: m.flips, finished: m.finished
        });
      }
    }
  }

  socket.on('host:join', () => {
    socket.join('hosts');
    // A reloaded host page re-syncs its live status panel right away.
    if (game) socket.emit('live-status', { phase: game.phase, kind: game.kind, players: liveStatusRows() });
  });

  socket.on('host:create', ({ difficulty, mode, numQuestions }) => {
    difficulty = [1, 2, 3].includes(difficulty) ? difficulty : 1;
    mode = isValidMode(difficulty, mode) ? mode : 'name';
    numQuestions = numQuestions === 20 ? 20 : 10;
    if (game) clearTimers();
    game = newGame(difficulty, mode, numQuestions);
    socket.join('hosts');
    io.emit('game-created', {
      difficulty, mode, numQuestions,
      players: []
    });
  });

  socket.on('host:start', () => {
    if (!game || game.phase !== 'lobby') return;
    if (game.players.size === 0) {
      socket.emit('error-message', 'No players have joined yet. Ask the kids to scan the QR code first!');
      return;
    }
    if (game.kind === 'memory') {
      startMemory();
    } else {
      sendQuestion();
    }
  });

  socket.on('host:end', () => {
    // Host ends a Memory Match early (e.g. one child is stuck).
    if (!game || game.phase !== 'memory') return;
    endMemoryGame();
  });

  socket.on('host:next', () => {
    // Skip the wait and go to the next question / end.
    if (!game || game.phase !== 'reveal') return;
    clearTimers();
    if (game.qIndex + 1 >= game.numQuestions) endGame();
    else sendQuestion();
  });

  socket.on('host:reset', () => {
    if (game) clearTimers();
    game = null;
    io.emit('game-reset');
  });

  socket.on('player:join', ({ name, avatar }) => {
    if (!game) {
      socket.emit('error-message', 'No game yet — ask the host to create one first!');
      return;
    }
    name = String(name || '').trim().slice(0, 20) || 'Player';
    // Kids pick an avatar on the join page; anything invalid (or nothing)
    // gets a random one so every player always has an avatar.
    avatar = isValidAvatar(avatar) ? avatar : randomAvatar();
    game.players.set(socket.id, { name, score: 0, avatar });
    socket.emit('joined', { name, id: socket.id, avatar });
    io.emit('players', sortedScores());
    broadcastLiveStatus();
    // Joined a Memory Match already in progress — deal them their own board.
    if (game.phase === 'memory') {
      dealMemoryBoard(socket.id);
      socket.emit('memory:start', { players: sortedScores() });
      broadcastMemoryScores();
      broadcastLiveStatus();
    }
  });

  socket.on('player:answer', ({ answerIndex }) => {
    if (!game || game.phase !== 'question') return;
    const player = game.players.get(socket.id);
    if (!player || game.answers[socket.id]) return; // one answer per question
    const q = game.questions[game.qIndex];
    const correct = answerIndex === q.correctIndex;
    const elapsed = Date.now() - game.questionStart;
    // Speed round: points scale steeply with speed (up to +10 for <1s).
    const points = correct
      ? 10 + (game.mode === 'speed' ? speedRoundBonus(elapsed) : speedBonus(elapsed))
      : 0;
    player.score += points;
    game.answers[socket.id] = { answerIndex, correct, points };
    socket.emit('answer-received', { correct, points });
    // Host status panel: this player has now answered.
    broadcastLiveStatus();

    // Everyone answered early — reveal now.
    if (Object.keys(game.answers).length >= game.players.size) {
      reveal();
    }
  });

  socket.on('memory:flip', ({ cardIndex }) => {
    if (!game || game.phase !== 'memory') return;
    const m = game.memory.players[socket.id];
    if (!m || m.finished) return;
    if (typeof cardIndex !== 'number' || cardIndex < 0 || cardIndex >= m.board.length) return;
    if (m.matched.includes(cardIndex) || m.flipped.includes(cardIndex)) return;
    if (m.flipped.length >= 2) return; // wait for the pair to resolve
    m.flipped.push(cardIndex);
    if (m.flipped.length === 2) {
      m.flips += 1;
      const [a, b] = m.flipped;
      if (m.board[a].pairId === m.board[b].pairId) {
        m.pairs += 1;
        m.matched.push(a, b);
        m.flipped = [];
        socket.emit('memory:match', { indices: [a, b], pairs: m.pairs, flips: m.flips });
        if (m.pairs >= 8) {
          m.finished = true;
          socket.emit('memory:finished', { pairs: m.pairs, flips: m.flips });
        }
      } else {
        m.flipped = [];
        socket.emit('memory:nomatch', { indices: [a, b], pairs: m.pairs, flips: m.flips });
      }
      broadcastMemoryScores();
      broadcastLiveStatus();
      checkMemoryAllFinished();
    }
  });

  socket.on('disconnect', () => {
    if (game && game.players.has(socket.id)) {
      game.players.delete(socket.id);
      if (game.phase === 'memory' && game.memory.players[socket.id]) {
        delete game.memory.players[socket.id];
        broadcastMemoryScores();
        checkMemoryAllFinished();
      }
      io.emit('players', sortedScores());
      broadcastLiveStatus();
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  Quran Alphabet Game is running!`);
  console.log(`  Host page (this PC):  http://localhost:${PORT}`);
  console.log(`  Kids join (same Wi-Fi): ${JOIN_URL}`);
  console.log(`  (Kids can also scan the QR code on the host page.)\n`);
});
