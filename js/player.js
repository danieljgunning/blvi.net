// the player. soundcloud for full songs, spotify for the ones that only live
// there; one hidden widget each, reused. the world listens to window.Player.
(() => {
  const $ = id => document.getElementById(id);
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const script = src => new Promise((onload, onerror) =>
    document.head.append(Object.assign(document.createElement('script'), { src, onload, onerror })));

  // ── the songs, filled in from their waveforms ──
  const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const STEPS = 1800;
  for (const s of SONGS) {
    s.on = s.sp ? 'spotify' : 'soundcloud';
    s.sc = s.slug && `https://soundcloud.com/blvi/${s.slug}`;
    s.href = s.sp ? `https://open.spotify.com/track/${s.sp}` : s.sc;
    const w = WAVES[s.slug];
    if (!w) continue;
    s.art ||= w.art;
    s.ms = w.ms;
    // stretched so each song uses its whole range: its quiet tenth is 0
    const v = Float32Array.from(w.env, c => DIGITS.indexOf(c) / 63), floor = v.slice().sort()[STEPS / 10];
    s.env = v.map(x => clamp((x - floor) / (1 - floor || 1)) ** 1.5);
  }

  // ── what's playing, and where it's up to ──
  let cur = -1, playing = false, pos = 0, stamp = 0, dur = 0, pressed = 0;
  const onSc = () => cur >= 0 && !!SONGS[cur].slug, onSp = () => cur >= 0 && !SONGS[cur].slug;

  // the widgets report a few times a second; in between, time just runs on
  const now = () => clamp(playing ? pos + performance.now() - stamp : pos, 0, dur || Infinity);
  function mark(ms) { pos = ms; stamp = performance.now(); }

  function setPlaying(v) {
    if (v === playing) return;
    mark(now());
    playing = v;
    hud.classList.toggle('playing', v);
    $('hud-play').setAttribute('aria-label', v ? 'pause' : 'play');
  }

  // ── soundcloud ──
  let sc = null, scBoot = null;
  const wake = () => scBoot ??= script('https://w.soundcloud.com/player/api.js').then(() => new Promise(ready => {
    const frame = $('sc');
    frame.src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(SONGS.find(s => s.sc).sc)}&auto_play=false&hide_related=true&show_comments=false&visual=false`;
    const w = SC.Widget(frame), on = SC.Widget.Events;
    w.bind(on.READY, () => { sc = w; ready(); });
    w.bind(on.PLAY, () => { if (onSc()) { setPlaying(true); setTimeout(sync, 700); } else w.pause(); });
    w.bind(on.PAUSE, () => { if (onSc()) setPlaying(false); });
    w.bind(on.FINISH, () => { if (onSc()) step(1); });
    w.bind(on.PLAY_PROGRESS, d => {
      if (!onSc() || dragging || !(d.currentPosition > 0)) return;
      mark(d.currentPosition);
      if (performance.now() - pressed > 1000) setPlaying(true);        // not a straggler from before a pause
    });
  })).catch(() => { scBoot = null; });                 // blocked or offline: the next press tries again

  // a phone can refuse to start a song it was asked to load without saying so.
  // ask the widget, so the button is never wrong; the next tap calls play()
  // directly, which phones do allow.
  function sync() { if (sc && onSc()) sc.isPaused(paused => { if (onSc()) setPlaying(!paused); }); }

  async function playSc(i) {
    await wake();
    if (!sc || cur !== i) return;
    sc.load(SONGS[i].sc, { auto_play: true, hide_related: true, show_comments: false, visual: false });
    setTimeout(sync, 3500);
  }

  // ── spotify ──
  let sp = null, spBoot = null, spLoaded = '', spHeard = false;
  const track = i => `spotify:track:${SONGS[i].sp}`;

  function playSp(i) {
    spHeard = false;
    if (sp) { sp.loadUri(spLoaded = track(i)); sp.play(); return; }
    spBoot ??= new Promise((ready, failed) => {
      window.onSpotifyIframeApiReady = ready;
      script('https://open.spotify.com/embed/iframe-api/v1').catch(failed);
    }).then(api => api.createController($('sp'), { uri: spLoaded = track(i), width: 300, height: 160 }, c => {
      sp = c;
      // says so again after every loadUri
      c.addListener('ready', () => {
        if (!onSp()) return;
        if (spLoaded !== track(cur)) c.loadUri(spLoaded = track(cur));
        else c.play();
      });
      c.addListener('playback_update', ({ data: d }) => {
        if (!onSp()) { if (!d.isPaused) c.pause(); return; }
        dur = d.duration || dur;
        if (!dragging) mark(d.position);
        if (!d.isPaused) spHeard = true;
        setPlaying(!d.isPaused);
        if (spHeard && d.isPaused && dur && d.position >= dur - 400) step(1);
      });
    })).catch(() => { spBoot = null; });
  }

  // ── controls ──
  function load(i) {
    const s = SONGS[i];
    if (onSc() && !s.slug) sc?.pause();
    if (onSp() && s.slug) sp?.pause();
    setPlaying(false);
    cur = i; dur = s.ms || 0; mark(0);
    const title = $('hud-title');
    title.href = s.href;
    title.innerHTML = `${coin(s.on)}<span></span>`;
    title.lastChild.textContent = s.title;
    hud.classList.add('out');
    document.documentElement.classList.add('has-hud');
    draw();
    dispatchEvent(new Event('player:track'));
    if (s.slug) playSc(i); else playSp(i);
  }
  const step = d => load((cur + d + SONGS.length) % SONGS.length);

  function toggle() {
    if (cur < 0) return;
    const widget = onSc() ? sc : sp;
    if (!widget) { if (!(onSc() ? scBoot : spBoot)) load(cur); return; }
    if (playing) widget.pause(); else widget.play();
    setPlaying(!playing);
    pressed = performance.now();
    setTimeout(sync, 900);
  }

  function seek(ms) {
    if (!dur) return;
    mark(clamp(ms, 0, dur)); draw();
    if (onSc()) sc?.seekTo(pos); else sp?.seek(Math.round(pos / 1000));
  }

  // ── on screen ──
  const hud = $('hud'), wave = $('hud-wave'), pen = wave.getContext('2d');
  let dragging = false, hover = -1;

  function draw() {
    const w = wave.clientWidth, h = wave.clientHeight, r = Math.min(devicePixelRatio || 1, 2);
    if (!w || cur < 0) return;
    if (wave.width !== Math.round(w * r)) { wave.width = Math.round(w * r); wave.height = Math.round(h * r); }
    pen.setTransform(r, 0, 0, r, 0, 0);
    pen.clearRect(0, 0, w, h);
    pen.fillStyle = getComputedStyle(hud).color;
    const { env } = SONGS[cur], done = dur ? now() / dur : 0, n = Math.floor(w / 3);
    for (let i = 0; i < n; i++) {
      let bar = 2;
      if (env) {
        let loud = 0;
        for (let k = Math.floor(i / n * STEPS); k < (i + 1) / n * STEPS; k++) loud = Math.max(loud, env[k] || 0);
        bar += loud * (h - 2);
      }
      const at = (i + 0.5) / n;
      pen.globalAlpha = at <= done ? 1 : at <= hover ? 0.6 : 0.45;
      pen.fillRect(i * 3, (h - bar) / 2, 1.5, bar);
    }
    wave.setAttribute('aria-valuenow', Math.round(done * 100));
  }
  setInterval(() => { if (playing && !document.hidden) draw(); }, 120);
  addEventListener('resize', draw);

  $('hud-play').addEventListener('click', toggle);
  $('hud-prev').addEventListener('click', () => step(-1));
  $('hud-next').addEventListener('click', () => step(1));

  const under = e => { const r = wave.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width); };
  wave.addEventListener('pointerdown', e => { dragging = true; wave.setPointerCapture(e.pointerId); mark(under(e) * dur); draw(); });
  wave.addEventListener('pointermove', e => { if (dragging) mark(under(e) * dur); else hover = under(e); draw(); });
  wave.addEventListener('pointerup', e => { if (dragging) { dragging = false; seek(under(e) * dur); } });
  wave.addEventListener('pointercancel', () => { dragging = false; });
  wave.addEventListener('pointerleave', () => { hover = -1; draw(); });
  wave.addEventListener('keydown', e => {
    const d = { ArrowRight: 5000, ArrowUp: 5000, ArrowLeft: -5000, ArrowDown: -5000 }[e.key];
    if (d) { e.preventDefault(); seek(now() + d); }
  });

  window.Player = {
    wake, load, toggle, draw,
    get current() { return cur; },
    get playing() { return playing; },
    pause() { if (playing) toggle(); },
    // loudness (0..1) `ahead` ms from this moment; -1 where the song isn't
    at(ahead = 0) {
      const env = SONGS[cur]?.env, k = (now() + ahead) / dur * STEPS;
      if (!env || !(k >= 0 && k <= STEPS - 1)) return -1;
      const i = Math.floor(k);
      return env[i] + ((env[i + 1] ?? env[i]) - env[i]) * (k - i);
    },
  };
})();
