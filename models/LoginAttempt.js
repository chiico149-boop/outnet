const mongoose = require('mongoose');

// Failed-attempt counters for rate limiting (login, contact form, password reset...).
// Stored in MongoDB because serverless instances don't share memory.
// Documents are removed automatically by the TTL index once expireAt has passed.
const loginAttemptSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  lockedUntil: { type: Date, default: null },
  expireAt: { type: Date, required: true },
});

loginAttemptSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('LoginAttempt', loginAttemptSchema);
