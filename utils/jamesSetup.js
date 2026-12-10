// Shared setup for James's seller account (james2112@gmail.com):
// - Balance: $83,000
// - 4 approved deposits totaling $152,000
// - 8 approved withdrawals totaling $62,000
// - 4 listings with 168 total 5-star reviews (42 each)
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

const DEPOSIT_AMOUNTS = [28000, 36000, 42000, 46000]; // total = 152,000
const WITHDRAW_AMOUNTS = [5500, 7000, 8500, 6000, 9000, 8000, 7500, 10500]; // 8 parts, total = 62,000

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
  // 1. Wallet history: $152k in (4 deposits) and $62k out (8 withdrawals)
  await Transaction.deleteMany({ user: jamesId });
  const txs = [];
  DEPOSIT_AMOUNTS.forEach((amount, i) => {
    const at = daysAgo(55 - i * 12);
    txs.push({
      user: jamesId,
      type: 'deposit',
      method: i % 2 === 0 ? 'usdt' : 'paypal',
      amount,
      details: i % 2 === 0 ? { network: 'TRC20', address: 'TJAmBhkPcgF26FasQ1VwYbKygcL2z5ndZt' } : { paypalEmail: 'james2112@gmail.com' },
      status: 'approved',
      reviewedAt: at,
      createdAt: at,
    });
  });
  WITHDRAW_AMOUNTS.forEach((amount, i) => {
    const at = daysAgo(45 - i * 5);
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

  // 2. Ensure James has 4 listings and 168 five-star reviews (42 per listing)
  let listings = await Product.find({ seller: jamesId, isCatalog: false });
  if (!listings.length) {
    const catItems = await Product.find({ isCatalog: true, status: 'active' }).limit(4).lean();
    if (catItems.length) {
      listings = await Product.insertMany(
        catItems.map((c) => ({
          title: c.title,
          description: c.description,
          price: Math.round(c.price * 1.8 * 100) / 100,
          images: c.images,
          category: c.category,
          seller: jamesId,
          stock: 45,
          sizes: c.sizes,
          colors: c.colors,
          sales: 1250,
          sourceProduct: c._id,
        }))
      );
    }
  }
  if (listings.length) {
    const ids = listings.map((p) => p._id);
    await Review.deleteMany({ product: { $in: ids } });
    const perProduct = Math.floor(168 / listings.length);
    const remainder = 168 % listings.length;
    const allReviews = [];
    for (let idx = 0; idx < listings.length; idx++) {
      const n = perProduct + (idx < remainder ? 1 : 0);
      for (let k = 0; k < n; k++) {
        allReviews.push({
          product: listings[idx]._id,
          name: REVIEWERS[(idx * 7 + k) % REVIEWERS.length],
          rating: 5,
          comment: FIVE_STAR_COMMENTS[(idx + k) % FIVE_STAR_COMMENTS.length],
          createdAt: daysAgo((k % 60) + 1),
        });
      }
      await Product.updateOne({ _id: listings[idx]._id }, { $set: { rating: 5, numReviews: n } });
    }
    await Review.insertMany(allReviews);
  }
}

module.exports = { JAMES_METRICS, populateJamesActivity };
