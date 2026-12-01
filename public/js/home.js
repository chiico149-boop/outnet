(async () => {
  const { I, $, $$, esc, api, productCard, cacheProducts, renderLayout, reveal, avatar, stars, toast, loadCategories } = TOF;
  // Start the catalogue requests right away (in parallel with the header) - they are CDN-cached
  const dataP = Promise.all([api('/api/products?featured=1&limit=8'), api('/api/products?limit=80'), api('/api/sellers?limit=8')]);
  await renderLayout();
  $$('[data-i]').forEach((el) => (el.innerHTML = I[el.dataset.i] || ''));

  // Categories
  const cats = await loadCategories();
  $('#cat-grid').innerHTML = cats
    .map(
      (c) => `
      <a class="cat-tile reveal" href="/shop?category=${c.slug}">
        <img src="${esc(c.image)}" alt="${esc(c.name)}" loading="lazy">
        <span class="go">${I.arrow.replace('<svg', '<svg width="18"')}</span>
        <div class="info"><h3>${esc(c.name)}</h3><span>${c.count} products · ${esc(c.description)}</span></div>
      </a>`
    )
    .join('');

  // Featured + stats
  const [featured, all, sellers] = await dataP;
  cacheProducts(featured.items);
  cacheProducts(all.items);
  $('#featured-grid').innerHTML = featured.items.map(productCard).join('') || '<p class="muted">No products yet.</p>';
  $('#stat-products').textContent = all.total + '+';
  $('#stat-sellers').textContent = sellers.length;

  // A row per category with its listings
  const byCat = {};
  all.items.forEach((p) => {
    const slug = p.category?.slug;
    if (slug) (byCat[slug] = byCat[slug] || []).push(p);
  });
  $('#category-rows').innerHTML = cats
    .filter((c) => byCat[c.slug]?.length)
    .map(
      (c) => `
      <section class="section" style="padding-top:0">
        <div class="container">
          <div class="section-head">
            <div><span class="eyebrow">${esc(c.description)}</span><h2>${esc(c.name)}</h2></div>
            <a href="/shop?category=${c.slug}" class="link-arrow">Shop ${esc(c.name)} ${I.arrow.replace('<svg', '<svg width="16"')}</a>
          </div>
          <div class="product-grid">${byCat[c.slug].slice(0, 4).map(productCard).join('')}</div>
        </div>
      </section>`
    )
    .join('');

  // Sellers
  $('#seller-grid').innerHTML = sellers
    .map(
      (s) => `
      <a class="seller-card reveal" href="/seller?id=${s._id}">
        ${avatar(s)}
        <h3>${esc(s.shopName || s.name)}</h3>
        <div class="rating-line" style="justify-content:center">${stars(s.rating)} ${s.rating || '—'}</div>
        <div class="meta"><div><strong>${s.products}</strong>Products</div><div><strong>${s.sales}</strong>Sales</div></div>
      </a>`
    )
    .join('');

  reveal();

  $('#newsletter-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#newsletter-btn');
    btn.disabled = true;
    try {
      const r = await api('/api/newsletter', { method: 'POST', body: { email: $('#newsletter-email').value } });
      e.target.reset();
      TOF.modal('You are on the list! 🎉', '<p class="text-2">' + esc(r.message) + '</p><p>Use this code at checkout for <strong>10% off</strong> your first order:</p><div class="addr" style="justify-content:center;font-size:1.4rem;letter-spacing:.15em;font-weight:700;color:var(--gold)">' + esc(r.code) + '</div><a class="btn btn-gold btn-block mt-2" href="/shop">Start shopping</a>');
    } catch (err) { toast(err.message, 'error'); }
    btn.disabled = false;
  });
})();
