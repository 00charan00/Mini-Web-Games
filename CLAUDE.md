# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository layout

One static site, one codebase. `index.html` is a hub linking to `impostor.html`, `pictionary.html`, `headsup.html` (Heads-Up Guess) and `drawpass.html` (Draw & Pass). Each game has its own `js/<game>/`, `css/<game>/` and `assets/<game>/` folders, globals and storage keys; only `js/words.js` (word bank), `js/data.js` (saved-data manager), `js/fullscreen.js` (fullscreen button on every page), `js/update.js` (service worker registration and the "Update available" prompt), `css/fonts.css` (self-hosted Fredoka and Nunito; use `var(--font-title)` and `var(--font-body)`), `sw.js`, `manifest.webmanifest` and `vercel.json` are shared. Never give two games the same global names. Pictionary, Heads-Up Guess and Draw & Pass are described in README.md. The hub has its own `css/hub.css` and `js/hub.js`; its cards hold each game's player range in `data-min`/`data-max`. Those three games take control icons from `js/icons.js` (`PartyIcons.get('back')`) rather than emoji, and `body[data-game]` sets each one's main colour in `css/pictionary/themes.css`, where every button colour has a matching `--on-…` text colour. The last two also load `js/party-kit.js` (menus, pickers, storage, dialogs; only for these two) and reuse Pictionary's stylesheets and its `utils.js`, `word-selector.js`, `sound.js`, `timer.js` and `canvas.js`, so check them when you change any of those files. The rest of this file describes Impostor Who? (its scripts are in `js/impostor/`).

## Overview

"Impostor Who?" is a pass-the-phone party game (3–20 players) built with plain HTML/CSS/JS. There is no framework, build step, package.json, backend, linter or test suite. It is deployed as a static site on Vercel. README.md covers gameplay rules, deployment steps and how to add words.

## Running

```bash
npx serve .              # or: python -m http.server 8080
```

Opening `index.html` directly also works (follow the hub links). The service worker only registers on non-localhost http(s), so it never caches files during local development.

The engine has no DOM dependency, so it can be exercised headlessly in Node. The modules attach to `globalThis`, and load order matters:

```bash
node -e "require('./js/words.js');require('./js/impostor/game.js');require('./js/impostor/voting.js'); /* use Game, Voting, WordBank */"
```

In the browser, `window.ImpostorApp` exposes `{ app, render, actions }` for debugging and automated testing.

## Architecture

The scripts are plain IIFEs that load in a fixed order from `index.html` and communicate through globals:

`js/words.js` (`WordBank`) → `storage.js` (`GameStorage`) → `game.js` (`Game`) → `voting.js` (`Voting`) → `app.js` (UI)

- **`game.js` / `voting.js`: pure rules, no DOM.** The entire game is one plain-JSON `state` object, and the functions mutate it in place. `state.phase` drives everything:
  `reveal → clues → discussion → voting → voteResults → (elimination → guess?) → next round's clues … → results`.
  Every transition function checks the current phase first and returns early or no-ops if it's wrong. Keep that guard style when you add transitions. `voting.js` owns `state.voting` and `state.lastTally`, including the tie → single revote → deadlock logic.
- **`app.js`: all UI.** `render()` dispatches on `app.screen` (setup screens before a game starts) or on `app.game.phase` to a `renderX()` function. `show(key, html, mount)` swaps screens: a new key animates in, the same key re-renders in place. Clicks go through one delegated `document` listener that dispatches `data-action="..."` attributes to the `actions` map. After changing the game state, call `commit()`, which saves to sessionStorage and then re-renders.
- **Two kinds of state.** `app.game` is persisted. `app.ui` (from `freshUi()`) holds transient UI state such as whether a card is open, vote selection and busy locks, and is never persisted.
- **Storage** (`storage.js`): `localStorage` holds settings, the last player list and recently used words (keys prefixed `impostorWho:`). `sessionStorage` holds the game in progress. Every access is wrapped in try/catch so blocked storage never breaks the game.
- **Refresh restore**: `boot()` validates the saved game with `isValidSavedGame()` (which checks the per-phase sub-objects) before resuming. If you add a phase or a required state field, update `PHASES` and that validator in `app.js`.

## Privacy invariants (don't break these)

- A player's secret is only put into the DOM (in `[data-secret]` nodes) while its owner holds the card open. It is wiped when the card closes, when a screen exits, and when the app goes to the background.
- Nothing the whole room can hear, feel or read may depend on a role: reveal sound and vibration, word skipping and the "player left" dialog are identical for crew and impostors.
- Because transient reveal/vote state is never persisted, a refresh always lands on a face-down or "pass the phone" screen.
- No network requests after load: no analytics, CDNs or external fonts. The only logging is server-side: `middleware.js` (Vercel only) prints the visitor's IP, page, approximate city and country, device type, browser and referring site when the site is opened. The hub footer is only the developer credit (owner's choice), so the logging is described in the README alone. If you log anything else, update the README. Never log names, words or game data. If you add a page, add it to its `matcher`.

## Conventions

- ES5-style code (`var`, `function`, no modules or transpiling) so it runs as-is in every target browser. Match that style.
- Word entries in `words.js` are `"Secret Word|Impostor hint"` strings under `CATEGORIES[key].easy/medium/hard`. A new category shows up in the UI automatically.
- Sounds are synthesized with Web Audio in `app.js`. `assets/sounds/` is intentionally empty.
- **When shipping changes, bump `CACHE` in `sw.js`** (e.g. `party-games-v2`). If you add or rename a static file, also update the `ASSETS` list in `sw.js`. The one `sw.js` covers the hub and every game.
