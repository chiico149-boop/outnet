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

// 2026-12: add the extra demo products, the WELCOME10 coupon and the "verified" badge on two demo sellers
async function addExtras() {
  const Meta = require('../models/Meta');
  const Coupon = require('../models/Coupon');
  const extraProducts = require('./extraProducts');
  const out = {};

  // Extra products (only when the shop was seeded before and the new images are not listed yet)
  const IMG = (f) => `/images/products/${f}.webp`;
  const firstNew = extraProducts[0];
  const hasAll = (await Product.countDocuments({ isCatalog: false, images: { $in: extraProducts.map((p) => IMG(p.img)) } })) >= extraProducts.length;
  if (!hasAll && (await Category.exists({}))) {
    const cats = await Category.find().lean();
    const catBySlug = Object.fromEntries(cats.map((c) => [c.slug, c]));
    const sellers = await User.find({ role: 'seller', email: { $in: ['elan', 'urban', 'luxe', 'stride'].map((k) => `${k}@theoutfit.com`) } }).lean();
    const sellerDocs = Object.fromEntries(sellers.map((s) => [s.email.split('@')[0], s]));
    const admin = await User.findOne({ role: 'admin' }).lean();
    if (admin && firstNew) {
      const n = await require('./seedData').addExtraProducts({ catBySlug, sellerDocs, admin });
      if (n) out.extraProducts = n;
    }
  }

  // Welcome coupons (once)
  if (!(await Meta.exists({ key: 'coupons-seeded' }))) {
    await Coupon.updateOne({ code: 'WELCOME10' }, { $setOnInsert: { code: 'WELCOME10', percent: 10, active: true } }, { upsert: true });
    await Meta.updateOne({ key: 'coupons-seeded' }, { $set: { value: true } }, { upsert: true });
    out.coupons = true;
  }

  // Verified badge on two demo sellers (once, so the admin can later remove it)
  if (!(await Meta.exists({ key: 'verified-seeded' }))) {
    await User.updateMany({ role: 'seller', email: { $in: ['elan@theoutfit.com', 'luxe@theoutfit.com'] } }, { verified: true });
    await Meta.updateOne({ key: 'verified-seeded' }, { $set: { value: true } }, { upsert: true });
    out.verified = true;
  }
  return Object.keys(out).length ? out : null;
}

async function runMigrations() {
  const r = await migratePngToWebp();
  if (r) console.log('✔ Migration png→webp:', JSON.stringify(r));
  let extras = null;
  try {
    extras = await addExtras();
    if (extras) console.log('✔ Migration extras:', JSON.stringify(extras));
  } catch (err) {
    console.error('Migration extras error:', err.message);
  }
  return { pngToWebp: r, extras };
}

module.exports = { runMigrations, PNG_RX };
