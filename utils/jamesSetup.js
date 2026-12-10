// Builds a complete, self-consistent account history for James (james2112@gmail.com).
//
// Ledger (every number on the dashboard/wallet is derived from these entries):
//   + 1 deposit           $5,000.00      (10 Dec 2023, store opening)
//   - 8 withdrawals      ~$59,600        (every ~3-6 months over the last ~2.5 years)
//   + order profits       ~$137,850      (historical baseline + 365 real orders in the last 30 days, 51 of them today)
//   = balance            ~$83,247
//
// Rule used everywhere: balance = deposits + Σ(sale price - product cost) - withdrawals
const User = require('../models/User');
const Product = require('../models/Product');
const Review = require('../models/Review');
const Order = require('../models/Order');
const Transaction = require('../models/Transaction');

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const STORE_OPENED = new Date('2023-12-10T12:00:00Z');
const FIRST_DEPOSIT = 5000;
// 8 withdrawals, not round numbers, total $59,603.40
const WITHDRAW_AMOUNTS = [6418.4, 8152.75, 5873.1, 9306.85, 7047.2, 8691.55, 6228.9, 7884.65];
// Gaps between withdrawals in days (≈3.2 – 5.5 months each), newest withdrawal 26 days ago
const WITHDRAW_GAPS = [118, 143, 97, 165, 126, 104, 151];
const LATEST_WITHDRAW_DAYS_AGO = 26;
const TARGET_BALANCE = 83247.35;
const BASE_ORDERS = 4742; // orders before the last 30 days -> total ≈ 5,100
const ORDERS_30D = 365;
const ORDERS_TODAY = 51;
const TARGET_LISTINGS = 40;
const TARGET_REVIEWS = 168;

const JAMES_METRICS = { todaySales: 0, totalSales: BASE_ORDERS, todayProfit: 0, totalProfit: 0, followers: 2410, todayDate: '' };

const FIRST = ['Emma', 'Liam', 'Olivia', 'Noah', 'Ava', 'Sophia', 'Lucas', 'Mia', 'Ethan', 'Zoe', 'Karim', 'Yasmine', 'Omar', 'Nadia', 'Chloe', 'Daniel', 'Ines', 'Amir', 'Sara', 'Mateo', 'Elena', 'Julian', 'Layla', 'Adam'];
const LAST = ['Laurent', 'Bennett', 'Martin', 'Silva', 'Haddad', 'Moreau', 'Carter', 'Rossi', 'Keller', 'Bennani', 'Wright', 'Dubois', 'Patel', 'Garcia', 'Novak', 'Kim', 'Hassan', 'Clark', 'Romano'];
const PLACES = [['Paris', 'France'], ['London', 'United Kingdom'], ['New York', 'United States'], ['Dubai', 'UAE'], ['Casablanca', 'Morocco'], ['Madrid', 'Spain'], ['Milan', 'Italy'], ['Berlin', 'Germany'], ['Toronto', 'Canada'], ['Riyadh', 'Saudi Arabia'], ['Amsterdam', 'Netherlands'], ['Doha', 'Qatar']];
const DOMAINS = ['gmail.com', 'gmail.com', 'gmail.com', 'outlook.com', 'outlook.com', 'yahoo.com', 'icloud.com', 'hotmail.com'];
const REVIEWERS = ['Emma W.', 'Liam K.', 'Olivia R.', 'Noah S.', 'Ava M.', 'Yasmine B.', 'Lucas D.', 'Mia T.', 'Karim A.', 'Chloé P.', 'James H.', 'Sara N.', 'Daniel V.', 'Ines F.', 'Omar Z.', 'Sophia L.', 'Mason C.', 'Ella G.', 'Ethan B.', 'Layla H.', 'Julian R.', 'Maya K.', 'Adam T.', 'Hannah M.'];
const COMMENTS = [
  'Absolutely love it! The quality is amazing for the price.',
  'Exceeded my expectations. Fits perfectly and looks even better in person.',
  'Fast shipping and beautiful packaging. Will definitely order again!',
  'Premium feel, great materials. Got so many compliments.',
  'Exactly as pictured. 10/10 would recommend this seller.',
  'Luxury quality and very reliable shipping. Five stars!',
];

const daysAgo = (d) => new Date(Date.now() - d * 86400000);

async function ensureListingsAndReviews(jamesId) {
  let listings = await Product.find({ seller: jamesId, isCatalog: false });
  if (listings.length < TARGET_LISTINGS) {
    const have = new Set(listings.map((p) => String(p.sourceProduct || '')));
    const catalog = await Product.find({ isCatalog: true, status: 'active' }).lean();
    const add = catalog.filter((c) => !have.has(String(c._id))).slice(0, TARGET_LISTINGS - listings.length);
    if (add.length) {
      const created = await Product.insertMany(
        add.map((c, i) => ({
          title: c.title,
          description: c.description,
          price: round2(c.price * 1.35),
          images: c.images,
          category: c.category,
          seller: jamesId,
          stock: 40 + ((i * 7) % 60),
          sizes: c.sizes,
          colors: c.colors,
          sales: 80 + ((i * 37) % 180),
          sourceProduct: c._id,
        }))
      );
      listings = listings.concat(created);
    }
  }
  const ids = listings.map((p) => p._id);
  await Review.deleteMany({ product: { $in: ids } });
  const per = Math.floor(TARGET_REVIEWS / listings.length);
  const extra = TARGET_REVIEWS % listings.length;
  const reviews = [];
  for (let i = 0; i < listings.length; i++) {
    const n = per + (i < extra ? 1 : 0);
    for (let k = 0; k < n; k++) {
      reviews.push({ product: listings[i]._id, name: REVIEWERS[(i * 7 + k) % REVIEWERS.length], rating: 5, comment: COMMENTS[(i + k) % COMMENTS.length], createdAt: daysAgo(((k * 13 + i) % 300) + 1) });
    }
    await Product.updateOne({ _id: listings[i]._id }, { $set: { rating: 5, numReviews: n } });
  }
  if (reviews.length) await Review.insertMany(reviews);
  return listings;
}

// Same supplier-cost rule as live order confirmation (routes/seller.js)
async function unitCosts(listings) {
  const srcIds = listings.map((p) => p.sourceProduct).filter(Boolean);
  const src = await Product.find({ _id: { $in: srcIds } }).select('price').lean();
  const srcPrice = Object.fromEntries(src.map((s) => [String(s._id), s.price]));
  const out = {};
  for (const p of listings) {
    const sp = p.sourceProduct ? srcPrice[String(p.sourceProduct)] : 0;
    const minCost = round2(p.price * 0.7);
    const maxCost = round2(p.price * 0.8);
    out[String(p._id)] = sp > 0 && sp < p.price ? Math.min(maxCost, Math.max(minCost, sp)) : round2(p.price * 0.75);
  }
  return out;
}

function dailyCounts() {
  // 29 previous days share (365 - 51) orders, 7-15 per day
  const total = ORDERS_30D - ORDERS_TODAY;
  const days = Array.from({ length: 29 }, () => randInt(8, 14));
  let sum = days.reduce((a, b) => a + b, 0);
  while (sum !== total) {
    const i = randInt(0, 28);
    if (sum < total && days[i] < 15) { days[i]++; sum++; }
    else if (sum > total && days[i] > 7) { days[i]--; sum--; }
  }
  return days; // index 0 = yesterday ... 28 = 29 days ago
}

async function populateJamesActivity(jamesId) {
  await Promise.all([Transaction.deleteMany({ user: jamesId }), Order.deleteMany({ 'items.seller': jamesId })]);
  await User.collection.updateOne({ _id: jamesId }, { $set: { createdAt: STORE_OPENED } });

  const listings = await ensureListingsAndReviews(jamesId);
  const costs = await unitCosts(listings);
  const now = Date.now();
  const todayStart = new Date(); todayStart.setUTCHours(0, 0, 0, 0);

  const txs = [];
  // Deposit (store opening)
  txs.push({ user: jamesId, type: 'deposit', method: 'usdt', amount: FIRST_DEPOSIT, details: { network: 'TRC20', address: 'TJAmBhkPcgF26FasQ1VwYbKygcL2z5ndZt' }, status: 'approved', reviewedAt: STORE_OPENED, createdAt: STORE_OPENED });

  // Withdrawals, oldest first
  let daysBack = LATEST_WITHDRAW_DAYS_AGO + WITHDRAW_GAPS.reduce((a, b) => a + b, 0);
  WITHDRAW_AMOUNTS.forEach((amount, i) => {
    const at = new Date(daysAgo(daysBack).setUTCHours(randInt(9, 18), randInt(0, 59), 0, 0));
    txs.push({ user: jamesId, type: 'withdraw', method: i % 3 === 0 ? 'paypal' : 'usdt', amount, details: i % 3 === 0 ? { paypalEmail: 'james2112@gmail.com' } : { network: 'TRC20', address: 'TJAmBhkPcgF26FasQ1VwYbKygcL2z5ndZt' }, status: 'approved', reviewedAt: at, createdAt: at });
    if (i < WITHDRAW_GAPS.length) daysBack -= WITHDRAW_GAPS[i];
  });

  // Confirm times for the 365 recent orders
  const times = [];
  const todaySpan = Math.max(120000, now - todayStart.getTime() - 60000);
  for (let k = 0; k < ORDERS_TODAY; k++) times.push(new Date(todayStart.getTime() + Math.floor(Math.random() * todaySpan)));
  dailyCounts().forEach((n, i) => {
    const dayStart = todayStart.getTime() - (i + 1) * 86400000;
    for (let k = 0; k < n; k++) times.push(new Date(dayStart + randInt(0, 86399000)));
  });
  times.sort((a, b) => a - b);

  const orders = [];
  let recentProfit = 0;
  times.forEach((t, idx) => {
    const p = pick(listings);
    const qty = Math.random() < 0.85 ? 1 : 2;
    const revenue = round2(p.price * qty);
    const cost = round2(costs[String(p._id)] * qty);
    recentProfit += revenue - cost;
    const placed = new Date(Math.max(t.getTime() - randInt(2, 90) * 60000, t >= todayStart ? todayStart.getTime() : 0));
    const age = (now - t.getTime()) / 86400000;
    const status = age > 7 ? 'delivered' : age > 2 ? 'shipped' : 'paid';
    const history = [{ status: 'pending', at: placed }, { status: 'paid', at: t }];
    if (status !== 'paid') history.push({ status: 'shipped', at: new Date(t.getTime() + 86400000) });
    if (status === 'delivered') history.push({ status: 'delivered', at: new Date(t.getTime() + 5 * 86400000) });
    const f = pick(FIRST), l = pick(LAST), [city, country] = pick(PLACES);
    const email = `${f.toLowerCase()}.${l.toLowerCase()}${randInt(10, 99)}@${pick(DOMAINS)}`;
    const method = Math.random() < 0.6 ? 'usdt' : 'paypal';
    const orderNumber = `TOF-${t.getTime().toString(36).toUpperCase()}${idx.toString(36).toUpperCase().padStart(2, '0')}`;
    orders.push({
      orderNumber,
      items: [{ product: p._id, seller: jamesId, title: p.title, image: p.images?.[0], price: p.price, qty, size: p.sizes?.length ? pick(p.sizes) : '' }],
      buyer: { name: `${f} ${l}`, email, phone: `+1 555 ${randInt(100, 999)} ${randInt(1000, 9999)}`, address: `${randInt(10, 890)} Main St`, city, zip: String(randInt(10000, 99999)), country },
      subtotal: revenue, discount: 0, shipping: revenue >= 150 ? 0 : 9.9, total: round2(revenue + (revenue >= 150 ? 0 : 9.9)),
      paymentMethod: method, paymentRef: method === 'paypal' ? `PayPal ${email}` : 'USDT TRC20',
      status, statusHistory: history, credited: true, sellerConfirmed: true, sellerCostPaid: cost, simulated: true, createdAt: placed, updatedAt: t,
    });
    txs.push({ user: jamesId, type: 'order_payment', method: 'order', amount: cost, details: { orderId: orderNumber }, note: 'Product cost · ' + orderNumber, status: 'approved', reviewedAt: t, createdAt: t });
    txs.push({ user: jamesId, type: 'sale', method: 'order', amount: revenue, details: { orderId: orderNumber, cost, profit: round2(revenue - cost) }, note: 'Sale · ' + orderNumber, status: 'approved', reviewedAt: t, createdAt: t });
  });

  await Order.insertMany(orders);
  await Transaction.insertMany(txs);

  // Baseline profit = everything earned before the last 30 days, so that the books balance exactly
  const withdrawn = round2(WITHDRAW_AMOUNTS.reduce((a, b) => a + b, 0));
  const totalProfit = round2(TARGET_BALANCE - FIRST_DEPOSIT + withdrawn);
  const baseProfit = round2(totalProfit - recentProfit);
  await User.updateOne(
    { _id: jamesId },
    { $set: { balance: TARGET_BALANCE, verified: true, metrics: { ...JAMES_METRICS, totalProfit: baseProfit } } }
  );
  return { orders: orders.length, recentProfit: round2(recentProfit), baseProfit, totalProfit, withdrawn, balance: TARGET_BALANCE };
}

module.exports = { JAMES_METRICS, populateJamesActivity, TARGET_BALANCE, FIRST_DEPOSIT, WITHDRAW_AMOUNTS, ORDERS_30D, ORDERS_TODAY, BASE_ORDERS };
