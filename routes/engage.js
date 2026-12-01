// Public engagement API: site config, discount codes, newsletter, contact form
const express = require('express');
const Coupon = require('../models/Coupon');
const Subscriber = require('../models/Subscriber');
const Message = require('../models/Message');
const { validEmail, depositAddresses, depositNetworks } = require('../utils/payments');
const mailer = require('../utils/mailer');
const rateLimit = require('../middleware/rateLimit');

const router = express.Router();

const WELCOME_CODE = () => (process.env.NEWSLETTER_COUPON || 'WELCOME10').toUpperCase();

// GET /api/site-config  - public settings used by every page (WhatsApp button, payments, shipping)
router.get('/site-config', (req, res) => {
  const all = depositAddresses();
  const usdt = {};
  for (const n of depositNetworks()) usdt[n] = all[n];
  res.set('Cache-Control', 'public, max-age=300');
  res.json({
    whatsapp: String(process.env.WHATSAPP_NUMBER || '').replace(/\D/g, ''),
    usdt,
    paypalReceiver: process.env.PAYPAL_RECEIVER_EMAIL || '',
    shippingFee: 9.9,
    freeShippingOver: 150,
  });
});

// POST /api/coupons/validate { code, subtotal? }  -> { code, percent, discount? }
router.post('/coupons/validate', async (req, res) => {
  const { coupon, error } = await Coupon.check(req.body.code);
  if (error) return res.status(400).json({ message: error });
  const out = { ok: true, code: coupon.code, percent: coupon.percent };
  const sub = Number(req.body.subtotal);
  if (sub > 0) out.discount = Math.round(((sub * coupon.percent) / 100) * 100) / 100;
  res.json(out);
});

// POST /api/newsletter { email }  -> stores the subscriber and returns the welcome discount code
router.post('/newsletter', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!validEmail(email) || email.length > 160) return res.status(400).json({ message: 'Please enter a valid email address' });
  const code = WELCOME_CODE();
  // Make sure the welcome code exists (databases seeded before this feature don't have it)
  await Coupon.updateOne({ code }, { $setOnInsert: { code, percent: 10, active: true } }, { upsert: true }).catch(() => {});
  let already = false;
  try {
    await Subscriber.create({ email, source: String(req.body.source || 'home').slice(0, 40) });
  } catch (err) {
    if (err.code !== 11000) throw err;
    already = true;
  }
  res.status(already ? 200 : 201).json({
    ok: true,
    already,
    code,
    message: already ? "You're already on the list — here's your code again." : 'Welcome to THE OUT FIT list!',
  });
});

// POST /api/contact { name, email, subject, message, website(honeypot) }
router.post('/contact', async (req, res) => {
  const { name, email, subject, message, website } = req.body;
  // Honeypot: bots fill every field. Pretend success, store nothing.
  if (website) return res.status(201).json({ ok: true, message: "Thanks! We'll get back to you within 24 hours." });

  const n = String(name || '').trim();
  const e = String(email || '').trim().toLowerCase();
  const s = String(subject || '').trim();
  const m = String(message || '').trim();
  if (n.length < 2 || n.length > 80) return res.status(400).json({ message: 'Please enter your name (2–80 characters)' });
  if (!validEmail(e) || e.length > 160) return res.status(400).json({ message: 'Please enter a valid email address' });
  if (s.length > 150) return res.status(400).json({ message: 'Subject is too long (max 150 characters)' });
  if (m.length < 10) return res.status(400).json({ message: 'Please write a message (at least 10 characters)' });
  if (m.length > 5000) return res.status(400).json({ message: 'Message is too long (max 5000 characters)' });

  const ip = rateLimit.clientIp(req);
  const key = 'contact:' + ip;
  const wait = await rateLimit.lockedFor(key);
  if (wait) return res.status(429).json({ message: `You've sent several messages already. Please try again in ${rateLimit.minutes(wait)} min.` });
  await rateLimit.hit(key, 5);

  const msg = await Message.create({ name: n, email: e, subject: s, message: m, ip });
  await mailer.contactNotice(msg);
  res.status(201).json({ ok: true, message: "Thanks! We'll get back to you within 24 hours." });
});

module.exports = router;
