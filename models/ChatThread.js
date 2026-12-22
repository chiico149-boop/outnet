const mongoose = require('mongoose');

// Live customer-service chat. One thread per visitor (identified by a secret random id kept in the browser).
const chatThreadSchema = new mongoose.Schema(
  {
    vid: { type: String, required: true, unique: true, index: true }, // secret visitor id
    name: { type: String, default: 'Guest', maxlength: 80 },
    email: { type: String, default: '', maxlength: 160 },
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
    messages: [
      {
        _id: false,
        from: { type: String, enum: ['visitor', 'admin'], required: true },
        text: { type: String, default: '', maxlength: 1500 },
        image: { type: String, default: '' },
        at: { type: Date, default: Date.now },
      },
    ],
    adminUnread: { type: Number, default: 0 }, // visitor messages the admin has not read yet
    lastMessageAt: { type: Date, default: Date.now, index: true },
    ip: { type: String, default: '' },
    page: { type: String, default: '', maxlength: 200 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ChatThread', chatThreadSchema);
