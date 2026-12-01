/* THE OUT FIT — client-side SEO helpers (structured data + dynamic meta tags) */
const TOF_SEO = (() => {
  const abs = (u) => {
    try { return new URL(u, location.origin).href; } catch { return u; }
  };

  function setMeta(attr, key, value) {
    if (value == null || value === '') return;
    let el = document.head.querySelector(`meta[${attr}="${key}"]`);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', value);
  }

  function setJsonLd(id, data) {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('script');
      el.type = 'application/ld+json';
      el.id = id;
      document.head.appendChild(el);
    }
    el.textContent = JSON.stringify(data).replace(/</g, '\\u003c');
  }

  function setCanonical(url) {
    let el = document.head.querySelector('link[rel="canonical"]');
    if (!el) {
      el = document.createElement('link');
      el.rel = 'canonical';
      document.head.appendChild(el);
    }
    el.href = url;
  }

  // Update title/description/Open Graph/Twitter tags in one go
  function page({ title, description, image, type, url }) {
    if (title) document.title = title;
    const desc = description ? String(description).replace(/\s+/g, ' ').trim().slice(0, 160) : '';
    setMeta('name', 'description', desc);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', desc);
    setMeta('property', 'og:type', type);
    setMeta('property', 'og:url', url);
    setMeta('property', 'og:image', image && abs(image));
    setMeta('name', 'twitter:title', title);
    setMeta('name', 'twitter:description', desc);
    setMeta('name', 'twitter:image', image && abs(image));
  }

  // Product page: meta tags + schema.org Product (with offers, rating, reviews) + breadcrumbs
  function product(p, reviews = []) {
    if (!p) return;
    try {
      const url = `${location.origin}/product?id=${p._id}`;
      const images = (p.images || []).filter(Boolean).map(abs);
      const seller = p.seller || {};
      const title = `${p.title} — THE OUT FIT`;
      page({ title, description: p.description || `${p.title} at THE OUT FIT.`, image: images[0], type: 'product', url });
      setMeta('property', 'product:price:amount', Number(p.price || 0).toFixed(2));
      setMeta('property', 'product:price:currency', 'USD');
      setCanonical(url);

      const data = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: p.title,
        image: images,
        description: (p.description || '').slice(0, 5000),
        sku: String(p._id),
        brand: { '@type': 'Brand', name: 'THE OUT FIT' },
        category: p.category?.name,
        url,
        offers: {
          '@type': 'Offer',
          url,
          priceCurrency: 'USD',
          price: Number(p.price || 0).toFixed(2),
          availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          itemCondition: 'https://schema.org/NewCondition',
          seller: { '@type': 'Organization', name: seller.shopName || seller.name || 'THE OUT FIT' },
        },
      };
      if (p.numReviews > 0 && p.rating > 0) {
        data.aggregateRating = { '@type': 'AggregateRating', ratingValue: Number(p.rating).toFixed(1), reviewCount: p.numReviews, bestRating: 5, worstRating: 1 };
      }
      const rv = (reviews || []).slice(0, 10).map((r) => ({
        '@type': 'Review',
        author: { '@type': 'Person', name: r.name || 'Customer' },
        datePublished: r.createdAt ? String(r.createdAt).slice(0, 10) : undefined,
        reviewBody: r.comment || undefined,
        reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
      }));
      if (rv.length) data.review = rv;
      setJsonLd('ld-product', data);

      const crumbs = [{ name: 'Home', item: location.origin + '/' }];
      if (p.category?.slug) crumbs.push({ name: p.category.name, item: `${location.origin}/shop?category=${p.category.slug}` });
      crumbs.push({ name: p.title, item: url });
      setJsonLd('ld-breadcrumbs', {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.item })),
      });
    } catch (err) {
      console.warn('SEO:', err);
    }
  }

  return { page, product, setMeta, setJsonLd, setCanonical };
})();
