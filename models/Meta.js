const mongoose = require('mongoose');

// Tiny key/value store (one-time migration markers etc.)
const metaSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: mongoose.Schema.Types.Mixed,
});

module.exports = mongoose.model('Meta', metaSchema);
