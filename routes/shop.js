// Public storefront API: categories, products, reviews, sellers, checkout
const express = require('express');
const mongoose = require('mongoose');
const Category = require('../models/Category');
const Product = require('../models/Product');
const Review = require('../models/Review');
const User = require('../models/User');
const Order = require('../models/Order');
const Coupon = require('../models/Coupon');
const { validEmail, depositAddresses, depositNetworks } = require('../utils/payments');
const mailer = require('../utils/mailer');
const rateLimit = require('../middleware/rateLimit');

const router = express.Router();
const isId = (id) => mongoose.isValidObjectId(id);
const escapeRx = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function blockedSellerIds() {
  return User.find({ status: 'blocked' }).distinct('_id');
}

// Base filter for products visible on the storefront
async function publicFilter(extra = {}) {
  return {
    isCatalog: false,
    status: 'active',
    seller: { $nin: await blockedSellerIds() },
    ...extra,
  };
}

// Public catalogue responses are cached at the CDN for 60s (stale copy served while refreshing) -> pages load fast
router.use(['/categories', '/products', '/sellers'], (req, res, next) => {
  if (req.method === 'GET') res.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
  next();
});

const SELLER_FIELDS = 'name shopName avatar country verified createdAt';

// GET /api/images/:id  - uploaded photos stored in MongoDB
router.get('/images/:id', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).end();
  const Image = require('../models/Image');
  const img = await Image.findById(req.params.id).lean();
  if (!img) return res.status(404).end();
  res.set('Content-Type', img.contentType);
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(Buffer.from(img.data.buffer || img.data));
});

// GET /api/categories
router.get('/categories', async (req, res) => {
  const cats = await Category.find().sort({ order: 1, name: 1 }).lean();
  const base = await publicFilter();
  const counts = await Product.aggregate([{ $match: base }, { $group: { _id: '$category', n: { $sum: 1 } } }]);
  const map = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  res.json(cats.map((c) => ({ ...c, count: map[String(c._id)] || 0 })));
});

// GET /api/products?category=slug&q=&sort=&seller=&featured=1&min=&max=&page=&limit=
router.get('/products', async (req, res) => {
  const { category, q, sort, seller, featured, min, max } = req.query;
  const limit = Math.min(parseInt(req.query.limit, 10) || 24, 100);
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);

  const extra = {};
  if (category) {
    const cat = await Category.findOne({ slug: category });
    if (!cat) return res.json({ items: [], total: 0, page, pages: 0 });
    extra.category = cat._id;
  }
  if (seller && isId(seller)) extra.seller = seller;
  if (req.query.ids) {
    // Fresh data for the wishlist / cart (max 60 ids)
    const ids = String(req.query.ids).split(',').filter(isId).slice(0, 60);
    extra._id = { $in: ids };
  }
  if (featured === '1') extra.featured = true;
  if (q) extra.title = { $regex: escapeRx(q), $options: 'i' };
  if (min || max) {
    extra.price = {};
    if (min) extra.price.$gte = Number(min);
    if (max) extra.price.$lte = Number(max);
  }

  const filter = await publicFilter(extra);
  if (extra.seller) {
    // keep blocked check while filtering by a specific seller
    const blocked = (await blockedSellerIds()).map(String);
    if (blocked.includes(String(seller))) return res.json({ items: [], total: 0, page, pages: 0 });
    filter.seller = extra.seller;
  }

  const sorts = {
    newest: { createdAt: -1 },
    price_asc: { price: 1 },
    price_desc: { price: -1 },
    rating: { rating: -1, numReviews: -1 },
    popular: { sales: -1 },
  };

  const [items, total] = await Promise.all([
    Product.find(filter)
      .sort(sorts[sort] || { featured: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('category', 'name slug')
      .populate('seller', SELLER_FIELDS)
      .lean(),
    Product.countDocuments(filter),
  ]);
  res.json({ items, total, page, pages: Math.ceil(total / limit) });
});

// GET /api/products/:id
router.get('/products/:id', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Product not found' });
  const product = await Product.findOne({ _id: req.params.id, isCatalog: false })
    .populate('category', 'name slug')
    .populate('seller', SELLER_FIELDS + ' status bio')
    .lean();
  if (!product || product.status !== 'active' || product.seller?.status === 'blocked') {
    return res.status(404).json({ message: 'Product not found' });
  }
  const [reviews, related, sellerCount] = await Promise.all([
    Review.find({ product: product._id }).sort({ createdAt: -1 }).limit(50).lean(),
    Product.find(await publicFilter({ category: product.category._id, _id: { $ne: product._id } }))
      .limit(4)
      .populate('seller', SELLER_FIELDS)
      .lean(),
    Product.countDocuments({ seller: product.seller._id, isCatalog: false, status: 'active' }),
  ]);
  delete product.seller.status;
  res.json({ product, reviews, related, sellerProducts: sellerCount });
});

// POST /api/products/:id/reviews
router.post('/products/:id/reviews', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Product not found' });
  const { name, rating, comment } = req.body;
  const r = parseInt(rating, 10);
  if (!name || name.trim().length < 2) return res.status(400).json({ message: 'Please enter your name' });
  if (!(r >= 1 && r <= 5)) return res.status(400).json({ message: 'Rating must be 1-5 stars' });
  const product = await Product.findById(req.params.id);
  if (!product) return res.status(404).json({ message: 'Product not found' });
  const review = await Review.create({ product: product._id, name: name.trim(), rating: r, comment: String(comment || '').slice(0, 1000) });
  await Review.recalc(product._id);
  res.status(201).json(review);
});

// GET /api/sellers  (top sellers)
router.get('/sellers', async (req, res) => {
  const blocked = await blockedSellerIds();
  const stats = await Product.aggregate([
    { $match: { isCatalog: false, status: 'active', seller: { $nin: blocked } } },
    { $group: { _id: '$seller', products: { $sum: 1 }, rating: { $avg: '$rating' }, sales: { $sum: '$sales' } } },
    { $sort: { sales: -1, products: -1 } },
    { $limit: parseInt(req.query.limit, 10) || 8 },
  ]);
  const users = await User.find({ _id: { $in: stats.map((s) => s._id) } }).select(SELLER_FIELDS + ' bio').lean();
  const byId = Object.fromEntries(users.map((u) => [String(u._id), u]));
  res.json(
    stats
      .filter((s) => byId[String(s._id)])
      .map((s) => ({ ...byId[String(s._id)], products: s.products, rating: Math.round((s.rating || 0) * 10) / 10, sales: s.sales }))
  );
});

// GET /api/sellers/:id
router.get('/sellers/:id', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Seller not found' });
  const seller = await User.findOne({ _id: req.params.id, role: 'seller' }).lean();
  if (!seller || seller.status === 'blocked') return res.status(404).json({ message: 'Seller not found' });
  const products = await Product.find({ seller: seller._id, isCatalog: false, status: 'active' })
    .sort({ createdAt: -1 })
    .populate('category', 'name slug')
    .lean();
  const rated = products.filter((p) => p.numReviews > 0);
  const rating = rated.length ? rated.reduce((a, p) => a + p.rating, 0) / rated.length : 0;
  res.json({
    seller: {
      _id: seller._id,
      name: seller.name,
      shopName: seller.shopName || seller.name,
      bio: seller.bio,
      avatar: seller.avatar,
      country: seller.country,
      verified: !!seller.verified,
      createdAt: seller.createdAt,
      rating: Math.round(rating * 10) / 10,
      reviews: products.reduce((a, p) => a + p.numReviews, 0),
      sales: products.reduce((a, p) => a + p.sales, 0),
    },
    products,
  });
});

// POST /api/sellers/:id/report
router.post('/sellers/:id/report', async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ message: 'Seller not found' });
  const { reason, name, email } = req.body;
  if (!reason || reason.trim().length < 5) return res.status(400).json({ message: 'Please describe the problem (min 5 characters)' });
  const seller = await User.findOne({ _id: req.params.id, role: 'seller' });
  if (!seller) return res.status(404).json({ message: 'Seller not found' });
  seller.reports.push({ reason: reason.trim().slice(0, 500), reporterName: name || 'Anonymous', reporterEmail: email || '' });
  await seller.save();
  res.status(201).json({ ok: true, message: 'Report sent. Our team will review it.' });
});

// GET /api/pay-info  (public: where buyers send USDT / PayPal payments)
router.get('/pay-info', (req, res) => {
  const all = depositAddresses();
  const usdt = {};
  for (const n of depositNetworks()) usdt[n] = all[n];
  res.json({ usdt, paypalReceiver: process.env.PAYPAL_RECEIVER_EMAIL || '' });
});


// POST /api/orders  (guest checkout)
// Validates stock and the discount code server-side, reserves stock atomically, then creates the order.
const SHIPPING_FEE = 9.9;
const FREE_SHIPPING_OVER = 150;
const round2 = (n) => Math.round(n * 100) / 100;

router.post('/orders', async (req, res) => {
  const { items, buyer, paymentMethod, payment = {}, couponCode } = req.body;
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ message: 'Your cart is empty' });
  if (!buyer || !String(buyer.name || '').trim() || !validEmail(buyer.email) || !String(buyer.address || '').trim()) {
    return res.status(400).json({ message: 'Please fill in name, valid email and address' });
  }
  if (!['paypal', 'usdt'].includes(paymentMethod)) return res.status(400).json({ message: 'Choose a payment method' });

  let paymentRef = '';
  if (paymentMethod === 'paypal') {
    if (!validEmail(payment.paypalEmail)) return res.status(400).json({ message: 'Enter your PayPal email' });
    paymentRef = 'PayPal ' + payment.paypalEmail;
  } else {
    const network = depositNetworks().includes(payment.network) ? payment.network : 'TRC20';
    paymentRef = `USDT ${network} → ${depositAddresses()[network]}`;
  }

  const clean = (v, n) => String(v || '').trim().slice(0, n);
  const buyerDoc = {
    name: clean(buyer.name, 100),
    email: clean(buyer.email, 160).toLowerCase(),
    phone: clean(buyer.phone, 40),
    address: clean(buyer.address, 300),
    city: clean(buyer.city, 100),
    zip: clean(buyer.zip, 20),
    country: clean(buyer.country, 80),
  };

  // 1. Load products and check availability
  const blocked = (await blockedSellerIds()).map(String);
  const orderItems = [];
  const need = new Map(); // productId -> { qty, product }
  for (const it of items.slice(0, 50)) {
    if (!isId(it.id)) continue;
    const p = await Product.findOne({ _id: it.id, isCatalog: false, status: 'active' });
    if (!p || blocked.includes(String(p.seller))) continue;
    const qty = Math.max(1, Math.min(parseInt(it.qty, 10) || 1, 20));
    orderItems.push({ product: p._id, seller: p.seller, title: p.title, image: p.images[0], price: p.price, qty, size: clean(it.size, 20) });
    const key = String(p._id);
    need.set(key, { qty: (need.get(key)?.qty || 0) + qty, product: p });
  }
  if (!orderItems.length) return res.status(400).json({ message: 'Products in your cart are no longer available' });
  for (const { qty, product } of need.values()) {
    if (product.stock < qty) {
      return res.status(409).json({
        message: product.stock > 0 ? `Only ${product.stock} left of "${product.title}". Please lower the quantity.` : `"${product.title}" is sold out. Please remove it from your bag.`,
        productId: product._id,
        stock: product.stock,
      });
    }
  }

  // 2. Discount code (never trust the client: recompute everything here)
  let coupon = null;
  if (couponCode && String(couponCode).trim()) {
    const r = await Coupon.check(couponCode);
    if (r.error) return res.status(400).json({ message: r.error, coupon: true });
    coupon = r.coupon;
  }
  const subtotal = round2(orderItems.reduce((a, i) => a + i.price * i.qty, 0));
  const discount = coupon ? round2((subtotal * coupon.percent) / 100) : 0;
  const shipping = subtotal >= FREE_SHIPPING_OVER ? 0 : SHIPPING_FEE;
  const total = round2(subtotal - discount + shipping);

  // 3. Reserve stock atomically ($gte guard prevents overselling under concurrency)
  const reserved = [];
  const rollback = async () => {
    for (const r of reserved) await Product.updateOne({ _id: r.id }, { $inc: { stock: r.qty } });
  };
  for (const [id, { qty, product }] of need) {
    const ok = await Product.updateOne({ _id: id, stock: { $gte: qty } }, { $inc: { stock: -qty } });
    if (!ok.modifiedCount) {
      await rollback();
      return res.status(409).json({ message: `Sorry, "${product.title}" just sold out or has fewer units left. Please update your bag.`, productId: id });
    }
    reserved.push({ id, qty });
  }

  // 4. Count the coupon use atomically
  if (coupon) {
    const redeemed = await Coupon.redeem(coupon._id);
    if (!redeemed) {
      await rollback();
      return res.status(400).json({ message: 'This discount code is no longer available', coupon: true });
    }
  }

  // 5. Create the order (linked to the customer account when the buyer is signed in)
  let order;
  let customerId;
  try {
    const cu = await require('../middleware/auth').loadUser(req, require('../middleware/auth').CUSTOMER_COOKIE);
    if (cu && cu.role === 'customer') customerId = cu._id;
  } catch {}
  try {
    order = await Order.create({
      customer: customerId,
      items: orderItems,
      buyer: buyerDoc,
      subtotal,
      discount,
      shipping,
      coupon: coupon ? { code: coupon.code, percent: coupon.percent } : undefined,
      total,
      paymentMethod,
      paymentRef,
      statusHistory: [{ status: 'pending', at: new Date() }],
      stockReserved: true,
    });
  } catch (err) {
    console.error(err);
    await rollback();
    if (coupon) await Coupon.updateOne({ _id: coupon._id, uses: { $gt: 0 } }, { $inc: { uses: -1 } });
    return res.status(500).json({ message: 'Could not place order' });
  }

  // 6. Emails (optional provider; never fails the request)
  const base = mailer.siteUrl(req);
  const sellerIds = [...new Set(orderItems.map((i) => String(i.seller)))];
  const sellers = await User.find({ _id: { $in: sellerIds } }).select('name shopName email').lean();
  await Promise.allSettled([
    mailer.orderConfirmation(order, base),
    ...sellers.map((s) => mailer.newSale(s, order, orderItems.filter((i) => String(i.seller) === String(s._id)), base)),
  ]);

  res.status(201).json({ ok: true, orderNumber: order.orderNumber, subtotal, discount, shipping, total: order.total });
});

// GET /api/orders/track?number=&email=   (both must match)
router.get('/orders/track', async (req, res) => {
  const number = String(req.query.number || '').trim().toUpperCase();
  const email = String(req.query.email || '').trim().toLowerCase();
  if (!number || !validEmail(email)) return res.status(400).json({ message: 'Enter your order number and email' });

  const key = 'track:' + rateLimit.clientIp(req);
  const wait = await rateLimit.lockedFor(key);
  if (wait) return res.status(429).json({ message: `Too many attempts. Try again in ${rateLimit.minutes(wait)} min.` });

  const order = await Order.findOne({ orderNumber: number }).lean();
  if (!order || String(order.buyer.email || '').toLowerCase() !== email) {
    await rateLimit.hit(key, 20);
    return res.status(404).json({ message: 'No order found with this number and email' });
  }
  const history = order.statusHistory?.length ? order.statusHistory : [{ status: 'pending', at: order.createdAt }];
  res.json({
    orderNumber: order.orderNumber,
    status: order.status,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    history,
    buyer: { name: order.buyer.name, city: order.buyer.city, country: order.buyer.country },
    items: order.items.map((i) => ({ product: i.product, title: i.title, image: i.image, price: i.price, qty: i.qty, size: i.size })),
    subtotal: order.subtotal || order.total,
    discount: order.discount || 0,
    shipping: order.shipping || 0,
    coupon: order.coupon?.code ? order.coupon : null,
    total: order.total,
    paymentMethod: order.paymentMethod,
  });
});

module.exports = router;
