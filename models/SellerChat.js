const mongoose = require('mongoose');

// Direct admin <-> seller message thread (one thread per seller account).
const sellerChatSchema = new mongoose.Schema(
  {
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    messages: [
      {
        _id: false,
        from: { type: String, enum: ['admin', 'seller'], required: true },
        text: { type: String, default: '', maxlength: 2000 },
        image: { type: String, default: '' },
        at: { type: Date, default: Date.now },
      },
    ],
    sellerUnread: { type: Number, default: 0 },
    adminUnread: { type: Number, default: 0 },
    lastMessageAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('SellerChat', sellerChatSchema);
