/* Admin panel */
(() => {
  const { I, $, $$, esc, money, date, dateTime, api, avatar, toast, modal } = TOF;
  $$('[data-i]').forEach((el) => (el.innerHTML = I[el.dataset.i] || ''));
  const main = $('#admin-main');

  const PILL = { pending: 'warning', confirmed: 'info', approved: 'success', rejected: 'danger', active: 'success', blocked: 'danger', hidden: 'neutral', paid: 'success', shipped: 'info', delivered: 'success', cancelled: 'danger' };
  const pill = (s) => `<span class="pill ${PILL[s] || 'neutral'}">${esc(s)}</span>`;
  const TX = { deposit: 'Deposit', withdraw: 'Withdrawal', admin_credit: 'Admin deposit', admin_debit: 'Admin debit', sale: 'Sale' };
  const txDetails = (t) => {
    const d = t.details || {};
    if (t.method === 'card') return `${esc(d.cardBrand || 'Card')} •••• ${esc(d.cardLast4 || '')}<div class="hint">${esc(d.cardName || '')}</div>`;
    if (t.method === 'paypal') return `PayPal<div class="hint">${esc(d.paypalEmail || '')}</div>`;
    if (t.method === 'usdt') return `USDT ${esc(d.network || '')}<div class="hint" style="word-break:break-all;max-width:260px">${t.type === 'withdraw' ? 'To: ' + esc(d.address || '') : (d.txHash ? 'TX: ' + esc(d.txHash) : 'To: ' + esc(d.address || ''))}</div>${d.receipt ? `<div style="margin-top:6px;display:flex;align-items:center;gap:8px"><button type="button" data-receipt="${esc(d.receipt)}" style="padding:0;border:1px solid var(--border-strong);border-radius:8px;overflow:hidden;background:transparent;cursor:pointer" title="Click to enlarge receipt"><img src="${esc(d.receipt)}" alt="Transfer receipt" style="width:52px;height:52px;object-fit:cover;display:block"></button><button type="button" class="btn btn-sm" data-receipt="${esc(d.receipt)}">View photo</button></div>` : ''}`;
    if (t.method === 'order') return 'Order ' + esc(d.orderId || '');
    return esc(t.note || 'Admin');
  };

  // ---------- Auth ----------
  async function boot() {
    try {
      await api('/api/admin/stats');
      showPanel();
    } catch {
      $('#login-view').classList.remove('hidden');
    }
  }
  $('#admin-login-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/auth/admin/login', { method: 'POST', body: { username: $('#a-user').value, password: $('#a-pass').value } });
      $('#login-view').classList.add('hidden');
      showPanel();
    } catch (err) {
      $('#login-msg').innerHTML = `<div class="alert error">${esc(err.message)}</div>`;
    }
  };
  $('#admin-logout').onclick = async () => {
    await api('/api/auth/admin/logout', { method: 'POST' });
    location.reload();
  };
  function showPanel() {
    $('#panel-view').classList.remove('hidden');
    setTimeout(() => refreshBadges(), 400);
    go(tabs[location.hash.slice(1)] ? location.hash.slice(1) : 'dashboard');
  }
  async function refreshCounts() {
    const s = await api('/api/admin/stats');
    const set = (id, n) => { $(id).textContent = n; $(id).classList.toggle('hidden', !n); };
    set('#cnt-tx', s.pendingTx);
    set('#cnt-rep', s.openReports);
    return s;
  }

  // ---------- Shared actions ----------
  const actions = {
    credit(id, name) {
      modal('Deposit money for seller', `
        <form id="credit-form">
          <p class="text-2">Add funds to <strong style="color:var(--text)">${esc(name)}</strong>'s balance.</p>
          <div class="field"><label for="cr-amount">Amount (USD)</label><input class="input" type="number" step="0.01" min="0.01" id="cr-amount" required></div>
          <div class="field"><label for="cr-note">Note</label><input class="input" id="cr-note" placeholder="e.g. Bonus, refund, manual deposit"></div>
          <div class="flex"><button class="btn btn-success grow" id="cr-submit">${I.down} Deposit</button><button type="button" class="btn btn-danger" id="cr-debit">Debit instead</button></div>
        </form>`, { onOpen: (m, close) => {
          const send = async (kind) => {
            try {
              const r = await api(`/api/admin/sellers/${id}/${kind}`, { method: 'POST', body: { amount: m.querySelector('#cr-amount').value, note: m.querySelector('#cr-note').value } });
              toast(`${kind === 'credit' ? 'Deposited' : 'Debited'}. New balance ${money(r.balance)}`, 'success');
              close(); reload();
            } catch (e) { toast(e.message, 'error'); }
          };
          m.querySelector('#credit-form').onsubmit = (e) => { e.preventDefault(); send('credit'); };
          m.querySelector('#cr-debit').onclick = () => m.querySelector('#cr-amount').reportValidity() && send('debit');
        }});
    },
    async block(id, blocked) {
      if (!confirm(blocked ? 'Unblock this seller?' : 'Block this seller? They will not be able to log in and their listings will be hidden.')) return;
      try { await api(`/api/admin/sellers/${id}/${blocked ? 'unblock' : 'block'}`, { method: 'POST' }); toast(blocked ? 'Seller unblocked' : 'Seller blocked', 'success'); reload(); }
      catch (e) { toast(e.message, 'error'); }
    },
    report(id, name) {
      modal('Report / warn seller', `
        <form id="rep-form">
          <p class="text-2">The warning is recorded on <strong style="color:var(--text)">${esc(name)}</strong>'s account and shown in their dashboard.</p>
          <div class="field"><label for="rep-reason">Reason</label><textarea class="input" id="rep-reason" required minlength="3" placeholder="e.g. Late shipping, policy violation…"></textarea></div>
          <button class="btn btn-warning btn-block" id="rep-submit">${I.flag} Submit report</button>
        </form>`, { onOpen: (m, close) => {
          m.querySelector('#rep-form').onsubmit = async (e) => {
            e.preventDefault();
            try { await api(`/api/admin/sellers/${id}/report`, { method: 'POST', body: { reason: m.querySelector('#rep-reason').value } }); toast('Seller reported', 'success'); close(); reload(); }
            catch (err) { toast(err.message, 'error'); }
          };
        }});
    },
    async verify(id, isVerified) {
      try { await api(`/api/admin/sellers/${id}/verify`, { method: 'POST', body: { verified: !isVerified } }); toast(isVerified ? 'Verified badge removed' : 'Seller verified ✓', 'success'); reload(); }
      catch (e) { toast(e.message, 'error'); }
    },
    async resetpw(id, name) {
      if (!confirm('Set a temporary password for ' + name + '? Their old password stops working immediately.')) return;
      try {
        const r = await api(`/api/admin/sellers/${id}/reset-password`, { method: 'POST' });
        modal('Temporary password', `<p class="text-2">Send this to the seller (<strong style="color:var(--text)">${esc(r.email)}</strong>). It is shown <strong>only once</strong>.</p><div class="addr" style="justify-content:center;font-size:1.5rem;letter-spacing:.1em;font-weight:700;color:var(--gold)">${esc(r.tempPassword)}</div><p class="hint mt-2">They can change it in Settings → Change password.</p>`);
      } catch (e) { toast(e.message, 'error'); }
    },
    editMetrics(s) {
      const m0 = s.metrics || {};
      modal('Edit seller metrics — ' + esc(s.shopName || s.name), `
        <form id="metrics-form">
          <p class="hint">Historical numbers <strong>before</strong> tracked orders. Confirmed orders are added on top automatically. "Today" values only apply for today.</p>
          <div class="grid-2">
            <div class="field"><label>Today total sales</label><input class="input" type="number" min="0" name="todaySales" value="${m0.todaySales || 0}" required></div>
            <div class="field"><label>Total sales (orders)</label><input class="input" type="number" min="0" name="totalSales" value="${m0.totalSales || 0}" required></div>
            <div class="field"><label>Today sales profit (USD)</label><input class="input" type="number" step="0.01" min="0" name="todayProfit" value="${m0.todayProfit || 0}" required></div>
            <div class="field"><label>Sales profit total (USD)</label><input class="input" type="number" step="0.01" min="0" name="totalProfit" value="${m0.totalProfit || 0}" required></div>
          </div>
          <div class="field"><label>Number of followers</label><input class="input" type="number" min="0" name="followers" value="${m0.followers || 0}" required></div>
          <button class="btn btn-gold btn-block">Save metrics</button>
        </form>`, { onOpen: (m, close) => {
          m.querySelector('#metrics-form').onsubmit = async (e) => {
            e.preventDefault();
            try {
              await api(`/api/admin/sellers/${s._id}/metrics`, { method: 'PUT', body: Object.fromEntries(new FormData(e.target)) });
              toast('Metrics updated', 'success'); close(); reload();
            } catch (err) { toast(err.message, 'error'); }
          };
        }});
    },
    async sim(id, name, currentSim = {}) {
      const active = !!currentSim.active;
      const min = currentSim.minOrders || 20;
      const max = currentSim.maxOrders || 50;
      modal('Order simulation — ' + esc(name), `
        <p class="text-2">Choose how many orders to send to this seller (exact number like <strong>3</strong>, or a range like <strong>20–50</strong> every 24h).</p>
        <div class="card mb-2" style="padding:14px;background:var(--bg-2)">
          <div class="flex between wrap"><span>Status: ${active ? '<span class="pill success">Running (every 24h)</span>' : '<span class="pill neutral">Stopped</span>'}</span>
          <span class="hint">Sent so far: <strong>${currentSim.totalOrders || 0}</strong> orders (${currentSim.totalBatches || 0} batches)</span></div>
          ${currentSim.nextRunAt && active ? `<div class="hint mt-1">Next 24h update: ${dateTime(currentSim.nextRunAt)}</div>` : ''}
        </div>
        <form id="sim-form">
          <div class="flex wrap mb-2" style="gap:8px">
            <button type="button" class="btn btn-sm" data-preset="3,3">3 orders</button>
            <button type="button" class="btn btn-sm" data-preset="10,10">10 orders</button>
            <button type="button" class="btn btn-sm" data-preset="20,50">20–50 orders</button>
          </div>
          <div class="grid-2">
            <div class="field"><label for="sim-min">Min orders (or exact)</label><input class="input" type="number" id="sim-min" min="1" max="100" value="${min}" required></div>
            <div class="field"><label for="sim-max">Max orders</label><input class="input" type="number" id="sim-max" min="1" max="100" value="${max}" required></div>
          </div>
          <div class="flex wrap">
            ${active
              ? `<button type="button" class="btn btn-danger grow" id="sim-stop">Stop simulation</button><button type="button" class="btn btn-gold" id="sim-now">Send batch now</button>`
              : `<button type="submit" class="btn btn-success grow" id="sim-start">Run simulation now (24h loop)</button>`}
          </div>
        </form>`, { onOpen: (m, close) => {
          m.querySelectorAll('[data-preset]').forEach((b) => {
            b.onclick = () => {
              const [a, z] = b.dataset.preset.split(',');
              m.querySelector('#sim-min').value = a;
              m.querySelector('#sim-max').value = z;
            };
          });
          const vals = () => {
            const lo = Number(m.querySelector('#sim-min').value) || 1;
            const hi = Math.max(lo, Number(m.querySelector('#sim-max').value) || lo);
            return { minOrders: lo, maxOrders: hi };
          };
          if (m.querySelector('#sim-form')) {
            m.querySelector('#sim-form').onsubmit = async (e) => {
              e.preventDefault();
              const b = m.querySelector('#sim-start');
              if (b) { b.disabled = true; b.textContent = 'Starting…'; }
              try {
                const r = await api(`/api/admin/sellers/${id}/sim/start`, { method: 'POST', body: vals() });
                toast(r.message, 'success'); close(); reload();
              } catch (err) { toast(err.message, 'error'); if (b) { b.disabled = false; b.textContent = 'Run simulation now (24h loop)'; } }
            };
          }
          if (m.querySelector('#sim-stop')) {
            m.querySelector('#sim-stop').onclick = async () => {
              try { const r = await api(`/api/admin/sellers/${id}/sim/stop`, { method: 'POST' }); toast(r.message, 'success'); close(); reload(); }
              catch (err) { toast(err.message, 'error'); }
            };
          }
          if (m.querySelector('#sim-now')) {
            m.querySelector('#sim-now').onclick = async () => {
              const b = m.querySelector('#sim-now'); b.disabled = true; b.textContent = 'Sending…';
              try { const r = await api(`/api/admin/sellers/${id}/sim/run-now`, { method: 'POST', body: vals() }); toast(r.message, 'success'); close(); reload(); }
              catch (err) { toast(err.message, 'error'); b.disabled = false; b.textContent = 'Send batch now'; }
            };
          }
        }});
    },
    async del(id) {
      if (!confirm('Delete this seller and ALL their listings permanently?')) return;
      try { await api('/api/admin/sellers/' + id, { method: 'DELETE' }); toast('Seller deleted', 'success'); reload(); } catch (e) { toast(e.message, 'error'); }
    },
    async view(id) {
      const { seller: s, products, transactions, stats: st = {} } = await api('/api/admin/sellers/' + id);
      modal(esc(s.shopName || s.name), `
        <div class="flex" style="gap:18px;align-items:center">${avatar(s)}<div>
          <strong>${esc(s.name)}</strong> ${pill(s.status)} ${s.flagged ? '<span class="pill warning">flagged</span>' : ''}
          <div class="hint">${esc(s.email)} · ${esc(s.phone || '—')} · ${esc(s.country || '—')}</div>
          <div class="hint">Joined ${date(s.createdAt)} · Last login ${s.lastLogin ? dateTime(s.lastLogin) : '—'}</div></div></div>
        <div class="stat-grid" style="grid-template-columns:repeat(3,1fr);margin:20px 0">
          <div class="stat highlight"><span>Balance</span><strong>${money(s.balance)}</strong></div>
          <div class="stat"><span>Listings</span><strong>${products.length}</strong></div>
          <div class="stat"><span>Reports</span><strong>${s.reports.length}</strong></div>
          <div class="stat"><span>Today sales</span><strong>${(st.todaySales || 0).toLocaleString()}</strong></div>
          <div class="stat"><span>Total sales</span><strong>${(st.totalSales || 0).toLocaleString()}</strong></div>
          <div class="stat"><span>Followers</span><strong>${(st.followers || 0).toLocaleString()}</strong></div>
          <div class="stat"><span>Today profit</span><strong>${money(st.todayProfit || 0)}</strong></div>
          <div class="stat highlight"><span>Total profit</span><strong>${money(st.totalProfit || 0)}</strong></div>
          <div class="stat"><span>Total withdrawn</span><strong>${money(st.totalWithdrawn || 0)}</strong></div>
        </div>
        <h4>Payment information</h4>
        <div class="table-wrap"><table><tbody>
          <tr><td class="muted">PayPal</td><td>${esc(s.payout?.paypalEmail || '—')}</td></tr>
          <tr><td class="muted">USDT</td><td>${esc(s.payout?.usdtNetwork || '')} <span style="word-break:break-all">${esc(s.payout?.usdtAddress || '—')}</span></td></tr></tbody></table></div>
        <div class="flex wrap mt-2">
          <button class="btn btn-gold btn-sm" data-act="msg">Message seller</button>
          <button class="btn btn-success btn-sm" data-act="credit">Deposit</button>
          <button class="btn btn-sm" data-act="metrics">Edit metrics</button>
          <button class="btn btn-sm ${s.status === 'blocked' ? 'btn-success' : 'btn-danger'}" data-act="block">${s.status === 'blocked' ? 'Unblock' : 'Block'}</button>
          <button class="btn btn-warning btn-sm" data-act="report">Report</button>
          <a class="btn btn-sm" href="/seller?id=${s._id}" target="_blank">Open shop</a></div>
        <h4 class="mt-3">Reports</h4>
        ${s.reports.length ? `<div class="table-wrap"><table><tbody>${s.reports.map((r) => `<tr><td>${date(r.createdAt)}</td><td>${r.byAdmin ? '<span class="pill">admin</span>' : esc(r.reporterName)}</td><td>${esc(r.reason)}</td><td>${r.resolved ? pill('resolved') : `<button class="btn btn-sm" data-resolve="${r._id}">Resolve</button>`}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No reports</p>'}
        <h4 class="mt-3">Listings</h4>
        <div class="table-wrap"><table><tbody>${products.map((p) => `<tr><td><div class="td-product"><img src="${esc(p.images[0])}"><span>${esc(p.title)}</span></div></td><td>${money(p.price)}</td><td>${pill(p.status)}</td></tr>`).join('') || '<tr><td class="muted">No listings</td></tr>'}</tbody></table></div>
        <h4 class="mt-3">Transactions</h4>
        <div class="table-wrap"><table><tbody>${transactions.map((t) => `<tr><td>${dateTime(t.createdAt)}</td><td>${TX[t.type]}</td><td>${txDetails(t)}</td><td>${money(t.amount)}</td><td>${pill(t.status)}</td></tr>`).join('') || '<tr><td class="muted">No transactions</td></tr>'}</tbody></table></div>
      `, { wide: true, onOpen: (m, close) => {
        m.querySelector('[data-act=msg]').onclick = () => {
          close();
          current = 'sellerchat';
          $$('#admin-nav [data-tab]').forEach((x) => x.classList.toggle('active', x.dataset.tab === 'sellerchat'));
          history.replaceState(null, '', '#sellerchat');
          tabs.sellerchat(s._id);
        };
        m.querySelector('[data-act=credit]').onclick = () => { close(); actions.credit(s._id, s.shopName || s.name); };
        m.querySelector('[data-act=metrics]').onclick = () => { close(); actions.editMetrics(s); };
        m.querySelector('[data-act=block]').onclick = () => { close(); actions.block(s._id, s.status === 'blocked'); };
        m.querySelector('[data-act=report]').onclick = () => { close(); actions.report(s._id, s.shopName || s.name); };
        m.querySelectorAll('[data-resolve]').forEach((b) => (b.onclick = async () => {
          await api(`/api/admin/sellers/${s._id}/reports/${b.dataset.resolve}/resolve`, { method: 'POST' });
          toast('Report resolved', 'success'); close(); actions.view(s._id); refreshCounts();
        }));
      }});
    },
  };

  // ---------- Tabs ----------
  let current = 'dashboard';
  const reload = () => go(current);

  const sellerRows = (list) => list.map((s) => `<tr>
      <td><strong>${esc(s.shopName || s.name)}</strong><div class="hint">${esc(s.name)} · ${esc(s.email)}</div></td>
      <td>${money(s.balance)}</td><td>${s.products}</td>
      <td>${s.openReports ? `<span class="pill danger">${s.openReports}</span>` : '0'}</td>
      <td>${pill(s.status)} ${s.verified ? '<span class="pill success">✓ verified</span>' : ''} ${s.sim?.active ? '<span class="pill info">Sim ON</span>' : ''} ${s.flagged ? '<span class="pill warning">flagged</span>' : ''}</td>
      <td>${date(s.createdAt)}</td>
      <td><div class="actions">
        <button class="btn btn-sm" data-a="view" data-id="${s._id}">View</button>
        <button class="btn btn-sm btn-gold" data-a="msg" data-id="${s._id}">Message</button>
        <button class="btn btn-sm" data-a="orders" data-id="${s._id}">Orders</button>
        <button class="btn btn-sm ${s.sim?.active ? 'btn-gold' : ''}" data-a="sim" data-id="${s._id}" data-name="${esc(s.shopName || s.name)}">${s.sim?.active ? 'Sim ON' : 'Order Sim'}</button>
        <button class="btn btn-sm btn-success" data-a="credit" data-id="${s._id}" data-name="${esc(s.shopName || s.name)}">Deposit</button>
        <button class="btn btn-sm ${s.status === 'blocked' ? 'btn-success' : 'btn-danger'}" data-a="block" data-id="${s._id}" data-blocked="${s.status === 'blocked'}">${s.status === 'blocked' ? 'Unblock' : 'Block'}</button>
        <button class="btn btn-sm btn-warning" data-a="report" data-id="${s._id}" data-name="${esc(s.shopName || s.name)}">Report</button>
        <button class="btn btn-sm" data-a="verify" data-id="${s._id}" data-v="${s.verified ? '1' : ''}">${s.verified ? 'Unverify' : 'Verify ✓'}</button>
        <button class="btn btn-sm" data-a="resetpw" data-id="${s._id}" data-name="${esc(s.shopName || s.name)}" title="Set a temporary password">Reset password</button>
        <button class="btn btn-sm btn-danger" data-a="del" data-id="${s._id}" title="Delete">${I.x.replace('<svg', '<svg width="14"')}</button>
      </div></td></tr>`).join('') || '<tr><td colspan="7" class="center muted" style="padding:30px">No sellers found</td></tr>';
  const sellerTable = (list) => `<div class="table-wrap"><table><thead><tr><th>Seller</th><th>Balance</th><th>Listings</th><th>Reports</th><th>Status</th><th>Joined</th><th>Actions</th></tr></thead><tbody>${sellerRows(list)}</tbody></table></div>`;
  let lastSellers = [];
  function bindSellerActions(list = []) {
    if (list.length) lastSellers = list;
    $$('[data-a]', main).forEach((b) => (b.onclick = () => {
      const { a, id, name, blocked, v } = b.dataset;
      if (a === 'view') actions.view(id);
      if (a === 'msg') {
        current = 'sellerchat';
        $$('#admin-nav [data-tab]').forEach((x) => x.classList.toggle('active', x.dataset.tab === 'sellerchat'));
        history.replaceState(null, '', '#sellerchat');
        tabs.sellerchat(id);
      }
      if (a === 'orders') {
        current = 'orders';
        $$('#admin-nav [data-tab]').forEach((x) => x.classList.toggle('active', x.dataset.tab === 'orders'));
        history.replaceState(null, '', '#orders');
        tabs.orders(id);
      }
      if (a === 'sim') {
        const found = lastSellers.find((x) => x._id === id);
        actions.sim(id, name, found?.sim || {});
      }
      if (a === 'credit') actions.credit(id, name);
      if (a === 'block') actions.block(id, blocked === 'true');
      if (a === 'report') actions.report(id, name);
      if (a === 'del') actions.del(id);
      if (a === 'verify') actions.verify(id, !!v);
      if (a === 'resetpw') actions.resetpw(id, name);
    }));
  }

  const txRows = (txs) => txs.map((t) => `<tr>
      <td>${dateTime(t.createdAt)}</td>
      <td><strong>${esc(t.user?.shopName || t.user?.name || '—')}</strong><div class="hint">${esc(t.user?.email || '')}</div></td>
      <td>${TX[t.type] || t.type}</td><td>${txDetails(t)}</td><td><strong>${money(t.amount)}</strong></td><td>${pill(t.status)}</td>
      <td>${t.status === 'pending' ? `<div class="actions"><button class="btn btn-sm btn-success" data-approve="${t._id}">Approve</button><button class="btn btn-sm btn-danger" data-reject="${t._id}">Reject</button></div>` : `<span class="hint">${t.reviewedAt ? dateTime(t.reviewedAt) : ''}</span>`}</td>
    </tr>`).join('') || '<tr><td colspan="7" class="center muted" style="padding:30px">No transactions</td></tr>';
  function bindTx() {
    $$('[data-approve]', main).forEach((b) => (b.onclick = async () => {
      try { await api(`/api/admin/transactions/${b.dataset.approve}/approve`, { method: 'POST' }); toast('Approved', 'success'); reload(); } catch (e) { toast(e.message, 'error'); }
    }));
    $$('[data-reject]', main).forEach((b) => (b.onclick = async () => {
      if (!confirm('Reject this transaction? Withdrawals will be refunded to the seller balance.')) return;
      try { await api(`/api/admin/transactions/${b.dataset.reject}/reject`, { method: 'POST' }); toast('Rejected', 'success'); reload(); } catch (e) { toast(e.message, 'error'); }
    }));
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-receipt]');
    if (!b) return;
    const src = b.dataset.receipt;
    modal('Deposit transfer receipt', `
      <div style="text-align:center">
        <img src="${esc(src)}" alt="Deposit transfer receipt" style="max-width:100%;max-height:70vh;border-radius:12px;border:1px solid var(--border)">
        <div class="mt-2"><a href="${esc(src)}" target="_blank" rel="noopener" class="btn btn-sm">Open full image in new tab</a></div>
      </div>`, { wide: true });
  });

  const tabs = {
    async dashboard() {
      const s = await refreshCounts();
      const [pending, sellers] = await Promise.all([api('/api/admin/transactions?status=pending'), api('/api/admin/sellers')]);
      main.innerHTML = `
        <h1>Dashboard</h1><p class="text-2">Overview of THE OUT FIT marketplace.</p>
        <div class="stat-grid">
          <div class="stat highlight"><span>Seller balances</span><strong>${money(s.totalBalances)}</strong></div>
          <div class="stat"><span>Sellers</span><strong>${s.sellers}</strong><span class="hint">${s.blocked} blocked</span></div>
          <div class="stat"><span>Listings</span><strong>${s.products}</strong><span class="hint">${s.catalog} in catalog</span></div>
          <div class="stat"><span>Orders</span><strong>${s.orders}</strong><span class="hint">${money(s.revenue)} paid</span></div>
        </div>
        <div class="flex between"><h3>Pending transactions (${pending.length})</h3><button class="btn btn-sm" id="see-tx">View all</button></div>
        <div class="table-wrap mb-2"><table><thead><tr><th>Date</th><th>Seller</th><th>Type</th><th>Details</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>${txRows(pending.slice(0, 8))}</tbody></table></div>
        <div class="flex between mt-3"><h3>Recent sellers</h3><button class="btn btn-sm" id="see-sellers">Manage sellers</button></div>
        ${sellerTable(sellers.slice(0, 6))}`;
      bindTx(); bindSellerActions(sellers);
      $('#see-tx').onclick = () => go('transactions');
      $('#see-sellers').onclick = () => go('sellers');
    },

    async sellers(q = '', status = '') {
      const list = await api(`/api/admin/sellers?q=${encodeURIComponent(q)}&status=${status}`);
      main.innerHTML = `
        <h1>Seller accounts</h1><p class="text-2">Check, deposit, block and report sellers.</p>
        <form class="search-row" id="s-search"><input class="input" id="s-q" placeholder="Search name, email, shop…" value="${esc(q)}">
          <select class="input" id="s-status" style="max-width:180px"><option value="">All statuses</option><option value="active" ${status === 'active' ? 'selected' : ''}>Active</option><option value="blocked" ${status === 'blocked' ? 'selected' : ''}>Blocked</option></select>
          <button class="btn">Search</button></form>
        ${sellerTable(list)}`;
      bindSellerActions(list);
      $('#s-search').onsubmit = (e) => { e.preventDefault(); tabs.sellers($('#s-q').value, $('#s-status').value); };
      $('#s-status').onchange = () => tabs.sellers($('#s-q').value, $('#s-status').value);
    },

    async transactions(status = 'pending') {
      await refreshCounts();
      const txs = await api('/api/admin/transactions' + (status ? '?status=' + status : ''));
      main.innerHTML = `
        <h1>Transactions</h1><p class="text-2">Approve deposits to credit seller balances. Approve withdrawals after you've sent the payout; rejecting refunds the seller.</p>
        <div class="tabs">${['pending', 'approved', 'rejected', ''].map((s) => `<button class="tab ${s === status ? 'active' : ''}" data-st="${s}">${s || 'All'}</button>`).join('')}</div>
        <div class="table-wrap"><table><thead><tr><th>Date</th><th>Seller</th><th>Type</th><th>Details</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>${txRows(txs)}</tbody></table></div>`;
      bindTx();
      $$('[data-st]', main).forEach((b) => (b.onclick = () => tabs.transactions(b.dataset.st)));
    },

    async reports() {
      await refreshCounts();
      const reps = await api('/api/admin/reports');
      main.innerHTML = `
        <h1>Reports</h1><p class="text-2">Reports submitted by customers and admin warnings.</p>
        <div class="table-wrap"><table><thead><tr><th>Date</th><th>Seller</th><th>From</th><th>Reason</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        ${reps.map((r) => `<tr><td>${date(r.createdAt)}</td><td><strong>${esc(r.seller.shopName || r.seller.name)}</strong><div class="hint">${esc(r.seller.email)}</div></td>
          <td>${r.byAdmin ? '<span class="pill">Admin</span>' : esc(r.reporterName) + (r.reporterEmail ? `<div class="hint">${esc(r.reporterEmail)}</div>` : '')}</td>
          <td style="max-width:360px">${esc(r.reason)}</td><td>${r.resolved ? pill('resolved') : '<span class="pill danger">open</span>'}</td>
          <td><div class="actions">${r.resolved ? '' : `<button class="btn btn-sm btn-success" data-res="${r._id}" data-sid="${r.seller._id}">Resolve</button>`}
            <button class="btn btn-sm" data-a="view" data-id="${r.seller._id}">Seller</button>
            <button class="btn btn-sm ${r.seller.status === 'blocked' ? 'btn-success' : 'btn-danger'}" data-a="block" data-id="${r.seller._id}" data-blocked="${r.seller.status === 'blocked'}">${r.seller.status === 'blocked' ? 'Unblock' : 'Block'}</button></div></td></tr>`).join('') ||
          '<tr><td colspan="6" class="center muted" style="padding:30px">No reports 🎉</td></tr>'}
        </tbody></table></div>`;
      bindSellerActions(list);
      $$('[data-res]', main).forEach((b) => (b.onclick = async () => {
        await api(`/api/admin/sellers/${b.dataset.sid}/reports/${b.dataset.res}/resolve`, { method: 'POST' });
        toast('Resolved', 'success'); reload();
      }));
    },

    async products(q = '') {
      const items = await api('/api/admin/products?q=' + encodeURIComponent(q));
      main.innerHTML = `
        <h1>Product listings</h1><p class="text-2">All seller listings. Hide, feature or delete products.</p>
        <form class="search-row" id="p-search"><input class="input" id="p-q" placeholder="Search products…" value="${esc(q)}"><button class="btn">Search</button></form>
        <div class="table-wrap"><table><thead><tr><th>Product</th><th>Seller</th><th>Category</th><th>Price</th><th>Rating</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        ${items.map((p) => `<tr>
          <td><div class="td-product"><img src="${esc(p.images[0])}"><div><a href="/product?id=${p._id}" target="_blank">${esc(p.title)}</a>${p.featured ? ' <span class="pill">★ featured</span>' : ''}</div></div></td>
          <td>${esc(p.seller?.shopName || p.seller?.name || '—')} ${p.seller?.status === 'blocked' ? pill('blocked') : ''}</td>
          <td>${esc(p.category?.name || '')}</td><td>${money(p.price)}</td><td>${p.rating ? p.rating.toFixed(1) + ' ★' : '—'}</td><td>${pill(p.status)}</td>
          <td><div class="actions">
            <button class="btn btn-sm" data-feat="${p._id}" data-v="${!p.featured}">${p.featured ? 'Unfeature' : 'Feature'}</button>
            <button class="btn btn-sm" data-vis="${p._id}" data-v="${p.status === 'active' ? 'hidden' : 'active'}">${p.status === 'active' ? 'Hide' : 'Show'}</button>
            <button class="btn btn-sm btn-danger" data-pdel="${p._id}">Delete</button></div></td></tr>`).join('') || '<tr><td colspan="7" class="center muted">No products</td></tr>'}
        </tbody></table></div>`;
      $('#p-search').onsubmit = (e) => { e.preventDefault(); tabs.products($('#p-q').value); };
      const upd = async (id, body) => { try { await api('/api/admin/products/' + id, { method: 'PUT', body }); tabs.products(q); } catch (e) { toast(e.message, 'error'); } };
      $$('[data-feat]', main).forEach((b) => (b.onclick = () => upd(b.dataset.feat, { featured: b.dataset.v === 'true' })));
      $$('[data-vis]', main).forEach((b) => (b.onclick = () => upd(b.dataset.vis, { status: b.dataset.v })));
      $$('[data-pdel]', main).forEach((b) => (b.onclick = async () => {
        if (!confirm('Delete this listing?')) return;
        await api('/api/admin/products/' + b.dataset.pdel, { method: 'DELETE' }); toast('Deleted', 'success'); tabs.products(q);
      }));
    },

    async catalog() {
      const [items, cats] = await Promise.all([api('/api/admin/products?catalog=1'), api('/api/admin/categories')]);
      main.innerHTML = `
        <div class="flex between wrap"><div><h1>Supplier catalog</h1><p class="text-2">Products sellers can pick with the "Choose products" button.</p></div><button class="btn btn-gold" id="cat-add">${I.plus} Add catalog product</button></div>
        <div class="table-wrap mt-2"><table><thead><tr><th>Product</th><th>Category</th><th>Supplier cost</th><th>Stock</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        ${items.map((p) => `<tr><td><div class="td-product"><img src="${esc(p.images[0])}"><span>${esc(p.title)}</span></div></td><td>${esc(p.category?.name || '')}</td>
          <td>${money(p.price)}</td><td>${p.stock}</td><td>${pill(p.status)}</td>
          <td><div class="actions"><button class="btn btn-sm" data-vis="${p._id}" data-v="${p.status === 'active' ? 'hidden' : 'active'}">${p.status === 'active' ? 'Hide' : 'Show'}</button><button class="btn btn-sm btn-danger" data-pdel="${p._id}">Delete</button></div></td></tr>`).join('')}
        </tbody></table></div>`;
      $$('[data-vis]', main).forEach((b) => (b.onclick = async () => { await api('/api/admin/products/' + b.dataset.vis, { method: 'PUT', body: { status: b.dataset.v } }); tabs.catalog(); }));
      $$('[data-pdel]', main).forEach((b) => (b.onclick = async () => { if (confirm('Delete catalog product?')) { await api('/api/admin/products/' + b.dataset.pdel, { method: 'DELETE' }); tabs.catalog(); } }));
      $('#cat-add').onclick = () => modal('Add catalog product', `
        <form id="catalog-form">
          <div class="field"><label>Title</label><input class="input" name="title" required></div>
          <div class="grid-2"><div class="field"><label>Category</label><select class="input" name="category">${cats.map((c) => `<option value="${c._id}">${esc(c.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Supplier cost (USD)</label><input class="input" type="number" step="0.01" min="0.01" name="price" required></div></div>
          <div class="grid-2"><div class="field"><label>Sizes</label><input class="input" name="sizes" placeholder="S, M, L"></div><div class="field"><label>Colors</label><input class="input" name="colors"></div></div>
          <div class="field"><label>Description</label><textarea class="input" name="description"></textarea></div>
          <div class="field"><label>Photos</label><input class="input" type="file" name="images" accept="image/*" multiple required></div>
          <button class="btn btn-gold btn-block">Add to catalog</button>
        </form>`, { onOpen: (m, close) => {
          m.querySelector('#catalog-form').onsubmit = async (e) => {
            e.preventDefault();
            try {
              const fd = new FormData(e.target);
              fd.delete('images');
              for (const f of e.target.images.files) fd.append('images', await TOF.compressImage(f));
              await api('/api/admin/catalog', { method: 'POST', body: fd }); toast('Catalog product added', 'success'); close(); tabs.catalog();
            }
            catch (err) { toast(err.message, 'error'); }
          };
        }});
    },

    async orders(sellerId = '') {
      const [orders, sellers] = await Promise.all([
        api('/api/admin/orders' + (sellerId ? '?seller=' + encodeURIComponent(sellerId) : '')),
        api('/api/admin/sellers'),
      ]);
      orders.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      const selectedSeller = sellers.find((s) => s._id === sellerId);
      main.innerHTML = `
        <div class="flex between wrap" style="gap:12px">
          <div>
            <h1>Orders</h1>
            <p class="text-2">Listed from most recent to oldest. Flow: seller confirms (<strong>confirmed</strong>) → <strong>shipped</strong> → <strong>delivered</strong> → click <strong>Confirm Payment</strong> (<strong>paid</strong>) at the end to credit the seller balance.</p>
          </div>
        </div>
        <div class="search-row mb-2" style="align-items:center">
          <select class="input" id="ord-seller-filter" style="max-width:340px">
            <option value="">All sellers</option>
            ${sellers.map((s) => `<option value="${s._id}" ${s._id === sellerId ? 'selected' : ''}>${esc(s.shopName || s.name)} (${esc(s.email)})</option>`).join('')}
          </select>
          <button class="btn btn-gold" id="ord-seller-btn">Sellers orders</button>
          ${sellerId ? `<button class="btn" id="ord-seller-clear">Show all (${orders.length} for ${esc(selectedSeller?.shopName || selectedSeller?.name || 'seller')})</button>` : `<span class="hint">${orders.length} recent orders</span>`}
        </div>
        <div class="table-wrap"><table><thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Items</th><th>Payment</th><th>Total</th><th>Status &amp; Action</th></tr></thead><tbody>
        ${orders.map((o) => `<tr><td><strong>${esc(o.orderNumber)}</strong></td><td>${dateTime(o.createdAt)}</td>
          <td>${esc(o.buyer.name)}<div class="hint">${esc(o.buyer.email)}<br>${esc([o.buyer.address, o.buyer.city, o.buyer.country].filter(Boolean).join(', '))}</div></td>
          <td>${o.items.map((i) => `${esc(i.title)} ×${i.qty}<div class="hint">${esc(i.seller?.shopName || '')}</div>`).join('')}</td>
          <td>${esc(o.paymentMethod.toUpperCase())}<div class="hint" style="max-width:200px;word-break:break-all">${esc(o.paymentRef || '')}</div></td>
          <td><strong>${money(o.total)}</strong></td>
          <td><div class="actions" style="flex-wrap:wrap;gap:6px">
            ${o.status === 'confirmed'
              ? `<button class="btn btn-sm" data-step-ord="${o._id}" data-next="shipped">Mark Shipped</button>`
              : o.status === 'shipped'
                ? `<button class="btn btn-sm" data-step-ord="${o._id}" data-next="delivered">Mark Delivered</button>`
                : o.status === 'delivered'
                  ? `<button class="btn btn-sm btn-success" data-pay-ord="${o._id}">Confirm Payment</button>`
                  : ''}
            <select class="input" data-ord="${o._id}" style="min-width:130px;padding:8px 36px 8px 12px">${['pending', 'confirmed', 'shipped', 'delivered', 'paid', 'cancelled'].map((s) => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
          </div></td></tr>`).join('') ||
          '<tr><td colspan="7" class="center muted" style="padding:30px">No orders yet</td></tr>'}
        </tbody></table></div>`;
      $('#ord-seller-btn').onclick = () => tabs.orders($('#ord-seller-filter').value);
      $('#ord-seller-filter').onchange = () => tabs.orders($('#ord-seller-filter').value);
      if ($('#ord-seller-clear')) $('#ord-seller-clear').onclick = () => tabs.orders('');
      $$('[data-step-ord]', main).forEach((b) => (b.onclick = async () => {
        b.disabled = true;
        try { await api(`/api/admin/orders/${b.dataset.stepOrd}/status`, { method: 'POST', body: { status: b.dataset.next } }); toast(`Order marked ${b.dataset.next}`, 'success'); tabs.orders(sellerId); }
        catch (e) { toast(e.message, 'error'); b.disabled = false; }
      }));
      $$('[data-pay-ord]', main).forEach((b) => (b.onclick = async () => {
        b.disabled = true; b.textContent = 'Confirming…';
        try { await api(`/api/admin/orders/${b.dataset.payOrd}/status`, { method: 'POST', body: { status: 'paid' } }); toast('Payment confirmed — seller balance credited!', 'success'); tabs.orders(sellerId); }
        catch (e) { toast(e.message, 'error'); b.disabled = false; b.textContent = 'Confirm Payment'; }
      }));
      $$('[data-ord]', main).forEach((s) => (s.onchange = async () => {
        try { await api(`/api/admin/orders/${s.dataset.ord}/status`, { method: 'POST', body: { status: s.value } }); toast('Order updated', 'success'); tabs.orders(sellerId); }
        catch (e) { toast(e.message, 'error'); }
      }));
    },
  };

  // ---------- Live chat, messages, coupons, newsletter ----------
  let chatTimer = null;
  const ago = (d) => {
    const s = Math.max(1, Math.round((Date.now() - new Date(d)) / 1000));
    return s < 60 ? 'now' : s < 3600 ? Math.floor(s / 60) + 'm' : s < 86400 ? Math.floor(s / 3600) + 'h' : Math.floor(s / 86400) + 'd';
  };
  async function refreshBadges() {
    try {
      const s = await api('/api/admin/summary');
      const set = (id, n) => { const el = $(id); if (el) { el.textContent = n; el.classList.toggle('hidden', !n); } };
      set('#cnt-chat', s.unreadChats);
      set('#cnt-sellerchat', s.unreadSellerChats);
      set('#cnt-msg', s.unreadMessages);
    } catch {}
  }
  setInterval(() => { if (!$('#panel-view').classList.contains('hidden')) refreshBadges(); }, 15000);

  Object.assign(tabs, {
    async sim() {
      const list = await api('/api/admin/sim');
      main.innerHTML = `
        <h1>Order simulation</h1>
        <p class="text-2">Choose any seller account, how many orders to send (exact count like <strong>3</strong>, or a range like <strong>20–50</strong> every 24h), and how many items each order should include.</p>
        <form class="card mb-3" id="sim-pick-form">
          <h3 style="margin-top:0">Start simulation for a seller</h3>
          <div class="grid-3">
            <div class="field" style="grid-column:span 1"><label>Choose seller account</label>
              <select class="input" id="sp-seller" required>${list.map((s) => `<option value="${s._id}">${esc(s.shopName || s.name)} (${esc(s.email)})</option>`).join('')}</select></div>
            <div class="field"><label>Min orders (or exact)</label><input class="input" type="number" id="sp-min" min="1" max="100" value="20" required></div>
            <div class="field"><label>Max orders</label><input class="input" type="number" id="sp-max" min="1" max="100" value="50" required></div>
          </div>
          <div class="flex wrap mb-2" style="gap:8px">
            <button type="button" class="btn btn-sm" data-sp-preset="3,3">3 orders only</button>
            <button type="button" class="btn btn-sm" data-sp-preset="10,10">10 orders only</button>
            <button type="button" class="btn btn-sm" data-sp-preset="20,50">20–50 orders</button>
          </div>
          <div class="grid-2" style="max-width:520px">
            <div class="field"><label>Min items in each order (or exact)</label><input class="input" type="number" id="sp-imin" min="1" max="20" value="1" required></div>
            <div class="field"><label>Max items in each order</label><input class="input" type="number" id="sp-imax" min="1" max="20" value="3" required></div>
          </div>
          <div class="flex wrap mb-2" style="gap:8px">
            <button type="button" class="btn btn-sm" data-ip-preset="1,1">1 item / order</button>
            <button type="button" class="btn btn-sm" data-ip-preset="2,2">2 items / order</button>
            <button type="button" class="btn btn-sm" data-ip-preset="3,3">3 items / order</button>
            <button type="button" class="btn btn-sm" data-ip-preset="1,3">1–3 items / order</button>
          </div>
          <button class="btn btn-gold" id="sp-go">Run order simulation</button>
        </form>
        <h3>All sellers</h3>
        <div class="table-wrap mt-2"><table><thead><tr><th>Seller</th><th>Status</th><th>Range / 24h</th><th>Orders sent</th><th>Next 24h update</th><th>Actions</th></tr></thead><tbody>
        ${list.map((s) => {
          const on = !!s.sim?.active;
          const sMin = s.sim?.minOrders || 20;
          const sMax = s.sim?.maxOrders || 50;
          const iMin = s.sim?.minItems || 1;
          const iMax = s.sim?.maxItems || 3;
          return `<tr>
            <td><strong>${esc(s.shopName || s.name)}</strong><div class="hint">${esc(s.email)}</div></td>
            <td>${on ? '<span class="pill success">Running</span>' : '<span class="pill neutral">Stopped</span>'}</td>
            <td>${sMin === sMax ? `${sMin} exact` : `${sMin} – ${sMax}`}<div class="hint">${iMin === iMax ? `${iMin} item${iMin === 1 ? '' : 's'}/order` : `${iMin}–${iMax} items/order`}</div></td>
            <td>${s.sim?.totalOrders || 0} <span class="hint">(${s.sim?.totalBatches || 0} batches)</span></td>
            <td>${on && s.sim?.nextRunAt ? dateTime(s.sim.nextRunAt) : '—'}</td>
            <td><div class="actions">
              ${on
                ? `<button class="btn btn-sm btn-danger" data-sstop="${s._id}">Stop</button><button class="btn btn-sm btn-gold" data-snow="${s._id}">Send batch now</button>`
                : `<button class="btn btn-sm btn-success" data-sstart="${s._id}" data-min="${sMin}" data-max="${sMax}" data-imin="${iMin}" data-imax="${iMax}">Run</button>`}
            </div></td></tr>`;
        }).join('') || '<tr><td colspan="6" class="center muted" style="padding:30px">No sellers yet</td></tr>'}
        </tbody></table></div>`;
      $$('[data-sp-preset]', main).forEach((b) => (b.onclick = () => {
        const [a, z] = b.dataset.spPreset.split(',');
        $('#sp-min').value = a;
        $('#sp-max').value = z;
      }));
      $$('[data-ip-preset]', main).forEach((b) => (b.onclick = () => {
        const [a, z] = b.dataset.ipPreset.split(',');
        $('#sp-imin').value = a;
        $('#sp-imax').value = z;
      }));
      $('#sim-pick-form').onsubmit = async (e) => {
        e.preventDefault();
        const b = $('#sp-go'); b.disabled = true; b.textContent = 'Starting…';
        try {
          const lo = Number($('#sp-min').value) || 1;
          const hi = Math.max(lo, Number($('#sp-max').value) || lo);
          const ilo = Number($('#sp-imin').value) || 1;
          const ihi = Math.max(ilo, Number($('#sp-imax').value) || ilo);
          const r = await api(`/api/admin/sellers/${$('#sp-seller').value}/sim/start`, { method: 'POST', body: { minOrders: lo, maxOrders: hi, minItems: ilo, maxItems: ihi } });
          toast(r.message, 'success'); tabs.sim();
        } catch (err) { toast(err.message, 'error'); b.disabled = false; b.textContent = 'Run order simulation'; }
      };
      $$('[data-sstart]', main).forEach((b) => (b.onclick = async () => {
        b.disabled = true;
        try {
          const r = await api(`/api/admin/sellers/${b.dataset.sstart}/sim/start`, {
            method: 'POST',
            body: {
              minOrders: Number(b.dataset.min) || 20,
              maxOrders: Number(b.dataset.max) || 50,
              minItems: Number(b.dataset.imin) || 1,
              maxItems: Number(b.dataset.imax) || 3,
            },
          });
          toast(r.message, 'success'); tabs.sim();
        } catch (err) { toast(err.message, 'error'); b.disabled = false; }
      }));
      $$('[data-sstop]', main).forEach((b) => (b.onclick = async () => {
        try { const r = await api(`/api/admin/sellers/${b.dataset.sstop}/sim/stop`, { method: 'POST' }); toast(r.message, 'success'); tabs.sim(); }
        catch (err) { toast(err.message, 'error'); }
      }));
      $$('[data-snow]', main).forEach((b) => (b.onclick = async () => {
        b.disabled = true;
        try { const r = await api(`/api/admin/sellers/${b.dataset.snow}/sim/run-now`, { method: 'POST' }); toast(r.message, 'success'); tabs.sim(); }
        catch (err) { toast(err.message, 'error'); b.disabled = false; }
      }));
    },

    async chat() {
      let activeId = null;
      let shown = 0;
      main.innerHTML = `<div class="flex between wrap"><div><h1>Live chat</h1><p class="text-2">Customers writing from the chat button on the website. Answers appear instantly on their side.</p></div></div>
        <div class="chat-admin mt-2"><div class="chat-list" id="chat-list"><p class="muted center" style="padding:24px">Loading…</p></div>
        <div class="chat-view" id="chat-view"><div class="center muted" style="margin:auto;padding:30px">Select a conversation</div></div></div>`;

      async function loadList() {
        const list = await api('/api/admin/chats');
        $('#chat-list').innerHTML = list.map((c) => `<button class="chat-item ${c._id === activeId ? 'active' : ''}" data-id="${c._id}">
          <strong><span>${esc(c.name)} ${c.status === 'closed' ? '<span class="pill neutral">closed</span>' : ''}</span><span>${c.unread ? '<span class="un">' + c.unread + '</span>' : '<small>' + ago(c.lastMessageAt) + '</small>'}</span></strong>
          <small>${esc(c.preview)}</small></button>`).join('') || '<p class="muted center" style="padding:24px">No conversations yet.<br>They will appear here when a visitor writes to you.</p>';
        $$('.chat-item', main).forEach((b) => (b.onclick = () => openChat(b.dataset.id)));
        refreshBadges();
      }
      async function openChat(id, keepScroll) {
        activeId = id;
        const t = await api('/api/admin/chats/' + id);
        const view = $('#chat-view');
        if (!$('#chat-reply-form', view) || view.dataset.id !== id) {
          view.dataset.id = id;
          shown = -1;
          view.innerHTML = `<div class="chat-view-head"><div><strong>${esc(t.name)}</strong><div class="hint">${esc(t.email || 'no email')} · ${esc(t.page || '')}</div></div>
            <div class="flex"><button class="btn btn-sm" id="chat-close-btn"></button><button class="btn btn-sm btn-danger" id="chat-del">Delete</button></div></div>
            <div class="chat-body" id="admin-chat-body"></div>
            <div class="chat-preview hidden" id="admin-chat-preview"><img id="admin-chat-prev-img" alt=""><span class="hint" id="admin-chat-prev-name"></span><button type="button" class="icon-btn" id="admin-chat-prev-rm" style="width:26px;height:26px">×</button></div>
            <form class="chat-reply" id="chat-reply-form" autocomplete="off">
              <label class="chat-attach" title="Attach image" style="width:42px;height:42px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg><input type="file" id="admin-chat-file" accept="image/*" hidden></label>
              <input class="input" id="chat-reply-text" placeholder="Type your answer…" maxlength="1500">
              <button class="btn btn-gold">Send</button>
            </form>`;
          let replyFile = null;
          let replyPrev = '';
          const clearReplyFile = () => {
            replyFile = null;
            if (replyPrev) URL.revokeObjectURL(replyPrev);
            replyPrev = '';
            $('#admin-chat-file', view).value = '';
            $('#admin-chat-preview', view).classList.add('hidden');
          };
          $('#admin-chat-file', view).onchange = async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            replyFile = await TOF.compressImage(f, 1200, 0.82);
            if (replyPrev) URL.revokeObjectURL(replyPrev);
            replyPrev = URL.createObjectURL(replyFile);
            $('#admin-chat-prev-img', view).src = replyPrev;
            $('#admin-chat-prev-name', view).textContent = f.name;
            $('#admin-chat-preview', view).classList.remove('hidden');
          };
          $('#admin-chat-prev-rm', view).onclick = clearReplyFile;
          $('#chat-reply-form', view).onsubmit = async (e) => {
            e.preventDefault();
            const inp = $('#chat-reply-text');
            const text = inp.value.trim();
            if (!text && !replyFile) return;
            inp.value = '';
            try {
              if (replyFile) {
                const fd = new FormData();
                fd.append('text', text);
                fd.append('image', replyFile);
                await api(`/api/admin/chats/${id}/reply`, { method: 'POST', body: fd });
                clearReplyFile();
              } else {
                await api(`/api/admin/chats/${id}/reply`, { method: 'POST', body: { text } });
              }
              await openChat(id); await loadList();
            } catch (err) { toast(err.message, 'error'); inp.value = text; }
          };
          $('#chat-del', view).onclick = async () => { if (confirm('Delete this conversation?')) { await api('/api/admin/chats/' + id, { method: 'DELETE' }); view.innerHTML = '<div class="center muted" style="margin:auto;padding:30px">Select a conversation</div>'; delete view.dataset.id; activeId = null; loadList(); } };
          $('#chat-reply-text').focus();
        }
        $('#chat-close-btn', view).textContent = t.status === 'closed' ? 'Reopen' : 'Close chat';
        $('#chat-close-btn', view).onclick = async () => { await api(`/api/admin/chats/${id}/close`, { method: 'POST', body: { closed: t.status !== 'closed' } }); openChat(id); loadList(); };
        if (shown !== t.messages.length) {
          const body = $('#admin-chat-body', view);
          body.innerHTML = t.messages.map((m) => {
            const imgHtml = m.image ? `<a href="${esc(m.image)}" target="_blank" rel="noopener"><img class="chat-img" src="${esc(m.image)}" alt="Attachment" loading="lazy"></a>` : '';
            const txtHtml = m.text ? `<div>${esc(m.text).replace(/\n/g, '<br>')}</div>` : '';
            return `<div class="msg ${m.from === 'admin' ? 'me' : 'them'}"><div class="bubble">${imgHtml}${txtHtml}</div><span class="t">${m.from === 'admin' ? 'You' : esc(t.name)} · ${dateTime(m.at)}</span></div>`;
          }).join('');
          body.scrollTop = body.scrollHeight;
          shown = t.messages.length;
        }
      }
      await loadList();
      chatTimer = setInterval(async () => {
        if (current !== 'chat') return clearInterval(chatTimer);
        try { await loadList(); if (activeId) await openChat(activeId, true); } catch {}
      }, 4000);
    },

    async sellerchat(preselectId = '') {
      let activeId = preselectId || null;
      let shown = -1;
      main.innerHTML = `<div class="flex between wrap"><div><h1>Seller chat</h1><p class="text-2">Send direct messages to any seller account. Messages appear in their support chat icon with a live ring notification as THE OUT FIT.</p></div></div>
        <div class="chat-admin mt-2"><div class="chat-list" id="schat-list"><p class="muted center" style="padding:24px">Loading…</p></div>
        <div class="chat-view" id="schat-view"><div class="center muted" style="margin:auto;padding:30px">Select a seller to message</div></div></div>`;

      async function loadList() {
        const list = await api('/api/admin/seller-chats');
        $('#schat-list').innerHTML = list.map((s) => `<button class="chat-item ${s.sellerId === activeId ? 'active' : ''}" data-sid="${s.sellerId}">
          <strong><span>${esc(s.shopName)}</span><span>${s.unread ? '<span class="un">' + s.unread + '</span>' : (s.lastMessageAt ? '<small>' + ago(s.lastMessageAt) + '</small>' : '')}</span></strong>
          <small>${esc(s.email)} · ${esc(s.preview)}</small></button>`).join('') || '<p class="muted center" style="padding:24px">No sellers yet.</p>';
        $$('[data-sid]', main).forEach((b) => (b.onclick = () => openSellerChat(b.dataset.sid)));
        refreshBadges();
      }

      async function openSellerChat(sellerId, keepScroll) {
        activeId = sellerId;
        const t = await api('/api/admin/seller-chats/' + sellerId);
        const view = $('#schat-view');
        if (!$('#schat-reply-form', view) || view.dataset.sid !== sellerId) {
          view.dataset.sid = sellerId;
          shown = -1;
          view.innerHTML = `<div class="chat-view-head"><div><strong>${esc(t.seller.shopName || t.seller.name)}</strong><div class="hint">${esc(t.seller.name)} · ${esc(t.seller.email)}</div></div>
            <div class="flex"><button class="btn btn-sm btn-danger" id="schat-del">Clear history</button></div></div>
            <div class="chat-body" id="admin-schat-body"></div>
            <div class="chat-preview hidden" id="admin-schat-preview"><img id="admin-schat-prev-img" alt=""><span class="hint" id="admin-schat-prev-name"></span><button type="button" class="icon-btn" id="admin-schat-prev-rm" style="width:26px;height:26px">×</button></div>
            <form class="chat-reply" id="schat-reply-form" autocomplete="off">
              <label class="chat-attach" title="Attach image" style="width:42px;height:42px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg><input type="file" id="admin-schat-file" accept="image/*" hidden></label>
              <input class="input" id="schat-reply-text" placeholder="Write a message to this seller…" maxlength="2000">
              <button class="btn btn-gold">Send</button>
            </form>`;
          let replyFile = null;
          let replyPrev = '';
          const clearFile = () => {
            replyFile = null;
            if (replyPrev) URL.revokeObjectURL(replyPrev);
            replyPrev = '';
            $('#admin-schat-file', view).value = '';
            $('#admin-schat-preview', view).classList.add('hidden');
          };
          $('#admin-schat-file', view).onchange = async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            replyFile = await TOF.compressImage(f, 1200, 0.82);
            if (replyPrev) URL.revokeObjectURL(replyPrev);
            replyPrev = URL.createObjectURL(replyFile);
            $('#admin-schat-prev-img', view).src = replyPrev;
            $('#admin-schat-prev-name', view).textContent = f.name;
            $('#admin-schat-preview', view).classList.remove('hidden');
          };
          $('#admin-schat-prev-rm', view).onclick = clearFile;
          $('#schat-reply-form', view).onsubmit = async (e) => {
            e.preventDefault();
            const inp = $('#schat-reply-text');
            const text = inp.value.trim();
            if (!text && !replyFile) return;
            inp.value = '';
            try {
              if (replyFile) {
                const fd = new FormData();
                fd.append('text', text);
                fd.append('image', replyFile);
                await api(`/api/admin/seller-chats/${sellerId}/send`, { method: 'POST', body: fd });
                clearFile();
              } else {
                await api(`/api/admin/seller-chats/${sellerId}/send`, { method: 'POST', body: { text } });
              }
              await openSellerChat(sellerId);
              await loadList();
            } catch (err) { toast(err.message, 'error'); inp.value = text; }
          };
          $('#schat-del', view).onclick = async () => {
            if (!confirm('Clear message history with this seller?')) return;
            await api('/api/admin/seller-chats/' + sellerId, { method: 'DELETE' });
            shown = -1;
            await openSellerChat(sellerId);
            await loadList();
          };
          $('#schat-reply-text').focus();
        }
        if (shown !== t.messages.length) {
          const body = $('#admin-schat-body', view);
          body.innerHTML = t.messages.map((m) => {
            const imgHtml = m.image ? `<a href="${esc(m.image)}" target="_blank" rel="noopener"><img class="chat-img" src="${esc(m.image)}" alt="Attachment" loading="lazy"></a>` : '';
            const txtHtml = m.text ? `<div>${esc(m.text).replace(/\n/g, '<br>')}</div>` : '';
            return `<div class="msg ${m.from === 'admin' ? 'me' : 'them'}"><div class="bubble">${imgHtml}${txtHtml}</div><span class="t">${m.from === 'admin' ? 'You (Admin)' : esc(t.seller.shopName || t.seller.name)} · ${dateTime(m.at)}</span></div>`;
          }).join('') || '<div class="center muted" style="margin:auto;padding:30px">No messages yet — send the first message below.</div>';
          body.scrollTop = body.scrollHeight;
          shown = t.messages.length;
        }
        $$('[data-sid]', main).forEach((b) => b.classList.toggle('active', b.dataset.sid === sellerId));
      }

      await loadList();
      if (activeId) await openSellerChat(activeId);
      chatTimer = setInterval(async () => {
        if (current !== 'sellerchat') return clearInterval(chatTimer);
        try { await loadList(); if (activeId) await openSellerChat(activeId, true); } catch {}
      }, 4000);
    },

    async messages() {
      const list = await api('/api/admin/messages');
      main.innerHTML = `<h1>Messages</h1><p class="text-2">Messages sent from the Contact page. Reply by email.</p>
        ${list.map((m) => `<div class="card mb-2" style="${m.read ? '' : 'border-color:var(--gold)'}">
          <div class="flex between wrap"><div><strong>${esc(m.name)}</strong> ${m.read ? '' : '<span class="pill warning">new</span>'}<div class="hint"><a href="mailto:${esc(m.email)}?subject=Re: ${esc(m.subject || 'Your message')}" class="gold-text">${esc(m.email)}</a> · ${dateTime(m.createdAt)}</div></div>
            <div class="flex"><a class="btn btn-sm btn-gold" href="mailto:${esc(m.email)}?subject=Re: ${esc(m.subject || 'Your message')}">Reply</a><button class="btn btn-sm" data-read="${m._id}" data-v="${m.read ? '' : '1'}">${m.read ? 'Mark unread' : 'Mark read'}</button><button class="btn btn-sm btn-danger" data-del="${m._id}">Delete</button></div></div>
          ${m.subject ? '<h4 style="margin:12px 0 4px">' + esc(m.subject) + '</h4>' : ''}<p class="text-2 mb-0" style="white-space:pre-wrap">${esc(m.message)}</p></div>`).join('') || '<div class="card center muted" style="padding:40px">No messages yet.</div>'}`;
      $$('[data-read]', main).forEach((b) => (b.onclick = async () => { await api(`/api/admin/messages/${b.dataset.read}/read`, { method: 'POST', body: { read: !!b.dataset.v } }); tabs.messages(); refreshBadges(); }));
      $$('[data-del]', main).forEach((b) => (b.onclick = async () => { if (confirm('Delete this message?')) { await api('/api/admin/messages/' + b.dataset.del, { method: 'DELETE' }); tabs.messages(); refreshBadges(); } }));
      refreshBadges();
    },

    async coupons() {
      const list = await api('/api/admin/coupons');
      main.innerHTML = `<div class="flex between wrap"><div><h1>Discount codes</h1><p class="text-2">Customers enter these at checkout. The newsletter gives out <strong>WELCOME10</strong>.</p></div><button class="btn btn-gold" id="cp-new">+ New code</button></div>
        <div class="table-wrap mt-2"><table><thead><tr><th>Code</th><th>Discount</th><th>Used</th><th>Expires</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        ${list.map((c) => `<tr><td><strong style="letter-spacing:.08em">${esc(c.code)}</strong></td><td>${c.percent}%</td><td>${c.uses}${c.maxUses ? ' / ' + c.maxUses : ''}</td><td>${c.expiresAt ? date(c.expiresAt) : '—'}</td>
          <td>${pill(c.active ? 'active' : 'hidden')}</td><td><div class="actions"><button class="btn btn-sm" data-tg="${c._id}" data-on="${c.active ? '' : '1'}">${c.active ? 'Disable' : 'Enable'}</button><button class="btn btn-sm btn-danger" data-rm="${c._id}">Delete</button></div></td></tr>`).join('') || '<tr><td colspan="6" class="center muted" style="padding:30px">No codes yet</td></tr>'}</tbody></table></div>`;
      $$('[data-tg]', main).forEach((b) => (b.onclick = async () => { await api('/api/admin/coupons/' + b.dataset.tg, { method: 'PUT', body: { active: !!b.dataset.on } }); tabs.coupons(); }));
      $$('[data-rm]', main).forEach((b) => (b.onclick = async () => { if (confirm('Delete this code?')) { await api('/api/admin/coupons/' + b.dataset.rm, { method: 'DELETE' }); tabs.coupons(); } }));
      $('#cp-new').onclick = () => modal('New discount code', `<form id="cp-form">
          <div class="field"><label>Code</label><input class="input" id="cp-code" required maxlength="30" placeholder="e.g. SUMMER20" style="text-transform:uppercase"></div>
          <div class="grid-2"><div class="field"><label>Discount %</label><input class="input" type="number" id="cp-pct" min="1" max="90" value="10" required></div>
          <div class="field"><label>Max uses (optional)</label><input class="input" type="number" id="cp-max" min="1" placeholder="unlimited"></div></div>
          <div class="field"><label>Expires on (optional)</label><input class="input" type="date" id="cp-exp"></div>
          <button class="btn btn-gold btn-block">Create code</button></form>`, { onOpen: (m, close) => {
            m.querySelector('#cp-form').onsubmit = async (e) => {
              e.preventDefault();
              try { await api('/api/admin/coupons', { method: 'POST', body: { code: m.querySelector('#cp-code').value, percent: m.querySelector('#cp-pct').value, maxUses: m.querySelector('#cp-max').value, expiresAt: m.querySelector('#cp-exp').value } }); toast('Code created', 'success'); close(); tabs.coupons(); }
              catch (err) { toast(err.message, 'error'); }
            };
          }});
    },

    async subscribers() {
      const list = await api('/api/admin/subscribers');
      main.innerHTML = `<div class="flex between wrap"><div><h1>Newsletter</h1><p class="text-2">${list.length} subscriber${list.length === 1 ? '' : 's'} from the home page form.</p></div><button class="btn btn-gold" id="sub-csv" ${list.length ? '' : 'disabled'}>Download CSV</button></div>
        <div class="table-wrap mt-2"><table><thead><tr><th>Email</th><th>Source</th><th>Joined</th><th></th></tr></thead><tbody>
        ${list.map((s) => `<tr><td>${esc(s.email)}</td><td>${esc(s.source)}</td><td>${dateTime(s.createdAt)}</td><td><button class="btn btn-sm btn-danger" data-sd="${s._id}">Remove</button></td></tr>`).join('') || '<tr><td colspan="4" class="center muted" style="padding:30px">No subscribers yet</td></tr>'}</tbody></table></div>`;
      $('#sub-csv').onclick = () => {
        const csv = 'email,source,joined\n' + list.map((s) => [s.email, s.source, new Date(s.createdAt).toISOString()].join(',')).join('\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
        a.download = 'subscribers.csv';
        a.click();
      };
      $$('[data-sd]', main).forEach((b) => (b.onclick = async () => { await api('/api/admin/subscribers/' + b.dataset.sd, { method: 'DELETE' }); tabs.subscribers(); }));
    },
  });

  async function go(tab) {
    clearInterval(chatTimer);
    current = tab;
    $$('#admin-nav [data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    history.replaceState(null, '', '#' + tab);
    try { await tabs[tab](); } catch (e) {
      if (e.status === 401) location.reload();
      else main.innerHTML = `<div class="alert error">${esc(e.message)}</div>`;
    }
  }
  $$('#admin-nav [data-tab]').forEach((b) => (b.onclick = () => go(b.dataset.tab)));
  boot();
})();
