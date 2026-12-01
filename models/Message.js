const mongoose = require('mongoose');

// Contact form messages (admin inbox)
const messageSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
    subject: { type: String, trim: true, maxlength: 150, default: '' },
    message: { type: String, required: true, maxlength: 5000 },
    read: { type: Boolean, default: false },
    ip: { type: String, default: '' },
  },
  { timestamps: true }
);

messageSchema.index({ read: 1, createdAt: -1 });

module.exports = mongoose.model('Message', messageSchema);
