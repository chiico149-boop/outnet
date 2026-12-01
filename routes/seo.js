// SEO routes: /robots.txt and /sitemap.xml (dynamic, so they always use the right absolute URL)
const express = require('express');
const { connectDB } = require('../utils/db');

const router = express.Router();

const STATIC_PAGES = [
  { loc: '/', priority: '1.0', changefreq: 'daily' },
  { loc: '/shop', priority: '0.9', changefreq: 'daily' },
  { loc: '/about', priority: '0.5', changefreq: 'monthly' },
  { loc: '/contact', priority: '0.5', changefreq: 'monthly' },
  { loc: '/shipping-policy', priority: '0.4', changefreq: 'monthly' },
  { loc: '/refund-policy', priority: '0.4', changefreq: 'monthly' },
  { loc: '/terms', priority: '0.3', changefreq: 'yearly' },
  { loc: '/privacy', priority: '0.3', changefreq: 'yearly' },
  { loc: '/signup', priority: '0.4', changefreq: 'monthly' },
];

const baseUrl = (req) => (process.env.SITE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
const xmlEsc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);

router.get('/robots.txt', (req, res) => {
  res.type('text/plain').set('Cache-Control', 'public, max-age=3600');
  res.send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /dashboard',
      'Disallow: /the-outfit-admin',
      'Disallow: /api/',
      'Disallow: /cart',
      '',
      `Sitemap: ${baseUrl(req)}/sitemap.xml`,
      '',
    ].join('\n')
  );
});

router.get('/sitemap.xml', async (req, res) => {
  try {
    await connectDB();
    const Category = require('../models/Category');
    const Product = require('../models/Product');
    const User = require('../models/User');

    const blocked = await User.find({ status: 'blocked' }).distinct('_id');
    const [cats, products, sellers] = await Promise.all([
      Category.find().sort({ order: 1, name: 1 }).select('slug updatedAt').lean(),
      Product.find({ isCatalog: false, status: 'active', seller: { $nin: blocked } }).select('_id updatedAt').lean(),
      User.find({ role: 'seller', status: { $ne: 'blocked' } }).select('_id updatedAt').lean(),
    ]);

    const base = baseUrl(req);
    const url = (loc, lastmod, changefreq, priority) =>
      `  <url><loc>${xmlEsc(base + loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}${changefreq ? `<changefreq>${changefreq}</changefreq>` : ''}${priority ? `<priority>${priority}</priority>` : ''}</url>`;

    const lines = [
      ...STATIC_PAGES.map((p) => url(p.loc, null, p.changefreq, p.priority)),
      ...cats.map((c) => url(`/shop?category=${encodeURIComponent(c.slug)}`, day(c.updatedAt), 'daily', '0.8')),
      ...products.map((p) => url(`/product?id=${p._id}`, day(p.updatedAt), 'weekly', '0.7')),
      ...sellers.map((s) => url(`/seller?id=${s._id}`, day(s.updatedAt), 'weekly', '0.5')),
    ];

    res.type('application/xml').set('Cache-Control', 'public, max-age=600, s-maxage=3600');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${lines.join('\n')}\n</urlset>\n`);
  } catch (err) {
    console.error('Sitemap error:', err.message);
    res.status(503).type('text/plain').set('Cache-Control', 'no-store').send('Sitemap temporarily unavailable');
  }
});

module.exports = router;
