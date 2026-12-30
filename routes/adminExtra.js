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
const SellerChat = require('../models/SellerChat');
const { requireAdmin } = require('../middleware/auth');
const upload = require('../middleware/upload');
const { saveImages } = require('../utils/images');

const router = express.Router();
router.use(requireAdmin);
const isId = (id) => mongoose.isValidObjectId(id);

// GET /api/admin/summary  - badges for the admin menu
router.get('/summary', async (req, res) => {
  const [chats, messages, sellerChats] = await Promise.all([
    ChatThread.aggregate([{ $group: { _id: null, n: { $sum: '$adminUnread' } } }]),
    Message.countDocuments({ read: false }),
    SellerChat.aggregate([{ $group: { _id: null, n: { $sum: '$adminUnread' } } }]),
  ]);
  res.set('Cache-Control', 'no-store');
  res.json({ unreadChats: chats[0]?.n || 0, unreadMessages: messages, unreadSellerChats: sellerChats[0]?.n || 0 });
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

// PUT /api/admin/sellers/:id/metrics  (update seller sales/profit/followers metrics)
router.put('/sellers/:id/metrics', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Seller not found' });
  const num = (v) => Math.max(0, Number(v) || 0);
  const metrics = {
    todaySales: Math.round(num(req.body.todaySales)),
    totalSales: Math.round(num(req.body.totalSales)),
    todayProfit: Math.round(num(req.body.todayProfit) * 100) / 100,
    totalProfit: Math.round(num(req.body.totalProfit) * 100) / 100,
    followers: Math.round(num(req.body.followers)),
    todayDate: new Date().toISOString().slice(0, 10),
  };
  const u = await User.findOneAndUpdate({ _id: req.params.id, role: 'seller' }, { $set: { metrics } }, { new: true }).select('metrics').lean();
  if (!u) return res.status(404).json({ message: 'Seller not found' });
  res.json({ ok: true, metrics: u.metrics });
});

// ---------------- Order Simulation (20-50 orders per 24h) ----------------
const { DAY_MS, generateOrderBatch, processDueSimulations } = require('../utils/simulator');

router.get('/sim', async (req, res) => {
  await processDueSimulations();
  const sellers = await User.find({ role: 'seller' }).sort({ createdAt: -1 }).select('name shopName email status sim').lean();
  res.json(sellers);
});

router.post('/sellers/:id/sim/start', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Seller not found' });
  if (!(await User.exists({ _id: req.params.id, role: 'seller' }))) return res.status(404).json({ message: 'Seller not found' });
  const min = Math.max(1, Math.min(100, parseInt(req.body.minOrders, 10) || 20));
  const max = Math.max(min, Math.min(100, parseInt(req.body.maxOrders, 10) || 50));
  const minItems = Math.max(1, Math.min(20, parseInt(req.body.minItems, 10) || 1));
  const maxItems = Math.max(minItems, Math.min(20, parseInt(req.body.maxItems, 10) || (req.body.minItems ? minItems : 3)));

  const generated = await generateOrderBatch(req.params.id, min, max, minItems, maxItems);
  if (!generated) {
    return res.status(400).json({ message: 'This seller has no active products listed in their store.' });
  }

  const now = new Date();
  const next = new Date(now.getTime() + DAY_MS);
  const seller = await User.findOneAndUpdate(
    { _id: req.params.id, role: 'seller' },
    {
      $set: {
        'sim.active': true,
        'sim.minOrders': min,
        'sim.maxOrders': max,
        'sim.minItems': minItems,
        'sim.maxItems': maxItems,
        'sim.lastRunAt': now,
        'sim.nextRunAt': next,
      },
      $inc: { 'sim.totalBatches': 1, 'sim.totalOrders': generated },
    },
    { new: true }
  ).select('sim').lean();
  if (!seller) return res.status(404).json({ message: 'Seller not found' });

  res.json({ ok: true, generated, sim: seller.sim, message: `Simulation started — ${generated} orders sent immediately, next batch in 24h.` });
});

router.post('/sellers/:id/sim/stop', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Seller not found' });
  const seller = await User.findOneAndUpdate(
    { _id: req.params.id, role: 'seller' },
    { $set: { 'sim.active': false } },
    { new: true }
  ).select('sim').lean();
  if (!seller) return res.status(404).json({ message: 'Seller not found' });
  res.json({ ok: true, sim: seller.sim, message: 'Order simulation stopped.' });
});

router.post('/sellers/:id/sim/run-now', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Seller not found' });
  const s = await User.findOne({ _id: req.params.id, role: 'seller' }).select('sim').lean();
  if (!s) return res.status(404).json({ message: 'Seller not found' });
  const min = Math.max(1, Math.min(100, parseInt(req.body.minOrders, 10) || s.sim?.minOrders || 20));
  const max = Math.max(min, Math.min(100, parseInt(req.body.maxOrders, 10) || s.sim?.maxOrders || 50));
  const minItems = Math.max(1, Math.min(20, parseInt(req.body.minItems, 10) || s.sim?.minItems || 1));
  const maxItems = Math.max(minItems, Math.min(20, parseInt(req.body.maxItems, 10) || s.sim?.maxItems || minItems));
  const generated = await generateOrderBatch(req.params.id, min, max, minItems, maxItems);
  if (!generated) {
    return res.status(400).json({ message: 'This seller has no active products listed in their store.' });
  }
  const now = new Date();
  const updated = await User.findByIdAndUpdate(
    req.params.id,
    {
      $set: { 'sim.lastRunAt': now, ...(s.sim?.active ? { 'sim.nextRunAt': new Date(now.getTime() + DAY_MS) } : {}) },
      $inc: { 'sim.totalBatches': 1, 'sim.totalOrders': generated },
    },
    { new: true }
  ).select('sim').lean();
  res.json({ ok: true, generated, sim: updated.sim, message: `${generated} new orders sent to seller.` });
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
        preview: last ? (last.from === 'admin' ? 'You: ' : '') + (last.text ? last.text.slice(0, 90) : '[Image]') : '',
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

function optionalAdminImage(req, res, next) {
  if (req.is('multipart/form-data')) {
    return upload.single('image')(req, res, (err) => {
      if (err) return res.status(400).json({ message: err.message });
      next();
    });
  }
  next();
}

router.post('/chats/:id/reply', optionalAdminImage, async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Chat not found' });
  const text = String(req.body.text || '').trim().slice(0, 1500);
  if (!text && !req.file) return res.status(400).json({ message: 'Type your answer or attach an image first' });
  let image = '';
  if (req.file) {
    const [url] = await saveImages([req.file]);
    image = url;
  }
  const t = await ChatThread.findByIdAndUpdate(
    req.params.id,
    { $push: { messages: { from: 'admin', text, image, at: new Date() } }, $set: { adminUnread: 0, lastMessageAt: new Date(), status: 'open' } },
    { new: true }
  );
  if (!t) return res.status(404).json({ message: 'Chat not found' });
  res.json({ ok: true, total: t.messages.length, image });
});

router.post('/chats/:id/close', async (req, res) => {
  if (isId(req.params.id)) await ChatThread.updateOne({ _id: req.params.id }, { status: req.body.closed === false ? 'open' : 'closed' });
  res.json({ ok: true });
});

router.delete('/chats/:id', async (req, res) => {
  if (isId(req.params.id)) await ChatThread.deleteOne({ _id: req.params.id });
  res.json({ ok: true });
});

// ---------------- Direct Seller Messaging ----------------
router.get('/seller-chats', async (req, res) => {
  const [threads, sellers] = await Promise.all([
    SellerChat.find().sort({ lastMessageAt: -1 }).lean(),
    User.find({ role: 'seller' }).select('name shopName email status').sort({ createdAt: -1 }).lean(),
  ]);
  const bySeller = new Map(threads.map((t) => [String(t.seller), t]));
  res.set('Cache-Control', 'no-store');
  const list = sellers.map((s) => {
    const t = bySeller.get(String(s._id));
    const last = t?.messages?.[t.messages.length - 1];
    return {
      sellerId: s._id,
      name: s.name,
      shopName: s.shopName || s.name,
      email: s.email,
      status: s.status,
      unread: t?.adminUnread || 0,
      count: t?.messages?.length || 0,
      lastMessageAt: t?.lastMessageAt || null,
      preview: last ? (last.from === 'admin' ? 'You: ' : '') + (last.text ? last.text.slice(0, 90) : '[Image]') : 'No messages yet',
    };
  });
  list.sort((a, b) => {
    const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
    const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
    return tb - ta;
  });
  res.json(list);
});

router.get('/seller-chats/:sellerId', async (req, res) => {
  if (!isId(req.params.sellerId)) return res.status(404).json({ message: 'Seller not found' });
  const seller = await User.findOne({ _id: req.params.sellerId, role: 'seller' }).select('name shopName email').lean();
  if (!seller) return res.status(404).json({ message: 'Seller not found' });
  const thread = await SellerChat.findOneAndUpdate(
    { seller: seller._id },
    { $set: { adminUnread: 0 } },
    { new: true }
  ).lean();
  res.set('Cache-Control', 'no-store');
  res.json({ seller, messages: thread?.messages || [] });
});

router.post('/seller-chats/:sellerId/send', optionalAdminImage, async (req, res) => {
  if (!isId(req.params.sellerId)) return res.status(404).json({ message: 'Seller not found' });
  const seller = await User.exists({ _id: req.params.sellerId, role: 'seller' });
  if (!seller) return res.status(404).json({ message: 'Seller not found' });
  const text = String(req.body.text || '').trim().slice(0, 2000);
  if (!text && !req.file) return res.status(400).json({ message: 'Type a message or attach an image first' });
  let image = '';
  if (req.file) {
    const [url] = await saveImages([req.file]);
    image = url;
  }
  const now = new Date();
  const thread = await SellerChat.findOneAndUpdate(
    { seller: req.params.sellerId },
    {
      $push: { messages: { $each: [{ from: 'admin', text, image, at: now }], $slice: -400 } },
      $inc: { sellerUnread: 1 },
      $set: { adminUnread: 0, lastMessageAt: now },
    },
    { upsert: true, new: true }
  );
  res.status(201).json({ ok: true, total: thread.messages.length, image });
});

router.delete('/seller-chats/:sellerId', async (req, res) => {
  if (isId(req.params.sellerId)) await SellerChat.deleteOne({ seller: req.params.sellerId });
  res.json({ ok: true });
});

module.exports = router;
