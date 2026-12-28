# Party Games

One static site, one codebase, four pass-the-phone party games for friends. `index.html` is a small hub that links to
`impostor.html` (**Impostor Who?**, 3–20 players), `pictionary.html` (**Pictionary**, 2–12 players), `headsup.html`
(**Heads-Up Guess**, 2+ players) and `drawpass.html` (**Draw & Pass**, 3–12 players). All are plain HTML, CSS and
JavaScript with no build step, backend or network requests, and all share the word bank in `js/words.js`.
The other games have their own sections at the end. Everything before that describes Impostor Who?.

---

# Impostor Who?

A pass-the-phone party game for 3–20 players. Everyone gets the same secret word, except the impostor. Players take turns giving clues, argue about who seems suspicious, then vote. If the impostor gets caught, they get one chance to guess the word and steal the win.

It's built with plain HTML, CSS and JavaScript. There's no framework, no build step, no backend, no login and no external services. Once the page has loaded, the game works fully offline.

---

## Features

- **Setup**: add or remove players (duplicate names are blocked), choose how many impostors (always fewer than the crew), pick one of 10 categories and a difficulty (Easy, Medium or Hard), set 1–10 rounds, choose the clue and guess times (15–60 seconds), and optionally give the impostor a hint.
- **Secret reveal**: a "Pass the phone to …" page comes before each card. Players see their role one at a time on a flip card, using either *tap to flip* or *hold to peek*. A secret is only added to the page while its owner holds the card open, and it's removed when the card closes. The card also closes on its own if the app goes to the background.
- **Fair timers**: the clue, vote and guess countdowns stand still while a menu is open or the app is in the background.
- **Clue round**: each player has the clue time set in Game settings, then the turn passes on. The turn order is enforced, the starting player rotates each round, and a short lock stops a double tap from skipping someone.
- **Discussion**: an optional 1, 2 or 3 minute timer, then a 3-2-1 countdown into voting.
- **Secret voting**: players vote one at a time by passing the phone. Each voter has 10 seconds: a highlighted choice counts when time runs out, otherwise no vote is cast. Nobody can vote for themselves, and votes stay private until the results are shown as animated bars.
- **Ties**: a tie leads to one revote between the tied players. If that ties too, nobody is eliminated that round.
- **Impostor's last chance**: a caught impostor gets one guess, within the time set in Game settings. When time runs out, whatever is typed is submitted. Guesses are checked leniently, ignoring capital letters, spaces, punctuation, accents and a leading "the".
- **Multiple impostors**: the game continues until every impostor is caught, the impostors equal or outnumber the crew, or the rounds run out.
- **Results**: shows the winning team, the secret word, every impostor and what happened to them, the final vote, rounds played and a timeline. *Play Again* starts a new round with the same players.
- **Refresh-safe**: the game is saved in `sessionStorage`. After a refresh it comes back on a face-down or "pass the phone" screen, so no role is ever shown.
- **Players leaving**: from the in-game menu (☰), choose "A player left". Their turns are skipped, any vote in progress restarts, and the win conditions are checked again. The confirmation reads the same for everyone, so it never hints at a role.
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
├── index.html            Hub: pick a game
├── impostor.html         Impostor Who? shell (screens rendered by js/impostor/app.js)
├── pictionary.html       Pictionary shell (screens rendered by js/pictionary/app.js)
├── headsup.html          Heads-Up Guess shell (screens rendered by js/headsup/app.js)
├── drawpass.html         Draw & Pass shell (screens rendered by js/drawpass/app.js)
├── css/
│   ├── fonts.css         The two brand fonts, loaded by every page
│   ├── hub.css           Hub styles
│   ├── impostor/         style.css, animations.css, hub-link.css
│   ├── pictionary/       themes.css, style.css, responsive.css, hub-link.css (also used by the two below)
│   ├── headsup/          style.css
│   └── drawpass/         style.css
├── js/
│   ├── words.js          SHARED word bank: categories, difficulties, impostor hints
│   ├── hub.js            Hub: player-count filter, "Surprise me", saved-data panel
│   ├── icons.js          Line icons for controls (not used by Impostor Who?, which has its own)
│   ├── party-kit.js      Menus, pickers, storage and dialogs for Heads-Up Guess and Draw & Pass
│   ├── impostor/         storage.js, game.js, voting.js, app.js
│   ├── headsup/          game.js, app.js
│   ├── drawpass/         game.js, app.js
│   └── pictionary/       utils.js, word-selector.js, storage.js, sound.js, timer.js,
│                         canvas.js, scoring.js, game.js, app.js
├── assets/
│   ├── icon.svg          Site icon (hub and installed app)
│   ├── fonts/            Fredoka and Nunito with their licences (SIL OFL)
│   ├── impostor/         icons/, sounds/ (empty: sounds are synthesized)
│   └── pictionary/, headsup/, drawpass/   icon.svg
├── sw.js                 One service worker: offline cache for the hub and every game
├── manifest.webmanifest  One installable web-app manifest
├── vercel.json           Static hosting headers
├── middleware.js         Visitor log, runs on Vercel only
├── visitor-log.config.js Switch for the visitor log
└── README.md
```

Each game keeps its own globals, CSS and storage keys (`impostorWho:`, `pictionary:`, `headsUp:` and `drawPass:`), so they can't interfere.

`game.js` and `voting.js` don't touch the page at all. The game state is a plain JSON object, which is why it can be saved and restored after a refresh.

## Adding words or categories

Open [js/words.js](js/words.js) (shared by both games). Each entry is written as `"Secret Word|Impostor hint"`:

```js
mythology: {
  name: 'Mythology',
  icon: '⚡',
  easy:   ['Zeus|Thunder', 'Mermaid|Sea', /* … */],
  medium: ['Medusa|Stone', /* … */],
  hard:   ['Valhalla|Hall', /* … */]
}
```

Add a block like this inside `CATEGORIES` and it shows up on the setup screen automatically. Random Mix includes it too. No other file needs to change. Keep hints vague: they should point in the right direction without giving the word away, and never contain part of the word.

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

This is a static site. The only server code is the visitor log (`middleware.js`); there are no API routes or database.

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

`vercel.json` only sets headers: `sw.js` is never cached so updates roll out right away, the manifest gets the
correct content type, and basic security headers are added. Pages are static files (`cleanUrls` also makes
`/impostor` and `/pictionary` work).

**When you ship changes**, bump `CACHE` in [sw.js](sw.js) (for example `party-games-v2`) so returning players get the
new files, and add any new static file to its `ASSETS` list. Players who already have the site open (or installed) see an
"Update available" prompt and switch when they tap **Update** ([js/update.js](js/update.js)). Without a `CACHE` bump,
they keep the old version.

### Visitor log

[middleware.js](middleware.js) prints one line of JSON to the Vercel logs when someone opens the site:

```
{"event":"visit","txnId":"0b6f…","time":"10:51 PM  27/12/2026","ip":"203.0.113.7","page":"/headsup","city":"Chennai","country":"IN","device":"Android","browser":"Chrome","from":"instagram.com"}
```

`txnId` is a new random ID for every line (it does not identify a visitor) and `time` is Indian Standard Time
(`HH:MM AM/PM  DD/MM/YYYY`).
City and country are guessed from the IP address, so the city is often wrong. `from` is `null` for many apps, and
iPads usually show up as `Mac`. See them in the Vercel dashboard under **Logs** (search for `visit`), or run
`vercel logs`. Returning players open the saved offline copy, which shows as page `offline-copy` when they are online;
fully offline visits can't be logged. Everyone on the same Wi-Fi usually shares one IP address. It does nothing locally.

**To turn it on or off**, set `LOG_VISITS` to `true` or `false` in [visitor-log.config.js](visitor-log.config.js) and push
(or edit the file on GitHub). It applies when Vercel finishes deploying. If you turn it off for good, also remove the
notice from the hub footer in `index.html`.

## Browser support

The game works in current versions of Chrome, Safari (iOS and macOS), Firefox, Edge and Samsung Internet, on both phones and desktops. On wide screens it appears in a centered, phone-sized frame. Sound uses the Web Audio API and vibration uses the Vibration API. If either one isn't available, the game quietly works without it.

## Privacy

Nothing you enter leaves the device: the games make no network requests after the page loads. When the site is opened, the server logs the visitor's IP address, the page, approximate city and country, device type, browser and the website they came from (see *Visitor log*). Player names and settings stay in your browser's `localStorage`. The game in progress lives only in `sessionStorage` and is cleared when you quit.

---

# Pictionary

Individual play, no teams. Players take turns picking one of three secret words and drawing it on one shared device, in a random chain (everyone draws
once per round, in a fresh random order each round). Everyone else guesses.

**Scoring:** when someone finds the word, the artist taps *Someone got it!* and picks who. The finder earns points (40–100%
of the base, the quicker the more) and the artist loses nothing. If nobody finds it before time runs
out, the artist loses points (default 5) and nobody else loses anything. All of these are adjustable.

Features: 2–12 players with custom names; configurable rounds, time, difficulty, categories and points; Challenge add-on;
a full drawing board (pencil, eraser, sizes, palette, undo/redo, clear); pass-and-play privacy screens; custom words;
light/dark theme; sound effects (on by default); keyboard shortcuts. Code lives in `js/pictionary/` and `css/pictionary/`.

**Party mode:** no names, points or leaderboard. Choose the number of rounds (plus drawing time, difficulty and
categories), then pass the phone round: each person picks one of three secret words and draws it. For playing with the
phone mirrored to a TV, these screens are black and the words appear only while the artist holds *Hold to see*. The app doesn't count players,
so tap *Everyone's drawn* to move on to the next round.

Picking a word, **Done**, **Skip Word** and **Someone got it!** ask you to confirm, to guard against stray touches.
Turn this off under **Settings → Confirm turn buttons**.

## Word database (Pictionary)

Pictionary uses the shared word bank (`js/words.js`, unmodified).
It already has easy / medium / hard lists per category, so no difficulty mapping is needed.
`js/word-selector.js` reads it without modifying it. Entries longer than 4 words or 32 characters are skipped
as undrawable; nothing is replaced or invented. If a category/difficulty combination has no words, the
game says so and refuses to start rather than silently changing your settings.
Custom words (stored in LocalStorage) are merged in at pick time only.

## Secret-word privacy (Pictionary)

The words are only in the DOM on the word choice screen and are wiped when the screen changes
or the tab goes to the background. They are never written to LocalStorage mid-turn (used words are stored as hashes).
After a refresh mid-turn the game resumes at the turn announcement with a fresh word.

## Shortcuts

`Ctrl+Z` undo · `Ctrl+Shift+Z` / `Ctrl+Y` redo · `Space` pause/resume · `F` fullscreen · `Esc` close dialogs

---

# Heads-Up Guess

One player holds the phone to their forehead, sideways, with the screen facing everyone else, and guesses the word from
their friends' clues. Tilt the screen **down** for correct and **up** to pass, then bring it back upright for the next
word. After the turn, tap any word on the list to fix a wrong answer. Turns last 30–120 seconds. *Keep score* adds names
(2–12), rounds and a winner; without it, just keep passing the phone.

**Tilt** uses the phone's motion sensor, which browsers only allow on `https` pages. iPhones ask for permission first.
The **Correct** and **Pass** buttons always work, and so do the ↓ and ↑ keys on a computer. If the phone's rotation lock
is on, the words are turned to read the right way up.

# Draw & Pass

The first player picks one of three words and draws it. The next player sees only the drawing and types a guess, the next
sees only that guess and draws it, and so on until everyone (3–12) has had a turn. Then the whole chain is shown step by
step. Each round a different player starts. With an odd number of players the chain ends on a drawing, so the last guess
is what gets compared with the secret word. Drawings are kept in `sessionStorage` only and deleted when the game ends.
After a refresh the game continues from the "Pass the phone" screen; an unfinished drawing is lost.
