// Shared game data + question generator.
// UMD-style: works in Node (server, tests) and in the browser (single-player mode).
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.QuranGameData = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The 28 Arabic letters with kid-friendly English names.
  // Note: ح and ه are both often called "Haa" — here ح is "Haa" and ه is "Ha"
  // so the two letters are always distinguishable in multiple-choice options.
  var LETTERS = [
    { ar: 'ا', en: 'Alif' },
    { ar: 'ب', en: 'Ba' },
    { ar: 'ت', en: 'Ta' },
    { ar: 'ث', en: 'Tha' },
    { ar: 'ج', en: 'Jeem' },
    { ar: 'ح', en: 'Haa' },
    { ar: 'خ', en: 'Khaa' },
    { ar: 'د', en: 'Daal' },
    { ar: 'ذ', en: 'Dhaal' },
    { ar: 'ر', en: 'Ra' },
    { ar: 'ز', en: 'Za' },
    { ar: 'س', en: 'Seen' },
    { ar: 'ش', en: 'Sheen' },
    { ar: 'ص', en: 'Saad' },
    { ar: 'ض', en: 'Daad' },
    { ar: 'ط', en: 'Taa' },
    { ar: 'ظ', en: 'Dhaa' },
    { ar: 'ع', en: 'Ayn' },
    { ar: 'غ', en: 'Ghayn' },
    { ar: 'ف', en: 'Fa' },
    { ar: 'ق', en: 'Qaaf' },
    { ar: 'ك', en: 'Kaaf' },
    { ar: 'ل', en: 'Laam' },
    { ar: 'م', en: 'Meem' },
    { ar: 'ن', en: 'Noon' },
    { ar: 'ه', en: 'Ha' },
    { ar: 'و', en: 'Waw' },
    { ar: 'ي', en: 'Ya' }
  ];

  // ---- Avatars: 12 kid-friendly emoji kids pick when they join ----
  var AVATARS = [
    { emoji: '🦁', name: 'Lion' },
    { emoji: '🐯', name: 'Tiger' },
    { emoji: '🐼', name: 'Panda' },
    { emoji: '🦊', name: 'Fox' },
    { emoji: '🐸', name: 'Frog' },
    { emoji: '🐵', name: 'Monkey' },
    { emoji: '🐰', name: 'Rabbit' },
    { emoji: '🦄', name: 'Unicorn' },
    { emoji: '🐳', name: 'Whale' },
    { emoji: '🦕', name: 'Dino' },
    { emoji: '🐱', name: 'Cat' },
    { emoji: '🐶', name: 'Dog' }
  ];

  function randomAvatar() {
    return AVATARS[Math.floor(Math.random() * AVATARS.length)].emoji;
  }

  function isValidAvatar(a) {
    return AVATARS.some(function (v) { return v.emoji === a; });
  }

  // Difficulty 2 — two letters joined. "form" is the real joined rendering.
  var PAIRS = [
    { form: 'با', letters: ['Ba', 'Alif'] },
    { form: 'تب', letters: ['Ta', 'Ba'] },
    { form: 'سا', letters: ['Seen', 'Alif'] },
    { form: 'من', letters: ['Meem', 'Noon'] },
    { form: 'لم', letters: ['Laam', 'Meem'] },
    { form: 'كت', letters: ['Kaaf', 'Ta'] },
    { form: 'نب', letters: ['Noon', 'Ba'] },
    { form: 'حم', letters: ['Haa', 'Meem'] },
    { form: 'صب', letters: ['Saad', 'Ba'] },
    { form: 'لب', letters: ['Laam', 'Ba'] },
    { form: 'ما', letters: ['Meem', 'Alif'] },
    { form: 'في', letters: ['Fa', 'Ya'] },
    { form: 'بل', letters: ['Ba', 'Laam'] },
    { form: 'سم', letters: ['Seen', 'Meem'] },
    { form: 'رب', letters: ['Ra', 'Ba'] },
    { form: 'يد', letters: ['Ya', 'Daal'] }
  ];

  // Difficulty 3 — simple three-letter words.
  // "word" is the transliteration, shown on the reveal screen.
  var WORDS = [
    { form: 'كتب', letters: ['Kaaf', 'Ta', 'Ba'], word: 'Kataba' },
    { form: 'بيت', letters: ['Ba', 'Ya', 'Ta'], word: 'Bayt' },
    { form: 'سمع', letters: ['Seen', 'Meem', 'Ayn'], word: "Sami'a" },
    { form: 'علم', letters: ['Ayn', 'Laam', 'Meem'], word: "'Ilm" },
    { form: 'نور', letters: ['Noon', 'Waw', 'Ra'], word: 'Noor' },
    { form: 'شمس', letters: ['Sheen', 'Meem', 'Seen'], word: 'Shams' },
    { form: 'قلب', letters: ['Qaaf', 'Laam', 'Ba'], word: 'Qalb' },
    { form: 'باب', letters: ['Ba', 'Alif', 'Ba'], word: 'Baab' },
    { form: 'نار', letters: ['Noon', 'Alif', 'Ra'], word: 'Naar' },
    { form: 'ملك', letters: ['Meem', 'Laam', 'Kaaf'], word: 'Malik' },
    { form: 'حسن', letters: ['Haa', 'Seen', 'Noon'], word: 'Hasan' },
    { form: 'قمر', letters: ['Qaaf', 'Meem', 'Ra'], word: 'Qamar' }
  ];

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // ---- Odd One Out: dot / shape groups ----
  // DOT_ABOVE: letters with dot(s) above. DOTTED: any dotted letter.
  // NO_DOTS: letters with no dots at all (ك is left out on purpose — in
  // many fonts it carries a small mark that looks like a dot to kids).
  var DOT_ABOVE = ['ت', 'ث', 'خ', 'ذ', 'ز', 'ش', 'ض', 'ظ', 'غ', 'ف', 'ق', 'ن'];
  var DOTTED = DOT_ABOVE.concat(['ب', 'ي']);
  var NO_DOTS = ['ا', 'ح', 'د', 'ر', 'س', 'ص', 'ط', 'ع', 'ل', 'م', 'ه', 'و'];
  // Families that share the same base shape (only the dots differ).
  var SHAPE_FAMILIES = [['ب', 'ت', 'ث'], ['ج', 'ح', 'خ']];

  function letterByAr(ar) {
    return LETTERS.filter(function (l) { return l.ar === ar; })[0];
  }
  function letterByEn(en) {
    return LETTERS.filter(function (l) { return l.en === en; })[0];
  }

  // ---- Game mode catalog: (difficulty, id) is the key ----
  // 'name' exists for all three difficulties with a different meaning each time.
  var MODES = [
    { id: 'name', difficulty: 1, label: 'Name the letter (see ا, pick "Alif")' },
    { id: 'find', difficulty: 1, label: 'Find the letter (see "Alif", pick ا)' },
    { id: 'next', difficulty: 1, label: 'What comes next? (ا ب ت …, pick the next letter)' },
    { id: 'odd', difficulty: 1, label: 'Odd one out (spot the letter that does not belong)' },
    { id: 'speed', difficulty: 1, label: '⚡ Speed round (letters flash — tap the name fast!)' },
    { id: 'memory', difficulty: 1, label: '🧠 Memory match (flip cards, match letter + name)' },
    { id: 'name', difficulty: 2, label: 'Joined pairs (see با, pick "Ba + Alif")' },
    { id: 'join', difficulty: 2, label: 'Join them (see ب + ا, pick the joined form با)' },
    { id: 'name', difficulty: 3, label: 'Three-letter words (see كتب, pick the letters)' }
  ];

  function isValidMode(difficulty, mode) {
    return MODES.some(function (m) { return m.difficulty === difficulty && m.id === mode; });
  }

  function pickN(arr, n, exclude) {
    var pool = arr.filter(function (x) { return x !== exclude; });
    return shuffle(pool).slice(0, n);
  }

  function joinNames(names) {
    return names.join(' + ');
  }

  // ---- New modes: question generators ----

  // What Comes Next — show 3 letters in order, pick the next one.
  function makeNextQuestion() {
    var i = Math.floor(Math.random() * (LETTERS.length - 3)); // 0..24
    var shown = [LETTERS[i], LETTERS[i + 1], LETTERS[i + 2]];
    var correct = LETTERS[i + 3];
    var others = pickN(LETTERS.map(function (l) { return l.ar; }), 3, correct.ar);
    var options = shuffle([correct.ar].concat(others));
    return {
      prompt: shown.map(function (l) { return l.ar; }).join('  '),
      promptType: 'arabic',
      options: options,
      correctIndex: options.indexOf(correct.ar),
      correctLabel: correct.ar + '  (' + correct.en + ')',
      extra: ''
    };
  }

  // Odd One Out — 4 letters, three share something, one does not.
  // Variants: (a) 3 with no dots + 1 dotted; (b) 3 with dots on top + 1
  // with no dots; (c) 3 from one shape family + 1 outsider.
  // The outsider is picked so the question has exactly ONE right answer:
  // for the ب ت ث family the outsider must not have a dot on top, or
  // {ت, ث, outsider} would also share "dots on top".
  function makeOddQuestion() {
    var variant = Math.floor(Math.random() * 3);
    var options, odd, reason;
    if (variant === 0) {
      var plain = shuffle(NO_DOTS).slice(0, 3);
      var dotted = DOTTED[Math.floor(Math.random() * DOTTED.length)];
      options = plain.concat([dotted]);
      odd = dotted;
      reason = 'The other three have no dots!';
    } else if (variant === 1) {
      var dotted3 = shuffle(DOT_ABOVE).slice(0, 3);
      var plain1 = NO_DOTS[Math.floor(Math.random() * NO_DOTS.length)];
      options = dotted3.concat([plain1]);
      odd = plain1;
      reason = 'The other three have dots on top!';
    } else {
      var fam = SHAPE_FAMILIES[Math.floor(Math.random() * SHAPE_FAMILIES.length)];
      var outsiderPool = (fam[0] === 'ب') ? NO_DOTS.concat(['ي']) : LETTERS.map(function (l) { return l.ar; });
      var outsider;
      do {
        outsider = outsiderPool[Math.floor(Math.random() * outsiderPool.length)];
      } while (fam.indexOf(outsider) !== -1);
      options = fam.slice().concat([outsider]);
      odd = outsider;
      reason = 'The other three are the same shape — only the dots are different!';
    }
    options = shuffle(options);
    var oddLetter = letterByAr(odd);
    return {
      prompt: '🔍',
      promptType: 'odd',
      options: options,
      correctIndex: options.indexOf(odd),
      correctLabel: odd + '  (' + oddLetter.en + ')',
      extra: reason
    };
  }

  // Join Them — the reverse of D2: show two separate letters, pick the
  // correct joined form from 4 options.
  function makeJoinQuestion() {
    var pair = PAIRS[Math.floor(Math.random() * PAIRS.length)];
    var prompt = letterByEn(pair.letters[0]).ar + ' + ' + letterByEn(pair.letters[1]).ar;
    var correct = pair.form;
    var decoys = [];
    var seen = {};
    seen[correct] = true;
    while (decoys.length < 3) {
      var p = PAIRS[Math.floor(Math.random() * PAIRS.length)];
      if (!seen[p.form]) { seen[p.form] = true; decoys.push(p.form); }
    }
    var options = shuffle([correct].concat(decoys));
    return {
      prompt: prompt,
      promptType: 'arabic',
      options: options,
      correctIndex: options.indexOf(correct),
      correctLabel: correct + '  (' + pair.letters.join(' + ') + ')',
      extra: ''
    };
  }

  // Memory Match — a board of 16 cards: 8 pairs, each pair is one Arabic
  // letter card + its English name card. Cards are shuffled.
  function makeMemoryBoard() {
    var letters = shuffle(LETTERS).slice(0, 8);
    var cards = [];
    letters.forEach(function (l, i) {
      cards.push({ pairId: i, kind: 'ar', label: l.ar });
      cards.push({ pairId: i, kind: 'en', label: l.en });
    });
    return shuffle(cards);
  }

  // Build one question.
  // difficulty: 1 | 2 | 3
  // mode (difficulty 1 only): 'name' = show Arabic, pick English name;
  //                           'find' = show English name, pick Arabic letter.
  // Returns { prompt, promptType: 'arabic'|'english', options, correctIndex,
  //           correctLabel, extra } — correctLabel is the human-readable answer.
  function makeQuestion(difficulty, mode) {
    var q;
    if (difficulty === 1 && mode === 'next') return makeNextQuestion();
    if (difficulty === 1 && mode === 'odd') return makeOddQuestion();
    if (difficulty === 2 && mode === 'join') return makeJoinQuestion();
    if (difficulty === 1 && mode === 'find') {
      var letter = LETTERS[Math.floor(Math.random() * LETTERS.length)];
      var others = pickN(LETTERS.map(function (l) { return l.ar; }), 3, letter.ar);
      var options = shuffle([letter.ar].concat(others));
      q = {
        prompt: letter.en,
        promptType: 'english',
        options: options,
        correctIndex: options.indexOf(letter.ar),
        correctLabel: letter.ar + '  (' + letter.en + ')',
        extra: ''
      };
    } else if (difficulty === 1) {
      var letter2 = LETTERS[Math.floor(Math.random() * LETTERS.length)];
      var others2 = pickN(LETTERS.map(function (l) { return l.en; }), 3, letter2.en);
      var options2 = shuffle([letter2.en].concat(others2));
      q = {
        prompt: letter2.ar,
        promptType: 'arabic',
        options: options2,
        correctIndex: options2.indexOf(letter2.en),
        correctLabel: letter2.en,
        extra: ''
      };
    } else if (difficulty === 2) {
      var pair = PAIRS[Math.floor(Math.random() * PAIRS.length)];
      var correct = joinNames(pair.letters);
      var decoys = [];
      var seen = {};
      seen[correct] = true;
      while (decoys.length < 3) {
        var p = PAIRS[Math.floor(Math.random() * PAIRS.length)];
        var label = joinNames(p.letters);
        if (!seen[label]) { seen[label] = true; decoys.push(label); }
      }
      var options3 = shuffle([correct].concat(decoys));
      q = {
        prompt: pair.form,
        promptType: 'arabic',
        options: options3,
        correctIndex: options3.indexOf(correct),
        correctLabel: correct,
        extra: ''
      };
    } else {
      var word = WORDS[Math.floor(Math.random() * WORDS.length)];
      var correct3 = joinNames(word.letters);
      var decoys3 = [];
      var seen3 = {};
      seen3[correct3] = true;
      while (decoys3.length < 3) {
        var w = WORDS[Math.floor(Math.random() * WORDS.length)];
        var label3 = joinNames(w.letters);
        if (!seen3[label3]) { seen3[label3] = true; decoys3.push(label3); }
      }
      var options4 = shuffle([correct3].concat(decoys3));
      q = {
        prompt: word.form,
        promptType: 'arabic',
        options: options4,
        correctIndex: options4.indexOf(correct3),
        correctLabel: correct3,
        extra: word.word
      };
    }
    return q;
  }

  // Build a full round of questions with no immediate repeats.
  // (Dedup key is prompt + options: the Odd One Out prompt is always 🔍,
  // so the prompt alone would wrongly block every question after the first.)
  function makeRound(difficulty, mode, count) {
    var questions = [];
    var lastKey = null;
    var guard = 0;
    while (questions.length < count && guard < count * 50) {
      guard++;
      var q = makeQuestion(difficulty, mode);
      var key = q.prompt + '|' + q.options.slice().sort().join(',');
      if (key === lastKey) continue;
      lastKey = key;
      questions.push(q);
    }
    return questions;
  }

  // Speed bonus: +5 within 3s, +3 within 6s, +1 within 10s, else 0.
  function speedBonus(elapsedMs) {
    if (elapsedMs <= 3000) return 5;
    if (elapsedMs <= 6000) return 3;
    if (elapsedMs <= 10000) return 1;
    return 0;
  }

  // Speed Round bonus — steeper than the normal one, so fast taps pay off:
  // +10 within 1s, +8 within 2s, +6 within 3s, +4 within 4s, +2 within 5s.
  function speedRoundBonus(elapsedMs) {
    if (elapsedMs <= 1000) return 10;
    if (elapsedMs <= 2000) return 8;
    if (elapsedMs <= 3000) return 6;
    if (elapsedMs <= 4000) return 4;
    if (elapsedMs <= 5000) return 2;
    return 0;
  }

  return {
    LETTERS: LETTERS,
    PAIRS: PAIRS,
    WORDS: WORDS,
    MODES: MODES,
    AVATARS: AVATARS,
    randomAvatar: randomAvatar,
    isValidAvatar: isValidAvatar,
    DOT_ABOVE: DOT_ABOVE,
    NO_DOTS: NO_DOTS,
    SHAPE_FAMILIES: SHAPE_FAMILIES,
    isValidMode: isValidMode,
    makeQuestion: makeQuestion,
    makeRound: makeRound,
    makeMemoryBoard: makeMemoryBoard,
    speedBonus: speedBonus,
    speedRoundBonus: speedRoundBonus
  };
});
