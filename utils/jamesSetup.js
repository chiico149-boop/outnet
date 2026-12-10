// Shared setup for James's seller account (james2112@gmail.com):
// - Balance: $83,000
// - 1 initial deposit of $5,000 from 3 years ago
// - 8 approved withdrawals totaling $62,000 spread over the last 2.5 years
// - 40 listings with 168 total 5-star reviews
const User = require('../models/User');
const Product = require('../models/Product');
const Review = require('../models/Review');
const Transaction = require('../models/Transaction');

const JAMES_METRICS = {
  todaySales: 50,
  totalSales: 5000,
  todayProfit: 4000,
  totalProfit: 90000,
  followers: 2410,
};

const FIRST_DEPOSIT = 5000;
const WITHDRAW_AMOUNTS = [5500, 7000, 8500, 6000, 9000, 8000, 7500, 10500]; // 8 parts, total = 62,000
const TARGET_LISTINGS = 40;
const TARGET_REVIEWS = 168;

const REVIEWERS = [
  'Emma W.', 'Liam K.', 'Olivia R.', 'Noah S.', 'Ava M.', 'Yasmine B.', 'Lucas D.', 'Mia T.',
  'Karim A.', 'Chloé P.', 'James H.', 'Sara N.', 'Daniel V.', 'Ines F.', 'Omar Z.', 'Sophia L.',
  'Mason C.', 'Ella G.', 'Ethan B.', 'Layla H.', 'Julian R.', 'Maya K.', 'Adam T.', 'Hannah M.',
];
const FIVE_STAR_COMMENTS = [
  'Absolutely love it! The quality is amazing for the price.',
  'Exceeded my expectations. Fits perfectly and looks even better in person.',
  'Fast shipping and beautiful packaging. Will definitely order again!',
  'Premium feel, great materials. Got so many compliments.',
  'Exactly as pictured. 10/10 would recommend this seller.',
  'Luxury quality and very reliable shipping. Five stars!',
];

const daysAgo = (d) => new Date(Date.now() - d * 86400000);

async function populateJamesActivity(jamesId) {
  // 1. Wallet history: 1 deposit ($5,000, 3 years ago) + 8 withdrawals ($62,000 spread over 2.5 years)
  await Transaction.deleteMany({ user: jamesId });
  const txs = [];

  const depAt = new Date('2023-12-10T12:00:00Z'); // 3 years ago (2023)
  // Store opened date = same date as the $5,000 initial deposit in 2023
  await User.collection.updateOne({ _id: jamesId }, { $set: { createdAt: depAt } });
  txs.push({
    user: jamesId,
    type: 'deposit',
    method: 'usdt',
    amount: FIRST_DEPOSIT,
    details: { network: 'TRC20', address: 'TJAmBhkPcgF26FasQ1VwYbKygcL2z5ndZt' },
    status: 'approved',
    reviewedAt: depAt,
    createdAt: depAt,
  });

  // 8 withdrawals divided across 2.5 years (~900 days)
  WITHDRAW_AMOUNTS.forEach((amount, i) => {
    const days = Math.round(900 - i * (840 / 7)); // 900d, 780d, 660d, 540d, 420d, 300d, 180d, 60d ago
    const at = daysAgo(days);
    txs.push({
      user: jamesId,
      type: 'withdraw',
      method: i % 3 === 0 ? 'paypal' : 'usdt',
      amount,
      details: i % 3 === 0 ? { paypalEmail: 'james2112@gmail.com' } : { network: 'TRC20', address: 'TJAmBhkPcgF26FasQ1VwYbKygcL2z5ndZt' },
      status: 'approved',
      reviewedAt: at,
      createdAt: at,
    });
  });
  await Transaction.insertMany(txs);

  // 2. Top up James's shop to 40 listings from the master catalog
  let listings = await Product.find({ seller: jamesId, isCatalog: false });
  if (listings.length < TARGET_LISTINGS) {
    const existingSrc = new Set(listings.map((p) => String(p.sourceProduct || '')));
    const catItems = await Product.find({ isCatalog: true, status: 'active' }).lean();
    const toAdd = catItems.filter((c) => !existingSrc.has(String(c._id))).slice(0, TARGET_LISTINGS - listings.length);
    if (toAdd.length) {
      const created = await Product.insertMany(
        toAdd.map((c, idx) => ({
          title: c.title,
          description: c.description,
          price: Math.round(c.price * 1.75 * 100) / 100,
          comparePrice: c.comparePrice > c.price * 1.75 ? c.comparePrice : 0,
          images: c.images,
          category: c.category,
          seller: jamesId,
          stock: 25 + ((idx * 7) % 60),
          sizes: c.sizes,
          colors: c.colors,
          sales: 80 + ((idx * 37) % 180),
          sourceProduct: c._id,
        }))
      );
      listings = listings.concat(created);
    }
  }

  // 3. Distribute 168 five-star reviews across his listings
  if (listings.length) {
    const ids = listings.map((p) => p._id);
    await Review.deleteMany({ product: { $in: ids } });
    const perProduct = Math.floor(TARGET_REVIEWS / listings.length);
    const remainder = TARGET_REVIEWS % listings.length;
    const allReviews = [];
    for (let idx = 0; idx < listings.length; idx++) {
      const n = perProduct + (idx < remainder ? 1 : 0);
      for (let k = 0; k < n; k++) {
        allReviews.push({
          product: listings[idx]._id,
          name: REVIEWERS[(idx * 7 + k) % REVIEWERS.length],
          rating: 5,
          comment: FIVE_STAR_COMMENTS[(idx + k) % FIVE_STAR_COMMENTS.length],
          createdAt: daysAgo(((k * 13 + idx) % 180) + 1),
        });
      }
      await Product.updateOne({ _id: listings[idx]._id }, { $set: { rating: 5, numReviews: n } });
    }
    if (allReviews.length) await Review.insertMany(allReviews);
  }
}

module.exports = { JAMES_METRICS, populateJamesActivity };
