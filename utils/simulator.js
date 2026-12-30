// Order simulation generator for selected seller accounts (20-50 orders per 24h)
const crypto = require('crypto');
const User = require('../models/User');
const Product = require('../models/Product');
const Order = require('../models/Order');

const DAY_MS = 24 * 60 * 60 * 1000;

const FIRST_NAMES = [
  'Emma', 'Liam', 'Olivia', 'Noah', 'Ava', 'Sophia', 'Lucas', 'Mia', 'Ethan', 'Zoe',
  'Karim', 'Yasmine', 'Omar', 'Nadia', 'Chloe', 'Daniel', 'Ines', 'Amir', 'Sara', 'Mateo',
  'Elena', 'Julian', 'Layla', 'Adam', 'Hannah', 'Tariq', 'Camille', 'Victor', 'Maya', 'Rayan',
];
const LAST_NAMES = [
  'Laurent', 'Bennett', 'Al-Mansoor', 'Martin', 'Silva', 'Haddad', 'Moreau', 'Carter', 'Rossi', 'Keller',
  'Bennani', 'Wright', 'Dubois', 'Patel', 'Garcia', 'Novak', 'Kim', 'Hassan', 'Clark', 'Romano',
];
const PLACES = [
  ['Paris', 'France'], ['London', 'United Kingdom'], ['New York', 'United States'], ['Dubai', 'UAE'],
  ['Casablanca', 'Morocco'], ['Madrid', 'Spain'], ['Milan', 'Italy'], ['Berlin', 'Germany'],
  ['Toronto', 'Canada'], ['Riyadh', 'Saudi Arabia'], ['Amsterdam', 'Netherlands'], ['Lisbon', 'Portugal'],
  ['Brussels', 'Belgium'], ['Zurich', 'Switzerland'], ['Doha', 'Qatar'],
];
const STREETS = ['Oak Ave', 'Rue Saint-Honoré', 'King St', 'Avenue Hassan II', 'Broadway', 'Via Roma', 'Park Lane', 'Gran Vía'];
const EMAIL_DOMAINS = ['gmail.com', 'gmail.com', 'gmail.com', 'outlook.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'hotmail.com'];

const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const round2 = (n) => Math.round(n * 100) / 100;

async function generateOrderBatch(sellerId, min = 20, max = 50, minItems = 1, maxItems = 3) {
  const lo = Math.max(1, Math.min(100, parseInt(min, 10) || 20));
  const hi = Math.max(lo, Math.min(100, parseInt(max, 10) || 50));
  const loItems = Math.max(1, Math.min(20, parseInt(minItems, 10) || 1));
  const hiItems = Math.max(loItems, Math.min(20, parseInt(maxItems, 10) || loItems));
  const count = randInt(lo, hi);

  // Only use products actively listed in this seller's store
  const rawPool = await Product.find({ seller: sellerId, isCatalog: false, status: 'active' }).lean();
  if (!rawPool.length) return 0;
  const priced = rawPool.filter((p) => Number(p.price) > 0);
  const pool = priced.length ? priced : rawPool;

  const MIN_ORDER_USD = 150;
  const now = Date.now();
  const docs = [];
  for (let i = 0; i < count; i++) {
    const first = pick(FIRST_NAMES);
    const last = pick(LAST_NAMES);
    const [city, country] = pick(PLACES);
    const email = `${first.toLowerCase()}.${last.toLowerCase().replace(/[^a-z]/g, '')}${randInt(10, 99)}@${pick(EMAIL_DOMAINS)}`;
    const targetItems = randInt(loItems, hiItems);
    const numLines = Math.min(pool.length, targetItems);
    const chosen = [];
    const usedIds = new Set();
    const addProduct = (p, qty = 1) => {
      usedIds.add(String(p._id));
      chosen.push({
        product: p._id,
        seller: sellerId,
        title: p.title,
        image: p.images?.[0] || '/images/hero.webp',
        price: Number(p.price) || 0,
        qty,
        size: p.sizes?.length ? pick(p.sizes) : '',
      });
    };
    for (let k = 0; k < numLines; k++) {
      let p = pick(pool);
      if (usedIds.has(String(p._id)) && pool.length > chosen.length) {
        p = pool.find((x) => !usedIds.has(String(x._id))) || p;
      }
      addProduct(p, 1);
    }
    // If requested items exceed distinct store products, add qty so total units reach targetItems
    for (let extra = numLines; extra < targetItems; extra++) {
      pick(chosen).qty += 1;
    }

    // Ensure every simulated order totals strictly above $150 USD
    const calcSubtotal = () => round2(chosen.reduce((a, it) => a + it.price * it.qty, 0));
    let guard = 0;
    while (calcSubtotal() <= MIN_ORDER_USD && guard < 100) {
      guard++;
      const unused = pool.filter((x) => !usedIds.has(String(x._id)));
      if (unused.length && chosen.length < Math.max(6, targetItems)) {
        addProduct(pick(unused), 1);
      } else {
        const target = pick(chosen);
        if (!(target.price > 0)) break;
        target.qty += 1;
      }
    }

    const subtotal = calcSubtotal();
    const shipping = subtotal >= 150 ? 0 : 9.9;
    const total = round2(subtotal + shipping);
    const method = Math.random() < 0.6 ? 'usdt' : 'paypal';
    const createdAt = new Date(now - i * 1000);
    const orderNumber = 'TOF-' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase();

    docs.push({
      orderNumber,
      items: chosen,
      buyer: {
        name: `${first} ${last}`,
        email,
        phone: `+1 555 ${randInt(100, 999)} ${randInt(1000, 9999)}`,
        address: `${randInt(10, 890)} ${pick(STREETS)}`,
        city,
        zip: String(randInt(10000, 99999)),
        country,
      },
      subtotal,
      discount: 0,
      shipping,
      total,
      paymentMethod: method,
      paymentRef: method === 'paypal' ? `PayPal ${email}` : 'USDT TRC20',
      status: 'pending',
      statusHistory: [{ status: 'pending', at: createdAt }],
      credited: false,
      stockReserved: false,
      simulated: true,
      createdAt,
      updatedAt: createdAt,
    });
  }

  await Order.insertMany(docs);
  return docs.length;
}

// Atomically process any active simulations whose 24h timer is due
async function processDueSimulations(sellerId = null) {
  const now = new Date();
  const filter = { role: 'seller', 'sim.active': true, 'sim.nextRunAt': { $lte: now } };
  if (sellerId) filter._id = sellerId;
  const due = await User.find(filter).select('_id').lean();
  if (!due.length) return 0;

  let totalCreated = 0;
  for (const s of due) {
    const next = new Date(Date.now() + DAY_MS);
    const claimed = await User.findOneAndUpdate(
      { _id: s._id, 'sim.active': true, 'sim.nextRunAt': { $lte: now } },
      { $set: { 'sim.nextRunAt': next, 'sim.lastRunAt': now }, $inc: { 'sim.totalBatches': 1 } },
      { new: true }
    );
    if (!claimed) continue;
    const n = await generateOrderBatch(
      claimed._id,
      claimed.sim?.minOrders,
      claimed.sim?.maxOrders,
      claimed.sim?.minItems,
      claimed.sim?.maxItems
    );
    if (n) {
      await User.updateOne({ _id: claimed._id }, { $inc: { 'sim.totalOrders': n } });
      totalCreated += n;
    }
  }
  return totalCreated;
}

module.exports = { DAY_MS, generateOrderBatch, processDueSimulations };
