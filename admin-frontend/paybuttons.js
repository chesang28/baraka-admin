/* Baraka admin — the till's payment choice as one-tap buttons (no dropdown),
   plus "Lipa pole pole": turn the sale into a lay-by with a deposit.
   The old <select id="pos-payment"> stays (hidden) so every other script keeps working. */

(function payButtons() {
  const pay = document.getElementById('pos-payment');
  if (!pay || document.getElementById('pay-pills')) return;

  document.head.insertAdjacentHTML('beforeend', `<style>
    #pay-pills { display:grid; grid-template-columns:repeat(auto-fit, minmax(84px, 1fr)); gap:6px; }
    #pay-pills button { padding:11px 6px; border:1px solid var(--line); border-radius:10px; background:transparent; color:inherit;
      font:inherit; font-size:14px; font-weight:600; cursor:pointer; line-height:1.15; }
    #pay-pills button small { display:block; font-size:11px; font-weight:400; opacity:.75; margin-top:2px; }
    #pay-pills button[aria-pressed="true"] { background:var(--primary-bg); border-color:var(--primary-bg); color:var(--primary-fg); }
    #pay-pills button:focus-visible { outline:2px solid var(--gold, #C9A063); outline-offset:2px; }
    #till-layby { width:100%; margin:-4px 0 12px; }
  </style>`);

  const LABELS = { cash: ['Cash', ''], mpesa: ['M-Pesa', ''], bank: ['Bank', ''], credit: ['Credit', 'pay later'], split: ['Split', 'mix / part owed'] };
  pay.style.display = 'none';
  pay.insertAdjacentHTML('afterend', `<div id="pay-pills" role="group" aria-label="Payment method">${[...pay.options].map(o => {
    const [name, sub] = LABELS[o.value] || [o.textContent, ''];
    return `<button type="button" data-pay="${escapeHtml(o.value)}" aria-pressed="false">${escapeHtml(name)}${sub ? `<small>${escapeHtml(sub)}</small>` : ''}</button>`;
  }).join('')}</div>`);
  const pills = document.getElementById('pay-pills');

  const sync = () => pills.querySelectorAll('[data-pay]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pay === pay.value)));
  // Other scripts sometimes set pay.value directly; keep the buttons in step with that too.
  const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  Object.defineProperty(pay, 'value', { configurable: true, get() { return proto.get.call(this); }, set(v) { proto.set.call(this, v); sync(); } });
  pay.addEventListener('change', sync);
  pills.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pay]');
    if (!b) return;
    pay.value = b.dataset.pay;
    pay.dispatchEvent(new Event('change'));
  });
  sync();

  /* ═══════════ Lipa pole pole from the till ═══════════ */
  pills.closest('.field').insertAdjacentHTML('afterend',
    '<button type="button" class="btn btn-ghost" id="till-layby">Lipa pole pole — take a deposit &amp; set aside</button>');
  const btn = document.getElementById('till-layby');   // hidden by menu.js when lay-by is switched off

  btn.addEventListener('click', () => {
    if (!posCart.length) return showToast('Add the items first, then press Lipa pole pole.', 'error');
    const goods = posCart.filter(i => !isServiceItem(i) && Number(i.product_id) > 0);
    if (!goods.length) return showToast('Only shop items can be set aside — services are paid when the work is done.', 'error');
    if (goods.length > 30) return showToast('A lay-by can hold up to 30 items.', 'error');
    if (goods.length < posCart.length) showToast('Services were left out — charge them when the work is done.');
    const now = pay.value;
    newLayaway({
      lines: goods.map(i => ({ id: i.product_id, name: i.name, qty: Number(i.qty), price: Number(linePrice(i)) })),
      customer: window.posCustomer ? posCustomer() : null,
      method: ['mpesa', 'bank'].includes(now) ? now : 'cash',
      onSaved: (r) => {
        resetTill();
        // The set-aside goods left the stock: reload it so the next customer's search works.
        api('/products', { noCache: true }).then(list => { allProducts = list; }).catch(() => {});
        showToast(`LB-${r.layaway_id} saved — goods set aside. See it under Lipa pole pole.`);
      },
    });
  });
})();
