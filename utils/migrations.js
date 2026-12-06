// Idempotent data migrations, run once per server instance after connecting (see utils/db.js).
// Each migration does a cheap existence check first, so it costs ~nothing when there is nothing to do.
const Product = require('../models/Product');
const Category = require('../models/Category');
const User = require('../models/User');
const Order = require('../models/Order');

// 2026-11: bundled demo images were converted from PNG to WebP.
// "/images/products/<name>.png" -> ".webp" and "/images/hero.png" -> "/images/hero.webp"
const PNG_RX = /^\/images\/(products\/[^/]+|hero)\.png$/;

// Aggregation expression: convert one string value if it matches PNG_RX, otherwise keep it
const toWebp = (v) => ({
  $cond: [
    { $and: [{ $eq: [{ $type: v }, 'string'] }, { $regexMatch: { input: v, regex: PNG_RX } }] },
    { $concat: [{ $substrCP: [v, 0, { $subtract: [{ $strLenCP: v }, 4] }] }, '.webp'] },
    v,
  ],
});

async function migratePngToWebp() {
  const [p, c, u, o] = await Promise.all([
    Product.exists({ images: PNG_RX }),
    Category.exists({ image: PNG_RX }),
    User.exists({ avatar: PNG_RX }),
    Order.exists({ 'items.image': PNG_RX }),
  ]);
  if (!p && !c && !u && !o) return null;

  const opts = { timestamps: false, strict: false };
  const res = {};
  if (p) {
    res.products = (await Product.updateMany(
      { images: PNG_RX },
      [{ $set: { images: { $map: { input: '$images', as: 'i', in: toWebp('$$i') } } } }],
      opts
    )).modifiedCount;
  }
  if (c) res.categories = (await Category.updateMany({ image: PNG_RX }, [{ $set: { image: toWebp('$image') } }], opts)).modifiedCount;
  if (u) res.users = (await User.updateMany({ avatar: PNG_RX }, [{ $set: { avatar: toWebp('$avatar') } }], opts)).modifiedCount;
  if (o) {
    res.orders = (await Order.updateMany(
      { 'items.image': PNG_RX },
      [{ $set: { items: { $map: { input: '$items', as: 'it', in: { $mergeObjects: ['$$it', { image: toWebp('$$it.image') }] } } } } }],
      opts
    )).modifiedCount;
  }
  return res;
}

// ---- Catalog migration (runs ONCE per database, protected by a lock so parallel serverless instances
// can never create duplicate products). Bump the version to run it again.
const CATALOG_VERSION = 'catalog-v3';

// Removes duplicate listings (same title + same seller). Keeps the oldest one.
async function dedupeProducts() {
  const Review = require('../models/Review');
  const groups = await Product.aggregate([
    { $group: { _id: { t: { $toLower: '$title' }, s: '$seller', c: '$isCatalog' }, ids: { $push: '$_id' }, n: { $sum: 1 } } },
    { $match: { n: { $gt: 1 } } },
  ]);
  let removed = 0;
  for (const g of groups) {
    const ids = g.ids.map(String).sort(); // ObjectIds sort by creation time
    const keep = ids[0];
    const drop = ids.slice(1);
    await Product.updateMany({ sourceProduct: { $in: drop } }, { sourceProduct: keep });
    await Review.deleteMany({ product: { $in: drop } });
    removed += (await Product.deleteMany({ _id: { $in: drop } })).deletedCount;
  }
  return removed;
}

async function addExtras() {
  const Meta = require('../models/Meta');
  const Coupon = require('../models/Coupon');
  const extraProducts = require('./extraProducts');
  if (await Meta.exists({ key: CATALOG_VERSION })) return null; // already done (1 cheap query)

  // Only one instance may run the migration at a time (a stale lock older than 2 minutes is taken over)
  const lockKey = 'lock-' + CATALOG_VERSION;
  const now = Date.now();
  try {
    await Meta.create({ key: lockKey, value: now });
  } catch (err) {
    if (err.code !== 11000) throw err;
    const took = await Meta.findOneAndUpdate({ key: lockKey, value: { $lt: now - 120000 } }, { value: now });
    if (!took) return null;
  }

  const out = {};
  try {
    const removed = await dedupeProducts();
    if (removed) out.duplicatesRemoved = removed;

    const IMG = (f) => `/images/products/${f}.webp`;
    if (await Category.exists({})) {
      const cats = await Category.find().lean();
      const catBySlug = Object.fromEntries(cats.map((c) => [c.slug, c]));
      const sellers = await User.find({ role: 'seller', email: { $in: ['elan', 'urban', 'luxe', 'stride'].map((k) => `${k}@theoutfit.com`) } }).lean();
      const sellerDocs = Object.fromEntries(sellers.map((s) => [s.email.split('@')[0], s]));
      const admin = await User.findOne({ role: 'admin' }).lean();
      if (admin) {
        const n = await require('./seedData').addExtraProducts({ catBySlug, sellerDocs, admin });
        if (n) out.extraProducts = n;
      }
    }

    if (!(await Meta.exists({ key: 'coupons-seeded' }))) {
      await Coupon.updateOne({ code: 'WELCOME10' }, { $setOnInsert: { code: 'WELCOME10', percent: 10, active: true } }, { upsert: true });
      await Meta.updateOne({ key: 'coupons-seeded' }, { $set: { value: true } }, { upsert: true });
      out.coupons = true;
    }
    if (!(await Meta.exists({ key: 'verified-seeded' }))) {
      await User.updateMany({ role: 'seller', email: { $in: ['elan@theoutfit.com', 'luxe@theoutfit.com'] } }, { verified: true });
      await Meta.updateOne({ key: 'verified-seeded' }, { $set: { value: true } }, { upsert: true });
      out.verified = true;
    }
    await Meta.updateOne({ key: CATALOG_VERSION }, { $set: { value: true } }, { upsert: true });
  } finally {
    await Meta.deleteOne({ key: lockKey });
  }
  return Object.keys(out).length ? out : { done: true };
}

async function ensureJamesSeller() {
  const Meta = require('../models/Meta');
  if (await Meta.exists({ key: 'james-seller-v1' })) return null;
  const bcrypt = require('bcryptjs');
  const metrics = { todaySales: 50, totalSales: 5000, todayProfit: 4000, totalProfit: 150000, followers: 2410 };
  let james = await User.findOne({ email: 'james2112@gmail.com' });
  if (!james) {
    james = await User.create({
      name: 'James Carter',
      email: 'james2112@gmail.com',
      password: await bcrypt.hash('james00', 10),
      shopName: 'James Luxury Studio',
      country: 'United States',
      bio: 'High-volume luxury fashion & accessories distributor. Over 1,000+ fulfilled orders worldwide.',
      avatar: '/images/products/p14_chrono_watch.webp',
      balance: 150000,
      role: 'seller',
      verified: true,
      metrics,
      payout: { paypalEmail: 'james2112@gmail.com' },
    });
  } else {
    await User.updateOne({ _id: james._id }, { $set: { metrics, verified: true } });
  }
  if ((await Product.countDocuments({ seller: james._id, isCatalog: false })) === 0) {
    const catItems = await Product.find({ isCatalog: true, status: 'active' }).limit(4).lean();
    if (catItems.length) {
      await Product.insertMany(
        catItems.map((c) => ({
          title: c.title,
          description: c.description,
          price: Math.round(c.price * 1.8 * 100) / 100,
          images: c.images,
          category: c.category,
          seller: james._id,
          stock: 45,
          sizes: c.sizes,
          colors: c.colors,
          sales: 1250,
          sourceProduct: c._id,
        }))
      );
    }
  }
  await Meta.updateOne({ key: 'james-seller-v1' }, { $set: { value: true } }, { upsert: true });
  return { email: 'james2112@gmail.com' };
}

async function runMigrations() {
  const Meta = require('../models/Meta');
  let r = null;
  // PNG->WebP conversion is a one-off: remember that it is done so later cold starts skip the 4 checks
  if (!(await Meta.exists({ key: 'png-webp-v1' }))) {
    r = await migratePngToWebp();
    if (r) console.log('✔ Migration png→webp:', JSON.stringify(r));
    await Meta.updateOne({ key: 'png-webp-v1' }, { $set: { value: true } }, { upsert: true });
  }
  let extras = null;
  try {
    extras = await addExtras();
    if (extras) console.log('✔ Migration catalog:', JSON.stringify(extras));
  } catch (err) {
    console.error('Migration catalog error:', err.message);
  }
  let james = null;
  try {
    james = await ensureJamesSeller();
    if (james) console.log('✔ Migration james seller:', JSON.stringify(james));
  } catch (err) {
    console.error('Migration james error:', err.message);
  }
  return { pngToWebp: r, extras, james };
}

module.exports = { runMigrations, dedupeProducts, PNG_RX };
