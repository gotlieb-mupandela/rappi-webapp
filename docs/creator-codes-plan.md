# Creator discount codes + payout requests

## Goal

A discount code can belong to a creator. Every paid order that uses the code earns that creator
a commission (default 5%). Creators see their codes, uses and earnings, and can ask to be paid.
Staff see everything per code and per creator, and pay out from one place.

## Rules

- Commission base: products after the discount. No shipping, no VAT (same as creator links).
- Rate: set per code (default 5%). Empty = the creator's own rate.
- Code beats link: if the order used a creator's code, that creator earns, even if the shopper
  came in through another creator's link. Otherwise the link creator earns, as before.
- No commission when the buyer is the creator (same email). Then the link creator, if any, earns.
- No commission when the creator is switched off. The code still gives the discount.
- One commission per order, recorded once, in the same database transaction that creates the order.
- Past commissions never move. Relinking or editing a code only changes future orders.
- Life of a commission (unchanged): pending 14 days (returns) → owed → paid. Cancelled or voided → void.
- A creator can have many codes. A code has at most one creator.
- Unknown email when linking: staff create the creator in the same step (name + link from the email).

## Flow

1. Admin › Discounts: create `FLOYD10`, 10% off, creator `floyd@…`, creator earns 5%.
2. Shopper enters `FLOYD10` at checkout → DPO payment → paid → `fulfill_paid_payment` creates the
   order with `discount_code = FLOYD10`.
3. Trigger `record_creator_commission` (on `payments.order_id`) sees the code is linked to an active
   creator and records the commission with `source = 'code'`.
4. Creator dashboard (`my_creator_dashboard`) shows the code, uses, sales, earnings, and each sale
   tagged "Code FLOYD10" or "Link".
5. After 14 days the commission is owed. Creator taps **Request payout**, confirms bank details.
   Staff get an email. Admin dashboard and Admin › Creators show the open request.
6. Staff send the EFT, then **Record payout** on the creator page. All owed commissions are marked
   paid and the open request closes as paid. Staff can also decline a request with a reason.

## Database (migration `20261206120000_creator_discount_codes.sql`)

- `discount_codes.creator_id` (→ creators, set null on delete), `discount_codes.creator_rate`.
- `creator_commissions.source` (`link` | `code`), `creator_commissions.discount_code`.
- View `creator_commission_details` gains `source`, `discount_code`, `discount_amount`.
- `record_creator_commission()`: code first, then link.
- `discount_code_stats()` (admin): uses, uses in 30 days, sales, commission per code.
- `creator_payout_requests` table: one open request per creator.
- `request_my_creator_payout(details)`, `cancel_my_creator_payout_request()` (creator).
- `creator_decline_payout_request(id, reason)` (admin); `creator_record_payout` also closes the request.
- `my_creator_dashboard()` gains codes, sale source, payout details and the open request.

## App

- `/admin/discounts`: totals, table with creator, uses, sales, creator earnings, recent uses per code,
  link a creator by email (creates the creator when new).
- `/admin/creators` and `/admin/creators/[id]`: open payout requests, codes, sale source, decline.
- `/admin`: payout requests card.
- `/account/creator`: codes card, code uses, sale source, payout request card.
- `POST /api/creator/payout-request`: creates the request with the signed-in user's session, emails staff.

## Rollout

1. Apply the migration to Supabase (needs your go-ahead: production database).
2. Deploy the app.
3. Link existing codes to creators in Admin › Discounts. Only orders after linking earn.
