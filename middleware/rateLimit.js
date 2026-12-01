// MongoDB-backed rate limiting (works on serverless: no in-memory state between requests)
const LoginAttempt = require('../models/LoginAttempt');

const WINDOW_MS = 15 * 60 * 1000;

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return req.ip || fwd || req.socket?.remoteAddress || 'unknown';
}

async function current(key) {
  const doc = await LoginAttempt.findOne({ key }).lean();
  if (!doc) return null;
  // TTL cleanup runs about once a minute, so double-check expiry here
  if (doc.expireAt && doc.expireAt.getTime() <= Date.now()) {
    await LoginAttempt.deleteOne({ _id: doc._id });
    return null;
  }
  return doc;
}

// Remaining lock time in ms (0 = not locked)
async function lockedFor(key) {
  const doc = await current(key);
  if (!doc || !doc.lockedUntil) return 0;
  return Math.max(0, doc.lockedUntil.getTime() - Date.now());
}

// Record one hit (failed login, message sent...). Locks the key once `max` is reached.
async function hit(key, max = 5, windowMs = WINDOW_MS) {
  const now = Date.now();
  await current(key); // purge if expired
  const doc = await LoginAttempt.findOneAndUpdate(
    { key },
    { $inc: { count: 1 }, $setOnInsert: { expireAt: new Date(now + windowMs) } },
    { upsert: true, new: true }
  );
  if (doc.count >= max && !doc.lockedUntil) {
    const until = new Date(now + windowMs);
    await LoginAttempt.updateOne({ _id: doc._id }, { lockedUntil: until, expireAt: until });
    return { count: doc.count, locked: true };
  }
  return { count: doc.count, locked: !!doc.lockedUntil };
}

function reset(key) {
  return LoginAttempt.deleteOne({ key });
}

const minutes = (ms) => Math.max(1, Math.ceil(ms / 60000));

module.exports = { clientIp, lockedFor, hit, reset, minutes, WINDOW_MS };
