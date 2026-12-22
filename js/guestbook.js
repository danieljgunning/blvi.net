// the guestbook, and the quill for answering it by hand (visit /#quill)
const SUPA_URL = 'https://ptyyyhuuccnojxosnjuf.supabase.co';
const SUPA_KEY = 'sb_publishable_K7NFAi3YjR9w7f6DOf3JSA_FKcOXiOp';
const API = `${SUPA_URL}/rest/v1/messages`;
const HDR = { 'Content-Type': 'application/json', 'apikey': SUPA_KEY, 'Authorization': `Bearer ${SUPA_KEY}` };
const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

// owner session for handwritten replies — set by the quill sign-in below.
// real security lives in supabase row level security: the public key can
// read and sign, but only an authenticated session may write a reply.
let quillToken = sessionStorage.getItem('quill_token') || null;

// scans a canvas for the bounding box of its inked (non-transparent)
// pixels and returns a new canvas cropped to just that box, padded a
// few px on each side — or null if nothing was drawn. shared by the
// quill's own trim-on-save and by the one-time upgrade of legacy
// full-canvas replies below.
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

async function loadMessages() {
  try {
    const data = await fetch(`${API}?select=id,name,message,reply&order=created_at.desc`, { headers: HDR }).then(r => { if (!r.ok) throw new Error(`guestbook unreachable (${r.status})`); return r.json(); });
    const box = document.getElementById('gb-messages');
    box.innerHTML = data.length
      ? data.map((m,i) => {
          // replies are stored either as a bare data-url (older full-canvas
          // format) or as json carrying the trimmed ink plus where on the
          // comment it was written
          let ink = null;
          if (typeof m.reply === 'string' && m.reply.startsWith('data:image/')) {
            ink = { full: true, img: m.reply };
          } else if (typeof m.reply === 'string' && m.reply.startsWith('{')) {
            try {
              const p = JSON.parse(m.reply);
              const nums = [p.cw, p.ch, p.bx, p.by, p.bw, p.bh].map(Number);
              if (typeof p.img === 'string' && p.img.startsWith('data:image/') && nums.every(isFinite) && nums[0] > 0 && nums[1] > 0) {
                ink = { img: p.img, cw: nums[0], ch: nums[1], bx: nums[2], by: nums[3], bw: nums[4], bh: nums[5] };
              }
            } catch(_) {}
          }
          const hasInk = !!ink;
          let reply = '', room = '';   // room: how much of the line the handwriting needs
          if (ink && ink.full) {
            reply = `<div class="gb-reply full"><img src="${ink.img}" alt="handwritten reply from blvi"></div>`;
          } else if (ink) {
            // pinned to the right edge rather than left at the stray
            // horizontal offset it happened to be drawn at (bx), which
            // read as lopsided, or centred, which left every reply on
            // its own ragged left edge. a shared right margin lines the
            // replies up with each other and with the form above, and
            // reads as a note in the letter's margin. vertical (t)
            // stays true to where it was written, since that *is*
            // meaningful against the text's lines.
            const t  = (ink.by / ink.ch * 100).toFixed(2);
            const wd = (ink.bw / ink.cw * 100).toFixed(2);
            room = ` style="--ink:${wd}%"`;
            reply = `<div class="gb-reply v2" style="aspect-ratio:${ink.cw.toFixed(1)}/${ink.ch.toFixed(1)}"><img src="${ink.img}" style="top:${t}%;width:${wd}%" alt="handwritten reply from blvi"></div>`;
          }
          const tools = quillToken
            ? `<div class="quill-tools"><button class="quill-btn" data-quill="${m.id}">${hasInk ? 'redraw' : 'reply with the quill'}</button>${hasInk ? `<button class="quill-btn" data-erase="${m.id}">erase</button>` : ''}</div>`
            : '';
          return `<div class="guestbook-message"${room}><div class="guestbook-message-name">${esc(m.name)}</div><div class="guestbook-message-text">${esc(m.message)}</div>${reply}${tools}</div>`;
        }).join('')
      : '';

    // older full-canvas replies carry their ink somewhere inside a big
    // transparent canvas. trim them in the browser and convert to the
    // positioned format, so they overlay correctly on wide screens and
    // stack as just the handwriting on narrow ones.
    box.querySelectorAll('.gb-reply.full img').forEach(img => {
      const convert = () => {
        const iw = img.naturalWidth, ih = img.naturalHeight;
        if (!iw || !ih) return;
        const c = document.createElement('canvas');
        c.width = iw; c.height = ih;
        c.getContext('2d').drawImage(img, 0, 0);
        let t;
        try { t = trimToInk(c, 3); } catch(_) { return; }
        if (!t) return;   // blank drawing — leave as-is
        const wrap = img.closest('.gb-reply');
        wrap.classList.remove('full');
        wrap.classList.add('v2');
        wrap.style.aspectRatio = `${iw}/${ih}`;
        // pinned right, dropping the offset it was drawn at (minX) —
        // see the same note on the JSON v2 branch above; vertical
        // (minY) stays true to where it was written.
        img.style.top   = (t.minY / ih * 100).toFixed(2) + '%';
        img.style.width = (t.tw / iw * 100).toFixed(2) + '%';
        wrap.closest('.guestbook-message').style.setProperty('--ink', img.style.width);
        img.src = t.canvas.toDataURL('image/png');
      };
      if (img.complete) convert();
      else img.addEventListener('load', convert, { once: true });
    });
  } catch(e) { console.error(e); }
}

async function submitMessage(e) {
  e.preventDefault();
  const $ = id => document.getElementById(id), btn = $('gb-submit'), note = $('gb-note');
  const name = $('gb-name').value.trim(), msg = $('gb-message').value.trim();
  if (!name || !msg) return;
  btn.disabled = true; note.textContent = 'sending';
  try {
    const r = await fetch(API, { method: 'POST', headers: { ...HDR, Prefer: 'return=minimal' }, body: JSON.stringify({ name, message: msg }) });
    if (!r.ok) throw new Error(`message rejected (${r.status})`);
    $('gb-name').value = $('gb-message').value = '';
    note.textContent = 'sent';
    if (window.World) for (let i = 0; i < 4; i++) setTimeout(() => World.ripple((Math.random() - 0.5) * 5, World.z - 6 - i * 3, 1.8), i * 220);
    await loadMessages();
  } catch (err) {
    console.error(err);
    note.textContent = "couldn't send that just now. your message is still here.";
  }
  btn.disabled = false;
}
document.getElementById('gb-form').addEventListener('submit', submitMessage);
loadMessages();

// ── the quill — sign in at #quill, then handwrite replies in ink ──
(function () {
  const AUTH = `${SUPA_URL}/auth/v1`;

  // ── sign-in panel, revealed only by visiting the page with #quill ──
  function showLogin() {
    if (document.getElementById('quill-login')) return;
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

    const inBtn  = document.getElementById('quill-in');
    const outBtn = document.getElementById('quill-out');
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
  function closeLogin() {
    const panel = document.getElementById('quill-login');
    if (panel) panel.remove();
  }
  if (location.hash === '#quill') showLogin();
  window.addEventListener('hashchange', () => { if (location.hash === '#quill') showLogin(); });

  async function signIn() {
    const email = document.getElementById('quill-email').value.trim();
    const pass  = document.getElementById('quill-pass').value;
    const btn   = document.getElementById('quill-in');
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
        closeLogin();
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
    const msgEl = btn.closest('.guestbook-message');
    const id = btn.dataset.quill;

    // writing happens directly over the comment: hide any existing ink
    // and this message's tool row, and size the canvas to end exactly
    // at the bottom of the comment text
    const oldInk   = msgEl.querySelector('.gb-reply');
    const rowTools = btn.closest('.quill-tools');
    if (oldInk)   oldInk.style.display   = 'none';
    if (rowTools) rowTools.style.display = 'none';
    const txt = msgEl.querySelector('.guestbook-message-text');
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
  document.getElementById('gb-messages').addEventListener('click', e => {
    const eraseBtn = e.target.closest('[data-erase]');
    if (eraseBtn) { saveReply(eraseBtn.dataset.erase, null); return; }
    const penBtn = e.target.closest('[data-quill]');
    if (penBtn) openPad(penBtn);
  });
})();
