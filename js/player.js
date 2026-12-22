// the player. soundcloud for full songs, spotify for the ones that only live
// there; one hidden widget each, reused. the world listens to window.Player.
(() => {
  const $ = id => document.getElementById(id);
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

  SONGS.forEach(s => {
    const w = s.slug && WAVES[s.slug];
    s.sc = s.slug && `https://soundcloud.com/blvi/${s.slug}`;
    s.on = s.sp ? 'spotify' : 'soundcloud';
    s.href = s.sp ? `https://open.spotify.com/track/${s.sp}` : s.sc;
    if (!w) return;
    s.art ||= w.art; s.ms = w.ms;
    // stretched so each song uses its whole range: its quiet tenth is 0
    const v = Float32Array.from(w.env, c => A.indexOf(c) / 63), floor = [...v].sort((a, b) => a - b)[180];
    s.env = v.map(x => Math.pow(clamp((x - floor) / (1 - floor || 1)), 1.5));
  });

  const hud = $('hud'), wave = $('hud-wave'), wx = wave.getContext('2d');
  let cur = -1, playing = false, pos = 0, stamp = 0, dur = 0, dragging = false, hover = -1;
  let sc = null, scReady = false, scWant = null, spApi = null, spCtl = null, spSeen = false;
  const song = () => SONGS[cur], viaSc = () => cur >= 0 && !!song().slug;
  const emit = name => dispatchEvent(new CustomEvent(name));

  // the widgets report a few times a second; in between, time just runs on
  const now = () => clamp(playing ? pos + performance.now() - stamp : pos, 0, dur || 1e9);
  function mark(ms) { pos = ms; stamp = performance.now(); }

  function setPlaying(v) {
    if (v === playing) return;
    mark(now()); playing = v;
    hud.classList.toggle('playing', v);
    $('hud-play').setAttribute('aria-label', v ? 'pause' : 'play');
    emit('player:state');
  }
  function draw() {
    const w = wave.clientWidth, h = wave.clientHeight, r = Math.min(devicePixelRatio || 1, 2);
    if (!w || cur < 0) return;
    if (wave.width !== Math.round(w * r)) { wave.width = Math.round(w * r); wave.height = Math.round(h * r); }
    wx.setTransform(r, 0, 0, r, 0, 0); wx.clearRect(0, 0, w, h);
    const p = dur ? now() / dur : 0, n = Math.floor(w / 3), env = song().env;
    wx.fillStyle = getComputedStyle(hud).color;
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n; let v = 0;
      if (env) for (let k = Math.floor(i / n * 1800); k < (i + 1) / n * 1800; k++) v = Math.max(v, env[k] || 0);
      const bh = env ? 2 + v * (h - 2) : 2;
      wx.globalAlpha = f <= p ? 1 : f <= hover ? 0.6 : 0.45;
      wx.fillRect(i * 3, (h - bh) / 2, 1.5, bh);
    }
    wave.setAttribute('aria-valuenow', Math.round(p * 100));
  }
  setInterval(() => { if (playing && !document.hidden) draw(); }, 120);

  function wake() {
    if (sc || !window.SC) return;
    $('sc').src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(SONGS[0].sc)}&auto_play=false&hide_related=true&show_comments=false&visual=false`;
    sc = SC.Widget($('sc'));
    const E = SC.Widget.Events;
    sc.bind(E.READY, () => {
      scReady = true;
      if (scWant !== null) { const i = scWant; scWant = null; scLoad(i); }
    });
    sc.bind(E.PLAY,   () => { if (viaSc()) { setPlaying(true); setTimeout(sync, 700); } else sc.pause(); });
    sc.bind(E.PAUSE,  () => { if (viaSc()) setPlaying(false); });
    sc.bind(E.FINISH, () => { if (viaSc()) step(1); });
    sc.bind(E.PLAY_PROGRESS, d => { if (viaSc() && !dragging && d.currentPosition > 0) { mark(d.currentPosition); if (!playing) setPlaying(true); } });
  }
  // a phone can refuse to start a song it was asked to load without saying so.
  // ask the widget, so the button is never wrong; the next tap calls play()
  // directly, which phones do allow.
  function sync() { if (sc && viaSc()) sc.isPaused(x => { if (viaSc()) setPlaying(!x); }); }
  function scLoad(i) {
    sc.load(SONGS[i].sc, { auto_play: true, hide_related: true, show_comments: false, visual: false });
    setTimeout(sync, 3500);
  }
  function spLoad(i) {
    spSeen = false;
    const uri = `spotify:track:${SONGS[i].sp}`;
    if (spCtl) { spCtl.loadUri(uri); spCtl.play(); return; }
    if (spApi) { spMake(uri); return; }
    if ($('sp-api')) return;
    window.onSpotifyIframeApiReady = api => { spApi = api; if (cur >= 0 && !viaSc()) spMake(`spotify:track:${song().sp}`); };
    const s = document.createElement('script'); s.id = 'sp-api'; s.src = 'https://open.spotify.com/embed/iframe-api/v1';
    document.body.append(s);
  }
  function spMake(uri) {
    spApi.createController($('sp'), { uri, width: 300, height: 160 }, c => {
      spCtl = c;
      c.addListener('ready', () => { if (!viaSc() && cur >= 0) c.play(); });
      c.addListener('playback_update', ({ data: d }) => {
        if (viaSc() || cur < 0) { if (!d.isPaused) c.pause(); return; }
        dur = d.duration || dur;
        if (!dragging) mark(d.position);
        if (!d.isPaused) spSeen = true;
        setPlaying(!d.isPaused);
        if (spSeen && d.isPaused && dur && d.position >= dur - 400) { spSeen = false; step(1); }
      });
    });
  }

  function load(i) {
    const s = SONGS[i];
    if (s.slug && !sc) { wake(); if (!sc) { open(s.href, '_blank', 'noopener'); return; } }
    if (cur >= 0 && viaSc() && !s.slug && scReady) sc.pause();
    if (cur >= 0 && !viaSc() && s.slug && spCtl) spCtl.pause();
    if (playing) { playing = false; hud.classList.remove('playing'); }
    cur = i; dur = s.ms || 0; mark(0);
    $('hud-title').innerHTML = coin(s.on); $('hud-title').append(Object.assign(document.createElement('span'), { textContent: s.title }));
    $('hud-title').href = s.href;
    hud.classList.add('out'); document.documentElement.classList.add('has-hud');
    draw(); emit('player:track');
    if (s.slug) { if (scReady) scLoad(i); else scWant = i; } else spLoad(i);
  }
  function toggle() {
    const c = viaSc() ? sc : spCtl;
    if (cur < 0 || !c) return;
    if (playing) c.pause(); else c.play();
    setPlaying(!playing);
    if (viaSc()) setTimeout(sync, 900);
  }
  const step = d => load((cur + d + SONGS.length) % SONGS.length);
  function seek(f) {
    if (!dur) return;
    mark(f * dur); draw();
    if (viaSc()) sc.seekTo(f * dur); else if (spCtl) spCtl.seek(Math.round(f * dur / 1000));
  }

  $('hud-play').addEventListener('click', toggle);
  $('hud-prev').addEventListener('click', () => step(-1));
  $('hud-next').addEventListener('click', () => step(1));
  const at = e => { const r = wave.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width); };
  wave.addEventListener('pointerdown', e => { dragging = true; wave.setPointerCapture(e.pointerId); mark(at(e) * dur); draw(); });
  wave.addEventListener('pointermove', e => { if (dragging) mark(at(e) * dur); else hover = at(e); draw(); });
  wave.addEventListener('pointerup', e => { if (dragging) { dragging = false; seek(at(e)); } });
  wave.addEventListener('pointercancel', () => { dragging = false; });
  wave.addEventListener('pointerleave', () => { hover = -1; draw(); });
  wave.addEventListener('keydown', e => {
    const d = { ArrowRight: 5000, ArrowUp: 5000, ArrowLeft: -5000, ArrowDown: -5000 }[e.key];
    if (d) { e.preventDefault(); seek(clamp((now() + d) / dur)); }
  });
  addEventListener('resize', draw);

  window.Player = {
    wake, load, toggle, draw,
    get current() { return cur; },
    get playing() { return playing; },
    pause() { if (playing) toggle(); },
    // loudness (0..1) `ahead` ms from this moment; -1 where the song isn't
    at(ahead = 0) {
      if (cur < 0 || !song().env) return -1;
      const k = (now() + ahead) / dur * 1800;
      if (k < 0 || k > 1799) return -1;
      const i = Math.floor(k), e = song().env;
      return e[i] + ((e[i + 1] ?? e[i]) - e[i]) * (k - i);
    },
  };
})();
