/* Customer-service & seller support live chat + WhatsApp buttons (loaded by TOF.renderLayout) */
(() => {
  if (window.__tofChat) return;
  window.__tofChat = true;
  const { esc, api, toast } = TOF;

  // Secret visitor id kept in the browser (identifies anonymous visitor conversations)
  let vid = localStorage.getItem('tof_chat_vid');
  if (!vid || vid.length < 24) {
    const a = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(a);
    vid = [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('tof_chat_vid', vid);
  }

  let mode = 'visitor';
  let sellerUnread = 0;
  let lastNotifiedUnread = 0;
  const state = {
    open: false,
    seen: parseInt(localStorage.getItem('tof_chat_seen') || '0', 10) || 0,
    exists: localStorage.getItem('tof_chat_has') === '1',
    msgs: [],
    timer: null,
    sending: false,
    file: null,
    previewUrl: '',
  };

  const stack = document.createElement('div');
  stack.className = 'fab-stack';
  stack.innerHTML = `
    <a class="fab fab-wa hidden" id="wa-fab" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">
      <svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.4.1-.6l.4-.5c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5-.1-.1-.7-1.6-.9-2.2-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.1.2 2.1 3.2 5.1 4.5 2.5 1 3 .8 3.6.7.6-.1 1.7-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.3zM12 2a10 10 0 0 0-8.6 15L2 22l5.2-1.4A10 10 0 1 0 12 2zm0 18.2c-1.5 0-2.9-.4-4.2-1.2l-.3-.2-3.1.8.8-3-.2-.3A8.2 8.2 0 1 1 12 20.2z"/></svg>
    </a>
    <button class="fab fab-chat" id="chat-fab" aria-label="Open THE OUT FIT support chat">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="ic-chat"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01" stroke-width="2.4"/></svg>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class="ic-x"><path d="M18 6 6 18M6 6l12 12"/></svg>
      <span class="fab-dot hidden" id="chat-dot">0</span>
    </button>`;
  document.body.appendChild(stack);

  const panel = document.createElement('div');
  panel.className = 'chat-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'THE OUT FIT support chat');
  panel.innerHTML = `
    <div class="chat-head">
      <div class="chat-av">T</div>
      <div class="grow"><strong id="chat-head-title">THE OUT FIT</strong><span id="chat-head-sub"><i class="online-dot"></i> We usually reply within minutes</span></div>
      <button class="icon-btn" id="chat-close" aria-label="Close chat" style="width:34px;height:34px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
    </div>
    <div class="chat-body" id="chat-body"></div>
    <form class="chat-form" id="chat-form" autocomplete="off">
      <div class="chat-intro" id="chat-intro">
        <input class="input" id="chat-name" placeholder="Your name *" maxlength="80">
        <input class="input" id="chat-email" type="email" placeholder="Email (optional, for replies)" maxlength="160">
      </div>
      <div class="chat-preview hidden" id="chat-preview">
        <img id="chat-prev-img" alt="Selected attachment">
        <span class="hint" id="chat-prev-name"></span>
        <button type="button" class="icon-btn" id="chat-prev-rm" aria-label="Remove image" style="width:26px;height:26px">×</button>
      </div>
      <div class="chat-row">
        <label class="chat-attach" title="Upload image" aria-label="Upload image">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
          <input type="file" id="chat-file" accept="image/*" hidden>
        </label>
        <input class="input" id="chat-text" placeholder="Type your message…" maxlength="1500">
        <button class="chat-send" id="chat-send" aria-label="Send"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6l-.1 6.5L15 12 3.3 13.9z"/></svg></button>
      </div>
    </form>`;
  document.body.appendChild(panel);

  const $ = (s) => panel.querySelector(s);
  const body = $('#chat-body');
  const timeOf = (d) => new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  function playRing() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const notes = [880, 1174.66];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = ctx.currentTime + idx * 0.13;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.07, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.2);
      });
      setTimeout(() => ctx.close().catch(() => {}), 700);
    } catch {}
  }

  function clearAttachment() {
    state.file = null;
    if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
    state.previewUrl = '';
    $('#chat-file').value = '';
    $('#chat-preview').classList.add('hidden');
  }

  function render() {
    const greeting =
      mode === 'seller'
        ? `<div class="msg them"><div class="bubble">Hi 👋 Welcome to THE OUT FIT! Support updates and messages for your store appear right here. You can also send images anytime.</div></div>`
        : `<div class="msg them"><div class="bubble">Hi 👋 Welcome to THE OUT FIT! How can we help you today? Ask us about products, store verification, orders, or payments. You can also send images here.</div></div>`;
    body.innerHTML =
      greeting +
      state.msgs
        .map((m) => {
          const isIncoming = m.from === 'admin';
          const imgHtml = m.image ? `<a href="${esc(m.image)}" target="_blank" rel="noopener"><img class="chat-img" src="${esc(m.image)}" alt="Attachment" loading="lazy"></a>` : '';
          const txtHtml = m.text ? `<div>${esc(m.text).replace(/\n/g, '<br>')}</div>` : '';
          return `<div class="msg ${isIncoming ? 'them' : 'me'}"><div class="bubble">${imgHtml}${txtHtml}</div><span class="t">${isIncoming ? 'THE OUT FIT · ' : ''}${m.at ? timeOf(m.at) : ''}</span></div>`;
        })
        .join('');
    body.scrollTop = body.scrollHeight;
    $('#chat-intro').style.display = mode === 'seller' || state.exists || state.msgs.length ? 'none' : 'grid';
    if (state.exists && mode !== 'seller') $('#chat-name').value = localStorage.getItem('tof_chat_name') || '';
  }

  function unreadCount() {
    if (mode === 'seller') return sellerUnread;
    return state.msgs.filter((m, i) => m.from === 'admin' && i >= state.seen).length;
  }

  function updateDot() {
    const n = state.open ? 0 : unreadCount();
    const dot = document.getElementById('chat-dot');
    const fab = document.getElementById('chat-fab');
    dot.textContent = n > 9 ? '9+' : n;
    dot.classList.toggle('hidden', !n);
    if (fab) fab.classList.toggle('has-unread', n > 0);
  }

  function notifyIncoming(count) {
    if (state.open) {
      lastNotifiedUnread = 0;
      return;
    }
    if (count > lastNotifiedUnread) {
      playRing();
      toast('New message from THE OUT FIT', 'info');
    }
    lastNotifiedUnread = count;
  }

  function markSeen() {
    if (mode === 'seller') {
      sellerUnread = 0;
      lastNotifiedUnread = 0;
    } else {
      state.seen = state.msgs.length;
      localStorage.setItem('tof_chat_seen', String(state.seen));
      lastNotifiedUnread = 0;
    }
    updateDot();
  }

  const sessionReady = TOF.getSession()
    .then((s) => {
      if (s && s.seller) {
        mode = 'seller';
        state.exists = true;
        $('#chat-head-title').textContent = 'THE OUT FIT';
        $('#chat-head-sub').innerHTML = '<i class="online-dot"></i> Official Support · Usually replies within minutes';
      }
      return s;
    })
    .catch(() => null);

  async function poll() {
    await sessionReady;
    if (mode === 'seller') {
      try {
        const d = await api('/api/seller/messages' + (state.open ? '?read=1' : ''));
        const nextMsgs = d.messages || [];
        const prevLen = state.msgs.length;
        state.msgs = nextMsgs;
        sellerUnread = state.open ? 0 : Number(d.unread || 0);
        if (state.open) {
          if (nextMsgs.length !== prevLen) render();
          markSeen();
        } else {
          updateDot();
          notifyIncoming(sellerUnread);
        }
      } catch {}
      return;
    }

    if (!state.exists && !state.open) return;
    try {
      const r = await fetch(`/api/chat/poll?vid=${vid}&after=${state.msgs.length}`, { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      if (d.exists) {
        state.exists = true;
        localStorage.setItem('tof_chat_has', '1');
        if (d.messages.length) {
          state.msgs.push(...d.messages);
          if (state.open) {
            render();
            markSeen();
          } else {
            updateDot();
            notifyIncoming(unreadCount());
          }
        }
      }
    } catch {}
  }

  function schedule() {
    clearTimeout(state.timer);
    const delay =
      mode === 'seller'
        ? document.hidden
          ? 25000
          : state.open
            ? 4000
            : 10000
        : document.hidden
          ? 30000
          : state.open
            ? 4000
            : state.exists
              ? 20000
              : 0;
    if (delay) {
      state.timer = setTimeout(async () => {
        await poll();
        schedule();
      }, delay);
    }
  }

  async function openPanel(open) {
    await sessionReady;
    state.open = open;
    panel.classList.toggle('open', open);
    stack.classList.toggle('chat-open', open);
    if (open) {
      if (mode === 'seller' || (state.exists && !state.msgs.length)) await poll();
      render();
      markSeen();
      setTimeout(() => (mode === 'seller' || state.exists ? $('#chat-text') : $('#chat-name')).focus(), 250);
    } else {
      updateDot();
    }
    schedule();
  }

  document.getElementById('chat-fab').addEventListener('click', () => openPanel(!state.open));
  $('#chat-close').addEventListener('click', () => openPanel(false));
  document.addEventListener('keydown', (e) => e.key === 'Escape' && state.open && openPanel(false));
  document.addEventListener('visibilitychange', schedule);

  $('#chat-file').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast('Please choose an image file', 'error');
    const compressed = await TOF.compressImage(f, 1200, 0.82);
    clearAttachment();
    state.file = compressed;
    state.previewUrl = URL.createObjectURL(compressed);
    $('#chat-prev-img').src = state.previewUrl;
    $('#chat-prev-name').textContent = f.name;
    $('#chat-preview').classList.remove('hidden');
  });
  $('#chat-prev-rm').addEventListener('click', clearAttachment);

  $('#chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await sessionReady;
    if (state.sending) return;
    const input = $('#chat-text');
    const text = input.value.trim();
    const file = state.file;
    if (!text && !file) return;

    if (mode !== 'seller') {
      const name = $('#chat-name').value.trim();
      if (!state.exists && name.length < 2) {
        toast('Please enter your name to start the chat', 'error');
        return $('#chat-name').focus();
      }
    }

    state.sending = true;
    $('#chat-send').disabled = true;
    try {
      let res;
      if (mode === 'seller') {
        if (file) {
          const fd = new FormData();
          fd.append('text', text);
          fd.append('image', file);
          res = await api('/api/seller/messages', { method: 'POST', body: fd });
        } else {
          res = await api('/api/seller/messages', { method: 'POST', body: { text } });
        }
        input.value = '';
        clearAttachment();
        await poll();
        render();
        markSeen();
      } else {
        const name = $('#chat-name').value.trim();
        if (file) {
          const fd = new FormData();
          fd.append('vid', vid);
          fd.append('text', text);
          fd.append('name', name);
          fd.append('email', $('#chat-email').value.trim());
          fd.append('page', location.pathname + location.search);
          fd.append('website', '');
          fd.append('image', file);
          res = await api('/api/chat/send', { method: 'POST', body: fd });
        } else {
          res = await api('/api/chat/send', {
            method: 'POST',
            body: { vid, text, name, email: $('#chat-email').value.trim(), page: location.pathname + location.search, website: '' },
          });
        }
        if (name) localStorage.setItem('tof_chat_name', name);
        state.exists = true;
        localStorage.setItem('tof_chat_has', '1');
        state.msgs.push({ from: 'visitor', text, image: res.image || '', at: new Date().toISOString() });
        input.value = '';
        clearAttachment();
        render();
        markSeen();
      }
      schedule();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      state.sending = false;
      $('#chat-send').disabled = false;
      input.focus();
    }
  });

  window.TOFChat = {
    open(prefill = {}) {
      if (prefill.name && !$('#chat-name').value) $('#chat-name').value = prefill.name;
      if (prefill.email && !$('#chat-email').value) $('#chat-email').value = prefill.email;
      if (prefill.text && !$('#chat-text').value) $('#chat-text').value = prefill.text;
      openPanel(true);
    },
  };

  // WhatsApp button (only when the owner configured WHATSAPP_NUMBER)
  fetch('/api/site-config')
    .then((r) => r.json())
    .then((c) => {
      if (c.whatsapp) {
        const a = document.getElementById('wa-fab');
        a.href = `https://wa.me/${c.whatsapp}?text=${encodeURIComponent('Hello THE OUT FIT, I need help with...')}`;
        a.classList.remove('hidden');
      }
    })
    .catch(() => {});

  // Check immediately on load for logged-in sellers or returning visitors
  sessionReady.then(() => {
    if (mode === 'seller' || state.exists) {
      poll().then(() => {
        updateDot();
        schedule();
      });
    }
  });
})();
