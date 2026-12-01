const mongoose = require('mongoose');

const subscriberSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 160 },
    source: { type: String, default: 'home', maxlength: 40 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Subscriber', subscriberSchema);
