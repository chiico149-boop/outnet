// Public live-chat API (visitors). Admin side lives in routes/adminExtra.js
const express = require('express');
const ChatThread = require('../models/ChatThread');
const rateLimit = require('../middleware/rateLimit');
const mailer = require('../utils/mailer');
const { validEmail } = require('../utils/payments');

const router = express.Router();
const VID = /^[A-Za-z0-9_-]{24,64}$/;
const MAX_MESSAGES = 400;

const clean = (v, n) => String(v || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, n);

// POST /api/chat/send { vid, text, name?, email?, page?, website(honeypot) }
router.post('/send', async (req, res) => {
  const { vid, website } = req.body;
  if (website) return res.json({ ok: true, total: 0 }); // bot
  if (!VID.test(String(vid || ''))) return res.status(400).json({ message: 'Chat session invalid. Please refresh the page.' });
  const text = clean(req.body.text, 1000);
  if (!text) return res.status(400).json({ message: 'Please type a message' });

  const ip = rateLimit.clientIp(req);
  for (const [key, max] of [['chat:' + vid, 40], ['chatip:' + ip, 120]]) {
    const wait = await rateLimit.lockedFor(key);
    if (wait) return res.status(429).json({ message: `You are sending messages too fast. Please wait ${rateLimit.minutes(wait)} min.` });
    await rateLimit.hit(key, max);
  }

  let thread = await ChatThread.findOne({ vid });
  const isNew = !thread;
  if (!thread) {
    const name = clean(req.body.name, 80);
    if (name.length < 2) return res.status(400).json({ message: 'Please enter your name to start the chat' });
    const email = clean(req.body.email, 160).toLowerCase();
    if (email && !validEmail(email)) return res.status(400).json({ message: 'Please enter a valid email (or leave it empty)' });
    thread = new ChatThread({ vid, name, email, ip, page: clean(req.body.page, 200) });
  }
  thread.messages.push({ from: 'visitor', text });
  if (thread.messages.length > MAX_MESSAGES) thread.messages = thread.messages.slice(-MAX_MESSAGES);
  thread.adminUnread += 1;
  thread.status = 'open';
  thread.lastMessageAt = new Date();
  await thread.save();

  if (isNew && process.env.ADMIN_EMAIL) {
    mailer.safe(() =>
      mailer.send({
        to: process.env.ADMIN_EMAIL,
        subject: `New live chat from ${thread.name}`,
        html: mailer.layout('New live chat', `<p style="font-size:15px"><strong>${thread.name.replace(/</g, '&lt;')}</strong> says:</p><div style="background:#faf6f0;border-radius:10px;padding:16px;white-space:pre-wrap">${text.replace(/</g, '&lt;')}</div><p style="font-size:13px;color:#8a8178">Answer from the admin panel → Live chat.</p>`),
        text: `${thread.name}: ${text}`,
      })
    );
  }
  res.status(201).json({ ok: true, total: thread.messages.length });
});

// GET /api/chat/poll?vid=&after=N  -> messages after index N
router.get('/poll', async (req, res) => {
  const vid = String(req.query.vid || '');
  if (!VID.test(vid)) return res.status(400).json({ message: 'Invalid session' });
  const after = Math.max(0, parseInt(req.query.after, 10) || 0);
  const thread = await ChatThread.findOne({ vid }).select('messages status').lean();
  res.set('Cache-Control', 'no-store');
  if (!thread) return res.json({ exists: false, messages: [], total: 0 });
  res.json({
    exists: true,
    status: thread.status,
    total: thread.messages.length,
    messages: thread.messages.slice(after).map((m) => ({ from: m.from, text: m.text, at: m.at })),
  });
});

module.exports = router;
