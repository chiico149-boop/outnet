// Customer (buyer) accounts: sign up, log in, profile, order history. Completely separate from seller accounts.
const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Order = require('../models/Order');
const { CUSTOMER_COOKIE, signToken, setAuthCookie, requireCustomer } = require('../middleware/auth');
const { validEmail } = require('../utils/payments');
const rateLimit = require('../middleware/rateLimit');

const router = express.Router();
const clean = (v, n) => String(v || '').trim().slice(0, n);

function dto(u) {
  return {
    _id: u._id,
    name: u.name,
    email: u.email,
    phone: u.phone || '',
    address: {
      line: u.address?.line || '',
      city: u.address?.city || '',
      zip: u.address?.zip || '',
      country: u.address?.country || u.country || '',
    },
    createdAt: u.createdAt,
  };
}

const MAX_FAILS = 5;

// POST /api/customer/signup { name, email, password }
router.post('/signup', async (req, res) => {
  try {
    const name = clean(req.body.name, 80);
    const email = clean(req.body.email, 160).toLowerCase();
    const password = String(req.body.password || '');
    if (name.length < 2) return res.status(400).json({ message: 'Please enter your full name' });
    if (!validEmail(email)) return res.status(400).json({ message: 'Please enter a valid email' });
    if (password.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters' });

    const ipKey = 'signup:' + rateLimit.clientIp(req);
    const wait = await rateLimit.lockedFor(ipKey);
    if (wait) return res.status(429).json({ message: `Too many sign-ups from your network. Try again in ${rateLimit.minutes(wait)} min.` });
    await rateLimit.hit(ipKey, 15);

    if (await User.exists({ email })) return res.status(409).json({ message: 'An account with this email already exists. Try signing in instead.' });
    const user = await User.create({ name, email, password: await bcrypt.hash(password, 10), role: 'customer' });
    setAuthCookie(res, CUSTOMER_COOKIE, signToken(user));
    res.status(201).json({ user: dto(user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Sign up failed' });
  }
});

// POST /api/customer/login { email, password }
router.post('/login', async (req, res) => {
  try {
    const email = clean(req.body.email, 160).toLowerCase();
    const key = `login:c:${rateLimit.clientIp(req)}:${email}`;
    const wait = await rateLimit.lockedFor(key);
    if (wait) return res.status(429).json({ message: `Too many failed attempts. Login is locked for ${rateLimit.minutes(wait)} min.`, locked: true });

    const user = await User.findOne({ email }).select('+password');
    const good = user && (await bcrypt.compare(String(req.body.password || ''), user.password));
    if (!good) {
      const r = await rateLimit.hit(key, MAX_FAILS);
      if (r.locked) return res.status(429).json({ message: 'Too many failed attempts. Login is locked for 15 minutes.', locked: true });
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    if (user.role === 'seller') return res.status(403).json({ message: 'This is a seller account. Please use "Seller login" instead.', seller: true });
    if (user.role !== 'customer') return res.status(401).json({ message: 'Invalid email or password' });
    if (user.status === 'blocked') return res.status(403).json({ message: 'Your account has been blocked. Contact support.' });
    await rateLimit.reset(key);
    user.lastLogin = new Date();
    await user.save();
    setAuthCookie(res, CUSTOMER_COOKIE, signToken(user));
    res.json({ user: dto(user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Login failed' });
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie(CUSTOMER_COOKIE);
  res.json({ ok: true });
});

router.get('/me', requireCustomer, (req, res) => res.json({ user: dto(req.user) }));

// PUT /api/customer/profile
router.put('/profile', requireCustomer, async (req, res) => {
  const u = req.user;
  const b = req.body;
  if (b.name !== undefined) {
    const n = clean(b.name, 80);
    if (n.length < 2) return res.status(400).json({ message: 'Please enter your name' });
    u.name = n;
  }
  if (b.phone !== undefined) u.phone = clean(b.phone, 30);
  if (b.address && typeof b.address === 'object') {
    u.address = {
      line: clean(b.address.line, 300),
      city: clean(b.address.city, 100),
      zip: clean(b.address.zip, 20),
      country: clean(b.address.country, 80),
    };
  }
  await u.save();
  res.json({ user: dto(u) });
});

// PUT /api/customer/password { current, next }
router.put('/password', requireCustomer, async (req, res) => {
  const u = await User.findById(req.user._id).select('+password');
  if (!(await bcrypt.compare(String(req.body.current || ''), u.password))) return res.status(400).json({ message: 'Current password is wrong' });
  const next = String(req.body.next || '');
  if (next.length < 6) return res.status(400).json({ message: 'New password must be at least 6 characters' });
  u.password = await bcrypt.hash(next, 10);
  await u.save();
  res.json({ ok: true });
});

function orderDTO(o) {
  return {
    _id: o._id,
    orderNumber: o.orderNumber,
    status: o.status,
    createdAt: o.createdAt,
    total: o.total,
    discount: o.discount || 0,
    paymentMethod: o.paymentMethod,
    email: o.buyer?.email,
    items: o.items.map((i) => ({ product: i.product, title: i.title, image: i.image, price: i.price, qty: i.qty, size: i.size })),
  };
}

// GET /api/customer/orders
router.get('/orders', requireCustomer, async (req, res) => {
  const orders = await Order.find({ customer: req.user._id }).sort({ createdAt: -1 }).limit(100).lean();
  res.json(orders.map(orderDTO));
});

// POST /api/customer/orders/claim { number, email }  -> attach an order placed as a guest to this account
router.post('/orders/claim', requireCustomer, async (req, res) => {
  const number = clean(req.body.number, 40).toUpperCase();
  const email = clean(req.body.email, 160).toLowerCase();
  const key = 'claim:' + req.user._id;
  const wait = await rateLimit.lockedFor(key);
  if (wait) return res.status(429).json({ message: `Too many attempts. Try again in ${rateLimit.minutes(wait)} min.` });
  const order = await Order.findOne({ orderNumber: number });
  if (!order || String(order.buyer?.email || '').toLowerCase() !== email) {
    await rateLimit.hit(key, 10);
    return res.status(404).json({ message: 'No order found with this number and email' });
  }
  if (order.customer && String(order.customer) !== String(req.user._id)) return res.status(409).json({ message: 'This order already belongs to another account' });
  order.customer = req.user._id;
  await order.save();
  res.json({ ok: true, order: orderDTO(order) });
});

module.exports = router;
module.exports.dto = dto;
