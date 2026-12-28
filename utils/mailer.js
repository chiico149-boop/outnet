// Transactional email via the Resend HTTP API (https://resend.com) using global fetch - no extra dependency.
// Configure RESEND_API_KEY and MAIL_FROM (e.g. "THE OUT FIT <orders@yourdomain.com>").
// When not configured, emails are logged and skipped. Sending never throws.

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '$' + Number(n || 0).toFixed(2);

function configured() {
  return !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
}

// Public base URL used in links: SITE_URL env, otherwise the request host
function siteUrl(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '');
  if (req && req.get) return `${req.protocol}://${req.get('host')}`;
  return '';
}

async function send({ to, subject, html, text, replyTo }) {
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!recipients.length) return { skipped: true };
  if (!configured()) {
    console.log(`[mail] skipped (RESEND_API_KEY / MAIL_FROM not set): "${subject}" → ${recipients.join(', ')}`);
    return { skipped: true };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const body = { from: process.env.MAIL_FROM, to: recipients, subject, html, text };
    if (replyTo) body.reply_to = replyTo;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      console.error(`[mail] Resend error ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    console.error('[mail] send failed:', err.message);
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

// Wrapper so callers can fire-and-await without ever failing a request
async function safe(fn) {
  try {
    return await fn();
  } catch (err) {
    console.error('[mail] error:', err.message);
    return { ok: false };
  }
}

// ---------- Template ----------
function layout(title, inner, footerNote = '') {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#f4efe8;font-family:Helvetica,Arial,sans-serif;color:#1a1714">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4efe8;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden">
<tr><td style="background:#0b0a09;padding:26px 30px;text-align:center;border-bottom:3px solid #d4a554">
<span style="font-family:Georgia,'Times New Roman',serif;font-size:24px;letter-spacing:6px;color:#f4efe8;font-weight:bold">THE <span style="color:#d4a554">OUT</span> FIT</span>
</td></tr>
<tr><td style="padding:32px 30px 10px">
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:22px;margin:0 0 16px;color:#0b0a09">${esc(title)}</h1>
${inner}
</td></tr>
<tr><td style="padding:22px 30px 30px;color:#8a8178;font-size:12px;line-height:1.6;border-top:1px solid #eee5d8">
${footerNote ? footerNote + '<br>' : ''}© ${new Date().getFullYear()} THE OUT FIT · Curated fashion marketplace
</td></tr></table></td></tr></table></body></html>`;
}

const p = (html) => `<p style="font-size:15px;line-height:1.6;margin:0 0 14px;color:#3a342e">${html}</p>`;
const button = (href, label) =>
  `<p style="margin:22px 0"><a href="${esc(href)}" style="display:inline-block;background:#d4a554;color:#0b0a09;text-decoration:none;font-weight:bold;padding:13px 26px;border-radius:999px;font-size:14px">${esc(label)}</a></p>`;

function itemsTable(items) {
  const rows = items
    .map(
      (i) => `<tr><td style="padding:10px 0;border-bottom:1px solid #f0e9df;font-size:14px">${esc(i.title)}${i.size ? ` <span style="color:#8a8178">· Size ${esc(i.size)}</span>` : ''} <span style="color:#8a8178">× ${i.qty}</span></td>
<td style="padding:10px 0;border-bottom:1px solid #f0e9df;font-size:14px;text-align:right;white-space:nowrap">${money(i.price * i.qty)}</td></tr>`
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 16px">${rows}</table>`;
}

function totalsTable(o) {
  const row = (label, value, strong) =>
    `<tr><td style="padding:4px 0;font-size:${strong ? 16 : 14}px;${strong ? 'font-weight:bold;color:#0b0a09' : 'color:#5a534c'}">${label}</td><td style="padding:4px 0;text-align:right;font-size:${strong ? 16 : 14}px;${strong ? 'font-weight:bold;color:#0b0a09' : 'color:#5a534c'}">${value}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${row('Subtotal', money(o.subtotal || o.total))}
${o.discount ? row(`Discount${o.coupon?.code ? ' (' + esc(o.coupon.code) + ')' : ''}`, '−' + money(o.discount)) : ''}
${row('Shipping', o.shipping ? money(o.shipping) : 'Free')}
${row('Total', money(o.total), true)}</table>`;
}

const STATUS_TEXT = {
  pending: 'We have received your order and are waiting for payment confirmation.',
  paid: 'Your payment has been confirmed. The seller is preparing your items.',
  shipped: 'Good news — your order is on its way!',
  delivered: 'Your order has been delivered. We hope you love it!',
  cancelled: 'Your order has been cancelled. If you have any questions, just reply to this email.',
};

// ---------- Messages ----------
function orderConfirmation(order, base) {
  const track = `${base}/track?number=${encodeURIComponent(order.orderNumber)}`;
  return module.exports.send({
    to: order.buyer.email,
    subject: `Order ${order.orderNumber} confirmed — THE OUT FIT`,
    html: layout(
      'Thank you for your order!',
      p(`Hi ${esc(order.buyer.name)}, we've received your order <strong>${esc(order.orderNumber)}</strong>.`) +
        p(`Payment method: <strong>${esc(String(order.paymentMethod).toUpperCase())}</strong>. ${STATUS_TEXT.pending}`) +
        itemsTable(order.items) +
        totalsTable(order) +
        button(track, 'Track your order') +
        p(`<span style="font-size:13px;color:#8a8178">You can track your order any time at ${esc(base)}/track with your order number and this email address.</span>`)
    ),
    text: `Thank you for your order ${order.orderNumber}. Total ${money(order.total)}. Track it: ${track}`,
  });
}

function newSale(seller, order, items, base) {
  const amount = items.reduce((a, i) => a + i.price * i.qty, 0);
  return module.exports.send({
    to: seller.email,
    subject: `New sale: ${order.orderNumber} (${money(amount)})`,
    html: layout(
      'You made a sale! 🎉',
      p(`Hi ${esc(seller.name)}, a customer just ordered from <strong>${esc(seller.shopName || seller.name)}</strong>.`) +
        itemsTable(items) +
        p(`Order <strong>${esc(order.orderNumber)}</strong> · Your amount: <strong>${money(amount)}</strong>`) +
        p('Your balance is credited automatically once the order is delivered and payment is confirmed.') +
        button(`${base}/dashboard#orders`, 'Open your dashboard')
    ),
    text: `New sale ${order.orderNumber}: ${items.map((i) => `${i.title} x${i.qty}`).join(', ')} — ${money(amount)}`,
  });
}

function orderStatus(order, base) {
  const track = `${base}/track?number=${encodeURIComponent(order.orderNumber)}`;
  const label = order.status.charAt(0).toUpperCase() + order.status.slice(1);
  return module.exports.send({
    to: order.buyer.email,
    subject: `Order ${order.orderNumber}: ${label}`,
    html: layout(
      `Your order is ${order.status}`,
      p(`Hi ${esc(order.buyer.name)}, ${STATUS_TEXT[order.status] || 'your order status was updated.'}`) +
        itemsTable(order.items) +
        totalsTable(order) +
        button(track, 'Track your order')
    ),
    text: `Order ${order.orderNumber} is now ${order.status}. Track: ${track}`,
  });
}

function passwordReset(user, link) {
  return module.exports.send({
    to: user.email,
    subject: 'Reset your THE OUT FIT password',
    html: layout(
      'Reset your password',
      p(`Hi ${esc(user.name)}, we received a request to reset the password of your account.`) +
        button(link, 'Choose a new password') +
        p('This link expires in 1 hour and can only be used once. If you did not request it, you can safely ignore this email.')
    ),
    text: `Reset your password (valid 1 hour): ${link}`,
  });
}

function contactNotice(msg) {
  const to = process.env.ADMIN_EMAIL;
  if (!to) return Promise.resolve({ skipped: true });
  return module.exports.send({
    to,
    replyTo: msg.email,
    subject: `Contact form: ${msg.subject || 'New message'} — ${msg.name}`,
    html: layout(
      'New contact message',
      p(`<strong>${esc(msg.name)}</strong> &lt;${esc(msg.email)}&gt;`) +
        (msg.subject ? p(`<strong>Subject:</strong> ${esc(msg.subject)}`) : '') +
        `<div style="font-size:15px;line-height:1.6;white-space:pre-wrap;background:#faf6f0;border-radius:10px;padding:16px;color:#3a342e">${esc(msg.message)}</div>`,
      'Reply directly to this email to answer the customer.'
    ),
    text: `${msg.name} <${msg.email}>\n${msg.subject}\n\n${msg.message}`,
  });
}

module.exports = {
  configured,
  siteUrl,
  safe,
  layout,
  // `send` is looked up on module.exports at call time so it can be replaced (e.g. in tests)
  send,
  orderConfirmation: (...a) => safe(() => orderConfirmation(...a)),
  newSale: (...a) => safe(() => newSale(...a)),
  orderStatus: (...a) => safe(() => orderStatus(...a)),
  passwordReset: (...a) => safe(() => passwordReset(...a)),
  contactNotice: (...a) => safe(() => contactNotice(...a)),
};
