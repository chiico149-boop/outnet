// Seller dashboard API: listings, catalog ("Choose Products"), stats
const express = require('express');
const mongoose = require('mongoose');
const { saveImages, deleteImages } = require('../utils/images');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Order = require('../models/Order');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const SellerChat = require('../models/SellerChat');
const { processDueSimulations } = require('../utils/simulator');
const { computeSellerStats } = require('../utils/sellerStats');
const upload = require('../middleware/upload');
const { requireSeller } = require('../middleware/auth');

const router = express.Router();
router.use(requireSeller);

const requireVerifiedSeller = (req, res, next) => {
  if (!req.user.verified) {
    return res.status(403).json({
      message: 'Your store must be verified before you can list products. Click your verification badge to contact support.',
      unverified: true,
    });
  }
  next();
};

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

// GET /api/seller/stats   (all numbers derived live from the wallet ledger)
router.get('/stats', async (req, res) => {
  const sellerId = req.user._id;
  if (req.user.sim?.active && req.user.sim.nextRunAt && new Date(req.user.sim.nextRunAt) <= new Date()) {
    await processDueSimulations(sellerId);
  }
  const [listings, orders, fresh, chat] = await Promise.all([
    Product.find({ seller: sellerId, isCatalog: false }).select('sales numReviews status stock rating').lean(),
    Order.find({ 'items.seller': sellerId }).sort({ createdAt: -1 }).limit(100).select('orderNumber status createdAt buyer.name buyer.city buyer.country items').lean(),
    User.findById(sellerId).select('balance metrics').lean(),
    SellerChat.findOne({ seller: sellerId }).select('sellerUnread').lean(),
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
      amount: Math.round(items.reduce((a, i) => a + i.price * i.qty, 0) * 100) / 100,
    };
  });
  const stats = await computeSellerStats({ ...req.user.toObject(), ...fresh }, { listings });
  res.set('Cache-Control', 'no-store');
  res.json({ ...stats, sales: stats.totalSales, unreadMessages: chat?.sellerUnread || 0, orders: myOrders });
});

// ---------------- Direct Admin <-> Seller Messages ----------------
function optionalMsgImage(req, res, next) {
  if (req.is('multipart/form-data')) {
    return upload.single('image')(req, res, (err) => {
      if (err) return res.status(400).json({ message: err.message });
      next();
    });
  }
  next();
}

router.get('/messages', async (req, res) => {
  const sellerId = req.user._id;
  const thread = req.query.read === '1'
    ? await SellerChat.findOneAndUpdate({ seller: sellerId }, { $set: { sellerUnread: 0 } }, { new: true }).lean()
    : await SellerChat.findOne({ seller: sellerId }).lean();
  res.set('Cache-Control', 'no-store');
  res.json({ unread: thread?.sellerUnread || 0, messages: thread?.messages || [] });
});

router.post('/messages', optionalMsgImage, async (req, res) => {
  const text = String(req.body.text || '').trim().slice(0, 2000);
  if (!text && !req.file) return res.status(400).json({ message: 'Type a message or attach an image' });
  let image = '';
  if (req.file) {
    const [url] = await saveImages([req.file]);
    image = url;
  }
  const now = new Date();
  const thread = await SellerChat.findOneAndUpdate(
    { seller: req.user._id },
    {
      $push: { messages: { $each: [{ from: 'seller', text, image, at: now }], $slice: -400 } },
      $inc: { adminUnread: 1 },
      $set: { sellerUnread: 0, lastMessageAt: now },
    },
    { upsert: true, new: true }
  );
  res.status(201).json({ ok: true, total: thread.messages.length, image });
});

// POST /api/seller/products/bulk  { rows: [{ title, price, compare_price, category, description, image_url, sizes, colors, stock }] }
router.post('/products/bulk', requireVerifiedSeller, async (req, res) => {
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
router.post('/products', requireVerifiedSeller, upload.array('images', 6), async (req, res) => {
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
router.post('/catalog/:id/choose', requireVerifiedSeller, async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Catalog product not found' });
  const src = await Product.findOne({ _id: req.params.id, isCatalog: true, status: 'active' });
  if (!src) return res.status(404).json({ message: 'Catalog product not found' });
  const already = await Product.exists({ seller: req.user._id, sourceProduct: src._id });
  if (already) return res.status(409).json({ message: 'You already list this product' });

  const price = Number(req.body.price) || Math.round((src.price / 0.7) * 100) / 100;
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

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

// Helper: Step 1 of order flow (Seller confirms order).
// Verifies wallet >= order price, deducts supplier cost (65-75% of sale price -> 25-35% profit, default 30%),
// and marks order 'confirmed' (awaiting delivery & admin payment confirmation before sale payout + profit is credited).
async function confirmOrderFromWallet(orderId, sellerId) {
  const existing = await Order.findOne({ _id: orderId, 'items.seller': sellerId, status: 'pending', credited: false }).lean();
  if (!existing) return { notFound: true };

  const myItems = existing.items.filter((i) => String(i.seller) === String(sellerId));
  const orderRevenue = round2(myItems.reduce((a, i) => a + i.price * i.qty, 0));

  // Look up supplier cost from linked catalog products (clamped so profit is 25%-35%, default 30%)
  const prodDocs = await Product.find({ _id: { $in: myItems.map((i) => i.product) } }).select('sourceProduct').lean();
  const srcIds = prodDocs.map((p) => p.sourceProduct).filter(Boolean);
  const srcDocs = srcIds.length ? await Product.find({ _id: { $in: srcIds } }).select('price').lean() : [];
  const srcPrice = Object.fromEntries(srcDocs.map((s) => [String(s._id), s.price]));
  const prodToSrc = Object.fromEntries(prodDocs.map((p) => [String(p._id), p.sourceProduct ? String(p.sourceProduct) : '']));

  let supplierCost = 0;
  for (const it of myItems) {
    const sid = prodToSrc[String(it.product)];
    const minUnit = round2(it.price * 0.65);
    const maxUnit = round2(it.price * 0.75);
    const unitCost = sid && srcPrice[sid] > 0 && srcPrice[sid] < it.price
      ? Math.min(maxUnit, Math.max(srcPrice[sid], minUnit))
      : round2(it.price * 0.7);
    supplierCost += unitCost * it.qty;
  }
  supplierCost = round2(Math.min(round2(orderRevenue * 0.75), Math.max(supplierCost, round2(orderRevenue * 0.65))));
  const expectedProfit = round2(orderRevenue - supplierCost);

  // 1. Wallet must cover the order's product price; deduct supplier cost atomically
  const debited = await User.findOneAndUpdate(
    { _id: sellerId, balance: { $gte: orderRevenue } },
    { $inc: { balance: -supplierCost } },
    { new: true }
  );
  if (!debited) return { insufficient: true, required: orderRevenue };

  // 2. Claim the pending order atomically as 'confirmed' (awaiting admin payment confirmation)
  const claimed = await Order.findOneAndUpdate(
    { _id: orderId, 'items.seller': sellerId, status: 'pending', credited: false },
    {
      $set: { status: 'confirmed', sellerConfirmed: true, sellerCostPaid: supplierCost },
      $push: { statusHistory: { status: 'confirmed', at: new Date() } },
    },
    { new: true }
  );
  if (!claimed) {
    await User.updateOne({ _id: sellerId }, { $inc: { balance: supplierCost } });
    return { notFound: true };
  }

  // 3. Record product cost payment (sale payout + profit will be credited when admin confirms payment)
  const now = new Date();
  await Transaction.create({
    user: sellerId,
    type: 'order_payment',
    method: 'order',
    amount: supplierCost,
    details: { orderId: claimed.orderNumber },
    note: 'Product cost · ' + claimed.orderNumber,
    status: 'approved',
    reviewedAt: now,
    createdAt: now,
  });

  return {
    ok: true,
    orderNumber: claimed.orderNumber,
    paidAmount: orderRevenue,
    costPaid: supplierCost,
    expectedProfit,
    balance: debited.balance,
  };
}

// POST /api/seller/orders/confirm-all  (approve & confirm pending orders that fit within wallet balance)
router.post('/orders/confirm-all', async (req, res) => {
  const pending = await Order.find({ 'items.seller': req.user._id, status: 'pending', credited: false }).select('_id').limit(100).lean();
  let confirmed = 0;
  let totalPaid = 0;
  let totalCost = 0;
  let totalExpectedProfit = 0;
  let hitInsufficient = false;
  for (const o of pending) {
    const r = await confirmOrderFromWallet(o._id, req.user._id);
    if (r.ok) {
      confirmed++;
      totalPaid = round2(totalPaid + r.paidAmount);
      totalCost = round2(totalCost + r.costPaid);
      totalExpectedProfit = round2(totalExpectedProfit + r.expectedProfit);
    } else if (r.insufficient) {
      hitInsufficient = true;
      continue;
    }
  }
  if (confirmed === 0 && hitInsufficient) {
    return res.status(400).json({ message: 'Insufficient balance', insufficient: true });
  }
  const u = await User.findById(req.user._id).select('balance').lean();
  res.json({
    ok: true,
    confirmed,
    paidAmount: totalPaid,
    costPaid: totalCost,
    expectedProfit: totalExpectedProfit,
    balance: u?.balance ?? req.user.balance,
    stoppedInsufficient: hitInsufficient,
  });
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
