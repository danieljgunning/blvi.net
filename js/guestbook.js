// the guestbook, and the quill for answering it by hand (visit /#quill)
(() => {
  const $ = id => document.getElementById(id);
  const SUPA_URL = 'https://ptyyyhuuccnojxosnjuf.supabase.co';
  const SUPA_KEY = 'sb_publishable_K7NFAi3YjR9w7f6DOf3JSA_FKcOXiOp';
  const API = `${SUPA_URL}/rest/v1/messages`;
  const HDR = { 'Content-Type': 'application/json', 'apikey': SUPA_KEY, 'Authorization': `Bearer ${SUPA_KEY}` };
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  // owner session for handwritten replies — set by the quill sign-in below.
  // real security lives in supabase row level security: the public key can
  // read and sign, but only an authenticated session may write a reply.
  let quillToken = sessionStorage.getItem('quill_token') || null;

  // crops a canvas to the box around its inked (non-transparent) pixels, padded a
  // few px on each side; null if nothing was drawn
  function trimToInk(srcCanvas, pad) {
    const w = srcCanvas.width, h = srcCanvas.height;
    const data = srcCanvas.getContext('2d').getImageData(0, 0, w, h).data;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return null;   // blank drawing
    minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
    maxX = Math.min(w - 1, maxX + pad); maxY = Math.min(h - 1, maxY + pad);
    const tw = maxX - minX + 1, th = maxY - minY + 1;
    const out = document.createElement('canvas');
    out.width = tw; out.height = th;
    out.getContext('2d').drawImage(srcCanvas, minX, minY, tw, th, 0, 0, tw, th);
    return { canvas: out, minX, minY, tw, th };
  }

  // the handwriting in a stored reply: json carrying the trimmed ink or, from the
  // early days, a bare data-url of the whole canvas it was drawn on
  function inkOf(reply) {
    let img = reply;
    if (typeof reply === 'string' && reply.startsWith('{')) {
      try { img = JSON.parse(reply).img; } catch { return null; }
    }
    return typeof img === 'string' && img.startsWith('data:image/') ? { img, untrimmed: img === reply } : null;
  }

  function messageHtml(m) {
    const ink = inkOf(m.reply);
    const reply = ink ? `<div class="gb-reply"><img src="${esc(ink.img)}"${ink.untrimmed ? ' data-untrimmed' : ''} alt="handwritten reply from blvi"></div>` : '';
    const tools = quillToken ? `<div class="quill-tools">
        <button class="quill-btn" data-quill="${esc(m.id)}">${ink ? 'redraw' : 'reply with the quill'}</button>
        ${ink ? `<button class="quill-btn" data-erase="${esc(m.id)}">erase</button>` : ''}
      </div>` : '';
    return `<div class="gb-entry"><div class="gb-name">${esc(m.name)}</div><div class="gb-text">${esc(m.message)}</div>${reply}${tools}</div>`;
  }

  async function loadMessages() {
    try {
      const r = await fetch(`${API}?select=id,name,message,reply&order=created_at.desc`, { headers: HDR });
      if (!r.ok) throw new Error(`guestbook unreachable (${r.status})`);
      $('gb-messages').innerHTML = (await r.json()).map(messageHtml).join('');
      // crop the early replies down to just their handwriting
      for (const img of $('gb-messages').querySelectorAll('[data-untrimmed]')) {
        img.decode().then(() => {
          const c = document.createElement('canvas');
          c.width = img.naturalWidth; c.height = img.naturalHeight;
          c.getContext('2d').drawImage(img, 0, 0);
          const t = trimToInk(c, 3);
          if (t) img.src = t.canvas.toDataURL('image/png');
        }).catch(() => {});
      }
    } catch (e) { console.error(e); }
  }

  async function submitMessage(e) {
    e.preventDefault();
    const btn = $('gb-submit'), note = $('gb-note');
    const name = $('gb-name').value.trim(), message = $('gb-message').value.trim();
    if (!name || !message) return;
    btn.disabled = true; note.textContent = 'sending';
    try {
      const r = await fetch(API, { method: 'POST', headers: { ...HDR, Prefer: 'return=minimal' }, body: JSON.stringify({ name, message }) });
      if (!r.ok) throw new Error(`message rejected (${r.status})`);
      e.target.reset();
      note.textContent = 'sent';
      window.World?.celebrate();
      await loadMessages();
    } catch (err) {
      console.error(err);
      note.textContent = "couldn't send that just now. your message is still here.";
    }
    btn.disabled = false;
  }
  $('gb-form').addEventListener('submit', submitMessage);
  loadMessages();

  // ── the quill — sign in at #quill, then handwrite replies in ink ──
  const AUTH = `${SUPA_URL}/auth/v1`;

  // ── sign-in panel, revealed only by visiting the page with #quill ──
  function showLogin() {
    if ($('quill-login')) return;
    const panel = document.createElement('div');
    panel.className = 'quill-login';
    panel.id = 'quill-login';
    if (quillToken) {
      panel.innerHTML = `<p>the quill is in your hand</p>
        <button class="quill-btn" id="quill-out">set it down</button>`;
    } else {
      panel.innerHTML = `<input id="quill-email" type="email" placeholder="email" autocomplete="username">
        <input id="quill-pass" type="password" placeholder="password" autocomplete="current-password">
        <button class="quill-btn" id="quill-in">take up the quill</button>`;
    }
    document.body.appendChild(panel);

    const inBtn  = $('quill-in');
    const outBtn = $('quill-out');
    if (inBtn) {
      inBtn.addEventListener('click', signIn);
      panel.addEventListener('keydown', e => { if (e.key === 'Enter') signIn(); });
    }
    if (outBtn) outBtn.addEventListener('click', () => {
      quillToken = null;
      sessionStorage.removeItem('quill_token');
      panel.remove();
      history.replaceState(null, '', location.pathname + location.search);
      loadMessages();
    });
  }
  if (location.hash === '#quill') showLogin();
  window.addEventListener('hashchange', () => { if (location.hash === '#quill') showLogin(); });

  async function signIn() {
    const email = $('quill-email').value.trim();
    const pass  = $('quill-pass').value;
    const btn   = $('quill-in');
    if (!email || !pass) return;
    btn.textContent = 'reaching...'; btn.disabled = true;
    try {
      const r = await fetch(`${AUTH}/token?grant_type=password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'apikey': SUPA_KEY },
        body: JSON.stringify({ email, password: pass })
      });
      const d = await r.json().catch(() => ({}));
      if (d.access_token) {
        quillToken = d.access_token;
        sessionStorage.setItem('quill_token', quillToken);
        $('quill-login').remove();
        history.replaceState(null, '', location.pathname + location.search);
        await loadMessages();
        return;
      }
    } catch(e) { console.error(e); }
    btn.textContent = 'wrong words'; btn.disabled = false;
    setTimeout(() => { btn.textContent = 'take up the quill'; }, 1600);
  }

  // crop a finished drawing to just the inked pixels, returning the
  // trimmed image and where it sat on the canvas (in css pixels)
  function trimInk(canvas, dpr) {
    const t = trimToInk(canvas, Math.round(2 * dpr));
    if (!t) return null;   // nothing drawn
    return { img: t.canvas.toDataURL('image/png'), bx: t.minX / dpr, by: t.minY / dpr, bw: t.tw / dpr, bh: t.th / dpr };
  }

  // ── the writing pad — an ink canvas under the chosen message ──
  function openPad(btn) {
    document.querySelectorAll('.quill-pad').forEach(p => p.remove());
    document.querySelectorAll('.gb-reply, .quill-tools').forEach(el => el.style.display = '');
    const msgEl = btn.closest('.gb-entry');
    const id = btn.dataset.quill;

    // writing happens directly over the comment: hide any existing ink
    // and this message's tool row, and size the canvas to end exactly
    // at the bottom of the comment text
    const oldInk   = msgEl.querySelector('.gb-reply');
    const rowTools = btn.closest('.quill-tools');
    if (oldInk)   oldInk.style.display   = 'none';
    if (rowTools) rowTools.style.display = 'none';
    const txt = msgEl.querySelector('.gb-text');
    const contentH = txt.offsetTop + txt.offsetHeight;

    const pad = document.createElement('div');
    pad.className = 'quill-pad';
    pad.innerHTML = `<canvas class="quill-canvas"></canvas>
      <div class="quill-tools">
        <button class="quill-btn" data-act="save">seal it</button>
        <button class="quill-btn" data-act="clear">start over</button>
        <button class="quill-btn" data-act="close">never mind</button>
      </div>`;
    msgEl.appendChild(pad);

    const canvas = pad.querySelector('canvas');
    canvas.style.height = contentH + 'px';
    // ink is stored as a bitmap, so whatever resolution it's captured
    // at is all it will ever have — the earliest replies went in at
    // dpr 1 (612px wide) and can only ever be resampled up from that.
    // so oversample well past the display: 3x covers a retina screen
    // 1:1 with room to spare, and a strokes-only png of this size
    // costs a few kb.
    const dpr = Math.max(3, Math.min(devicePixelRatio || 1, 4));
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width  = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ffffff';

    let drawing = false, marked = false, lx = 0, ly = 0;
    const pos = ev => {
      const r = canvas.getBoundingClientRect();
      return [ev.clientX - r.left, ev.clientY - r.top];
    };
    canvas.addEventListener('pointerdown', ev => {
      ev.preventDefault();
      canvas.setPointerCapture(ev.pointerId);
      drawing = true; marked = true;
      [lx, ly] = pos(ev);
      // a dot for taps
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + 0.1, ly + 0.1);
      ctx.stroke();
    });
    canvas.addEventListener('pointermove', ev => {
      if (!drawing) return;
      const [x, y] = pos(ev);
      // ink weight varies with speed — quick strokes run thinner
      const d = Math.hypot(x - lx, y - ly);
      ctx.lineWidth = Math.max(0.7, 2.0 - d * 0.05);
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(x, y);
      ctx.stroke();
      lx = x; ly = y;
    });
    const stop = () => { drawing = false; };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);

    pad.querySelector('[data-act="clear"]').addEventListener('click', () => {
      ctx.clearRect(0, 0, w, h);
      marked = false;
    });
    pad.querySelector('[data-act="close"]').addEventListener('click', () => {
      pad.remove();
      if (oldInk)   oldInk.style.display   = '';
      if (rowTools) rowTools.style.display = '';
    });
    pad.querySelector('[data-act="save"]').addEventListener('click', async () => {
      if (!marked) return;
      const trimmed = trimInk(canvas, dpr);
      if (!trimmed) return;   // canvas was cleared — nothing to seal
      const saveBtn = pad.querySelector('[data-act="save"]');
      saveBtn.textContent = 'sealing...'; saveBtn.disabled = true;
      await saveReply(id, JSON.stringify({
        v: 2,
        img: trimmed.img,
        cw: Math.round(w * 10) / 10,
        ch: Math.round(h * 10) / 10,
        bx: Math.round(trimmed.bx * 10) / 10,
        by: Math.round(trimmed.by * 10) / 10,
        bw: Math.round(trimmed.bw * 10) / 10,
        bh: Math.round(trimmed.bh * 10) / 10,
      }));
    });
  }

  async function saveReply(id, dataUrl) {
    try {
      const r = await fetch(`${API}?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { ...HDR, Authorization: `Bearer ${quillToken}`, Prefer: 'return=minimal' },
        body: JSON.stringify({ reply: dataUrl })
      });
      if (!r.ok) throw new Error(`reply rejected (${r.status})`);
      await loadMessages();
    } catch (e) {
      console.error(e);
      // the session has likely expired — set the quill down and ask again
      quillToken = null;
      sessionStorage.removeItem('quill_token');
      await loadMessages();
      showLogin();
    }
  }

  // one delegated listener survives every guestbook re-render
  $('gb-messages').addEventListener('click', e => {
    const eraseBtn = e.target.closest('[data-erase]');
    if (eraseBtn) { saveReply(eraseBtn.dataset.erase, null); return; }
    const penBtn = e.target.closest('[data-quill]');
    if (penBtn) openPad(penBtn);
  });
})();
