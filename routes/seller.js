// Seller dashboard API: listings, catalog ("Choose Products"), stats
const express = require('express');
const mongoose = require('mongoose');
const { saveImages, deleteImages } = require('../utils/images');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Order = require('../models/Order');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const { processDueSimulations } = require('../utils/simulator');
const upload = require('../middleware/upload');
const { requireSeller } = require('../middleware/auth');

const router = express.Router();
router.use(requireSeller);

const isId = (id) => mongoose.isValidObjectId(id);
const list = (v) =>
  String(v || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);

function removeUpload(url) {
  deleteImages([url]).catch(() => {});
}

// GET /api/seller/stats
router.get('/stats', async (req, res) => {
  const sellerId = req.user._id;
  if (req.user.sim?.active && req.user.sim.nextRunAt && new Date(req.user.sim.nextRunAt) <= new Date()) {
    await processDueSimulations(sellerId);
  }
  const [listings, orders] = await Promise.all([
    Product.find({ seller: sellerId, isCatalog: false }).lean(),
    Order.find({ 'items.seller': sellerId }).sort({ createdAt: -1 }).limit(150).lean(),
  ]);
  const myOrders = orders.map((o) => {
    const items = o.items.filter((i) => String(i.seller) === String(sellerId));
    return {
      _id: o._id,
      orderNumber: o.orderNumber,
      status: o.status,
      createdAt: o.createdAt,
      buyer: { name: o.buyer.name, city: o.buyer.city, country: o.buyer.country },
      items,
      amount: items.reduce((a, i) => a + i.price * i.qty, 0),
    };
  });
  // Earnings of the last 30 days (credited sales), one bucket per day
  const since = new Date();
  since.setHours(0, 0, 0, 0);
  since.setDate(since.getDate() - 29);
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const [sales, allSalesAgg, todaySalesAgg] = await Promise.all([
    Transaction.find({ user: sellerId, type: 'sale', status: 'approved', createdAt: { $gte: since } }).select('amount createdAt').lean(),
    Transaction.aggregate([{ $match: { user: sellerId, type: 'sale', status: 'approved' } }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$amount' } } }]),
    Transaction.aggregate([{ $match: { user: sellerId, type: 'sale', status: 'approved', createdAt: { $gte: todayStart } } }, { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$amount' } } }]),
  ]);
  const buckets = new Map();
  for (let i = 0; i < 30; i++) {
    const d = new Date(since);
    d.setDate(since.getDate() + i);
    buckets.set(d.toISOString().slice(0, 10), { date: d.toISOString().slice(0, 10), amount: 0, orders: 0 });
  }
  for (const t of sales) {
    const b = buckets.get(new Date(t.createdAt).toISOString().slice(0, 10));
    if (b) {
      b.amount = Math.round((b.amount + t.amount) * 100) / 100;
      b.orders += 1;
    }
  }
  const chart = [...buckets.values()];
  const m = req.user.metrics || {};
  const liveTotalCount = allSalesAgg[0]?.count || 0;
  const liveTotalAmt = allSalesAgg[0]?.amount || 0;
  const liveTodayCount = todaySalesAgg[0]?.count || 0;
  const liveTodayAmt = todaySalesAgg[0]?.amount || 0;
  const listingSales = listings.reduce((a, p) => a + (p.sales || 0), 0);

  const todaySales = (m.todaySales || 0) + liveTodayCount;
  const totalSales = m.totalSales ? m.totalSales + liveTotalCount : listingSales + liveTotalCount;
  const todayProfit = Math.round(((m.todayProfit || 0) + liveTodayAmt) * 100) / 100;
  const totalProfit = Math.round(((m.totalProfit || 0) + liveTotalAmt) * 100) / 100;
  const followers = m.followers || 0;

  res.json({
    balance: req.user.balance,
    listings: listings.length,
    active: listings.filter((p) => p.status === 'active').length,
    sales: totalSales,
    todaySales,
    totalSales,
    todayProfit,
    totalProfit,
    followers,
    reviews: listings.reduce((a, p) => a + (p.numReviews || 0), 0),
    lowStock: listings.filter((p) => p.status === 'active' && p.stock <= 5).length,
    chart,
    revenue30: Math.round(chart.reduce((a, b) => a + b.amount, 0) * 100) / 100,
    orders30: chart.reduce((a, b) => a + b.orders, 0),
    orders: myOrders,
  });
});

// POST /api/seller/products/bulk  { rows: [{ title, price, compare_price, category, description, image_url, sizes, colors, stock }] }
router.post('/products/bulk', async (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows.slice(0, 100) : [];
  if (!rows.length) return res.status(400).json({ message: 'No rows to import' });
  const cats = await Category.find().lean();
  const byKey = new Map();
  cats.forEach((c) => {
    byKey.set(c.slug.toLowerCase(), c._id);
    byKey.set(c.name.toLowerCase(), c._id);
  });
  const pipe = (v) => String(v || '').split(/[|,]/).map((s) => s.trim()).filter(Boolean).slice(0, 20);
  const created = [];
  const failed = [];
  for (const [i, r] of rows.entries()) {
    const line = i + 2; // spreadsheet line (row 1 = header)
    try {
      const title = String(r.title || '').trim();
      if (title.length < 3) throw new Error('Title must be at least 3 characters');
      const price = Number(r.price);
      if (!(price > 0)) throw new Error('Invalid price');
      const cat = byKey.get(String(r.category || '').trim().toLowerCase());
      if (!cat) throw new Error(`Unknown category "${r.category || ''}"`);
      const image = String(r.image_url || '').trim();
      if (!/^https?:\/\/\S+$/i.test(image)) throw new Error('image_url must be a full http(s) link');
      const doc = await Product.create({
        title: title.slice(0, 140),
        description: String(r.description || '').slice(0, 3000),
        price: Math.round(price * 100) / 100,
        comparePrice: Number(r.compare_price) > price ? Number(r.compare_price) : 0,
        category: cat,
        stock: Math.max(0, parseInt(r.stock, 10) || 0),
        sizes: pipe(r.sizes),
        colors: pipe(r.colors),
        images: [image],
        seller: req.user._id,
      });
      created.push(doc._id);
    } catch (err) {
      failed.push({ line, title: String(r.title || '').slice(0, 60), error: err.message });
    }
  }
  res.status(created.length ? 201 : 400).json({ ok: created.length > 0, created: created.length, failed, message: `${created.length} listing(s) created${failed.length ? `, ${failed.length} failed` : ''}` });
});

// GET /api/seller/products
router.get('/products', async (req, res) => {
  const items = await Product.find({ seller: req.user._id, isCatalog: false })
    .sort({ createdAt: -1 })
    .populate('category', 'name slug')
    .lean();
  res.json(items);
});

// POST /api/seller/products  (multipart: images[] + fields)
router.post('/products', upload.array('images', 6), async (req, res) => {
  try {
    const { title, description, price, comparePrice, category, stock, sizes, colors, imageUrls } = req.body;
    if (!title || title.trim().length < 3) throw new Error('Title must be at least 3 characters');
    const p = Number(price);
    if (!(p > 0)) throw new Error('Enter a valid price');
    if (!isId(category) || !(await Category.exists({ _id: category }))) throw new Error('Choose a category');

    const urls = list(imageUrls).filter((u) => /^https?:\/\//.test(u));
    if (!(req.files || []).length && !urls.length) throw new Error('Add at least one product photo');
    const images = [...(await saveImages(req.files)), ...urls];

    const product = await Product.create({
      title: title.trim(),
      description: description || '',
      price: Math.round(p * 100) / 100,
      comparePrice: Number(comparePrice) || 0,
      category,
      stock: Math.max(0, parseInt(stock, 10) || 0),
      sizes: list(sizes),
      colors: list(colors),
      images,
      seller: req.user._id,
    });
    res.status(201).json(product);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// PUT /api/seller/products/:id
router.put('/products/:id', upload.array('images', 6), async (req, res) => {
  try {
    if (!isId(req.params.id)) throw new Error('Product not found');
    const product = await Product.findOne({ _id: req.params.id, seller: req.user._id, isCatalog: false });
    if (!product) throw new Error('Product not found');

    const { title, description, price, comparePrice, category, stock, sizes, colors, status, keepImages } = req.body;
    if (title !== undefined) product.title = String(title).trim().slice(0, 140);
    if (description !== undefined) product.description = String(description).slice(0, 3000);
    if (price !== undefined && Number(price) > 0) product.price = Math.round(Number(price) * 100) / 100;
    if (comparePrice !== undefined) product.comparePrice = Number(comparePrice) || 0;
    if (category && isId(category)) product.category = category;
    if (stock !== undefined) product.stock = Math.max(0, parseInt(stock, 10) || 0);
    if (sizes !== undefined) product.sizes = list(sizes);
    if (colors !== undefined) product.colors = list(colors);
    if (['active', 'hidden'].includes(status)) product.status = status;

    if (keepImages !== undefined) {
      const keep = list(keepImages);
      if (!product.sourceProduct) product.images.filter((i) => !keep.includes(i)).forEach(removeUpload);
      product.images = product.images.filter((i) => keep.includes(i));
    }
    product.images.push(...(await saveImages(req.files)));
    if (!product.images.length) throw new Error('A product needs at least one photo');

    await product.save();
    res.json(product);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE /api/seller/products/:id
router.delete('/products/:id', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Product not found' });
  const product = await Product.findOneAndDelete({ _id: req.params.id, seller: req.user._id, isCatalog: false });
  if (!product) return res.status(404).json({ message: 'Product not found' });
  if (!product.sourceProduct) product.images.forEach(removeUpload);
  res.json({ ok: true });
});

// GET /api/seller/catalog  - master catalog to choose products from
router.get('/catalog', async (req, res) => {
  const filter = { isCatalog: true, status: 'active' };
  if (req.query.category && isId(req.query.category)) filter.category = req.query.category;
  const [items, mine] = await Promise.all([
    Product.find(filter).sort({ createdAt: -1 }).populate('category', 'name slug').lean(),
    Product.find({ seller: req.user._id, sourceProduct: { $exists: true } }).distinct('sourceProduct'),
  ]);
  const chosen = mine.map(String);
  res.json(items.map((p) => ({ ...p, chosen: chosen.includes(String(p._id)) })));
});

// POST /api/seller/catalog/:id/choose  { price }
router.post('/catalog/:id/choose', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Catalog product not found' });
  const src = await Product.findOne({ _id: req.params.id, isCatalog: true, status: 'active' });
  if (!src) return res.status(404).json({ message: 'Catalog product not found' });
  const already = await Product.exists({ seller: req.user._id, sourceProduct: src._id });
  if (already) return res.status(409).json({ message: 'You already list this product' });

  const price = Number(req.body.price) || Math.round(src.price * 1.35 * 100) / 100;
  if (price < src.price) return res.status(400).json({ message: `Price must be at least the supplier cost ($${src.price.toFixed(2)})` });

  const listing = await Product.create({
    title: src.title,
    description: src.description,
    price: Math.round(price * 100) / 100,
    comparePrice: src.comparePrice > price ? src.comparePrice : 0,
    images: src.images,
    category: src.category,
    stock: req.body.stock !== undefined ? Math.max(0, parseInt(req.body.stock, 10) || 0) : Math.min(src.stock, 50),
    sizes: src.sizes,
    colors: src.colors,
    seller: req.user._id,
    sourceProduct: src._id,
  });
  res.status(201).json(listing);
});

// Helper: pay order price from seller's wallet balance first, then atomically confirm the order
async function confirmOrderFromWallet(orderId, sellerId) {
  const existing = await Order.findOne({ _id: orderId, 'items.seller': sellerId, status: 'pending', credited: false }).lean();
  if (!existing) return { notFound: true };

  const orderAmount = Math.round(
    existing.items
      .filter((i) => String(i.seller) === String(sellerId))
      .reduce((a, i) => a + i.price * i.qty, 0) * 100
  ) / 100;

  // Deduct the order price from the seller's wallet balance (must have enough balance)
  const debited = await User.findOneAndUpdate(
    { _id: sellerId, balance: { $gte: orderAmount } },
    { $inc: { balance: -orderAmount } },
    { new: true }
  );
  if (!debited) return { insufficient: true, required: orderAmount };

  const claimed = await Order.findOneAndUpdate(
    { _id: orderId, 'items.seller': sellerId, status: 'pending', credited: false },
    { $set: { status: 'paid', credited: true }, $push: { statusHistory: { status: 'paid', at: new Date() } } },
    { new: true }
  );
  if (!claimed) {
    // Another request already confirmed it — refund the deduction
    await User.updateOne({ _id: sellerId }, { $inc: { balance: orderAmount } });
    return { notFound: true };
  }

  await Transaction.create({
    user: sellerId,
    type: 'order_payment',
    method: 'order',
    amount: orderAmount,
    details: { orderId: claimed.orderNumber },
    note: 'Order ' + claimed.orderNumber,
    status: 'approved',
    reviewedAt: new Date(),
  });

  for (const i of claimed.items) {
    await Product.updateOne({ _id: i.product }, { $inc: claimed.stockReserved ? { sales: i.qty } : { sales: i.qty, stock: -i.qty } });
  }
  return { ok: true, orderNumber: claimed.orderNumber, paidAmount: orderAmount, balance: debited.balance };
}

// POST /api/seller/orders/confirm-all  (approve & confirm all pending orders using wallet balance)
router.post('/orders/confirm-all', async (req, res) => {
  const pending = await Order.find({ 'items.seller': req.user._id, status: 'pending', credited: false }).select('_id').limit(100).lean();
  let confirmed = 0;
  let totalPaid = 0;
  let hitInsufficient = false;
  for (const o of pending) {
    const r = await confirmOrderFromWallet(o._id, req.user._id);
    if (r.ok) {
      confirmed++;
      totalPaid = Math.round((totalPaid + r.paidAmount) * 100) / 100;
    } else if (r.insufficient) {
      hitInsufficient = true;
      break;
    }
  }
  if (confirmed === 0 && hitInsufficient) {
    return res.status(400).json({ message: 'Insufficient balance', insufficient: true });
  }
  const u = await User.findById(req.user._id).select('balance').lean();
  res.json({ ok: true, confirmed, paidAmount: totalPaid, balance: u?.balance ?? req.user.balance, stoppedInsufficient: hitInsufficient });
});

// POST /api/seller/orders/:id/confirm  (approve & confirm one pending order using wallet balance)
router.post('/orders/:id/confirm', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Order not found' });
  const r = await confirmOrderFromWallet(req.params.id, req.user._id);
  if (r.insufficient) return res.status(400).json({ message: 'Insufficient balance', insufficient: true, required: r.required });
  if (r.notFound) return res.status(400).json({ message: 'Order is already confirmed or not found' });
  res.json(r);
});

module.exports = router;
