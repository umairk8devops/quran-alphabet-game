// GameFx — shared juice for the Quran Alphabet Game.
// Sounds are made with the Web Audio API only (oscillators, no audio
// files), so the game still works fully offline. Confetti is plain DOM
// + CSS, so it stays light on iPads.
// Loaded by both the host page and the player page, before host.js/player.js.
(function () {
  'use strict';

  // ---------------- sounds ----------------
  var ctx = null;
  var muted = false;
  try { muted = window.sessionStorage.getItem('quran-game-muted') === '1'; } catch (e) { muted = false; }

  // Create/resume the audio context. Must be called from a user gesture
  // (tap/click/key) at least once — browsers block audio before that.
  function ac() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // One little tone. Volumes are kept low on purpose (kids + parents).
  function tone(freq, delay, dur, type, vol, slideTo) {
    if (muted) return;
    var audio = ac();
    if (!audio) return;
    delay = delay || 0;
    dur = dur || 0.15;
    var t0 = audio.currentTime + delay;
    var osc = audio.createOscillator();
    var gain = audio.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol || 0.1, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  var sounds = {
    unlock: function () { ac(); },
    isMuted: function () { return muted; },
    setMuted: function (m) {
      muted = !!m;
      try { window.sessionStorage.setItem('quran-game-muted', muted ? '1' : '0'); } catch (e) {}
    },
    // Short pop when tapping a button.
    click: function () { tone(650, 0, 0.07, 'triangle', 0.08, 900); },
    // Card flip swish.
    flip: function () { tone(420, 0, 0.09, 'sine', 0.09, 880); },
    // Happy two-note chime + sparkle for a correct answer.
    correct: function () {
      tone(659, 0, 0.16, 'sine', 0.11);
      tone(880, 0.09, 0.22, 'sine', 0.11);
      tone(1319, 0.18, 0.2, 'sine', 0.06);
    },
    // Soft low buzz for a wrong answer — gentle, not harsh.
    wrong: function () { tone(170, 0, 0.28, 'triangle', 0.07, 110); },
    // Short countdown tick (Speed Round).
    tick: function () { tone(1050, 0, 0.05, 'sine', 0.06); },
    // Little fanfare melody for the winner screen.
    fanfare: function () {
      tone(523, 0, 0.16, 'triangle', 0.1);
      tone(659, 0.13, 0.16, 'triangle', 0.1);
      tone(784, 0.26, 0.16, 'triangle', 0.1);
      tone(1047, 0.39, 0.35, 'triangle', 0.12);
      tone(784, 0.39, 0.35, 'sine', 0.06);
      tone(1319, 0.55, 0.45, 'sine', 0.08);
    }
  };

  // ---------------- confetti ----------------
  var CONFETTI_COLORS = ['#f44336', '#ff9800', '#ffeb3b', '#4caf50', '#2196f3', '#9c27b0', '#ff4081', '#00bcd4'];

  // Burst of falling confetti inside a .confetti-layer element.
  // Pieces clean themselves up after ~6s.
  function confetti(container, count) {
    if (!container || !container.appendChild) return;
    count = count || 90;
    for (var i = 0; i < count; i++) {
      var piece = document.createElement('div');
      piece.className = 'confetti-piece';
      var size = 7 + Math.random() * 8;
      piece.style.width = size + 'px';
      piece.style.height = (size * (0.6 + Math.random() * 0.8)) + 'px';
      piece.style.left = (Math.random() * 100) + 'vw';
      piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      piece.style.animationDuration = (2.4 + Math.random() * 2) + 's';
      piece.style.animationDelay = (Math.random() * 0.7) + 's';
      if (Math.random() > 0.5) piece.style.borderRadius = '50%';
      container.appendChild(piece);
      (function (p) {
        setTimeout(function () { if (p.parentNode) p.parentNode.removeChild(p); }, 6000);
      })(piece);
    }
  }

  // ---------------- score count-up ----------------
  // Animate a number from `from` to `to`, then give it a little pop.
  function countUp(el, from, to, durMs) {
    if (!el) return;
    el.textContent = String(to);
    if (from === to) { retrigger(el, 'score-pop'); return; }
    var dur = durMs || 450;
    var start = null;
    function step(ts) {
      if (!start) start = ts;
      var p = Math.min(1, (ts - start) / dur);
      var val = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 2)));
      el.textContent = String(val);
      if (p < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = String(to);
        retrigger(el, 'score-pop');
      }
    }
    requestAnimationFrame(step);
  }

  // Re-run a one-shot CSS animation on an element.
  function retrigger(el, cls) {
    if (!el || !el.classList) return;
    el.classList.remove(cls);
    void el.offsetWidth; // force reflow so the animation restarts
    el.classList.add(cls);
  }

  window.GameFx = {
    sounds: sounds,
    confetti: confetti,
    countUp: countUp,
    retrigger: retrigger
  };
})();
