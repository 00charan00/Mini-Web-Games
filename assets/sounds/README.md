# Sounds

This folder is empty on purpose. The game doesn't use any audio files: every sound (taps, card flips, the countdown, the drumroll, fanfares) is generated live with the Web Audio API in the `Sound` module of [js/app.js](../../js/app.js).

This means:
- the game doesn't need to download any audio,
- there are no licensing questions to worry about,
- and sound keeps working offline.

To change a sound, edit its entry in the `sfx` table in `app.js`. Each entry is a short list of tones, with a frequency, start time, duration and waveform for each.
