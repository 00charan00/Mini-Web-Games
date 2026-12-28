/* Line icons for controls (ES5, global `PartyIcons`), used by Pictionary, Heads-Up Guess and Draw & Pass.
   PartyIcons.get('back') returns an inline SVG in the current text colour. Always give the button its own label. */
(function (global) {
  'use strict';

  var PATHS = {
    back: '<path d="M15 5l-7 7 7 7"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    sound: '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 9a4.5 4.5 0 010 6M18.5 6a9 9 0 010 12"/>',
    mute: '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M21 9.5l-5 5M16 9.5l5 5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z"/>',
    pause: '<path d="M9 5v14M15 5v14"/>',
    play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
    skip: '<path d="M6 5v14l9-7z"/><path d="M18.5 5v14"/>',
    expand: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    help: '<circle cx="12" cy="12" r="9.5"/><path d="M9.3 9.2a2.8 2.8 0 015.4 1c0 1.9-2.7 2.5-2.7 4M12 17.3v.01"/>',
    gear: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
    modes: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
    bolt: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z" fill="currentColor"/>',
    replay: '<path d="M4 12a8 8 0 108-8 8.6 8.6 0 00-6 2.5L4 8.5"/><path d="M4 4v4.5h4.5"/>',
    pen: '<path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 013 0l.5.5a2.1 2.1 0 010 3L8.5 19z"/><path d="M14 6.5l3.5 3.5"/>',
    eraser: '<path d="M8.5 19.5l-4.3-4.3a2 2 0 010-2.8l8.2-8.2a2 2 0 012.8 0l4.6 4.6a2 2 0 010 2.8l-7.9 7.9z"/><path d="M8.3 8.3l7.4 7.4M8.5 19.5H20"/>',
    line: '<path d="M5 19L19 5"/>',
    rect: '<rect x="3.5" y="6" width="17" height="12" rx="1.5"/>',
    ellipse: '<circle cx="12" cy="12" r="8"/>',
    triangle: '<path d="M12 4.5l8.5 15h-17z"/>',
    undo: '<path d="M8.5 5L4 9.5 8.5 14"/><path d="M4 9.5h10a5 5 0 010 10h-3"/>',
    redo: '<path d="M15.5 5L20 9.5 15.5 14"/><path d="M20 9.5H10a5 5 0 000 10h3"/>',
    trash: '<path d="M4 6.5h16M9 6.5V4h6v2.5M6.5 6.5l1 13.5h9l1-13.5M10.2 10.5v5.5M13.8 10.5v5.5"/>'
  };

  function get(name) {
    return '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (PATHS[name] || '') + '</svg>';
  }

  global.PartyIcons = { get: get };
})(window);
