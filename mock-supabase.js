// mock-supabase.js
// A minimal in-memory stand-in for @supabase/supabase-js, just enough to
// exercise the real route handler logic (query building, error handling,
// response shaping) without needing a live Postgres instance.

function createMockSupabase(initialData = {}) {
  const tables = JSON.parse(JSON.stringify(initialData));
  let idCounters = {};
  for (const t in tables) {
    idCounters[t] = tables[t].reduce((max, row) => Math.max(max, row.id || 0), 0);
  }

  // Mirrors the `default` values declared in supabase/schema.sql, since a
  // real Postgres insert fills these in even when the application code
  // omits them — the mock needs to do the same or it'll hide bugs where a
  // column relies on its schema default rather than being set explicitly.
  const columnDefaults = {
    products: { cost_price: 0, low_stock_threshold: 5, is_active: true },
    customers: { credit_limit: 0 },
    sales: { payment_method: 'cash' },
    mpesa_payments: { status: 'pending' },
    designs: { is_published: true, sort: 0 },
    product_colours: { in_stock: true },
  };

  function from(table) {
    if (!tables[table]) tables[table] = [];
    let rows = [...tables[table]];
    let selectCols = null;
    let singleMode = null; // 'single' | 'maybeSingle' | null
    let countMode = null;
    let pendingUpdate = null;
    let pendingInsert = null;
    let isDelete = false;

    const builder = {
      select(cols, opts) {
        selectCols = cols;
        if (opts?.count) countMode = opts.count;
        if (opts?.head) builder._head = true;
        return builder;
      },
      eq(col, val) { rows = rows.filter(r => String(r[col]) === String(val)); return builder; },
      neq(col, val) { rows = rows.filter(r => String(r[col]) !== String(val)); return builder; },
      ilike(col, pat) { const re = new RegExp('^' + String(pat).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$', 'i'); rows = rows.filter(r => r[col] != null && re.test(String(r[col]))); return builder; },
      in(col, vals) { const set = (vals || []).map(String); rows = rows.filter(r => set.includes(String(r[col]))); return builder; },
      gt(col, val) { rows = rows.filter(r => r[col] > val); return builder; },
      gte(col, val) { rows = rows.filter(r => new Date(r[col]) >= new Date(val) || r[col] >= val); return builder; },
      lte(col, val) { rows = rows.filter(r => new Date(r[col]) <= new Date(val) || r[col] <= val); return builder; },
      order() { return builder; },
      not(col, op, val) { if (op === 'is' && val === null) rows = rows.filter(r => r[col] !== null && r[col] !== undefined); return builder; },
      range(a, b) { rows = rows.slice(a, b + 1); return builder; },
      is(col, val) { rows = rows.filter(r => (r[col] ?? null) === val); return builder; },
      upsert(payload, opts) {
        const keys = String(opts?.onConflict || 'id').split(',').map(k => k.trim());
        const hit = tables[table].find(r => keys.every(k => String(r[k]) === String(payload[k])));
        if (hit) { rows = [hit]; pendingUpdate = payload; } else pendingInsert = payload;
        return builder;
      },
      limit(n) { rows = rows.slice(0, n); return builder; },
      maybeSingle() { singleMode = 'maybeSingle'; return builder; },
      single() { singleMode = 'single'; return builder; },
      insert(payload) { pendingInsert = payload; return builder; },
      update(payload) { pendingUpdate = payload; return builder; },
      delete() { isDelete = true; return builder; },
      filter() { return builder; },
      then(resolve) {
        // Execute the built query when awaited.
        const result = builder._execute();
        return Promise.resolve(result).then((r) => {
          // Simulate real Supabase column projection: a .select('a, b, c')
          // call only returns those columns, same as a real Postgres query.
          // Without this, the mock can't catch bugs where a route accidentally
          // leaks columns it meant to hide (e.g. cost_price on public reads).
          if (selectCols && selectCols !== '*' && r.data) {
            const cols = selectCols.split(',').map(c => c.trim());
            const project = (row) => Object.fromEntries(cols.filter(c => c in row).map(c => [c, row[c]]));
            r = { ...r, data: Array.isArray(r.data) ? r.data.map(project) : project(r.data) };
          }
          return resolve(r);
        });
      },
      _execute() {
        if (pendingInsert) {
          const items = Array.isArray(pendingInsert) ? pendingInsert : [pendingInsert];
          const defaults = columnDefaults[table] || {};
          const inserted = items.map(item => {
            idCounters[table] = (idCounters[table] || 0) + 1;
            const row = { id: idCounters[table], created_at: new Date().toISOString(), ...(table === 'login_attempts' ? { attempted_at: new Date().toISOString() } : {}), ...defaults, ...item };
            tables[table].push(row);
            return row;
          });
          return { data: singleMode ? inserted[0] : inserted, error: null, count: null };
        }
        if (pendingUpdate) {
          const matchIds = rows.map(r => r.id);
          tables[table] = tables[table].map(r =>
            matchIds.includes(r.id) ? { ...r, ...pendingUpdate } : r
          );
          const updated = tables[table].filter(r => matchIds.includes(r.id));
          return { data: singleMode ? updated[0] : updated, error: null, count: null };
        }
        if (isDelete) {
          const matchIds = rows.map(r => r.id);
          tables[table] = tables[table].filter(r => !matchIds.includes(r.id));
          return { data: null, error: null, count: null };
        }
        if (countMode) {
          return { data: null, error: null, count: rows.length };
        }
        if (singleMode === 'single') {
          return { data: rows[0] || null, error: rows[0] ? null : { message: 'No rows found' } };
        }
        if (singleMode === 'maybeSingle') {
          return { data: rows[0] || null, error: null };
        }
        return { data: rows, error: null };
      },
    };
    return builder;
  }

  const rpcHandlers = {};
  const storageCalls = {};
  function rpc(name, params) {
    return Promise.resolve(
      rpcHandlers[name] ? rpcHandlers[name](params, tables) : { data: null, error: { message: `No mock for rpc ${name}` } }
    );
  }

  return {
    from,
    rpc,
    _tables: tables,
    _registerRpc(name, fn) { rpcHandlers[name] = fn; },
    _rpcs: rpcHandlers,
    _storage: storageCalls,
    storage: {
      from: () => ({
        upload: async (path) => { (storageCalls.uploads = storageCalls.uploads || []).push(path); return { error: null }; },
        list: async () => ({ data: (storageCalls.uploads || []).map(n => ({ name: n })), error: null }),
        remove: async (paths) => { (storageCalls.removed = storageCalls.removed || []).push(...paths); return { error: null }; },
        getPublicUrl: () => ({ data: { publicUrl: 'https://mock.supabase.co/storage/v1/object/public/product-images/mock.jpg' } }),
      }),
    },
  };
}

module.exports = { createMockSupabase };
