# Baraka West Mini Hardware — Admin Panel (Vercel + Supabase edition)

This is the Vercel/Supabase version of the admin backend. **Your public
storefront website is untouched** — this only replaces the admin
backend/database. The storefront just needs one small change later (a fetch
call pointed at the new API) to show live product data — see section 5.

## What changed from the Node/Express version, and why

| Piece | Before | Now | Why |
|---|---|---|---|
| Server | Long-running Express process | Vercel serverless functions (one file per route) | Vercel doesn't run persistent servers — each API call spins up its own short-lived function |
| Database | SQLite file on local disk | Supabase (hosted Postgres) | Vercel's filesystem is wiped on every deploy — a SQLite file can't survive there |
| Sale transaction | JS `BEGIN/COMMIT/ROLLBACK` | A Postgres function (`log_sale`) | Supabase's JS client can't run multi-statement transactions across separate network calls the way a single Express process could |
| Image uploads | Saved to local `uploads/` folder | Supabase Storage | Same disk problem as the database |
| Login rate limiting | In-memory counter (express-rate-limit) | A `login_attempts` table in Postgres | Serverless functions don't share memory between invocations, so an in-memory counter would reset constantly and not actually limit anything |

## What's in here

```
baraka-vercel/
├── api/                    Vercel serverless functions (each file = one route)
│   ├── auth/                login.js, me.js, change-password.js
│   ├── products/            index.js (list/create), [id].js (get/update/delete),
│   │                        [id]/image.js (upload), alerts/low-stock.js
│   ├── sales/                index.js (log/list), summary.js, top-products.js
│   ├── customers/            index.js, [id].js, [id]/payments.js
│   └── health.js
├── lib/                     shared helpers (Supabase client, auth check, CORS)
├── supabase/
│   ├── schema.sql            run this once in Supabase — creates everything
│   └── integration-test.sql  optional — verifies the schema on a scratch DB
├── admin-frontend/
│   └── index.html            same dashboard as before
├── run-tests.js, mock-supabase.js, test-helpers.js
│                              a mocked test suite — run `node run-tests.js`
│                              any time you change the API code, with no need
│                              to touch your real Supabase project to check it
└── vercel.json, package.json
```

## 1. Set up Supabase

1. Go to supabase.com → New project. Pick a name, a database password (save
   it somewhere), and a region close to Kenya (e.g. an EU region tends to be
   closer than US ones).
2. Once it's provisioned: **SQL Editor → New query**, paste in the entire
   contents of `supabase/schema.sql`, and run it. This creates every table,
   the security rules, and the three database functions the API relies on.
3. **Storage → New bucket** → name it exactly `product-images` → toggle
   **Public** on. This is where uploaded product photos are stored.
4. **Settings → API** (left sidebar) — you'll need two values from here in
   step 3 below:
   - **Project URL** (e.g. `https://xxxxx.supabase.co`)
   - **service_role key** (NOT the "anon" key — the service_role one, under
     "Project API keys"). **Keep this secret** — it has full database access
     and must only ever live in Vercel's environment variables, never in
     any file you commit to Git or send to anyone else.

**Why the service_role key and not the anon key?** The anon key is the one
meant to be public (it's what a browser would use, and it's restricted by
the Row Level Security rules in the schema). The service_role key bypasses
those restrictions entirely — which is exactly what your API needs, since it
does its own authentication check (the JWT login system) rather than
relying on Supabase's. It must never be sent to a browser or admin panel
directly.

## 2. Create your first admin login

The old SQLite version auto-seeded an admin account on first boot. Supabase
doesn't have an equivalent "on first run" hook, so create yours directly:

1. In a terminal, generate a password hash:
   ```bash
   node -e "console.log(require('bcryptjs').hashSync('YourChosenPassword123!', 12))"
   ```
   (Run `npm install bcryptjs` first if you don't have it installed locally.)
2. In Supabase's **SQL Editor**, run:
   ```sql
   insert into admins (username, password_hash, role)
   values ('admin', '<paste the hash from step 1>', 'owner');
   ```
3. That's your login — username `admin`, password whatever you chose in
   step 1. Change it later via the app once you're logged in (the
   change-password feature works via API; there's no settings page in the
   UI for it yet).

## 3. Deploy to Vercel

1. Push this `baraka-vercel/` folder to a Git repo (GitHub, GitLab, etc.).
2. On vercel.com → **Add New → Project** → import that repo.
3. Before deploying, add these **Environment Variables** (Project Settings →
   Environment Variables):
   ```
   SUPABASE_URL=https://xxxxx.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<the service_role key from Supabase>
   JWT_SECRET=<generate with: openssl rand -hex 32>
   ALLOWED_ORIGINS=https://your-admin-panel-url.vercel.app
   ```
   (You can leave `ALLOWED_ORIGINS` blank for your first test deploy — it'll
   allow all origins — then lock it down once you know your real domain.)
4. Deploy. Vercel will build and give you a URL like
   `https://baraka-admin.vercel.app`.
5. Open `https://baraka-admin.vercel.app/admin-frontend/index.html` (or set
   up a redirect/rewrite so it's served at the root — ask me if you want
   that set up) and log in with the account from step 2.

Because the admin panel's `index.html` and the `/api` functions are deployed
together in the same Vercel project, the frontend's default `/api` path
just works — no separate URL configuration needed, unlike the old Render
setup where they were two different services.

## 4. Verifying it actually works

Before trusting this with real sales, log in and:
- Add a test product, confirm it shows up in the products list
- Log a test sale, confirm stock goes down
- Try to oversell (log a sale for more units than in stock) — it should be
  rejected, not silently allowed
- Add a test credit customer, sell something on credit, confirm the balance
  shows correctly, record a payment, confirm the balance drops
- Delete the test product and customer when you're done (or leave them —
  soft-deleted products don't show on the storefront anyway)

If anything doesn't behave as expected, check Vercel's **Deployments →
[latest] → Functions** tab for error logs from the specific API route that
failed.

## 5. Connecting your public storefront (when you're ready)

Your storefront HTML is unchanged. Whenever you're ready to make it pull
live product data instead of whatever's currently hardcoded in it, the
change is a small one — add a fetch call on page load:

```js
async function loadProducts() {
  const res = await fetch('https://baraka-admin.vercel.app/api/products');
  const products = await res.json();
  // render into your existing product grid
}
```

The public `/api/products` endpoint requires no login and only returns
active, in-stock products with customer-safe fields (no cost price, no
internal thresholds). Send me the storefront file when you're ready and
I'll wire this in for you rather than you editing it by hand.

## 6. Security notes

- Every table has Row Level Security enabled. The only public (anon-key)
  access is read-only, active+in-stock products — enforced at the database
  level, not just in application code, so even a bug in the API code
  couldn't accidentally expose more than that to an unauthenticated request.
- The service_role key bypasses RLS by design — it must only exist in
  Vercel's environment variables, never in a frontend file, never in Git.
- `log_sale` locks the product row during a sale (`for update` in the SQL),
  which prevents two staff members from both successfully selling the last
  unit of something at the same moment — a real risk once more than one
  person can log sales simultaneously, which the original single-server
  version handled less rigorously.
- Login attempts are rate-limited (8 per 15 minutes per IP) using a
  database table instead of in-memory tracking, since serverless functions
  don't persist memory between invocations.

## 7. What's not built yet (same honesty as before)

- No password-reset UI — resetting requires running an `update` query
  directly in Supabase's SQL Editor (same bcrypt-hash approach as step 2).
- No settings page for changing your password from within the app — the
  API endpoint exists, there's just no button for it yet.
- Multi-branch inventory (separate stock per branch) isn't built — both
  your branches still share one pool of stock numbers. Tell me if that's
  actually how you operate and I'll add it.
- The image upload endpoint hand-parses `multipart/form-data` instead of
  using a library, since the usual libraries (multer) are built for
  Express's request shape, not Vercel's. It's tested and works for standard
  single-file browser uploads, but very unusual upload tooling could
  behave differently — let me know if you hit any issue with it.
