// version.js — which version of the V3 game this is (shown on the start screen).
// Every release: raise V3_VERSION here AND the same "?v=" number in v3/index.html (the
// stylesheet, the import map and main.js), so phones fetch the new files instead of
// keeping old copies (tests/run.mjs checks).
export const V3_VERSION = 'g3b';
export const V3_LABEL = 'The Great War · G3b preview · battles, saves and the end of the war';
