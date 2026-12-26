# Impostor Who? – The Ultimate Party Game

A pass-the-phone party game for 3–20 players. Everyone gets the same secret word, except the impostor. Players take turns giving clues, argue about who seems suspicious, then vote. If the impostor gets caught, they get one chance to guess the word and steal the win.

It's built with plain HTML, CSS and JavaScript. There's no framework, no build step, no backend, no login and no external services. Once the page has loaded, the game works fully offline.

---

## Features

- **Setup**: add or remove players (duplicate names are blocked), choose how many impostors (always fewer than the crew), pick one of 10 categories and a difficulty (Easy, Medium or Hard), set 1–10 rounds, and optionally give the impostor a hint.
- **Secret reveal**: players see their role one at a time on a flip card, using either *tap to flip* or *hold to peek*. A secret is only added to the page while its owner holds the card open, and it's removed when the card closes. The card also closes on its own if the app goes to the background.
- **Clue round**: the turn order is enforced, the starting player rotates each round, and a short lock stops a double tap from skipping someone.
- **Discussion**: an optional 1, 2 or 3 minute timer, then a 3-2-1 countdown into voting.
- **Secret voting**: players vote one at a time by passing the phone. Nobody can vote for themselves, and votes stay private until the results are shown as animated bars.
- **Ties**: a tie leads to one revote between the tied players. If that ties too, nobody is eliminated that round.
- **Impostor's last chance**: a caught impostor gets one guess. Guesses are checked leniently, ignoring capital letters, spaces, punctuation, accents and a leading "the".
- **Multiple impostors**: the game continues until every impostor is caught, the impostors equal or outnumber the crew, or the rounds run out.
- **Results**: shows the winning team, the secret word, every impostor and what happened to them, the final vote, rounds played and a timeline. *Play Again* starts a new round with the same players.
- **Refresh-safe**: the game is saved in `sessionStorage`. After a refresh it comes back on a face-down or "pass the phone" screen, so no role is ever shown.
- **Players leaving**: from the in-game menu (☰), choose "A player left". Their turns are skipped, any vote in progress restarts, and the win conditions are checked again. The game warns you first if the departure would end it.
- **Polish**: card-flip and screen transitions, a countdown, a suspense reveal, confetti and synthesized sound effects you can turn off. It also respects the reduced-motion setting.

## How to play

1. Add everyone's name, pick a category and press **Start Game**.
2. Pass the phone around. Each player taps to see their secret word. The impostor sees **YOU ARE THE IMPOSTOR!** instead.
3. In turn, each player says one word or a short clue about the secret word.
4. Discuss, then pass the phone around again to vote in secret.
5. The player with the most votes is out. If they were the impostor, they get one guess at the word.

**The crew wins** by catching every impostor.
**The impostors win** if a caught impostor guesses the word, if the impostors equal or outnumber the crew, or if they survive every round.

## Project structure

```
/
├── index.html            App shell (screens are rendered by js/app.js)
├── css/
│   ├── style.css         Layout, components, theme
│   └── animations.css    Keyframes, transitions, reduced-motion rules
├── js/
│   ├── words.js          Word bank: categories, difficulties, impostor hints
│   ├── storage.js        localStorage / sessionStorage wrapper (GameStorage)
│   ├── game.js           Game rules and state machine (no DOM)
│   ├── voting.js         Secret ballot, tally, tie / revote logic (no DOM)
│   └── app.js            UI rendering, input, sound, confetti, overlays
├── assets/
│   ├── icons/            logo.svg, favicon.svg
│   └── sounds/           (empty: sounds are synthesized, see its README)
├── sw.js                 Service worker: offline cache for the app shell
├── manifest.webmanifest  Installable web-app metadata
├── vercel.json           Static hosting config: routing and headers
└── README.md
```

`game.js` and `voting.js` don't touch the page at all. The game state is a plain JSON object, which is why it can be saved and restored after a refresh.

## Adding words or categories

Open [js/words.js](js/words.js). Each entry is written as `"Secret Word|Impostor hint"`:

```js
mythology: {
  name: 'Mythology',
  icon: '⚡',
  easy:   ['Zeus|Thunder', 'Mermaid|Sea', /* … */],
  medium: ['Medusa|Stone', /* … */],
  hard:   ['Valhalla|Hall', /* … */]
}
```

Add a block like this inside `CATEGORIES` and it shows up on the setup screen automatically. Random Mix includes it too. No other file needs to change. Keep hints vague: they should point in the right direction without giving the word away.

The game remembers the last 150 words it used (in `localStorage`) and avoids repeating them until a category runs out.

## Running locally

There's no build step. Either:

- open `index.html` directly in a browser, or
- serve the folder (recommended, because it matches production):

```bash
npx serve .
# or
python -m http.server 8080
```

Then open the URL it prints. The service worker only registers on real deployments, not on `localhost`, so it won't cache files while you're developing.

## Deploying to Vercel

This is a static site. There are no server functions, API routes or database.

**Option A: Vercel dashboard**
1. Push this folder to a GitHub, GitLab or Bitbucket repository.
2. In Vercel, go to **Add New… → Project** and import the repository.
3. Set **Framework Preset** to **Other**. Leave the **Build Command** empty and set the **Output Directory** to `.` (the project root).
4. Click **Deploy**.

**Option B: Vercel CLI**
```bash
npm i -g vercel
vercel          # first deploy (preview)
vercel --prod   # production
```

`vercel.json` already sets up:
- **Routing**: any unknown path goes to `index.html`, while `css/`, `js/`, `assets/`, `sw.js` and the manifest are served as they are. A missing asset gives a real 404 instead of the HTML page.
- **Headers**: `sw.js` is never cached, so updates roll out right away. The manifest gets the correct content type, and basic security headers are added.

**When you ship changes**, bump `CACHE` in [sw.js](sw.js) (for example `impostor-who-v2`) so that returning players get the new files.

## Browser support

The game works in current versions of Chrome, Safari (iOS and macOS), Firefox, Edge and Samsung Internet, on both phones and desktops. On wide screens it appears in a centered, phone-sized frame. Sound uses the Web Audio API and vibration uses the Vibration API. If either one isn't available, the game quietly works without it.

## Privacy

Nothing leaves the device. There's no analytics, no tracking and no network requests after the page loads. Player names and settings stay in your browser's `localStorage`. The game in progress lives only in `sessionStorage` and is cleared when you quit.
