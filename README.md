# RAPPI SPORTS HUB

Consumer sports catalog for **RAPPI SPORTS HUB**. Tagline: **EQUIP | PERFORM | INSPIRE**.

Dark storefront with neon lime CTAs. Opening-shop stock — **184 SKUs**. Unit prices are retail Namibian dollars (**N$**). France / EU visitors can switch the storefront to **French + euros** (converted from NAD). Guest browse and cart are enabled. Checkout charges via DPO after sign-in.

When `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set, the storefront reads catalog, shipping, and site settings from Supabase (with `/data/products.json` as offline fallback). Checkout charges via DPO after sign-in.

Staff use the **admin panel** at `/admin` (same Supabase project as the Expo app). Do not put a native admin in mobile.

This is not a Joma brand clone. Layout and page density follow a professional B2B catalog pattern; branding, copy, and imagery are RAPPI.

## Run locally

```bash
cp .env.example .env.local   # fill Supabase URL + anon key
npm install
npm run dev
```

Open [http://127.0.0.1:43123](http://127.0.0.1:43123).

Production build:

```bash
npm run build
npm start
```

## Storefront login

With Supabase configured, use **Google**, **Create account**, or email/password on `/login`.
Checkout requires a signed-in account (guest browse is still allowed).

### Google sign-in setup

The website button signs in with Google on this site, then sends the ID token to Supabase. Google shows the site origin (`www.rappisportshub.com`, or `127.0.0.1` locally), not the Supabase host. The native app still uses the Supabase redirect.

1. Supabase Dashboard → Authentication → Providers → enable **Google**. Use the same web Client ID and secret. Leave nonce checks on.
2. Set that Client ID as `NEXT_PUBLIC_GOOGLE_CLIENT_ID` locally and on Vercel. Do not put the client secret in the app.
3. On that Google Cloud OAuth web client, add Authorized JavaScript origins:
   - `http://127.0.0.1:43123`
   - `https://www.rappisportshub.com`
   - `https://rappisportshub.com`
4. Keep the existing Authorized redirect URI so the native app can still sign in:
   `https://wzmzwerzbyudcvoiiege.supabase.co/auth/v1/callback`
5. Supabase Auth redirect allow list still needs the email-link callbacks:
   - `https://rappisportshub.com/auth/callback`
   - `http://127.0.0.1:43123/auth/callback`

Paid orders are stored in Supabase after DPO confirms the charged amount. Account → Orders reads those rows.

DPO company notify URL (after `DPO_WEBHOOK_SECRET` is on Vercel):

`https://www.rappisportshub.com/api/payments/dpo/webhook?token=<DPO_WEBHOOK_SECRET>`

Copy the token from `.env.local`. The return page still creates the order if the shopper comes back signed in.

Checkout totals for the mobile app are computed on the server. The signed-in bag uses `POST /api/cart/prices` (current catalog unit prices and merchandise subtotal). Checkout display uses `POST /api/checkout/quote`. Payment create still charges that same `total` and now returns it on the response. Field list: [docs/checkout-api.md](docs/checkout-api.md).

## Admin panel

1. Create a staff Auth user in Supabase.
2. Promote: `select public.promote_admin('staff@example.com');` (SQL editor / service role). Matches `auth.users.email`, not the profile email.
3. Sign in at `/admin/login`.

Routes: dashboard, products, orders, customers, content (`site_settings`), shipping. Never ship the service role key to the browser.

Schema source of truth: `supabase/migrations/` (shared with mobile).

## Catalog

Source rows: `/data/products-source.json`  
Normalized catalog: `/data/products.json` (offline fallback)

The morning stock commit updates that file. `npm run sync:stock-db` then copies `stockQty`, `available`, and sizes into Supabase and busts the catalog cache. Setup, dry-run, and rollback: [docs/stock-sync.md](docs/stock-sync.md).

### Pack labels

A product sold as a pack is listed in `data/apparel-assortments.json` with `pack_size` and, when the supplier states one, a size breakdown (`curves`). Cards and product pages show Pack of N plus those sizes and quantities. Socks use pairs. Balls, caps, and other pieces use pcs. The price on the page is the full pack.

`npm run check:pack-labels` fails when:

- a code in `data/apparel-assortments.json` is missing from the catalog, is not a pack, or has the wrong piece count
- a product has a single style size from S01 to S99 and no pack label, unless its code is in `data/non-pack-allowlist.json`

The check runs before `next build` and in the stock sync workflow. `npm run sync:joma` and `npm run sync:stock-db` stop and print the suspect codes instead of publishing an unlabelled style size.

### Retail price

NAD = round(supplier USD x 18 x 1.45). The USD figure is the offer when one is recorded, otherwise the list price. Packs use the pack USD, not the unit USD. The function is `retailNadFromSupplierUsd` in `lib/retail-nad.mjs` (`retailNadFromEur` in `lib/pricing.ts` calls it). `npm run check:pack-prices` checks every catalog row that has an entry in `data/supplier-usd.json`. A row with no supplier USD keeps its current NAD.

Integrity checks cover unique SKUs, required fields, NAD prices, stock by size and primary gallery images:

```bash
npm run check:catalog
```

Regenerate from the sheet JSON:

```bash
npm run catalog
```

Product photos live at `public/products/{safeCode}/01…05.webp` and in Storage bucket `product-images`. Cards use photo 01; the PDP gallery uses the full set.

Search by product **CODE**, title, or category from the header or `/search`.

## Mobile (Play, App Store)

Capacitor shells for Google Play and the App Store. Setup and submit steps: [docs/mobile.md](docs/mobile.md).

## Meta Commerce

Scheduled product feed, Pixel, and Conversions API live in the app. Setup checklist: [docs/meta-commerce.md](docs/meta-commerce.md).

Feed URL (after `META_CATALOG_FEED_TOKEN` is set):

`https://www.rappisportshub.com/api/feeds/meta-catalog?token=…`

## Odoo product sync

`scripts/sync-products-to-odoo.ts` copies the website catalog (`data/products.json`) into Odoo Online (`https://rappisportshub.odoo.com`) through Odoo's JSON-2 API (`lib/odoo.ts`, server only).

**Setup:** put `ODOO_URL`, `ODOO_API_KEY` (an Odoo API key with RPC scope) and, if needed, `ODOO_DB` in `.env.local`. That file is gitignored. Never commit the key, print it, or give it a `NEXT_PUBLIC_` prefix.

```bash
npm run odoo:sync                          # dry run: reads Odoo, changes nothing
npm run odoo:sync -- --limit 5             # dry run, first 5 products
npm run odoo:sync -- --apply --limit 5     # write the first 5, then check them in Odoo
npm run odoo:sync -- --apply               # write everything
npm run odoo:sync -- --apply --images      # second pass: upload missing main photos
```

Other options: `--offset N`, `--codes 100009.100,100014.300`, `--no-stock`.

**What it does**

- One Odoo product per website SKU. The display name, NAD sale price and category (missing categories are created) are copied over. Can be Sold and Available in POS are turned on.
- Sizes become variants of a `Size` attribute. Each variant's internal reference is `<code>-<size>`. A single-size product keeps `<code>`.
- Re-runs match on those references, then on an exact name that is unique on the site, so running it twice never creates duplicates.
- Stock is set per size in the main warehouse when the site has a number. Each change is an inventory adjustment. Use `--no-stock` to leave stock alone.
- Cost price and barcode are left blank: the site has neither.
- Products hidden on the site, unpriced products and the DPO test product are skipped.
- Nothing in Odoo is ever deleted or archived. Odoo products the site no longer has are only listed in the report.
- Batches of 25. A JSON report of each run is written to `tmp/odoo-sync/`.

## Odoo order and customer sync

Paid website orders become confirmed Odoo sales orders; their customers become Odoo contacts.

```bash
npm run odoo:orders                        # dry run
npm run odoo:orders -- --apply --limit 5   # first 5 orders
npm run odoo:orders -- --apply             # every paid order not yet in Odoo
```

Needs `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` as well as the Odoo variables.

- Only orders with a DPO payment marked `paid` are sent. Cancelled orders are skipped.
- The website order id (`RSH…`) is stored as the sales order's Customer Reference, so a re-run never duplicates an order.
- Customers are matched by email. A different delivery address is added under the contact as a delivery address.
- Lines use the price the customer paid, the order's VAT rate (Odoo's 15% tax), a delivery line and a negative "Website discount" line.
- If Odoo's total differs from the website total by more than 5 cents, the order is left as a quotation and listed under "Needs review".
- Registered customers who have not ordered yet are added as contacts too (`--no-customers` to skip).
- Supabase is only read. Nothing is deleted, and Odoo sends no email (chatter and followers are switched off for these writes).
- Confirming creates the delivery in Odoo; stock moves only when someone validates that delivery. The website remains the source of stock numbers: `npm run odoo:sync` resets Odoo stock to the website's figures.

**Automatic on Vercel.** `app/api/cron/odoo-orders` copies new paid orders from the last 30 days, up to 25 per call. It runs daily via `vercel.json` (allowed on every Vercel plan) and does nothing until these are set in Vercel → Settings → Environment Variables:

| Variable | Value |
|---|---|
| `ODOO_URL`, `ODOO_API_KEY` | same as `.env.local` |
| `CRON_SECRET` | a long random string |
| `ODOO_ORDERS_SYNC` | `on` |
| `ODOO_ORDERS_CONFIRM` | optional, `off` to keep orders as quotations |

For orders to arrive within seconds instead of daily, add a Supabase Database Webhook: Supabase → Database → Webhooks → table `orders`, event Insert, HTTP POST to `https://<your-domain>/api/cron/odoo-orders` with header `Authorization: Bearer <CRON_SECRET>`. On Vercel Pro you can instead change the schedule in `vercel.json` to `*/15 * * * *`.

## Creator links (affiliates)

Any signed-in customer can make their own link in My account → **Creator**: they type a link name, see whether it's taken, and get `/r/<name>` at 5%. They can change the name later with **Change**; old links keep working for them and nobody else can take an old name. Staff can also add creators (and change rates, switch them off, void, pay) in Admin → **Creators**. Add `?to=/product/...` to a link to land on one product.

- The link sets a 1-year (365-day) cookie (`rsh_ref`). The last creator link tapped wins. Link previews (WhatsApp, Instagram…) and repeat taps don't count as clicks.
- At checkout the creator goes on the DPO payment. When the payment becomes an order, the database records the commission: rate × products after discounts, without delivery or VAT. No commission on the creator's own purchases.
- A commission is pending for 14 days (returns window; laybys until fully paid), then owed. Cancelled orders are void; staff can void one by hand (e.g. a return). **Record payout** marks everything owed as paid, after you send the money.
- The creator sees their link, clicks and earnings at My account → Creator when signed in with the email you entered.
- Schema: `supabase/migrations/20261202120000_creator_affiliates.sql` and `20261202150000_creator_self_signup.sql`, `20261202170000_creator_rename_link.sql`. Tests: `npm run test:creator-links`.

## Locale & currency

The storefront serves two markets from the same NAD catalog:

| Market | UI | Prices | When it is chosen |
| --- | --- | --- | --- |
| Namibia (default) | English | **N$** (whole dollars) | Unsure, `NA` geo, or English-first `Accept-Language` |
| France / EU | French | **€** (2 decimals) | `FR` / EU geo (`x-vercel-ip-country`), French `Accept-Language`, or Europe timezone |

**Manual override:** header switcher **EN · N$** ↔ **FR · €**. Choice is stored in the `rappi-market` cookie and `localStorage` (`rappi-market`) with source `manual`, and wins over auto-detect.

**Conversion:** catalog and checkout payloads stay in NAD. EUR is display-only:

```
EUR = round(NAD × NEXT_PUBLIC_EUR_PER_NAD, 2 cents)
```

- Env: `NEXT_PUBLIC_EUR_PER_NAD` (alias `NEXT_PUBLIC_NAD_TO_EUR`)
- Default rate: **0.05** (illustrative fixed rate: **N$20 = €1**, not a live FX feed). Update the env var when you want a new display rate.
- Rounding: NAD stays whole dollars; EUR uses 2 decimal places.
- Shipping: Standard **N$100** / Express **N$150** / hub pickup free — shown as €5.00 / €7.50 / Offert at the default rate.

Product names and descriptions stay in the source catalog language for v1.

## Routes

| Path | Screen |
| --- | --- |
| `/` | Catalog home |
| `/login` | Demo login + guest |
| `/category/[slug]` | Category hub |
| `/shop/[slug]` | Dense product listing + filters |
| `/product/[...code]` | Product detail (sizes, stock, low-stock &lt; 5) |
| `/search` | Search + filters |
| `/cart` | Cart with size/qty |
| `/checkout` | Shipping + `place_order` |
| `/checkout/confirmation` | Order confirmation |
| `/account` | Account home |
| `/account/orders` | Order history |
| `/account/profile` | Profile |
| `/promotions` | Promotions |
| `/teamwear` | Teamwear quote form |
| `/store` | Find our store / pickup / contact |
| `/admin` | Staff back office |

Top nav branches with stock: Sportswear, Football, Basketball, Netball, Swimming, Rugby, Cricket, Boxing, Hockey, Running & Fitness, Shoes, Balls & Bags.

## Stack

Next.js App Router, TypeScript, Tailwind CSS v4, shadcn-style UI primitives, Zustand (cart / auth / orders), Supabase (`@supabase/ssr`).
