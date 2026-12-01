const mongoose = require('mongoose');

const couponSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, match: /^[A-Z0-9_-]{3,30}$/ },
    percent: { type: Number, required: true, min: 1, max: 90 },
    active: { type: Boolean, default: true },
    expiresAt: { type: Date, default: null },
    maxUses: { type: Number, default: null, min: 1 }, // null = unlimited
    uses: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

const normalize = (code) => String(code || '').trim().toUpperCase();

// Why a coupon can't be used right now ('' = usable)
couponSchema.methods.problem = function () {
  if (!this.active) return 'This discount code is no longer active';
  if (this.expiresAt && this.expiresAt.getTime() < Date.now()) return 'This discount code has expired';
  if (this.maxUses && this.uses >= this.maxUses) return 'This discount code has reached its usage limit';
  return '';
};

// Returns { coupon } or { error }
couponSchema.statics.check = async function (code) {
  const c = normalize(code);
  if (!c) return { error: 'Enter a discount code' };
  const coupon = await this.findOne({ code: c });
  if (!coupon) return { error: 'Invalid discount code' };
  const problem = coupon.problem();
  return problem ? { error: problem } : { coupon };
};

// Atomically count one use (respecting active / expiry / maxUses). Returns the updated coupon or null.
couponSchema.statics.redeem = function (id) {
  const now = new Date();
  return this.findOneAndUpdate(
    {
      _id: id,
      active: true,
      $and: [
        { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
        { $or: [{ maxUses: null }, { $expr: { $lt: ['$uses', '$maxUses'] } }] },
      ],
    },
    { $inc: { uses: 1 } },
    { new: true }
  );
};

couponSchema.statics.normalize = normalize;

module.exports = mongoose.model('Coupon', couponSchema);
