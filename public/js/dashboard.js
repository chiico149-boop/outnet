/* Seller dashboard */
(async () => {
  const { I, $, $$, esc, money, date, dateTime, shortDate, api, avatar, toast, modal, renderLayout, qs } = TOF;
  await renderLayout();
  $$('[data-i]').forEach((el) => (el.innerHTML = I[el.dataset.i] || ''));

  let me;
  try {
    me = (await api('/api/auth/me')).user;
  } catch {
    location.href = '/login';
    return;
  }
  let categories = await TOF.loadCategories();
  const main = $('#dash-main');

  function openSupportChat(prefillText = '') {
    if (window.TOFChat) {
      window.TOFChat.open({ name: me.name, email: me.email, text: prefillText });
    } else {
      const fab = document.getElementById('chat-fab');
      if (fab) fab.click();
    }
  }

  function verificationBadge(extraStyle = '') {
    return me.verified
      ? `<span class="pill success" style="${extraStyle}" title="Verified store">${I.check.replace('<svg', '<svg width="12"')} Verified store</span>`
      : `<button type="button" class="pill neutral verify-badge-off" data-verify-prompt style="${extraStyle}" title="Unverified — click to contact support for approval">${I.check.replace('<svg', '<svg width="12"')} Verified store</button>`;
  }

  function openVerificationPrompt() {
    modal('Store Verification Required', `
      <p class="text-2">Your store is <strong style="color:var(--text)">not verified yet</strong>, so the verification badge is off and product listing is locked.</p>
      <p class="text-2">Please contact <strong style="color:var(--text)">THE OUT FIT Support</strong> in live chat so our team can review and approve your store. You can also send photos/documents directly in the chat.</p>
      <div class="flex wrap mt-3" style="justify-content:flex-end;gap:10px">
        <button type="button" class="btn" data-close>Close</button>
        <button type="button" class="btn btn-gold" id="vp-open-chat">Open Support Chat</button>
      </div>`, {
      onOpen: (m, close) => {
        m.querySelector('#vp-open-chat').onclick = () => {
          close();
          openSupportChat('Hello Support, I would like to verify my store: ' + (me.shopName || me.name));
        };
      },
    });
  }

  function unverifiedBanner() {
    if (me.verified) return '';
    return `<div class="alert warning flex between wrap" style="align-items:center;gap:12px">
      <span>⚠ <strong>Store verification required:</strong> Your verification badge is currently off. Contact support to approve your store before listing products.</span>
      <button type="button" class="btn btn-sm btn-gold" data-verify-prompt>Verify Store</button>
    </div>`;
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-verify-prompt]')) openVerificationPrompt();
  });

  function renderWho() {
    $('#who').innerHTML = `${avatar(me)}<div><strong style="display:block;line-height:1.2">${esc(me.shopName || me.name)}</strong><span class="hint">${esc(me.email)}</span><div style="margin-top:6px">${verificationBadge('font-size:.7rem')}</div></div>`;
    $('#view-store').href = '/seller?id=' + me._id;
  }
  renderWho();

  const STATUS_PILL = { pending: 'warning', confirmed: 'info', approved: 'success', rejected: 'danger', paid: 'success', shipped: 'info', delivered: 'success', cancelled: 'danger', active: 'success', hidden: 'neutral' };
  const pill = (s) => `<span class="pill ${STATUS_PILL[s] || 'neutral'}">${esc(STATUS_LABEL[s] || s)}</span>`;
  const TX_LABEL = { deposit: 'Deposit', withdraw: 'Withdrawal', adjustment: 'Adjustment', admin_credit: 'Deposit', admin_debit: 'Adjustment', sale: 'Sale', order_payment: 'Order payment' };
  const STATUS_LABEL = { approved: 'done', paid: 'paid', confirmed: 'confirmed' };
  const txDetails = (t) => {
    const d = t.details || {};
    if (t.method === 'deposit') return t.type === 'adjustment' ? 'Balance adjustment' : 'Deposit done';
    if (t.method === 'card') return `${esc(d.cardBrand || 'Card')} •••• ${esc(d.cardLast4 || '')}`;
    if (t.method === 'paypal') return `PayPal · ${esc(d.paypalEmail || '')}`;
    if (t.method === 'usdt') return `USDT ${esc(d.network || '')} · <span title="${esc(d.address || d.txHash)}">${esc((d.txHash || d.address || '').slice(0, 14))}…</span>${d.receipt ? ` · <a href="${esc(d.receipt)}" target="_blank" rel="noopener" style="color:var(--gold);text-decoration:underline">View receipt</a>` : ''}`;
    if (t.method === 'order') return 'Order ' + esc(d.orderId || '');
    return esc(t.note || 'Admin');
  };
  const isCredit = (t) => ['deposit', 'admin_credit', 'sale'].includes(t.type);
  const txTable = (txs) => `
    <div class="table-wrap"><table>
      <thead><tr><th>Date</th><th>Type</th><th>Method / details</th><th>Amount</th><th>Status</th></tr></thead>
      <tbody>${txs.map((t) => `<tr>
        <td>${shortDate(t.createdAt)}</td><td>${TX_LABEL[t.type] || t.type}</td><td>${txDetails(t)}</td>
        <td style="color:${isCredit(t) ? 'var(--success)' : 'var(--danger)'};font-weight:600">${isCredit(t) ? '+' : '−'}${money(t.amount)}</td>
        <td>${pill(t.status)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted center">No transactions yet</td></tr>'}</tbody>
    </table></div>`;

  let lastUnreadMsgs = 0;
  function updateSellerMsgBadge(n, notify = false) {
    const count = Number(n || 0);
    const el = $('#cnt-seller-msg');
    if (el) {
      el.textContent = count > 9 ? '9+' : count;
      el.classList.toggle('hidden', !count);
    }
    if (notify && count > lastUnreadMsgs && currentTab !== 'messages') {
      toast(`You have ${count} new message${count > 1 ? 's' : ''} from Admin!`, 'info');
    }
    lastUnreadMsgs = count;
  }

  // ---------------- Tabs ----------------
  const tabs = {
    async overview() {
      const s = await api('/api/seller/stats');
      updateSellerMsgBadge(s.unreadMessages || 0, true);
      const warn = (me.warnings || []).map((w) => `<div class="alert warning">${I.flag.replace('<svg', '<svg width="14" style="vertical-align:-2px"')} <strong>Admin notice:</strong> ${esc(w.reason)}</div>`).join('');
      const msgAlert = s.unreadMessages
        ? `<div class="alert success flex between wrap" style="align-items:center;gap:12px"><span>📩 <strong>New message from Admin (${s.unreadMessages}):</strong> You have an unread message waiting in your inbox.</span><button type="button" class="btn btn-sm btn-gold" id="ov-open-msgs">Open Messages</button></div>`
        : '';
      main.innerHTML = `
        ${qs('welcome') ? '<div class="alert success">🎉 Welcome to THE OUT FIT! Verify your store with support, then start choosing products or adding listings.</div>' : ''}
        ${msgAlert}
        ${unverifiedBanner()}
        ${warn}
        <div class="flex between wrap"><div><h1>Hello, ${esc(me.name.split(' ')[0])} ${verificationBadge('vertical-align:middle;margin-left:8px;font-size:.75rem')}</h1><p class="text-2 mb-0">Here's what's happening with your shop.</p></div>
          <div class="flex wrap"><button class="btn btn-gold" id="ov-add">${I.plus} Add listing</button><button class="btn" id="ov-choose">Choose products</button></div></div>
        <div class="stat-grid">
          <div class="stat highlight"><span>Balance</span><strong>${money(s.balance)}</strong></div>
          <div class="stat"><span>Today total sales</span><strong>${Number(s.todaySales || 0).toLocaleString()}</strong></div>
          <div class="stat"><span>Total sales</span><strong>${Number(s.totalSales || 0).toLocaleString()}</strong>${s.totalSales >= 1000 ? '<span class="pill success mt-1">1K+ Orders</span>' : ''}</div>
          <div class="stat"><span>Today sales profit</span><strong>${money(s.todayProfit)}</strong></div>
          <div class="stat highlight"><span>Sales profit total</span><strong>${money(s.totalProfit)}</strong></div>
          <div class="stat"><span>Followers</span><strong>${Number(s.followers || 0).toLocaleString()}</strong></div>
          <div class="stat"><span>Reviews</span><strong>${s.reviews}</strong></div>
        </div>
        ${s.lowStock ? `<div class="alert warning">⚠ ${s.lowStock} of your active listing${s.lowStock > 1 ? 's are' : ' is'} almost out of stock (5 or fewer). Update the stock in <a href="#" id="go-listings" class="gold-text">My listings</a>.</div>` : ''}
        <div class="card chart-card"><div class="chart-top"><div><h3>Sales — last 30 days</h3><span class="hint">Credited sales per day</span></div>
          <div class="chart-nums"><div><span>Revenue</span><strong>${money(s.revenue30)}</strong></div><div><span>Profit</span><strong>${money(s.profit30 || 0)}</strong></div><div><span>Orders</span><strong>${Number(s.orders30 || 0).toLocaleString()}</strong></div></div></div>
          ${salesChart(s.chart)}</div>
        <div class="flex wrap" style="gap:12px;margin-bottom:30px">
          <button class="btn btn-success" id="ov-deposit">${I.down} Deposit</button>
          <button class="btn btn-warning" id="ov-withdraw">${I.up} Withdraw</button>
        </div>
        <h3>Recent orders</h3>
        ${ordersTable(s.orders.slice(0, 5))}`;
      $('#ov-add').onclick = () => (me.verified ? listingForm() : openVerificationPrompt());
      if ($('#ov-open-msgs')) $('#ov-open-msgs').onclick = () => go('messages');
      bindChart();
      if ($('#go-listings')) $('#go-listings').onclick = (e) => { e.preventDefault(); go('listings'); };
      $('#ov-choose').onclick = () => go('catalog');
      $('#ov-deposit').onclick = () => go('wallet', 'deposit');
      $('#ov-withdraw').onclick = () => go('wallet', 'withdraw');
      bindOrderConfirm(() => tabs.overview());
    },

    async listings() {
      const items = await api('/api/seller/products');
      main.innerHTML = `
        ${unverifiedBanner()}
        <div class="flex between wrap"><div><h1>My listings</h1><p class="text-2">Products listed here appear on the home page and in their category.</p></div>
          <div class="flex wrap"><button class="btn" id="ls-bulk">Bulk upload (CSV)</button><button class="btn" id="ls-choose">Choose from catalog</button><button class="btn btn-gold" id="ls-add">${I.plus} Add listing</button></div></div>
        <div class="table-wrap mt-2"><table>
          <thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Rating</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${items.map((p) => `<tr>
            <td><div class="td-product"><img src="${esc(p.images[0])}" alt=""><div><a href="/product?id=${p._id}" target="_blank"><strong>${esc(p.title)}</strong></a>${p.sourceProduct ? '<div class="hint">From catalog</div>' : ''}</div></div></td>
            <td>${esc(p.category?.name || '')}</td><td>${money(p.price)}</td><td style="${p.stock <= 0 ? 'color:var(--danger);font-weight:700' : p.stock <= 5 ? 'color:var(--warning);font-weight:700' : ''}">${p.stock <= 0 ? 'Sold out' : p.stock}</td>
            <td>${p.rating ? p.rating.toFixed(1) + ' ★ (' + p.numReviews + ')' : '—'}</td><td>${pill(p.status)}</td>
            <td><div class="actions"><button class="btn btn-sm" data-edit="${p._id}">Edit</button>
              <button class="btn btn-sm" data-toggle="${p._id}" data-status="${p.status}">${p.status === 'active' ? 'Hide' : 'Show'}</button>
              <button class="btn btn-sm btn-danger" data-del="${p._id}">Delete</button></div></td></tr>`).join('') ||
            '<tr><td colspan="7" class="center muted" style="padding:40px">No listings yet. Add your first product!</td></tr>'}</tbody>
        </table></div>`;
      $('#ls-add').onclick = () => (me.verified ? listingForm() : openVerificationPrompt());
      $('#ls-choose').onclick = () => go('catalog');
      $('#ls-bulk').onclick = () => (me.verified ? bulkModal() : openVerificationPrompt());
      $$('[data-edit]').forEach((b) => (b.onclick = () => listingForm(items.find((p) => p._id === b.dataset.edit))));
      $$('[data-toggle]').forEach((b) => (b.onclick = async () => {
        const fd = new FormData();
        fd.append('status', b.dataset.status === 'active' ? 'hidden' : 'active');
        try { await api('/api/seller/products/' + b.dataset.toggle, { method: 'PUT', body: fd }); tabs.listings(); } catch (e) { toast(e.message, 'error'); }
      }));
      $$('[data-del]').forEach((b) => (b.onclick = async () => {
        if (!confirm('Delete this listing permanently?')) return;
        try { await api('/api/seller/products/' + b.dataset.del, { method: 'DELETE' }); toast('Listing deleted', 'success'); tabs.listings(); } catch (e) { toast(e.message, 'error'); }
      }));
    },

    async catalog() {
      const items = await api('/api/seller/catalog');
      main.innerHTML = `
        ${unverifiedBanner()}
        <h1>Choose products</h1>
        <p class="text-2">Pick products from our supplier catalog, set your selling price and they'll be listed in your shop instantly. We handle sourcing &amp; shipping.</p>
        <div class="flex wrap mt-2 mb-2">
          <select class="input" id="cat-filter" style="max-width:260px"><option value="">All categories</option>${categories.map((c) => `<option value="${c._id}">${esc(c.name)}</option>`).join('')}</select>
        </div>
        <div class="catalog-grid" id="catalog-grid"></div>`;
      const draw = (list) => {
        $('#catalog-grid').innerHTML = list.map((p) => {
          const suggested = Math.round(p.price * 1.35 * 100) / 100;
          return `<div class="catalog-item">
            <img src="${esc(p.images[0])}" alt="${esc(p.title)}" loading="lazy">
            <div class="body">
              <span class="hint">${esc(p.category?.name || '')}</span>
              <h4>${esc(p.title)}</h4>
              <div class="costs"><span>Supplier cost</span><strong>${money(p.price)}</strong></div>
              <div class="costs"><span>Suggested price</span><strong>${money(suggested)}</strong></div>
              <div class="costs"><span>Your profit</span><span class="profit">${money(suggested - p.price)}</span></div>
              ${p.chosen ? `<button class="btn btn-sm btn-block mt-1" disabled>${I.check} In your shop</button>`
                : `<button class="btn btn-gold btn-sm btn-block mt-1" data-choose="${p._id}" data-cost="${p.price}" data-suggest="${suggested}" data-title="${esc(p.title)}">${I.plus} Choose product</button>`}
            </div></div>`;
        }).join('') || '<p class="muted">No catalog products in this category.</p>';
        $$('[data-choose]').forEach((b) => (b.onclick = () => (me.verified ? chooseModal(b.dataset) : openVerificationPrompt())));
      };
      draw(items);
      $('#cat-filter').onchange = (e) => draw(e.target.value ? items.filter((p) => p.category?._id === e.target.value) : items);
    },

    async wallet(mode = 'deposit') {
      const w = await api('/api/wallet');
      main.innerHTML = `
        <h1>Wallet</h1><p class="text-2">Deposit funds and withdraw your earnings via PayPal or USDT.</p>
        <div class="stat-grid">
          <div class="stat highlight"><span>Available balance</span><strong>${money(w.balance)}</strong></div>
          <div class="stat"><span>Total sales profit</span><strong>${money(w.totalProfit || 0)}</strong></div>
          <div class="stat"><span>Today sales profit</span><strong>${money(w.todayProfit || 0)}</strong></div>
          <div class="stat"><span>Total withdrawn</span><strong>${money(w.totalWithdrawn || 0)}</strong>${w.withdrawCount ? `<span class="hint">${w.withdrawCount} withdrawals</span>` : ''}</div>
          <div class="stat"><span>Pending withdrawals</span><strong>${money(w.pendingWithdrawals)}</strong></div>
        </div>
        <div class="card">
          <div class="tabs" style="margin-top:-8px">
            <button class="tab ${mode === 'deposit' ? 'active' : ''}" data-mode="deposit" id="tab-deposit">Deposit</button>
            <button class="tab ${mode === 'withdraw' ? 'active' : ''}" data-mode="withdraw" id="tab-withdraw">Withdraw</button>
          </div>
          <label class="hint">Payment method</label>
          <div class="methods mt-1" style="max-width:620px;grid-template-columns:repeat(2,1fr)">
            <div class="method active" data-m="usdt" id="m-usdt"><div class="m-ico">${I.usdt}</div><strong>USDT</strong><span>TRC20 (Tron)</span></div>
            <div class="method" data-m="paypal" id="m-paypal"><div class="m-ico">${I.paypal}</div><strong>PayPal</strong><span>Fast &amp; secure</span></div>
          </div>
          <form id="wallet-form" style="max-width:620px"></form>
        </div>
        <h3 class="mt-4">Deposits &amp; withdrawals</h3>
        ${txTable(w.transactions)}
        <h3 class="mt-4">Order earnings <span class="hint" style="font-weight:400">(latest ${w.orderEarnings?.length || 0})</span></h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Date</th><th>Order</th><th>Sale price</th><th>Product cost</th><th>Profit</th></tr></thead>
          <tbody>${(w.orderEarnings || []).map((e) => `<tr><td>${shortDate(e.createdAt)}</td><td><strong>${esc(e.orderId)}</strong></td>
            <td>${money(e.revenue)}</td><td style="color:var(--danger)">−${money(e.cost)}</td><td style="color:var(--success);font-weight:600">+${money(e.profit)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted center">No confirmed orders yet</td></tr>'}</tbody>
        </table></div>`;
      let method = 'usdt';
      const draw = () => drawWalletForm(mode, method, w);
      $$('[data-mode]').forEach((t) => (t.onclick = () => { mode = t.dataset.mode; $$('[data-mode]').forEach((x) => x.classList.toggle('active', x === t)); draw(); }));
      $$('[data-m]').forEach((m) => (m.onclick = () => { method = m.dataset.m; $$('[data-m]').forEach((x) => x.classList.toggle('active', x === m)); draw(); }));
      draw();
    },

    async orders() {
      const s = await api('/api/seller/stats');
      updateSellerMsgBadge(s.unreadMessages || 0, true);
      const pending = s.orders.filter((o) => o.status === 'pending').length;
      main.innerHTML = `
        <div class="flex between wrap">
          <div><h1>Orders</h1><p class="text-2">Approve and confirm orders using your wallet balance. Profit is credited once admin confirms payment.</p></div>
          ${pending ? `<button class="btn btn-gold" id="ord-confirm-all">Approve &amp; Confirm All (${pending})</button>` : ''}
        </div>
        ${ordersTable(s.orders)}`;
      bindOrderConfirm(() => tabs.orders());
      if ($('#ord-confirm-all')) {
        $('#ord-confirm-all').onclick = async () => {
          const btn = $('#ord-confirm-all');
          const pendingButtons = [...$$('[data-confirm-ord]', main)];
          const total = pendingButtons.length;
          if (!total) return;
          btn.disabled = true;
          const loader = showLoadingWindow(`Confirming 1 of ${total}…`, 'Confirmed 0 of ' + total);
          let confirmed = 0;
          let totalCost = 0;
          let stoppedInsufficient = false;
          try {
            for (let i = 0; i < total; i++) {
              const b = pendingButtons[i];
              loader.update(`Confirming ${i + 1} of ${total}…`, `Confirmed ${confirmed} of ${total}`);
              try {
                const r = await api(`/api/seller/orders/${b.dataset.confirmOrd}/confirm`, { method: 'POST' });
                confirmed++;
                totalCost += Number(r.costPaid || 0);
                markRowConfirmed(b);
                loader.update(`Confirming ${Math.min(i + 2, total)} of ${total}…`, `Confirmed ${confirmed} of ${total}`);
              } catch (err) {
                if (/already confirmed/i.test(err.message)) {
                  markRowConfirmed(b);
                } else if (/insufficient/i.test(err.message)) {
                  stoppedInsufficient = true;
                }
              }
            }
            if (confirmed === 0 && stoppedInsufficient) {
              loader.close();
              toast('Insufficient balance', 'error');
              btn.disabled = false;
              return;
            }
            loader.done('Done!', `Confirmed ${confirmed} of ${total} order(s)`);
            await new Promise((res) => setTimeout(res, 900));
            loader.close();
            toast(`Done! ${confirmed} of ${total} order(s) confirmed · Cost ${money(totalCost)} deducted${stoppedInsufficient ? ' (some skipped: insufficient balance)' : ''}`, stoppedInsufficient ? 'warning' : 'success');
            me = (await api('/api/auth/me')).user;
            tabs.orders();
          } catch (e) {
            loader.close();
            toast(e.message, 'error');
            btn.disabled = false;
          }
        };
      }
    },

    async settings() {
      main.innerHTML = `
        <h1>Settings</h1>
        <div class="grid-2 mt-3" style="gap:24px;align-items:start">
          <form class="card" id="profile-form">
            <div class="flex between wrap" style="align-items:center;margin-bottom:14px">
              <h3 style="margin:0">Shop profile</h3>
              ${verificationBadge()}
            </div>
            <div class="flex wrap" style="align-items:center;gap:14px;margin-bottom:16px">
              <div id="pf-avatar-wrap">${avatar(me)}</div>
              <div>
                <label class="btn btn-sm btn-gold" style="cursor:pointer">
                  Upload shop photo
                  <input type="file" id="pf-avatar-file" accept="image/*" hidden>
                </label>
                <div class="hint mt-1">JPG, PNG, WEBP · auto-resized</div>
              </div>
            </div>
            <div class="field"><label>Full name</label><input class="input" name="name" value="${esc(me.name)}"></div>
            <div class="field"><label>Shop name</label><input class="input" name="shopName" value="${esc(me.shopName || '')}"></div>
            <div class="field"><label>Bio</label><textarea class="input" name="bio" maxlength="500">${esc(me.bio || '')}</textarea></div>
            <div class="grid-2"><div class="field"><label>Country</label><input class="input" name="country" value="${esc(me.country || '')}"></div>
            <div class="field"><label>Phone</label><input class="input" name="phone" value="${esc(me.phone || '')}"></div></div>
            <div class="field"><label>Avatar image URL (optional)</label><input class="input" id="pf-avatar-url" name="avatar" value="${esc(me.avatar || '')}" placeholder="https://…"></div>
            <button class="btn btn-gold" id="save-profile">Save profile</button>
          </form>
          <div>
            <form class="card" id="payout-form">
              <h3>Payment information</h3>
              <p class="hint">Default payout details used for withdrawals.</p>
              <div class="field"><label>PayPal email</label><input class="input" type="email" name="paypalEmail" value="${esc(me.payout?.paypalEmail || '')}"></div>
              <div class="field"><label>USDT network</label><select class="input" name="usdtNetwork">${['', 'TRC20', 'ERC20', 'BEP20'].map((n) => `<option value="${n}" ${me.payout?.usdtNetwork === n ? 'selected' : ''}>${n || 'Select network'}</option>`).join('')}</select></div>
              <div class="field"><label>USDT wallet address</label><input class="input" name="usdtAddress" value="${esc(me.payout?.usdtAddress || '')}" placeholder="T… or 0x…"></div>
              <button class="btn btn-gold" id="save-payout">Save payment info</button>
            </form>
            <form class="card mt-3" id="password-form">
              <h3>Change password</h3>
              <div class="field"><label>Current password</label><input class="input" type="password" name="current" required></div>
              <div class="field"><label>New password</label><input class="input" type="password" name="next" required minlength="6"></div>
              <button class="btn" id="save-password">Update password</button>
            </form>
          </div>
        </div>`;
      const save = (form) => async (e) => {
        e.preventDefault();
        try {
          me = (await api('/api/auth/profile', { method: 'PUT', body: Object.fromEntries(new FormData(form)) })).user;
          renderWho();
          toast('Saved', 'success');
        } catch (err) { toast(err.message, 'error'); }
      };
      $('#pf-avatar-file').onchange = async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          const compressed = await TOF.compressImage(f, 600, 0.85);
          const fd = new FormData();
          fd.append('avatar', compressed);
          const r = await api('/api/auth/avatar', { method: 'POST', body: fd });
          me = r.user;
          $('#pf-avatar-wrap').innerHTML = avatar(me);
          $('#pf-avatar-url').value = me.avatar || '';
          renderWho();
          toast('Shop photo updated!', 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
      };
      $('#profile-form').onsubmit = save($('#profile-form'));
      $('#payout-form').onsubmit = save($('#payout-form'));
      $('#password-form').onsubmit = async (e) => {
        e.preventDefault();
        try { await api('/api/auth/password', { method: 'PUT', body: Object.fromEntries(new FormData(e.target)) }); toast('Password updated', 'success'); e.target.reset(); }
        catch (err) { toast(err.message, 'error'); }
      };
    },
  };

  function showLoadingWindow(title, subtitle) {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal" style="max-width:360px;text-align:center;padding:30px 24px">
      <div id="lw-icon" style="margin:0 auto 14px;width:42px;height:42px">
        <svg viewBox="0 0 40 40" width="42" height="42" style="color:var(--gold)"><circle cx="20" cy="20" r="16" fill="none" stroke="currentColor" stroke-width="3.5" stroke-opacity="0.2"/><path d="M36 20a16 16 0 0 0-16-16" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" from="0 20 20" to="360 20 20" dur="0.75s" repeatCount="indefinite"/></path></svg>
      </div>
      <h3 id="lw-title" style="margin:0 0 6px">${esc(title)}</h3>
      <p id="lw-sub" class="text-2 mb-0" style="font-size:.9rem">${esc(subtitle || 'Please wait…')}</p>
    </div>`;
    document.body.appendChild(bg);
    return {
      update(t, s) {
        const tEl = bg.querySelector('#lw-title');
        const sEl = bg.querySelector('#lw-sub');
        if (tEl) tEl.textContent = t;
        if (sEl && s !== undefined) sEl.textContent = s;
      },
      done(t, s) {
        const icon = bg.querySelector('#lw-icon');
        if (icon) icon.innerHTML = `<svg viewBox="0 0 40 40" width="42" height="42" style="color:var(--success)"><circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" stroke-width="3"/><path d="M12 20.5l5.5 5.5L28.5 14" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
        this.update(t, s);
      },
      close: () => bg.remove(),
    };
  }

  function markRowConfirmed(btn) {
    const tr = btn.closest('tr');
    if (!tr) return;
    const tds = tr.querySelectorAll('td');
    if (tds[5]) tds[5].innerHTML = pill('confirmed');
    if (tds[6]) tds[6].innerHTML = '<span class="hint" style="color:var(--gold)">✓ Confirmed</span>';
  }

  function ordersTable(orders) {
    return `<div class="table-wrap"><table>
      <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Items</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead>
      <tbody>${orders.map((o) => `<tr><td><strong>${esc(o.orderNumber)}</strong></td><td>${date(o.createdAt)}</td>
        <td>${esc(o.buyer.name)}<div class="hint">${esc([o.buyer.city, o.buyer.country].filter(Boolean).join(', '))}</div></td>
        <td>${o.items.map((i) => `${esc(i.title)} ×${i.qty}${i.size ? ' (' + esc(i.size) + ')' : ''}`).join('<br>')}</td>
        <td><strong>${money(o.amount)}</strong></td><td>${pill(o.status)}</td>
        <td>${o.status === 'pending'
          ? `<button class="btn btn-sm btn-gold" data-confirm-ord="${o._id}">Approve &amp; Confirm</button>`
          : o.status === 'confirmed'
            ? '<span class="hint" style="color:var(--gold)">✓ Confirmed</span>'
            : o.status === 'cancelled'
              ? '<span class="hint">Cancelled</span>'
              : '<span class="hint" style="color:var(--success)">✓ Paid</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="center muted" style="padding:30px">No orders yet</td></tr>'}</tbody></table></div>`;
  }

  function bindOrderConfirm(refresh) {
    $$('[data-confirm-ord]', main).forEach((b) => {
      b.onclick = async () => {
        b.disabled = true;
        const loader = showLoadingWindow('Confirming order…', 'Verifying balance and processing order.');
        const started = Date.now();
        try {
          const r = await api(`/api/seller/orders/${b.dataset.confirmOrd}/confirm`, { method: 'POST' });
          const elapsed = Date.now() - started;
          if (elapsed < 400) await new Promise((res) => setTimeout(res, 400 - elapsed));
          markRowConfirmed(b);
          loader.done('Done!', `Order ${r.orderNumber} confirmed`);
          await new Promise((res) => setTimeout(res, 650));
          loader.close();
          toast(`Done! Order ${r.orderNumber} confirmed · Cost ${money(r.costPaid)} deducted`, 'success');
          me = (await api('/api/auth/me')).user;
          refresh();
        } catch (e) {
          loader.close();
          if (/already confirmed/i.test(e.message)) {
            markRowConfirmed(b);
            toast('Order was already confirmed', 'info');
            refresh();
          } else {
            toast(e.message, 'error');
            b.disabled = false;
          }
        }
      };
    });
  }

  // ---------------- Wallet forms ----------------
  async function drawWalletForm(mode, method, w) {
    const f = $('#wallet-form');
    const amountField = `<div class="field"><label for="w-amount">Amount (USD)</label><input class="input" type="number" step="0.01" min="${mode === 'deposit' ? w.limits.minDeposit : w.limits.minWithdraw}" id="w-amount" required placeholder="0.00">
      <span class="hint">Minimum ${money(mode === 'deposit' ? w.limits.minDeposit : w.limits.minWithdraw)}${mode === 'withdraw' ? ' · Available ' + money(w.balance) : ''}</span></div>`;
    const submitLabel = mode === 'deposit' ? 'Submit deposit' : 'Request withdrawal';

    if (method === 'paypal') {
      f.innerHTML = mode === 'deposit'
        ? `${amountField}
          <div class="alert warning" style="color:var(--text-2)">Send the payment to our PayPal account <strong style="color:var(--text)">${esc(w.paypalReceiver)}</strong>, then confirm below with the email you paid from.</div>
          <div class="field"><label for="pp-email">Your PayPal email</label><input class="input" type="email" id="pp-email" required value="${esc(w.payout?.paypalEmail || '')}"></div>
          <button type="submit" class="paypal-btn" id="wallet-submit">Pay with ${I.paypal}</button>`
        : `${amountField}
          <div class="field"><label for="pp-email">PayPal email to receive funds</label><input class="input" type="email" id="pp-email" required value="${esc(w.payout?.paypalEmail || '')}"></div>
          <button type="submit" class="paypal-btn" id="wallet-submit">Withdraw to ${I.paypal}</button>`;
    } else {
      f.innerHTML = `
        ${amountField}
        <div class="field"><label for="u-net">Network</label><select class="input" id="u-net">
          ${(mode === 'deposit' ? (w.depositNetworks?.length ? w.depositNetworks : ['TRC20']) : ['TRC20', 'ERC20', 'BEP20']).map((n) => `<option value="${n}" ${(mode === 'withdraw' && w.payout?.usdtNetwork === n) ? 'selected' : ''}>USDT · ${n} ${n === 'TRC20' ? '(Tron)' : n === 'ERC20' ? '(Ethereum)' : '(BNB Smart Chain)'}</option>`).join('')}
        </select></div>
        ${mode === 'deposit'
          ? `<div class="usdt-box usdt-addr-only" id="usdt-box"></div>
             <div class="field mt-2">
               <label for="w-receipt">Upload transfer receipt (photo) *</label>
               <label class="dropzone" id="w-receipt-zone" style="padding:14px;cursor:pointer">
                 <div id="w-receipt-label">Click to upload photo of your USDT transfer</div>
                 <input type="file" id="w-receipt" accept="image/*" hidden>
               </label>
               <div id="w-receipt-prev" class="mt-1 hidden" style="display:flex;align-items:center;gap:10px">
                 <img id="w-receipt-img" style="width:54px;height:54px;object-fit:cover;border-radius:8px;border:1px solid var(--border)" alt="Receipt preview">
                 <span class="hint" id="w-receipt-name"></span>
               </div>
             </div>`
          : `<div class="field"><label for="u-addr">Your USDT wallet address</label><input class="input" id="u-addr" required value="${esc(w.payout?.usdtAddress || '')}" placeholder="T… (TRC20) or 0x… (ERC20/BEP20)"></div>
             <p class="hint">⚠ Make sure the address matches the selected network, otherwise funds may be lost.</p>`}
        <button class="btn btn-gold btn-lg btn-block" id="wallet-submit">${submitLabel}</button>`;
      let receiptFile = null;
      if (mode === 'deposit') {
        const showAddr = () => {
          const net = $('#u-net').value;
          const addr = (w.depositAddresses || {})[net] || '';
          $('#usdt-box').innerHTML = `
            <div><span class="pill">Send only USDT (${net})</span>
            <p class="hint mb-0" style="margin-top:12px">Deposit address · ${net} network</p>
            <div class="addr"><span class="grow">${esc(addr)}</span><button type="button" class="icon-btn" style="width:34px;height:34px" id="copy-addr" title="Copy">${I.copy}</button></div>
            <p class="hint mt-1 mb-0">Credited after network confirmation &amp; review.</p></div>`;
          $('#copy-addr').onclick = () => navigator.clipboard.writeText(addr).then(() => toast('Address copied', 'success'));
        };
        $('#u-net').onchange = showAddr;
        showAddr();
        $('#w-receipt').onchange = async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          receiptFile = await TOF.compressImage(file, 1200, 0.85);
          $('#w-receipt-img').src = URL.createObjectURL(receiptFile);
          $('#w-receipt-name').textContent = file.name;
          $('#w-receipt-prev').classList.remove('hidden');
          $('#w-receipt-label').textContent = 'Change receipt photo';
        };
      }
    }

    f.onsubmit = async (e) => {
      e.preventDefault();
      let body;
      if (mode === 'deposit' && method === 'usdt') {
        const file = f.querySelector('#w-receipt')?.files?.[0];
        if (!file) return toast('Please upload a photo of your USDT transfer receipt', 'error');
        const compressed = await TOF.compressImage(file, 1200, 0.85);
        body = new FormData();
        body.append('method', method);
        body.append('amount', $('#w-amount').value);
        body.append('network', $('#u-net').value);
        body.append('receipt', compressed);
      } else {
        body = { method, amount: $('#w-amount').value };
        if (method === 'paypal') body.paypalEmail = $('#pp-email').value;
        if (method === 'usdt') { body.network = $('#u-net').value; if (mode === 'withdraw') body.address = $('#u-addr').value; }
      }
      const btn = $('#wallet-submit'); btn.disabled = true;
      try {
        const r = await api('/api/wallet/' + mode, { method: 'POST', body });
        toast(r.message, 'success');
        me = (await api('/api/auth/me')).user;
        tabs.wallet(mode);
      } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
    };
  }

  // ---------------- Sales chart ----------------
  function salesChart(days) {
    const W = 760, H = 190, padL = 6, padB = 22, top = 10;
    const max = Math.max(1, ...days.map((d) => d.amount));
    const bw = (W - padL) / days.length;
    const bars = days.map((d, i) => {
      const h = d.amount ? Math.max(3, ((H - padB - top) * d.amount) / max) : 2;
      const x = padL + i * bw + bw * 0.16;
      return `<rect class="bar" x="${x.toFixed(1)}" y="${(H - padB - h).toFixed(1)}" width="${(bw * 0.68).toFixed(1)}" height="${h.toFixed(1)}" rx="3" data-d="${d.date}" data-a="${d.amount}" data-o="${d.orders}"/>`;
    }).join('');
    const labels = days.map((d, i) => (i % 5 === 0 || i === days.length - 1 ? `<text x="${(padL + i * bw + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${d.date.slice(5).replace('-', '/')}</text>` : '')).join('');
    const grid = [0.25, 0.5, 0.75, 1].map((f) => `<line x1="0" x2="${W}" y1="${(H - padB - (H - padB - top) * f).toFixed(1)}" y2="${(H - padB - (H - padB - top) * f).toFixed(1)}"/>`).join('');
    return `<div class="sales-chart" id="sales-chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><g class="grid">${grid}</g>${bars}${labels}</svg><div class="chart-tip" id="chart-tip"></div></div>`;
  }
  function bindChart() {
    const wrap = $('#sales-chart');
    if (!wrap) return;
    const tip = $('#chart-tip');
    $$('.bar', wrap).forEach((b) => {
      b.addEventListener('mousemove', (e) => {
        const r = wrap.getBoundingClientRect();
        tip.innerHTML = `<strong>${money(b.dataset.a)}</strong><br>${b.dataset.o} order${b.dataset.o === '1' ? '' : 's'} · ${b.dataset.d}`;
        tip.style.left = e.clientX - r.left + 'px';
        tip.style.top = e.clientY - r.top + 'px';
        tip.classList.add('on');
      });
      b.addEventListener('mouseleave', () => tip.classList.remove('on'));
    });
  }

  // ---------------- Bulk CSV upload ----------------
  const CSV_HEADERS = ['title', 'price', 'compare_price', 'category', 'description', 'image_url', 'sizes', 'colors', 'stock'];
  function parseCSV(text) {
    const rows = [];
    let row = [], cur = '', q = false;
    text = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',' || c === ';') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x.trim())) rows.push(row); row = []; }
      else cur += c;
    }
    row.push(cur);
    if (row.some((x) => x.trim())) rows.push(row);
    return rows;
  }
  function bulkModal() {
    modal('Bulk upload listings (CSV)', `
      <p class="text-2">Create up to 100 listings at once. Download the template, fill it in Excel or Google Sheets, save as <strong>CSV</strong> and upload it here.</p>
      <p class="hint">Categories: ${categories.map((c) => esc(c.slug)).join(', ')}. Separate several sizes/colors with <strong>|</strong> (e.g. S|M|L). Photos must be full web links (https://…).</p>
      <div class="flex wrap mt-1"><button class="btn btn-sm" id="bk-tpl">⬇ Download template</button><label class="btn btn-sm btn-gold" style="cursor:pointer">Choose CSV file<input type="file" id="bk-file" accept=".csv,text/csv" hidden></label></div>
      <div id="bk-out" class="mt-2"></div>`, { wide: true, onOpen: (m, close) => {
        const out = m.querySelector('#bk-out');
        let rows = [];
        m.querySelector('#bk-tpl').onclick = () => {
          const sample = [CSV_HEADERS.join(','), '"Silk Evening Dress",89.00,129.00,women,"Elegant silk dress for evenings",https://example.com/photo.jpg,XS|S|M|L,Black|Navy,25'].join('\n');
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([sample], { type: 'text/csv' }));
          a.download = 'theoutfit-listings-template.csv';
          a.click();
        };
        m.querySelector('#bk-file').onchange = async (e) => {
          const f = e.target.files[0];
          if (!f) return;
          const data = parseCSV(await f.text());
          if (data.length < 2) return (out.innerHTML = '<div class="alert error">The file is empty or has no data rows.</div>');
          const head = data[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
          const miss = ['title', 'price', 'category', 'image_url'].filter((h) => !head.includes(h));
          if (miss.length) return (out.innerHTML = `<div class="alert error">Missing column(s): ${miss.join(', ')}. Use the template.</div>`);
          rows = data.slice(1, 101).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
          const bad = (r) => (r.title.length < 3 ? 'title too short' : !(Number(r.price) > 0) ? 'invalid price' : !/^https?:\/\//i.test(r.image_url) ? 'image link must start with http(s)' : !categories.some((c) => c.slug === r.category.toLowerCase() || c.name.toLowerCase() === r.category.toLowerCase()) ? 'unknown category' : '');
          out.innerHTML = `<div class="table-wrap" style="max-height:280px;overflow:auto"><table><thead><tr><th>#</th><th>Title</th><th>Price</th><th>Category</th><th>Stock</th><th>Check</th></tr></thead><tbody>${rows.map((r, i) => `<tr><td>${i + 2}</td><td>${esc(r.title)}</td><td>${esc(r.price)}</td><td>${esc(r.category)}</td><td>${esc(r.stock || '0')}</td><td>${bad(r) ? '<span class="pill danger">' + bad(r) + '</span>' : '<span class="pill success">ok</span>'}</td></tr>`).join('')}</tbody></table></div>
            <button class="btn btn-gold btn-block btn-lg mt-2" id="bk-go">Import ${rows.length} listing${rows.length === 1 ? '' : 's'}</button>`;
          out.querySelector('#bk-go').onclick = async () => {
            const btn = out.querySelector('#bk-go'); btn.disabled = true; btn.textContent = 'Importing…';
            try {
              const r = await api('/api/seller/products/bulk', { method: 'POST', body: { rows } });
              toast(r.message, 'success'); close(); tabs.listings();
            } catch (err) {
              btn.disabled = false; btn.textContent = 'Try again';
              toast(err.message, 'error');
            }
          };
        };
      } });
  }

  // ---------------- Choose product modal ----------------
  function chooseModal(d) {
    modal('Choose product', `
      <form id="choose-form">
        <p class="text-2"><strong style="color:var(--text)">${esc(d.title)}</strong></p>
        <div class="grid-2">
          <div class="field"><label>Supplier cost</label><input class="input" value="${money(d.cost)}" disabled></div>
          <div class="field"><label for="ch-price">Your selling price</label><input class="input" type="number" step="0.01" min="${d.cost}" id="ch-price" value="${d.suggest}" required></div>
        </div>
        <p class="hint">Profit per sale: <strong id="ch-profit" style="color:var(--success)">${money(d.suggest - d.cost)}</strong></p>
        <button class="btn btn-gold btn-block" id="ch-submit">Add to my shop</button>
      </form>`, { onOpen: (m, close) => {
        m.querySelector('#ch-price').oninput = (e) => (m.querySelector('#ch-profit').textContent = money(Math.max(0, e.target.value - d.cost)));
        m.querySelector('#choose-form').onsubmit = async (e) => {
          e.preventDefault();
          try {
            await api(`/api/seller/catalog/${d.choose}/choose`, { method: 'POST', body: { price: m.querySelector('#ch-price').value } });
            toast('Product added to your shop and listed on the home page!', 'success');
            close(); tabs.catalog();
          } catch (err) { toast(err.message, 'error'); }
        };
      }});
  }

  // ---------------- Listing form (create / edit) ----------------
  function listingForm(p) {
    let files = [];
    let keep = p ? [...p.images] : [];
    modal(p ? 'Edit listing' : 'Add new listing', `
      <form id="listing-form">
        <div class="field"><label for="lf-title">Product title</label><input class="input" id="lf-title" name="title" required value="${esc(p?.title || '')}"></div>
        <div class="grid-2">
          <div class="field"><label for="lf-cat">Category</label><select class="input" id="lf-cat" name="category" required>${categories.map((c) => `<option value="${c._id}" ${(p?.category?._id || p?.category) === c._id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
          <div class="field"><label for="lf-stock">Stock</label><input class="input" type="number" min="0" id="lf-stock" name="stock" value="${p?.stock ?? 50}"></div>
        </div>
        <div class="grid-2">
          <div class="field"><label for="lf-price">Price (USD)</label><input class="input" type="number" step="0.01" min="0.01" id="lf-price" name="price" required value="${p?.price ?? ''}"></div>
          <div class="field"><label for="lf-compare">Compare-at price</label><input class="input" type="number" step="0.01" min="0" id="lf-compare" name="comparePrice" value="${p?.comparePrice || ''}" placeholder="Optional"></div>
        </div>
        <div class="grid-2">
          <div class="field"><label for="lf-sizes">Sizes</label><input class="input" id="lf-sizes" name="sizes" value="${esc((p?.sizes || []).join(', '))}" placeholder="S, M, L, XL"></div>
          <div class="field"><label for="lf-colors">Colors</label><input class="input" id="lf-colors" name="colors" value="${esc((p?.colors || []).join(', '))}" placeholder="Black, White"></div>
        </div>
        <div class="field"><label for="lf-desc">Description</label><textarea class="input" id="lf-desc" name="description">${esc(p?.description || '')}</textarea></div>
        <div class="field"><label>Product photos</label>
          <label class="dropzone" id="dropzone">${I.plus.replace('<svg', '<svg width="26" style="margin:0 auto 6px;color:var(--gold)"')}<div>Click or drag photos here</div><span class="hint">JPG, PNG, WEBP · up to 5MB · max 6</span>
            <input type="file" id="lf-files" accept="image/*" multiple hidden></label>
          <div class="previews" id="previews"></div>
        </div>
        <button class="btn btn-gold btn-block btn-lg" id="lf-submit">${p ? 'Save changes' : 'Publish listing'}</button>
      </form>`, { wide: true, onOpen: (m, close) => {
        const drawPreviews = () => {
          m.querySelector('#previews').innerHTML =
            keep.map((src, i) => `<div class="pv"><img src="${esc(src)}"><button type="button" data-k="${i}">×</button></div>`).join('') +
            files.map((f, i) => `<div class="pv"><img src="${URL.createObjectURL(f)}"><button type="button" data-f="${i}">×</button></div>`).join('');
          m.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { keep.splice(b.dataset.k, 1); drawPreviews(); }));
          m.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { files.splice(b.dataset.f, 1); drawPreviews(); }));
        };
        const addFiles = (list) => { files = [...files, ...[...list].filter((f) => f.type.startsWith('image/'))].slice(0, 6 - keep.length); drawPreviews(); };
        const dz = m.querySelector('#dropzone');
        m.querySelector('#lf-files').onchange = (e) => addFiles(e.target.files);
        dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('drag'); };
        dz.ondragleave = () => dz.classList.remove('drag');
        dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('drag'); addFiles(e.dataTransfer.files); };
        drawPreviews();

        m.querySelector('#listing-form').onsubmit = async (e) => {
          e.preventDefault();
          if (!files.length && !keep.length) return toast('Add at least one product photo', 'error');
          const fd = new FormData(e.target);
          for (const f of files) fd.append('images', await TOF.compressImage(f));
          if (p) fd.append('keepImages', keep.join(','));
          const btn = m.querySelector('#lf-submit'); btn.disabled = true; btn.textContent = 'Saving…';
          try {
            await api('/api/seller/products' + (p ? '/' + p._id : ''), { method: p ? 'PUT' : 'POST', body: fd });
            toast(p ? 'Listing updated' : 'Listing published — it now appears on the home page!', 'success');
            close(); go('listings');
          } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = p ? 'Save changes' : 'Publish listing'; }
        };
      }});
  }

  // ---------------- Navigation & Admin Messages ----------------
  let msgPollTimer = null;
  tabs.messages = async () => {
    clearInterval(msgPollTimer);
    let shown = -1;
    let file = null;
    let prevUrl = '';

    main.innerHTML = `
      <h1>Messages</h1>
      <p class="text-2">Direct chat with THE OUT FIT Admin team.</p>
      <div class="chat-view mt-2" style="min-height:480px">
        <div class="chat-view-head">
          <div><strong>THE OUT FIT Admin</strong><div class="hint"><span class="online-dot" style="margin-right:6px"></span>Direct account support</div></div>
        </div>
        <div class="chat-body" id="seller-chat-body"></div>
        <div class="chat-preview hidden" id="seller-chat-preview">
          <img id="seller-chat-prev-img" alt="">
          <span class="hint" id="seller-chat-prev-name"></span>
          <button type="button" class="icon-btn" id="seller-chat-prev-rm" style="width:26px;height:26px">×</button>
        </div>
        <form class="chat-reply" id="seller-chat-form" autocomplete="off">
          <label class="chat-attach" title="Attach image" style="width:42px;height:42px">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>
            <input type="file" id="seller-chat-file" accept="image/*" hidden>
          </label>
          <input class="input" id="seller-chat-text" placeholder="Write a message to Admin…" maxlength="2000">
          <button class="btn btn-gold">Send</button>
        </form>
      </div>`;

    const clearFile = () => {
      file = null;
      if (prevUrl) URL.revokeObjectURL(prevUrl);
      prevUrl = '';
      $('#seller-chat-file').value = '';
      $('#seller-chat-preview').classList.add('hidden');
    };

    async function loadMsgs() {
      const d = await api('/api/seller/messages?read=1');
      updateSellerMsgBadge(0, false);
      if (shown !== d.messages.length) {
        const body = $('#seller-chat-body');
        if (!body) return;
        body.innerHTML = d.messages.map((m) => {
          const imgHtml = m.image ? `<a href="${esc(m.image)}" target="_blank" rel="noopener"><img class="chat-img" src="${esc(m.image)}" alt="Attachment" loading="lazy"></a>` : '';
          const txtHtml = m.text ? `<div>${esc(m.text).replace(/\n/g, '<br>')}</div>` : '';
          return `<div class="msg ${m.from === 'seller' ? 'me' : 'them'}"><div class="bubble">${imgHtml}${txtHtml}</div><span class="t">${m.from === 'admin' ? 'Admin' : 'You'} · ${dateTime(m.at)}</span></div>`;
        }).join('') || '<div class="center muted" style="margin:auto;padding:30px">No messages from Admin yet. You can start a conversation below.</div>';
        body.scrollTop = body.scrollHeight;
        shown = d.messages.length;
      }
    }

    $('#seller-chat-file').onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      file = await TOF.compressImage(f, 1200, 0.82);
      if (prevUrl) URL.revokeObjectURL(prevUrl);
      prevUrl = URL.createObjectURL(file);
      $('#seller-chat-prev-img').src = prevUrl;
      $('#seller-chat-prev-name').textContent = f.name;
      $('#seller-chat-preview').classList.remove('hidden');
    };
    $('#seller-chat-prev-rm').onclick = clearFile;

    $('#seller-chat-form').onsubmit = async (e) => {
      e.preventDefault();
      const inp = $('#seller-chat-text');
      const text = inp.value.trim();
      if (!text && !file) return;
      inp.value = '';
      try {
        if (file) {
          const fd = new FormData();
          fd.append('text', text);
          fd.append('image', file);
          await api('/api/seller/messages', { method: 'POST', body: fd });
          clearFile();
        } else {
          await api('/api/seller/messages', { method: 'POST', body: { text } });
        }
        await loadMsgs();
      } catch (err) { toast(err.message, 'error'); inp.value = text; }
    };

    await loadMsgs();
    msgPollTimer = setInterval(async () => {
      if (currentTab !== 'messages') return clearInterval(msgPollTimer);
      try { await loadMsgs(); } catch {}
    }, 5000);
  };

  let currentTab = 'overview';
  async function go(tab, arg) {
    currentTab = tab;
    if (tab !== 'messages') clearInterval(msgPollTimer);
    $$('#dash-nav [data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    history.replaceState(null, '', '#' + tab);
    try { await tabs[tab](arg); } catch (e) {
      if (e.status === 401 || e.status === 403) { toast(e.message, 'error'); setTimeout(() => (location.href = '/login'), 1200); }
      else main.innerHTML = `<div class="alert error">${esc(e.message)}</div>`;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Keep overview, orders & unread messages live
  setInterval(async () => {
    if (document.hidden || document.querySelector('.modal-bg')) return;
    if (['overview', 'orders'].includes(currentTab)) {
      const y = window.scrollY;
      try { await tabs[currentTab](); window.scrollTo(0, y); } catch {}
    } else if (currentTab !== 'messages') {
      try {
        const m = await api('/api/seller/messages');
        updateSellerMsgBadge(m.unread || 0, true);
      } catch {}
    }
  }, 15000);

  $$('#dash-nav [data-tab]').forEach((b) => (b.onclick = () => go(b.dataset.tab)));
  $('#logout-btn').onclick = async () => { await api('/api/auth/logout', { method: 'POST' }); location.href = '/'; };
  go(tabs[location.hash.slice(1)] ? location.hash.slice(1) : 'overview');
  // Also check unread admin messages immediately on login if starting on a non-overview tab
  if (location.hash.slice(1) && location.hash.slice(1) !== 'overview' && location.hash.slice(1) !== 'messages') {
    api('/api/seller/messages').then((m) => updateSellerMsgBadge(m.unread || 0, true)).catch(() => {});
  }
})();
