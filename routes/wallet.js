// Seller wallet: deposit / withdraw via PayPal and USDT
const express = require('express');
const QRCode = require('qrcode');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const { requireSeller } = require('../middleware/auth');
const { NETWORKS, validUsdtAddress, validEmail, depositAddresses, depositNetworks } = require('../utils/payments');
const { computeSellerStats } = require('../utils/sellerStats');
const upload = require('../middleware/upload');
const { saveImages } = require('../utils/images');

const router = express.Router();

// Sellers must not see where a deposit came from: manual credits are shown as a plain, completed deposit
function maskTx(t) {
  if (t.type === 'admin_credit') return { ...t, type: 'deposit', method: 'deposit', details: {}, note: '', status: 'approved' };
  if (t.type === 'admin_debit') return { ...t, type: 'adjustment', method: 'deposit', details: {}, note: '' };
  return t;
}
router.use(requireSeller);

const MIN_DEPOSIT = 10;
const MIN_WITHDRAW = 20;

function money(v) {
  const n = Math.round(Number(v) * 100) / 100;
  return Number.isFinite(n) ? n : 0;
}

// GET /api/wallet  -> balance, ledger totals, deposits/withdrawals history and order earnings
router.get('/', async (req, res) => {
  const fresh = await User.findById(req.user._id).select('balance metrics').lean();
  const [stats, moneyTxs, sales, costs] = await Promise.all([
    computeSellerStats({ ...req.user.toObject(), ...fresh }),
    Transaction.find({ user: req.user._id, type: { $nin: ['sale', 'order_payment'] } }).sort({ createdAt: -1 }).limit(100).lean(),
    Transaction.find({ user: req.user._id, type: 'sale', status: 'approved' }).sort({ createdAt: -1 }).limit(60).lean(),
    Transaction.find({ user: req.user._id, type: 'order_payment', status: 'approved' }).sort({ createdAt: -1 }).limit(120).lean(),
  ]);
  const costByOrder = {};
  costs.forEach((c) => {
    const k = c.details?.orderId || '';
    costByOrder[k] = (costByOrder[k] || 0) + c.amount;
  });
  const seenOrders = new Set();
  const orderEarnings = [];
  for (const s of sales) {
    const oid = s.details?.orderId || String(s._id);
    if (seenOrders.has(oid)) continue;
    seenOrders.add(oid);
    const cost = s.details?.cost !== undefined
      ? Math.round(s.details.cost * 100) / 100
      : Math.round((costByOrder[s.details?.orderId || ''] || s.amount * 0.75) * 100) / 100;
    const profit = s.details?.profit !== undefined
      ? Math.round(s.details.profit * 100) / 100
      : Math.round((s.amount - cost) * 100) / 100;
    orderEarnings.push({ _id: s._id, createdAt: s.createdAt, orderId: s.details?.orderId || '', revenue: s.amount, cost, profit });
  }
  res.set('Cache-Control', 'no-store');
  res.json({
    balance: stats.balance,
    totalDeposited: stats.totalDeposited,
    totalWithdrawn: stats.totalWithdrawn,
    withdrawCount: stats.withdrawCount,
    totalProfit: stats.totalProfit,
    todayProfit: stats.todayProfit,
    pendingDeposits: stats.pendingDeposits,
    pendingWithdrawals: stats.pendingWithdrawals,
    transactions: moneyTxs.map(maskTx),
    orderEarnings,
    depositAddresses: depositAddresses(),
    depositNetworks: depositNetworks(),
    paypalReceiver: process.env.PAYPAL_RECEIVER_EMAIL || '',
    payout: req.user.payout,
    limits: { minDeposit: MIN_DEPOSIT, minWithdraw: MIN_WITHDRAW },
  });
});

// GET /api/wallet/qr/:network  -> QR code for our deposit address
router.get('/qr/:network', async (req, res) => {
  const addr = depositAddresses()[req.params.network];
  if (!addr) return res.status(404).json({ message: 'Unknown network' });
  const dataUrl = await QRCode.toDataURL(addr, { margin: 1, width: 220, color: { dark: '#111111', light: '#ffffff' } });
  res.json({ address: addr, qr: dataUrl });
});

function optionalReceipt(req, res, next) {
  if (req.is('multipart/form-data')) {
    return upload.single('receipt')(req, res, (err) => {
      if (err) return res.status(400).json({ message: err.message });
      next();
    });
  }
  next();
}

// POST /api/wallet/deposit
// body: { method: 'paypal'|'usdt', amount, paypalEmail, network, receipt(file) }
router.post('/deposit', optionalReceipt, async (req, res) => {
  const { method } = req.body;
  const amount = money(req.body.amount);
  if (amount < MIN_DEPOSIT) return res.status(400).json({ message: `Minimum deposit is $${MIN_DEPOSIT}` });
  if (amount > 100000) return res.status(400).json({ message: 'Maximum deposit is $100,000' });

  const details = {};
  if (method === 'paypal') {
    if (!validEmail(req.body.paypalEmail)) return res.status(400).json({ message: 'Enter the PayPal email you paid from' });
    details.paypalEmail = req.body.paypalEmail.trim();
  } else if (method === 'usdt') {
    const { network } = req.body;
    if (!depositNetworks().includes(network)) return res.status(400).json({ message: 'Choose a USDT network' });
    if (!req.file) return res.status(400).json({ message: 'Please upload your USDT transfer receipt photo' });
    const [receiptUrl] = await saveImages([req.file]);
    details.network = network;
    details.address = depositAddresses()[network];
    details.receipt = receiptUrl;
  } else {
    return res.status(400).json({ message: 'Choose a payment method' });
  }

  const tx = await Transaction.create({ user: req.user._id, type: 'deposit', method, amount, details, status: 'pending' });
  res.status(201).json({ ok: true, transaction: tx, message: 'Deposit submitted. It will be credited after confirmation.' });
});

// POST /api/wallet/withdraw
// body: { method: 'paypal'|'usdt', amount, paypalEmail, network, address }
router.post('/withdraw', async (req, res) => {
  const { method } = req.body;
  const amount = money(req.body.amount);
  if (amount < MIN_WITHDRAW) return res.status(400).json({ message: `Minimum withdrawal is $${MIN_WITHDRAW}` });

  const details = {};
  if (method === 'paypal') {
    if (!validEmail(req.body.paypalEmail)) return res.status(400).json({ message: 'Enter a valid PayPal email' });
    details.paypalEmail = req.body.paypalEmail.trim();
  } else if (method === 'usdt') {
    const { network, address } = req.body;
    if (!NETWORKS.includes(network)) return res.status(400).json({ message: 'Choose a USDT network' });
    if (!validUsdtAddress(network, address)) {
      return res.status(400).json({
        message: network === 'TRC20' ? 'Invalid TRC20 address (starts with T, 34 chars)' : `Invalid ${network} address (0x + 40 hex chars)`,
      });
    }
    details.network = network;
    details.address = String(address).trim();
  } else {
    return res.status(400).json({ message: 'Choose a withdrawal method' });
  }

  // Atomically reserve the funds so balance can't go negative
  const updated = await User.findOneAndUpdate(
    { _id: req.user._id, balance: { $gte: amount } },
    { $inc: { balance: -amount } },
    { new: true }
  );
  if (!updated) return res.status(400).json({ message: 'Insufficient balance' });

  const tx = await Transaction.create({ user: req.user._id, type: 'withdraw', method, amount, details, status: 'pending' });
  res.status(201).json({ ok: true, transaction: tx, balance: updated.balance, message: 'Withdrawal requested. Funds are on hold until processed.' });
});

module.exports = router;
