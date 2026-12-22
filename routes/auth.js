const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { SELLER_COOKIE, ADMIN_COOKIE, signToken, setAuthCookie, requireSeller } = require('../middleware/auth');
const { validEmail } = require('../utils/payments');
const rateLimit = require('../middleware/rateLimit');
const mailer = require('../utils/mailer');
const upload = require('../middleware/upload');
const { saveImages, deleteImages } = require('../utils/images');

const router = express.Router();

// Login protection: 5 failed tries per IP + account -> locked for 15 minutes (stored in MongoDB)
const MAX_FAILS = 5;
const lockMessage = (ms) => `Too many failed login attempts. For your security, login is locked for ${rateLimit.minutes(ms)} minute${rateLimit.minutes(ms) > 1 ? 's' : ''}. Please try again later.`;

async function guardLogin(key, res) {
  const wait = await rateLimit.lockedFor(key);
  if (wait) {
    res.status(429).json({ message: lockMessage(wait), locked: true });
    return false;
  }
  return true;
}

async function failLogin(key, res, message) {
  const r = await rateLimit.hit(key, MAX_FAILS);
  if (r.locked) return res.status(429).json({ message: lockMessage(rateLimit.WINDOW_MS), locked: true });
  const left = MAX_FAILS - r.count;
  return res.status(401).json({ message: left <= 2 ? `${message}. ${left} attempt${left > 1 ? 's' : ''} left before a 15-minute lock.` : message });
}

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

function sellerDTO(u) {
  return {
    _id: u._id,
    name: u.name,
    email: u.email,
    shopName: u.shopName,
    bio: u.bio,
    avatar: u.avatar,
    phone: u.phone,
    country: u.country,
    balance: u.balance,
    status: u.status,
    flagged: u.flagged,
    verified: !!u.verified,
    metrics: u.metrics || { todaySales: 0, totalSales: 0, todayProfit: 0, totalProfit: 0, followers: 0 },
    payout: u.payout,
    warnings: (u.reports || []).filter((r) => r.byAdmin && !r.resolved).map((r) => ({ reason: r.reason, date: r.createdAt })),
    createdAt: u.createdAt,
  };
}

// POST /api/auth/signup
router.post('/signup', async (req, res) => {
  try {
    const { name, email, password, shopName, country, phone } = req.body;
    if (!name || name.trim().length < 2) return res.status(400).json({ message: 'Please enter your full name' });
    if (!validEmail(email)) return res.status(400).json({ message: 'Please enter a valid email' });
    if (!password || password.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters' });

    const exists = await User.findOne({ email: email.toLowerCase().trim() });
    if (exists) return res.status(409).json({ message: 'An account with this email already exists' });

    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password: await bcrypt.hash(password, 10),
      shopName: (shopName || name).trim(),
      country: country || '',
      phone: phone || '',
      role: 'seller',
    });

    setAuthCookie(res, SELLER_COOKIE, signToken(user));
    res.status(201).json({ user: sellerDTO(user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Signup failed' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const mail = String(email || '').toLowerCase().trim().slice(0, 160);
    const key = `login:s:${rateLimit.clientIp(req)}:${mail}`;
    if (!(await guardLogin(key, res))) return;
    const user = await User.findOne({ email: mail, role: 'seller' }).select('+password');
    if (!user || !(await bcrypt.compare(String(password || ''), user.password))) {
      return failLogin(key, res, 'Invalid email or password');
    }
    if (user.status === 'blocked') return res.status(403).json({ message: 'Your account has been blocked. Contact support.' });
    await rateLimit.reset(key);
    user.lastLogin = new Date();
    await user.save();
    setAuthCookie(res, SELLER_COOKIE, signToken(user));
    res.json({ user: sellerDTO(user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Login failed' });
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie(SELLER_COOKIE);
  res.json({ ok: true });
});

router.get('/me', requireSeller, (req, res) => res.json({ user: sellerDTO(req.user) }));

// PUT /api/auth/profile
router.put('/profile', requireSeller, async (req, res) => {
  const u = req.user;
  const { name, shopName, bio, phone, country, avatar, paypalEmail, usdtNetwork, usdtAddress } = req.body;
  if (name !== undefined) u.name = String(name).slice(0, 80);
  if (shopName !== undefined) u.shopName = String(shopName).slice(0, 80);
  if (bio !== undefined) u.bio = String(bio).slice(0, 500);
  if (phone !== undefined) u.phone = String(phone).slice(0, 30);
  if (country !== undefined) u.country = String(country).slice(0, 60);
  if (avatar !== undefined) u.avatar = String(avatar).slice(0, 300);
  if (paypalEmail !== undefined) u.payout.paypalEmail = String(paypalEmail).slice(0, 120);
  if (usdtNetwork !== undefined) u.payout.usdtNetwork = ['TRC20', 'ERC20', 'BEP20'].includes(usdtNetwork) ? usdtNetwork : '';
  if (usdtAddress !== undefined) u.payout.usdtAddress = String(usdtAddress).slice(0, 120);
  await u.save();
  res.json({ user: sellerDTO(u) });
});

// POST /api/auth/avatar  (upload shop profile photo)
router.post('/avatar', requireSeller, (req, res, next) => {
  upload.single('avatar')(req, res, (err) => {
    if (err) return res.status(400).json({ message: err.message });
    next();
  });
}, async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'Please choose an image file' });
  const [url] = await saveImages([req.file]);
  const old = req.user.avatar;
  req.user.avatar = url;
  await req.user.save();
  if (old && old !== url) deleteImages([old]).catch(() => {});
  res.json({ user: sellerDTO(req.user), avatar: url });
});

// PUT /api/auth/password
router.put('/password', requireSeller, async (req, res) => {
  const { current, next } = req.body;
  const u = await User.findById(req.user._id).select('+password');
  if (!(await bcrypt.compare(current || '', u.password))) return res.status(400).json({ message: 'Current password is wrong' });
  if (!next || next.length < 6) return res.status(400).json({ message: 'New password must be at least 6 characters' });
  u.password = await bcrypt.hash(next, 10);
  await u.save();
  res.json({ ok: true });
});

// ---------- Forgot / reset password ----------
const GENERIC_RESET_MSG = 'If an account exists for this email, we have sent a link to reset your password. It is valid for 1 hour.';

// POST /api/auth/forgot { email }  - always answers with the same generic message
router.post('/forgot', async (req, res) => {
  const email = String(req.body.email || '').toLowerCase().trim().slice(0, 160);
  if (!validEmail(email)) return res.status(400).json({ message: 'Please enter a valid email' });

  const key = 'forgot:' + rateLimit.clientIp(req);
  const wait = await rateLimit.lockedFor(key);
  if (wait) return res.status(429).json({ message: `Too many requests. Please try again in ${rateLimit.minutes(wait)} min.` });
  await rateLimit.hit(key, 5);

  const user = await User.findOne({ email, role: 'seller', status: 'active' });
  if (user) {
    const token = crypto.randomBytes(32).toString('hex');
    await User.updateOne({ _id: user._id }, { resetTokenHash: sha256(token), resetTokenExpires: new Date(Date.now() + 60 * 60 * 1000) });
    const link = `${mailer.siteUrl(req)}/reset-password?token=${token}`;
    await mailer.passwordReset(user, link);
  }
  res.json({ ok: true, message: GENERIC_RESET_MSG });
});

// POST /api/auth/reset { token, password }
router.post('/reset', async (req, res) => {
  const token = String(req.body.token || '');
  const password = String(req.body.password || '');
  if (!/^[a-f0-9]{64}$/.test(token)) return res.status(400).json({ message: 'This reset link is invalid or has expired. Please request a new one.' });
  if (password.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters' });
  // Atomically consume the token (single use)
  const user = await User.findOneAndUpdate(
    { resetTokenHash: sha256(token), resetTokenExpires: { $gt: new Date() }, role: 'seller' },
    { $set: { password: await bcrypt.hash(password, 10) }, $unset: { resetTokenHash: 1, resetTokenExpires: 1 } },
    { new: true }
  );
  if (!user) return res.status(400).json({ message: 'This reset link is invalid or has expired. Please request a new one.' });
  res.json({ ok: true, message: 'Your password has been updated. You can now log in.' });
});

// ---------- Admin auth ----------
router.post('/admin/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const name = String(username || '').toLowerCase().trim().slice(0, 80);
    const key = `login:a:${rateLimit.clientIp(req)}:${name}`;
    if (!(await guardLogin(key, res))) return;
    const admin = await User.findOne({ username: name, role: 'admin' }).select('+password');
    if (!admin || !(await bcrypt.compare(String(password || ''), admin.password))) {
      return failLogin(key, res, 'Invalid credentials');
    }
    await rateLimit.reset(key);
    admin.lastLogin = new Date();
    await admin.save();
    setAuthCookie(res, ADMIN_COOKIE, signToken(admin));
    res.json({ ok: true, name: admin.name });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Login failed' });
  }
});

router.post('/admin/logout', (req, res) => {
  res.clearCookie(ADMIN_COOKIE);
  res.json({ ok: true });
});

module.exports = router;
module.exports.sellerDTO = sellerDTO;
