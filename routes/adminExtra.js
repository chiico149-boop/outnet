// Extra admin API: coupons, subscribers, contact inbox, live chat, seller verification, password reset
const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const User = require('../models/User');
const Coupon = require('../models/Coupon');
const Subscriber = require('../models/Subscriber');
const Message = require('../models/Message');
const ChatThread = require('../models/ChatThread');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireAdmin);
const isId = (id) => mongoose.isValidObjectId(id);

// GET /api/admin/summary  - badges for the admin menu
router.get('/summary', async (req, res) => {
  const [chats, messages] = await Promise.all([
    ChatThread.aggregate([{ $group: { _id: null, n: { $sum: '$adminUnread' } } }]),
    Message.countDocuments({ read: false }),
  ]);
  res.set('Cache-Control', 'no-store');
  res.json({ unreadChats: chats[0]?.n || 0, unreadMessages: messages });
});

// ---------------- Customers (buyer accounts) ----------------
router.get('/customers', async (req, res) => {
  const Order = require('../models/Order');
  const customers = await User.find({ role: 'customer' }).sort({ createdAt: -1 }).limit(500).lean();
  const counts = await Order.aggregate([{ $match: { customer: { $in: customers.map((c) => c._id) } } }, { $group: { _id: '$customer', n: { $sum: 1 }, spent: { $sum: '$total' } } }]);
  const map = Object.fromEntries(counts.map((c) => [String(c._id), c]));
  res.json(customers.map((c) => ({ _id: c._id, name: c.name, email: c.email, phone: c.phone, status: c.status, createdAt: c.createdAt, lastLogin: c.lastLogin, orders: map[String(c._id)]?.n || 0, spent: map[String(c._id)]?.spent || 0 })));
});

router.post('/customers/:id/block', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Not found' });
  await User.updateOne({ _id: req.params.id, role: 'customer' }, { status: req.body.blocked === false ? 'active' : 'blocked' });
  res.json({ ok: true });
});

// ---------------- Coupons ----------------
router.get('/coupons', async (req, res) => res.json(await Coupon.find().sort({ createdAt: -1 }).lean()));

router.post('/coupons', async (req, res) => {
  const code = Coupon.normalize(req.body.code);
  const percent = parseInt(req.body.percent, 10);
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return res.status(400).json({ message: 'Code: 3-30 letters/numbers (e.g. SUMMER20)' });
  if (!(percent >= 1 && percent <= 90)) return res.status(400).json({ message: 'Discount must be between 1% and 90%' });
  const doc = { code, percent, active: true };
  if (req.body.expiresAt) {
    const d = new Date(req.body.expiresAt);
    if (isNaN(d)) return res.status(400).json({ message: 'Invalid expiry date' });
    d.setHours(23, 59, 59, 0);
    doc.expiresAt = d;
  }
  if (req.body.maxUses) doc.maxUses = Math.max(1, parseInt(req.body.maxUses, 10) || 1);
  try {
    res.status(201).json(await Coupon.create(doc));
  } catch (err) {
    if (err.code === 11000) return res.status(400).json({ message: 'This code already exists' });
    throw err;
  }
});

router.put('/coupons/:id', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Not found' });
  const c = await Coupon.findById(req.params.id);
  if (!c) return res.status(404).json({ message: 'Not found' });
  if (req.body.active !== undefined) c.active = !!req.body.active;
  await c.save();
  res.json(c);
});

router.delete('/coupons/:id', async (req, res) => {
  if (isId(req.params.id)) await Coupon.deleteOne({ _id: req.params.id });
  res.json({ ok: true });
});

// ---------------- Subscribers ----------------
router.get('/subscribers', async (req, res) => res.json(await Subscriber.find().sort({ createdAt: -1 }).limit(5000).lean()));

router.delete('/subscribers/:id', async (req, res) => {
  if (isId(req.params.id)) await Subscriber.deleteOne({ _id: req.params.id });
  res.json({ ok: true });
});

// ---------------- Contact form inbox ----------------
router.get('/messages', async (req, res) => res.json(await Message.find().sort({ createdAt: -1 }).limit(300).lean()));

router.post('/messages/:id/read', async (req, res) => {
  if (isId(req.params.id)) await Message.updateOne({ _id: req.params.id }, { read: req.body.read !== false });
  res.json({ ok: true });
});

router.delete('/messages/:id', async (req, res) => {
  if (isId(req.params.id)) await Message.deleteOne({ _id: req.params.id });
  res.json({ ok: true });
});

// ---------------- Seller verification + password reset ----------------
router.post('/sellers/:id/verify', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Seller not found' });
  const u = await User.findOneAndUpdate({ _id: req.params.id, role: 'seller' }, { verified: req.body.verified !== false }, { new: true });
  if (!u) return res.status(404).json({ message: 'Seller not found' });
  res.json({ ok: true, verified: !!u.verified });
});

// Sets a temporary password and returns it ONCE so the admin can send it to the seller
router.post('/sellers/:id/reset-password', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Seller not found' });
  const temp = crypto.randomBytes(6).toString('base64url').replace(/[-_]/g, 'x').slice(0, 10);
  const u = await User.findOneAndUpdate(
    { _id: req.params.id, role: 'seller' },
    { $set: { password: await bcrypt.hash(temp, 10) }, $unset: { resetTokenHash: 1, resetTokenExpires: 1 } },
    { new: true }
  );
  if (!u) return res.status(404).json({ message: 'Seller not found' });
  res.json({ ok: true, email: u.email, tempPassword: temp });
});

// ---------------- Live chat ----------------
router.get('/chats', async (req, res) => {
  const threads = await ChatThread.find().sort({ lastMessageAt: -1 }).limit(200).lean();
  res.set('Cache-Control', 'no-store');
  res.json(
    threads.map((t) => {
      const last = t.messages[t.messages.length - 1];
      return {
        _id: t._id,
        name: t.name,
        email: t.email,
        status: t.status,
        unread: t.adminUnread || 0,
        count: t.messages.length,
        lastMessageAt: t.lastMessageAt,
        preview: last ? (last.from === 'admin' ? 'You: ' : '') + last.text.slice(0, 90) : '',
      };
    })
  );
});

router.get('/chats/:id', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Chat not found' });
  const t = await ChatThread.findByIdAndUpdate(req.params.id, { adminUnread: 0 }, { new: true }).lean();
  if (!t) return res.status(404).json({ message: 'Chat not found' });
  res.set('Cache-Control', 'no-store');
  res.json({ _id: t._id, name: t.name, email: t.email, status: t.status, page: t.page, createdAt: t.createdAt, messages: t.messages });
});

router.post('/chats/:id/reply', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Chat not found' });
  const text = String(req.body.text || '').trim().slice(0, 1500);
  if (!text) return res.status(400).json({ message: 'Type your answer first' });
  const t = await ChatThread.findByIdAndUpdate(
    req.params.id,
    { $push: { messages: { from: 'admin', text, at: new Date() } }, $set: { adminUnread: 0, lastMessageAt: new Date(), status: 'open' } },
    { new: true }
  );
  if (!t) return res.status(404).json({ message: 'Chat not found' });
  res.json({ ok: true, total: t.messages.length });
});

router.post('/chats/:id/close', async (req, res) => {
  if (isId(req.params.id)) await ChatThread.updateOne({ _id: req.params.id }, { status: req.body.closed === false ? 'open' : 'closed' });
  res.json({ ok: true });
});

router.delete('/chats/:id', async (req, res) => {
  if (isId(req.params.id)) await ChatThread.deleteOne({ _id: req.params.id });
  res.json({ ok: true });
});

module.exports = router;
