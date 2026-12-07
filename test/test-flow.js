// Automated end-to-end test for the Quran Alphabet Game.
// Spawns the server on a test port, curls the pages, then simulates
// a host + two players through full rounds of difficulties 1, 2 and 3.
// Run:  npm test
'use strict';

const { spawn } = require('child_process');
const http = require('http');
const { io } = require('socket.io-client');
const data = require('../game-data');

const PORT = 3100;
const BASE = 'http://localhost:' + PORT;
const failures = [];

function check(cond, label) {
  console.log((cond ? '  PASS ' : '  FAIL ') + label);
  if (!cond) failures.push(label);
}

function get(path) {
  return new Promise((resolve, reject) => {
    http.get(BASE + path, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

async function waitServerReady() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await get('/api/info');
      if (r.status === 200) return JSON.parse(r.body.toString());
    } catch (e) { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start in time');
}

// Work out the correct option for a question, using the shared game data
// (same knowledge a player would use — no peeking at server internals).
// Odd One Out solver: the odd letter is the one whose removal leaves three
// letters sharing a property (no dots / dots on top / same base shape).
function oddOneOut(options) {
  function sharesProperty(letters) {
    const allNoDots = letters.every((l) => data.NO_DOTS.includes(l));
    const allDotsAbove = letters.every((l) => data.DOT_ABOVE.includes(l));
    const sameFamily = data.SHAPE_FAMILIES.some((f) => letters.every((l) => f.includes(l)));
    return allNoDots || allDotsAbove || sameFamily;
  }
  const found = [];
  for (let i = 0; i < options.length; i++) {
    const others = options.filter((_, j) => j !== i);
    if (sharesProperty(others)) found.push(i);
  }
  return found;
}

function correctIndexFor(question) {
  if (question.promptType === 'odd') {
    const found = oddOneOut(question.options);
    if (found.length !== 1) throw new Error('odd question has ' + found.length + ' possible answers: ' + question.options.join(','));
    return found[0];
  }
  if (question.promptType === 'english') {
    const letter = data.LETTERS.find((l) => l.en === question.prompt);
    return question.options.indexOf(letter.ar);
  }
  // Join Them: prompt looks like "ب + ا" — find the pair with those letters.
  if (question.prompt.includes(' + ')) {
    const [a1, a2] = question.prompt.split(' + ');
    const en1 = data.LETTERS.find((l) => l.ar === a1).en;
    const en2 = data.LETTERS.find((l) => l.ar === a2).en;
    const pair = data.PAIRS.find((p) => p.letters[0] === en1 && p.letters[1] === en2);
    return question.options.indexOf(pair.form);
  }
  // What Comes Next: prompt is a run like "ا  ب  ت" — the answer is the
  // letter after the last one shown.
  if (question.prompt.trim().split(/\s+/).length === 3) {
    const shown = question.prompt.trim().split(/\s+/);
    const lastIdx = data.LETTERS.findIndex((l) => l.ar === shown[shown.length - 1]);
    return question.options.indexOf(data.LETTERS[lastIdx + 1].ar);
  }
  const letter = data.LETTERS.find((l) => l.ar === question.prompt);
  if (letter) return question.options.indexOf(letter.en);
  const pair = data.PAIRS.find((p) => p.form === question.prompt);
  if (pair) return question.options.indexOf(pair.letters.join(' + '));
  const word = data.WORDS.find((w) => w.form === question.prompt);
  if (word) return question.options.indexOf(word.letters.join(' + '));
  throw new Error('unknown prompt: ' + question.prompt);
}

function once(socket, event) {
  return new Promise((resolve) => socket.once(event, resolve));
}

async function main() {
  const server = spawn('node', ['server.js'], {
    cwd: __dirname + '/..',
    env: { ...process.env, PORT: String(PORT), REVEAL_SECONDS: '0', QUESTION_SECONDS: '30' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let serverLog = '';
  server.stdout.on('data', (d) => { serverLog += d; });
  server.stderr.on('data', (d) => { serverLog += d; });

  try {
    console.log('\n== Unit checks (question generators) ==');
    // Every quiz mode: 10-question rounds are well-formed — 4 unique
    // options, a valid correct answer, no immediate repeats.
    function checkRound(difficulty, mode, label) {
      const round = data.makeRound(difficulty, mode, 10);
      check(round.length === 10, label + ': 10 questions generated');
      const ok = round.every((q) => {
        if (q.options.length !== 4) return false;
        if (new Set(q.options).size !== 4) return false;
        if (q.correctIndex < 0 || q.correctIndex > 3) return false;
        return correctIndexFor(q) === q.correctIndex;
      });
      check(ok, label + ': every question has 4 unique options and the computed answer matches');
      const keys = round.map((q) => q.prompt + '|' + q.options.slice().sort().join(','));
      const noImmediateRepeat = keys.every((k, i) => i === 0 || k !== keys[i - 1]);
      check(noImmediateRepeat, label + ': no question repeats immediately');
    }
    checkRound(1, 'name', 'D1 name');
    checkRound(1, 'find', 'D1 find');
    checkRound(1, 'next', 'D1 what-comes-next');
    checkRound(1, 'odd', 'D1 odd-one-out');
    checkRound(1, 'speed', 'D1 speed round');
    checkRound(2, 'name', 'D2 joined pairs');
    checkRound(2, 'join', 'D2 join-them');
    checkRound(3, 'name', 'D3 three-letter words');

    // Odd One Out: run 200 questions, every one must have exactly one
    // defensible answer (the solver finds exactly one candidate).
    let oddBad = 0;
    for (let i = 0; i < 200; i++) {
      const q = data.makeQuestion(1, 'odd');
      if (oddOneOut(q.options).length !== 1 || oddOneOut(q.options)[0] !== q.correctIndex) oddBad++;
    }
    check(oddBad === 0, '200 odd-one-out questions all have exactly one right answer');

    // Memory board: 16 cards, 8 pairs, each pair is one Arabic + one
    // English card for the same letter.
    const board = data.makeMemoryBoard();
    check(board.length === 16, 'memory board has 16 cards');
    const pairIds = new Set(board.map((c) => c.pairId));
    check(pairIds.size === 8, 'memory board has 8 pairs');
    const pairsOk = [...pairIds].every((id) => {
      const cards = board.filter((c) => c.pairId === id);
      if (cards.length !== 2) return false;
      const ar = cards.find((c) => c.kind === 'ar');
      const en = cards.find((c) => c.kind === 'en');
      if (!ar || !en) return false;
      const letter = data.LETTERS.find((l) => l.ar === ar.label);
      return letter && letter.en === en.label;
    });
    check(pairsOk, 'every memory pair is one Arabic letter + its English name');

    // Speed Round bonus scale.
    check(data.speedRoundBonus(500) === 10, 'speed bonus: <1s = +10');
    check(data.speedRoundBonus(1500) === 8, 'speed bonus: <2s = +8');
    check(data.speedRoundBonus(2500) === 6, 'speed bonus: <3s = +6');
    check(data.speedRoundBonus(3500) === 4, 'speed bonus: <4s = +4');
    check(data.speedRoundBonus(4500) === 2, 'speed bonus: <5s = +2');
    check(data.speedRoundBonus(6000) === 0, 'speed bonus: >5s = +0');

    // Avatars: 12 to pick from, all different, validation + random pick.
    check(data.AVATARS.length === 12, 'avatars: 12 to choose from');
    check(new Set(data.AVATARS.map((a) => a.emoji)).size === 12, 'avatars: all 12 emoji are different');
    check(data.isValidAvatar('🦁') === true, 'avatar valid: lion');
    check(data.isValidAvatar('🚀') === false, 'avatar invalid: rocket');
    check(data.isValidAvatar(data.randomAvatar()) === true, 'randomAvatar returns a valid avatar');

    // Mode validation.
    check(data.isValidMode(1, 'next') === true, 'mode valid: D1 next');
    check(data.isValidMode(2, 'join') === true, 'mode valid: D2 join');
    check(data.isValidMode(1, 'memory') === true, 'mode valid: D1 memory');
    check(data.isValidMode(2, 'memory') === false, 'mode invalid: D2 memory');
    check(data.isValidMode(3, 'find') === false, 'mode invalid: D3 find');
    check(data.isValidMode(1, 'bogus') === false, 'mode invalid: bogus mode');

    console.log('\n== HTTP checks ==');
    const info = await waitServerReady();
    check(info.joinUrl === 'http://' + info.lanIp + ':' + PORT + '/join', '/api/info returns join URL with LAN IP (' + info.joinUrl + ')');
    check(/^\d+\.\d+\.\d+\.\d+$/.test(info.lanIp) || info.lanIp === 'localhost', 'LAN IP detected: ' + info.lanIp);

    const host = await get('/');
    check(host.status === 200 && host.body.toString().includes('Quran Alphabet Game'), 'GET / host page returns 200');
    const join = await get('/join');
    check(join.status === 200 && join.body.toString().includes("What's your name"), 'GET /join player page returns 200');
    const gd = await get('/game-data.js');
    check(gd.status === 200 && gd.body.toString().includes('LETTERS'), 'GET /game-data.js returns 200');
    check(host.body.toString().includes('liveStatus') && host.body.toString().includes('winnerAvatar'), 'host page has live status panel + winner avatar');
    check(join.body.toString().includes('avatarGrid') && join.body.toString().includes('winnerAvatarPlayer'), 'join page has avatar picker + winner avatar');
    check(gd.body.toString().includes('AVATARS'), 'game-data.js includes AVATARS');
    const qr = await get('/qr.png');
    check(qr.status === 200 && qr.body.slice(0, 8).toString('hex') === '89504e470d0a1a0a', 'GET /qr.png returns a PNG');
    check(serverLog.includes('Quran Alphabet Game is running'), 'server prints startup banner');

    console.log('\n== Socket.IO game flow ==');
    const hostSocket = io(BASE);
    const playerA = io(BASE); // answers everything correctly, fast
    const playerB = io(BASE); // answers everything wrong
    await Promise.all([once(hostSocket, 'connect'), once(playerA, 'connect'), once(playerB, 'connect')]);
    check(true, 'host + 2 players connected');

    // Per-round collectors, reset before each round.
    let round = null;
    function armRound() {
      round = { questions: [], hostCorrect: [], reveals: [], gameOver: null, live: [] };
    }
    // Live status panel: the host gets one event per status change.
    hostSocket.on('live-status', (d) => { if (round) round.live.push(d); });
    // Player question handler: answer immediately (fast => max speed bonus).
    // Only player A records the question (both players receive it).
    function attachAnswerer(socket, answerCorrectly, record) {
      socket.on('question', (payload) => {
        check(!('correctIndex' in payload.question), 'players do NOT receive correctIndex');
        const ci = correctIndexFor(payload.question);
        if (record) round.questions.push({ prompt: payload.question.prompt, correctIndex: ci });
        const answer = answerCorrectly ? ci : (ci + 1) % payload.question.options.length;
        setTimeout(() => socket.emit('player:answer', { answerIndex: answer }), 50);
      });
    }
    attachAnswerer(playerA, true, true);
    attachAnswerer(playerB, false, false);
    hostSocket.on('host-question', (d) => round.hostCorrect.push(d.correctIndex));
    hostSocket.on('reveal', (d) => round.reveals.push(d));
    hostSocket.on('game-over', (d) => { round.gameOver = d; });

    let latestPlayers = [];
    hostSocket.on('players', (p) => { latestPlayers = p; });

    async function waitPlayers(n) {
      for (let i = 0; i < 100; i++) {
        if (latestPlayers.length === n) return latestPlayers;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error('players never reached ' + n + ' (last: ' + latestPlayers.length + ')');
    }

    async function playRound(difficulty, mode, numQuestions, label, expectedPerQuestion, bilalAvatar) {
      expectedPerQuestion = expectedPerQuestion || 15; // 10 + 5 speed bonus
      console.log('\n-- ' + label + ' --');
      armRound();
      latestPlayers = [];
      hostSocket.emit('host:create', { difficulty, mode, numQuestions });
      await once(hostSocket, 'game-created');
      // Aisha picks the lion; Bilal picks the panda — unless bilalAvatar
      // is null, in which case he picks nothing and must get a random one.
      const joinedAPromise = once(playerA, 'joined');
      const joinedBPromise = once(playerB, 'joined');
      playerA.emit('player:join', { name: 'Aisha', avatar: '🦁' });
      playerB.emit('player:join', bilalAvatar === null ? { name: 'Bilal' } : { name: 'Bilal', avatar: bilalAvatar || '🐼' });
      const [joinedA, joinedB] = await Promise.all([joinedAPromise, joinedBPromise]);
      check(joinedA.avatar === '🦁', 'join echo: Aisha keeps her lion avatar');
      if (bilalAvatar === null) {
        check(data.isValidAvatar(joinedB.avatar), 'join echo: Bilal with no pick gets a random valid avatar (' + joinedB.avatar + ')');
      } else {
        check(joinedB.avatar === (bilalAvatar || '🐼'), 'join echo: Bilal keeps his panda avatar');
      }
      await waitPlayers(2);
      check(latestPlayers.some((p) => p.name === 'Aisha' && p.avatar === '🦁'), 'players list carries Aisha’s avatar');
      check(latestPlayers.every((p) => data.isValidAvatar(p.avatar)), 'players list carries a valid avatar for everyone');
      const gameOverPromise = once(hostSocket, 'game-over');
      hostSocket.emit('host:start');
      const over = await Promise.race([
        gameOverPromise,
        new Promise((_, rej) => setTimeout(() => rej(new Error('round timed out')), 60000))
      ]);

      check(round.questions.length === numQuestions, numQuestions + ' questions asked');
      check(round.reveals.length === numQuestions, numQuestions + ' reveals shown');
      check(round.hostCorrect.length === numQuestions, 'host got correctIndex for every question');
      const hostMatches = round.hostCorrect.every((ci, i) => ci === round.questions[i].correctIndex);
      check(hostMatches, 'host correctIndex matches computed answers');
      const revealMatches = round.reveals.every((r, i) => r.correctIndex === round.questions[i].correctIndex);
      check(revealMatches, 'reveal correctIndex matches computed answers');
      const sorted = over.scores[0].score >= over.scores[1].score;
      check(sorted, 'scoreboard sorted, winner first');
      check(over.winner && over.winner.name === 'Aisha', 'winner is Aisha (all correct)');
      // Aisha: 10 + speed bonus per question (answered in ~50ms).
      const expectedA = numQuestions * expectedPerQuestion;
      check(over.scores[0].score === expectedA, 'Aisha scored ' + over.scores[0].score + ' (expected ' + expectedA + ' = ' + expectedPerQuestion + ' x ' + numQuestions + ')');
      check(over.scores[1].name === 'Bilal' && over.scores[1].score === 0, 'Bilal scored 0 (all wrong)');
      check(round.reveals.every((r) => r.scores.length === 2), 'every reveal carried the live scoreboard');
      // Live status panel: thinking at question start, answered once both
      // tapped, then ✅/❌ after the reveal. Winner carries the avatar.
      const sawThinking = round.live.some((d) => d.phase === 'question' && d.players.length === 2 && d.players.every((p) => p.status === 'thinking'));
      const sawAnswered = round.live.some((d) => d.phase === 'question' && d.players.length === 2 && d.players.every((p) => p.status === 'answered'));
      const sawReveal = round.live.some((d) => {
        if (d.phase !== 'reveal' || d.players.length !== 2) return false;
        const a = d.players.find((p) => p.name === 'Aisha');
        const b = d.players.find((p) => p.name === 'Bilal');
        return a && a.status === 'correct' && b && b.status === 'wrong';
      });
      check(sawThinking, 'live status: all thinking at question start');
      check(sawAnswered, 'live status: all answered');
      check(sawReveal, 'live status: ✅/❌ after reveal');
      check(over.winner.avatar === '🦁', 'winner payload carries the avatar');
      check(over.scores.every((s) => data.isValidAvatar(s.avatar)), 'final scores carry avatars');
    }

    await playRound(1, 'name', 10, 'Difficulty 1 — Name the letter, 10 questions');
    await playRound(1, 'find', 10, 'Difficulty 1 — Find the letter, 10 questions', 15, null);
    await playRound(1, 'next', 10, 'Difficulty 1 — What comes next, 10 questions');
    await playRound(1, 'odd', 10, 'Difficulty 1 — Odd one out, 10 questions');
    await playRound(1, 'speed', 10, 'Difficulty 1 — Speed round, 10 questions', 20);
    await playRound(2, 'name', 10, 'Difficulty 2 — Two letters joined, 10 questions');
    await playRound(2, 'join', 10, 'Difficulty 2 — Join them, 10 questions');
    await playRound(3, 'name', 10, 'Difficulty 3 — Three letters joined, 10 questions');

    // ---------- Memory Match flow ----------
    console.log('\n-- Memory Match, 2 players --');
    armRound();
    latestPlayers = [];
    const memBoards = {};
    const memEvents = { a: [], b: [] };
    let memGameOver = null;
    let memScoresSeen = [];
    playerA.on('memory:board', (d) => { memBoards.a = d.cards; });
    playerB.on('memory:board', (d) => { memBoards.b = d.cards; });
    playerA.on('memory:match', (d) => memEvents.a.push(['match', d]));
    playerA.on('memory:nomatch', (d) => memEvents.a.push(['nomatch', d]));
    playerB.on('memory:match', (d) => memEvents.b.push(['match', d]));
    playerB.on('memory:nomatch', (d) => memEvents.b.push(['nomatch', d]));
    hostSocket.on('memory:scores', (d) => { memScoresSeen.push(d.scores); });
    hostSocket.on('game-over', (d) => { memGameOver = d; });

    hostSocket.emit('host:create', { difficulty: 1, mode: 'memory', numQuestions: 10 });
    await once(hostSocket, 'game-created');
    playerA.emit('player:join', { name: 'Aisha', avatar: '🦁' });
    playerB.emit('player:join', { name: 'Bilal', avatar: '🐼' });
    await waitPlayers(2);
    check(latestPlayers.some((p) => p.name === 'Aisha' && p.avatar === '🦁'), 'memory: players list carries Aisha’s avatar');
    hostSocket.emit('host:start');
    // Wait for both boards to arrive.
    for (let i = 0; i < 100 && (!memBoards.a || !memBoards.b); i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    check(!!(memBoards.a && memBoards.b), 'both players received a memory board');
    for (const who of ['a', 'b']) {
      const board = memBoards[who];
      check(board.length === 16, 'player ' + who + ' board has 16 cards');
      check(new Set(board.map((c) => c.pairId)).size === 8, 'player ' + who + ' board has 8 pairs');
    }
    check(memBoards.a !== memBoards.b, 'the two boards are different deals');

    // Play a full game by flipping matching pairs. Aisha deliberately
    // flips one wrong pair first (so the nomatch path is exercised).
    async function playMemory(socket, board, events, wrongFirst) {
      const byPair = {};
      board.forEach((c, idx) => { (byPair[c.pairId] = byPair[c.pairId] || []).push(idx); });
      const pairIds = Object.keys(byPair);
      async function flip(idx) {
        socket.emit('memory:flip', { cardIndex: idx });
        await new Promise((r) => setTimeout(r, 30));
      }
      if (wrongFirst) {
        await flip(byPair[pairIds[0]][0]);
        await flip(byPair[pairIds[1]][0]); // different pair -> no match
        await new Promise((r) => setTimeout(r, 150));
      }
      for (const id of pairIds) {
        const [i1, i2] = byPair[id];
        await flip(i1);
        await flip(i2);
        await new Promise((r) => setTimeout(r, 60));
      }
    }
    await playMemory(playerA, memBoards.a, memEvents.a, true);
    await playMemory(playerB, memBoards.b, memEvents.b, false);

    // Wait for the game to end (all players finished).
    for (let i = 0; i < 100 && !memGameOver; i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    check(memEvents.a.filter((e) => e[0] === 'nomatch').length === 1, 'Aisha got exactly 1 nomatch (the deliberate wrong pair)');
    check(memEvents.a.filter((e) => e[0] === 'match').length === 8, 'Aisha matched all 8 pairs');
    check(memEvents.b.filter((e) => e[0] === 'match').length === 8, 'Bilal matched all 8 pairs');
    check(memEvents.b.filter((e) => e[0] === 'nomatch').length === 0, 'Bilal had no wrong flips');
    check(memScoresSeen.length > 0, 'host received live memory leaderboard updates');
    const lastScores = memScoresSeen[memScoresSeen.length - 1];
    check(lastScores.every((s) => s.pairs === 8), 'final leaderboard shows 8 pairs for both');
    check(lastScores.every((s) => data.isValidAvatar(s.avatar)), 'memory leaderboard carries avatars');
    // Live status panel during Memory Match: pairs/flips update live.
    const sawMemLive = round.live.some((d) => d.kind === 'memory' && d.players.length === 2 &&
      d.players.every((p) => typeof p.pairs === 'number' && typeof p.flips === 'number'));
    check(sawMemLive, 'live status: memory pairs/flips update live');
    check(memGameOver !== null, 'memory game ended once everyone finished');
    if (memGameOver) {
      // Bilal finished in fewer flips (8 vs Aisha's 9), so Bilal wins.
      check(memGameOver.winner && memGameOver.winner.name === 'Bilal', 'winner is Bilal (8 pairs, fewest flips)');
      check(memGameOver.winner.avatar === '🐼', 'memory winner payload carries the avatar');
      check(memGameOver.scores[0].pairs === 8 && memGameOver.scores[0].flips === 8, 'Bilal: 8 pairs in 8 flips');
      check(memGameOver.scores[1].pairs === 8 && memGameOver.scores[1].flips === 9, 'Aisha: 8 pairs in 9 flips');
      check(typeof memGameOver.winnerText === 'string' && memGameOver.winnerText.includes('Bilal'), 'game-over carries a winner message');
    }

    hostSocket.disconnect();
    playerA.disconnect();
    playerB.disconnect();
  } finally {
    server.kill();
  }

  console.log('\n' + (failures.length === 0
    ? 'ALL CHECKS PASSED ✅'
    : 'FAILURES (' + failures.length + '):\n - ' + failures.join('\n - ')));
  process.exit(failures.length === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('TEST CRASHED:', err);
  process.exit(1);
});
