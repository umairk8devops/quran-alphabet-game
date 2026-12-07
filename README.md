# 🌙 Quran Alphabet Game

A fun multiplayer quiz game to help kids learn the Arabic letters of the Quran —
recognising them, naming them, and reading them joined together.

- **Host on the PC** — big screen shows the question, the live scoreboard, and the winner.
- **Kids join from iPads** — they scan a QR code on the host screen, type their name, and tap answers.
- **Or play alone** — one child can play directly on the PC, no iPad needed.
- No accounts, no database, no internet needed (except the optional Amiri webfont — the game falls back to built-in Arabic fonts offline).

## How to run it

```bash
cd quran-alphabet-game
npm install
npm start
```

Then open the host page on the PC:

- **Host:** http://localhost:3000

The server prints the join address too, e.g. `http://192.168.1.5:3000/join`.

## How the kids join (QR code / same Wi-Fi)

1. On the host page, click **Create Game** (pick difficulty, mode, and 10 or 20 questions).
2. A **QR code** appears on the host screen. It encodes the join URL using this PC's
   local network (LAN) address, detected automatically at startup (e.g. `http://192.168.1.5:3000/join`).
   The address is also printed under the QR code.
3. On each iPad, open the Camera app and point it at the QR code (or type the address
   in Safari). The iPad must be on the **same Wi-Fi network** as the PC.
4. Each child types their name, picks an animal avatar 🦁, and taps **Join Game**.
5. On the PC, press **Start Game** when everyone is in.

## Avatars

When kids join, they pick an avatar from 12 animals (lion, tiger, panda, fox, frog,
monkey, rabbit, unicorn, whale, dinosaur, cat, dog). If a child doesn't pick one,
they get a random avatar. The avatar shows next to their name everywhere — the
scoreboards, the live status panel, and big next to the trophy on the winner screen.

## Live status (host screen)

While the kids answer on their iPads, the host screen shows a **Live status** panel
next to the scoreboard — no refresh needed. Each row shows the child's avatar, name,
and what they're doing right now: `thinking…` (with a pulsing dot) or `answered ✓`
once they've tapped an answer, then `✅ correct` or `❌ wrong` after the reveal.
In Memory Match it shows pairs found and flips, live.

## Animations & sounds

- Correct answers bounce and burst confetti; wrong answers shake gently.
- Sounds are made with the Web Audio API (no audio files, works offline):
  a chime for correct, a soft buzz for wrong, a pop on taps, a flip swish
  on memory cards, a tick in the Speed Round, and a fanfare on the winner
  screen. Use the 🔊 button (top-right, on the host and player pages) to
  mute — the choice is remembered for the session. Sounds start after the
  first tap (browser rule).
- The winner screen is a celebration: confetti, a bouncing trophy, the
  winner's avatar big next to it, and the top 3 on the scoreboard
  highlighted in gold, silver, and bronze.

> **Tip:** if the QR code doesn't work, check that the iPad is on the same Wi-Fi as the
> PC, and that Windows/macOS firewall allows Node.js through (the game listens on port 3000).

## Game modes

### Difficulty 1 — Separate letters
- **Name the letter:** a big Arabic letter is shown (e.g. ا), pick its English name from 4 choices ("Alif").
- **Find the letter:** an English name is shown (e.g. "Alif"), pick the Arabic letter from 4 choices.
- **What comes next?** a short run of the alphabet is shown in order (e.g. ا ب ت …), pick the next letter from 4 choices.
- **Odd one out:** four letters are shown — three share something (no dots, dots on top, or the same base shape) and one does not. Spot the odd one! The reveal explains why ("The other three have no dots!").
- **⚡ Speed round:** letters flash one at a time and you tap the matching name as fast as you can — 5 seconds per question, and the faster you tap, the more points you earn (up to +10 bonus for under 1 second).
- **🧠 Memory match:** 16 face-down cards — 8 pairs, each pair is an Arabic letter and its English name. Flip two cards at a time and find all 8 pairs. Each child gets their own board on their iPad, and the host screen shows a live leaderboard (most pairs wins, fewest flips breaks a tie). The host can end the game early with the "End Game" button.

### Difficulty 2 — Two letters joined
- **Joined pairs:** a joined two-letter form is shown (e.g. با, من, لم). Pick the correct pair of letter names from 4 choices (e.g. "Ba + Alif").
- **Join them:** the reverse — two separate letters are shown (e.g. ب + ا). Pick the correct joined form from 4 choices (e.g. با).

### Difficulty 3 — Three letters joined
- **Three-letter words:** a simple three-letter word is shown (e.g. كتب, بيت, نور, شمس). Pick the correct three letter names from 4 choices (e.g. "Kaaf + Ta + Ba"). The reveal screen also shows the word's name (e.g. "Kataba").

## Scoring

- **10 points** for a correct answer.
- **Speed bonus:** +5 if answered within 3 seconds, +3 within 6 seconds, +1 within 10 seconds.
- **Speed round bonus (steeper):** +10 within 1 second, +8 within 2 seconds, +6 within 3 seconds, +4 within 4 seconds, +2 within 5 seconds.
- **Memory match:** no points — most pairs wins, fewest flips breaks a tie.
- Each question lasts 20 seconds (5 seconds in the Speed round, or ends early when everyone has answered). The host shows the correct answer and the updated scoreboard after every question.
- After the last question, the winner screen shows the final ranking. 🏆

## Single-player mode

On the host page, click **▶ Play Alone** — the same difficulty, mode, and question count are used, and the child taps answers right on the PC screen. No iPad needed. Memory Match and the Speed round also work alone on the PC (Speed round keeps its 5-second countdown).

## Files

```
quran-alphabet-game/
├── server.js          # Express + Socket.IO server, game flow, QR code
├── game-data.js       # The 28 letters, joined pairs/words, question builder (shared by server + browser)
├── package.json
├── README.md
├── test/
│   └── test-flow.js   # Automated test: unit checks + host + 2 players through every mode
└── public/
    ├── index.html     # Host page (setup, QR, live game, winner screen)
    ├── host.js        # Host logic + single-player mode
    ├── join.html      # Player page (iPad)
    ├── player.js      # Player logic
    ├── fx.js          # Sounds (Web Audio), confetti, score count-up
    └── style.css      # Kid-friendly styling (Amiri font for Arabic)
```

## Notes for parents

- The two "Haa" letters are written differently in the game so kids can tell them apart:
  ح is **Haa** and ه is **Ha**.
- Letters that don't join to the following letter (ا د ذ ر ز و) still appear in joined words exactly as they do in the Quran — that's part of the learning!
- Everything runs on your own PC and Wi-Fi. Nothing is uploaded anywhere.
