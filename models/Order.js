const mongoose = require('mongoose');

const ORDER_STATUSES = ['pending', 'confirmed', 'paid', 'shipped', 'delivered', 'cancelled'];

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, unique: true },
    items: [
      {
        product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
        seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        title: String,
        image: String,
        price: Number,
        qty: Number,
        size: String,
      },
    ],
    buyer: {
      name: { type: String, required: true },
      email: { type: String, required: true },
      phone: String,
      address: { type: String, required: true },
      city: String,
      country: String,
      zip: String,
    },
    subtotal: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    shipping: { type: Number, default: 0 },
    coupon: {
      code: { type: String, default: '' },
      percent: { type: Number, default: 0 },
    },
    total: { type: Number, required: true },
    paymentMethod: { type: String, enum: ['card', 'paypal', 'usdt'], required: true },
    paymentRef: String,
    status: { type: String, enum: ORDER_STATUSES, default: 'pending' },
    statusHistory: [{ _id: false, status: { type: String, enum: ORDER_STATUSES }, at: { type: Date, default: Date.now } }],
    credited: { type: Boolean, default: false },
    sellerConfirmed: { type: Boolean, default: false },
    sellerCostPaid: { type: Number, default: 0 },
    // Stock is reserved (decremented) at checkout and restored once if the order is cancelled
    stockReserved: { type: Boolean, default: false },
    stockRestored: { type: Boolean, default: false },
    simulated: { type: Boolean, default: false },
  },
  { timestamps: true }
);

orderSchema.index({ createdAt: -1, _id: -1 });
orderSchema.index({ 'items.seller': 1, createdAt: -1 });

orderSchema.pre('save', function (next) {
  if (!this.orderNumber) {
    this.orderNumber = 'TOF-' + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 900 + 100);
  }
  next();
});

module.exports = mongoose.model('Order', orderSchema);
module.exports.ORDER_STATUSES = ORDER_STATUSES;
