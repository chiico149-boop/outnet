// Single source of truth for seller numbers. Everything is derived from the wallet ledger
// (Transaction collection) + an optional historical baseline stored in user.metrics, so the
// overview, wallet, public store and admin panel always show the same, up-to-date values.
//
//   Profit of an order  = sale revenue (type 'sale') - product cost paid (type 'order_payment')
//   Total sales         = metrics.totalSales (orders before tracking) + tracked sale count
//   Total profit        = metrics.totalProfit (profit before tracking) + tracked profit
//   Today sales/profit  = today's tracked orders (+ an admin override that only applies on that day)
const mongoose = require('mongoose');
const Transaction = require('../models/Transaction');
const Product = require('../models/Product');

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const utcDayKey = (d = new Date()) => new Date(d).toISOString().slice(0, 10);
const utcDayStart = (d = new Date()) => {
  const x = new Date(d);
  x.setUTCHours(0, 0, 0, 0);
  return x;
};

async function computeSellerStats(user, { listings } = {}) {
  const sellerId = new mongoose.Types.ObjectId(String(user._id));
  const todayStart = utcDayStart();
  const since30 = new Date(todayStart);
  since30.setUTCDate(since30.getUTCDate() - 29);

  const profitExpr = { $ifNull: ['$details.profit', { $multiply: ['$amount', 0.25] }] };
  const orderKeyExpr = { $ifNull: ['$details.orderId', '$_id'] };

  const [totals, today, daily, money, prods] = await Promise.all([
    Transaction.aggregate([
      { $match: { user: sellerId, status: 'approved', type: 'sale' } },
      { $group: { _id: orderKeyExpr, amount: { $first: '$amount' }, profit: { $first: profitExpr } } },
      { $group: { _id: null, n: { $sum: 1 }, amount: { $sum: '$amount' }, profit: { $sum: '$profit' } } },
    ]),
    Transaction.aggregate([
      { $match: { user: sellerId, status: 'approved', type: 'sale', createdAt: { $gte: todayStart } } },
      { $group: { _id: orderKeyExpr, amount: { $first: '$amount' }, profit: { $first: profitExpr } } },
      { $group: { _id: null, n: { $sum: 1 }, amount: { $sum: '$amount' }, profit: { $sum: '$profit' } } },
    ]),
    Transaction.aggregate([
      { $match: { user: sellerId, status: 'approved', type: 'sale', createdAt: { $gte: since30 } } },
      { $group: { _id: orderKeyExpr, createdAt: { $first: '$createdAt' }, amount: { $first: '$amount' }, profit: { $first: profitExpr } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
          n: { $sum: 1 },
          amount: { $sum: '$amount' },
          profit: { $sum: '$profit' },
        },
      },
    ]),
    Transaction.aggregate([
      { $match: { user: sellerId, type: { $in: ['deposit', 'admin_credit', 'withdraw', 'admin_debit'] } } },
      { $group: { _id: { type: '$type', status: '$status' }, n: { $sum: 1 }, amount: { $sum: '$amount' } } },
    ]),
    listings ? Promise.resolve(listings) : Product.find({ seller: sellerId, isCatalog: false }).select('sales numReviews status stock rating').lean(),
  ]);

  const saleAll = totals[0] || { n: 0, amount: 0, profit: 0 };
  const saleToday = today[0] || { n: 0, amount: 0, profit: 0 };

  // 30-day chart (UTC days, oldest -> newest)
  const buckets = new Map();
  for (let i = 0; i < 30; i++) {
    const d = new Date(since30);
    d.setUTCDate(since30.getUTCDate() + i);
    const key = utcDayKey(d);
    buckets.set(key, { date: key, amount: 0, orders: 0, profit: 0 });
  }
  for (const r of daily) {
    const b = buckets.get(r._id);
    if (!b) continue;
    b.amount = round2(b.amount + r.amount);
    b.orders += r.n;
    b.profit = round2(b.profit + r.profit);
  }
  const chart = [...buckets.values()];

  const m = user.metrics || {};
  const todayOverride = m.todayDate === utcDayKey();
  const listingSales = prods.reduce((a, p) => a + (p.sales || 0), 0);
  const hasBaseline = (m.totalSales || 0) > 0 || (m.totalProfit || 0) > 0;

  const sumMoney = (type, status = 'approved') => money.filter((r) => r._id.type === type && r._id.status === status).reduce((a, r) => a + r.amount, 0);
  const countMoney = (type, status = 'approved') => money.filter((r) => r._id.type === type && r._id.status === status).reduce((a, r) => a + r.n, 0);

  return {
    balance: round2(user.balance),
    todaySales: saleToday.n + (todayOverride ? m.todaySales || 0 : 0),
    todayProfit: round2(saleToday.profit + (todayOverride ? m.todayProfit || 0 : 0)),
    todayRevenue: round2(saleToday.amount),
    totalSales: hasBaseline ? (m.totalSales || 0) + saleAll.n : Math.max(listingSales, saleAll.n),
    totalProfit: round2((m.totalProfit || 0) + saleAll.profit),
    trackedRevenue: round2(saleAll.amount),
    trackedCost: round2(saleAll.amount - saleAll.profit),
    followers: m.followers || 0,
    chart,
    revenue30: round2(chart.reduce((a, b) => a + b.amount, 0)),
    profit30: round2(chart.reduce((a, b) => a + b.profit, 0)),
    orders30: chart.reduce((a, b) => a + b.orders, 0),
    totalDeposited: round2(sumMoney('deposit') + sumMoney('admin_credit')),
    totalWithdrawn: round2(sumMoney('withdraw')),
    withdrawCount: countMoney('withdraw'),
    pendingDeposits: round2(sumMoney('deposit', 'pending')),
    pendingWithdrawals: round2(sumMoney('withdraw', 'pending')),
    listings: prods.length,
    active: prods.filter((p) => p.status === 'active').length,
    reviews: prods.reduce((a, p) => a + (p.numReviews || 0), 0),
    lowStock: prods.filter((p) => p.status === 'active' && p.stock <= 5).length,
  };
}

module.exports = { computeSellerStats, round2, utcDayKey, utcDayStart };
