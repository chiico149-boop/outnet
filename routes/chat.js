// Public live-chat API (visitors). Admin side lives in routes/adminExtra.js
const express = require('express');
const ChatThread = require('../models/ChatThread');
const rateLimit = require('../middleware/rateLimit');
const mailer = require('../utils/mailer');
const { validEmail } = require('../utils/payments');
const upload = require('../middleware/upload');
const { saveImages } = require('../utils/images');

const router = express.Router();
const VID = /^[A-Za-z0-9_-]{24,64}$/;
const MAX_MESSAGES = 400;

const clean = (v, n) => String(v || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, n);

function optionalImage(req, res, next) {
  if (req.is('multipart/form-data')) {
    return upload.single('image')(req, res, (err) => {
      if (err) return res.status(400).json({ message: err.message });
      next();
    });
  }
  next();
}

// POST /api/chat/send { vid, text?, image?, name?, email?, page?, website(honeypot) }
router.post('/send', optionalImage, async (req, res) => {
  const { vid, website } = req.body;
  if (website) return res.json({ ok: true, total: 0 }); // bot
  if (!VID.test(String(vid || ''))) return res.status(400).json({ message: 'Chat session invalid. Please refresh the page.' });
  const text = clean(req.body.text, 1000);
  if (!text && !req.file) return res.status(400).json({ message: 'Please type a message or attach an image' });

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
  let image = '';
  if (req.file) {
    const [url] = await saveImages([req.file]);
    image = url;
  }
  thread.messages.push({ from: 'visitor', text, image });
  if (thread.messages.length > MAX_MESSAGES) thread.messages = thread.messages.slice(-MAX_MESSAGES);
  thread.adminUnread += 1;
  thread.status = 'open';
  thread.lastMessageAt = new Date();
  await thread.save();

  if (isNew && process.env.ADMIN_EMAIL) {
    const preview = text || '[Image attachment]';
    mailer.safe(() =>
      mailer.send({
        to: process.env.ADMIN_EMAIL,
        subject: `New live chat from ${thread.name}`,
        html: mailer.layout('New live chat', `<p style="font-size:15px"><strong>${thread.name.replace(/</g, '&lt;')}</strong> says:</p><div style="background:#faf6f0;border-radius:10px;padding:16px;white-space:pre-wrap">${preview.replace(/</g, '&lt;')}</div><p style="font-size:13px;color:#8a8178">Answer from the admin panel → Live chat.</p>`),
        text: `${thread.name}: ${preview}`,
      })
    );
  }
  res.status(201).json({ ok: true, total: thread.messages.length, image });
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
    messages: thread.messages.slice(after).map((m) => ({ from: m.from, text: m.text || '', image: m.image || '', at: m.at })),
  });
});

module.exports = router;
