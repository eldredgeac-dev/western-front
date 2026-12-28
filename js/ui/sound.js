// sound.js — the game's sounds (docs/STYLE.md §9): a distant barrage, a trench
// whistle, typewriter clacks, a paper rustle, telegraph clicks, a church bell, and an
// optional low wind with far-off guns behind everything.
//
// The files are in sounds/ (made by tools/build-sounds.py; sources in
// sounds/CREDITS.md). Nothing is fetched until your first tap, because a phone only
// lets a page make sound after you've touched it, so the sounds never slow the first
// screen down (docs/PERFORMANCE.md).
//
// The phone's silent switch: the sounds play through the Web Audio API with the audio
// session set to "ambient", so when the iPhone is on silent the game is silent too,
// and it mixes with music you're playing instead of stopping it.

// Each sound: how loud (0–1), and for the background loop, where the loop runs.
const SOUNDS = {
  barrage: { gain: 0.7 },
  whistle: { gain: 0.35 },
  typewriter: { gain: 0.45 },
  paper: { gain: 0.5 },
  telegraph: { gain: 0.4 },
  bell: { gain: 0.55 },
  wind: { gain: 0.14, loop: [0.5, 16.5] },     // see tools/build-sounds.py wind()
};

//   version — the game version, added to each file's address so phones fetch new ones
//   base — the folder the sounds are in (V3's page is one folder down, in v3/)
//   isOn() — is sound on?   background() — is the wind on?
export function createSound({ version, isOn, background, base = './sounds/' }) {
  let ctx = null;                 // the Web Audio context, made on the first tap
  let master = null;
  const buffers = {};             // name → decoded sound (or a promise of one)
  let windNode = null;

  // Make the audio context. Must happen inside a tap (iPhone rule).
  function unlock() {
    if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return; }
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx) return;             // no Web Audio: the game is simply silent
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'ambient';   // follow the silent switch
      ctx = new Ctx();
      master = ctx.createGain();
      master.connect(ctx.destination);
      // play a moment of silence: this is what actually unlocks sound on an iPhone
      const quiet = ctx.createBufferSource();
      quiet.buffer = ctx.createBuffer(1, 1, 22050);
      quiet.connect(master);
      quiet.start(0);
    } catch (err) {
      ctx = null;
      return;
    }
    for (const name of Object.keys(SOUNDS)) if (name !== 'wind') load(name);
    updateBackground();
  }

  // Fetch and decode one sound (once). A sound that fails to load is just left out.
  function load(name) {
    if (!buffers[name]) {
      buffers[name] = fetch(`${base}${name}.mp3?v=${version}`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
        .then((bytes) => new Promise((ok, fail) => ctx.decodeAudioData(bytes, ok, fail)))
        .then((buffer) => { buffers[name] = buffer; return buffer; })
        .catch(() => { buffers[name] = null; return null; });
    }
    return Promise.resolve(buffers[name]);
  }

  // Play a sound once, if sound is on and the page can be heard. `heavy`: deeper,
  // louder and longer (Heavy artillery supporting an attack, RULES.md §20).
  function play(name, heavy = false) {
    if (!ctx || !isOn() || !SOUNDS[name] || document.hidden) return;
    const b = buffers[name];
    if (!b) return;
    if (typeof b.then === 'function') {
      // Still loading (the first tap): play it if it arrives within a second, else skip it.
      const asked = Date.now();
      b.then((loaded) => { if (loaded && Date.now() - asked < 1000) play(name, heavy); });
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = b;
    const gain = ctx.createGain();
    gain.gain.value = heavy ? Math.min(1, SOUNDS[name].gain * 1.35) : SOUNDS[name].gain;
    if (heavy) src.playbackRate.value = 0.8;      // slowed down: lower and about a quarter longer
    src.connect(gain).connect(master);
    src.start();
  }

  // Start or stop the background wind to match the settings.
  async function updateBackground() {
    const want = Boolean(ctx) && isOn() && background() && !document.hidden;
    if (!want) {
      if (windNode) { try { windNode.stop(); } catch (err) { /* already stopped */ } windNode = null; }
      return;
    }
    if (windNode) return;
    const b = await load('wind');
    if (!b || windNode || !(isOn() && background())) return;
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.loop = true;
    [src.loopStart, src.loopEnd] = SOUNDS.wind.loop;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(SOUNDS.wind.gain, ctx.currentTime + 2);   // fade in
    src.connect(gain).connect(master);
    src.start(0, SOUNDS.wind.loop[0]);
    windNode = src;
  }

  // Sound on or off (the top-bar button): mute everything at once.
  function refresh() {
    if (!ctx) return;
    master.gain.value = isOn() ? 1 : 0;
    updateBackground();
  }

  // When the app goes to the background, stop the wind (and let the phone sleep).
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) { updateBackground(); ctx.suspend().catch(() => {}); }
    else { ctx.resume().catch(() => {}); updateBackground(); }
  });

  return { unlock, play, refresh };
}
