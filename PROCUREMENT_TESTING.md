# OreConnect procurement and messaging test guide

## Automated checks
- `npm run build` — Vite production build.
- `npm run test:e2e` — public marketplace browser smoke and mobile overflow checks.
- Optional remote target: set `BASE_URL` to a deployed preview URL before running Playwright.

## Buyer/supplier end-to-end acceptance
Use two real test accounts and two test companies in a non-production Supabase project. Do not create fake production listings or orders.

1. Sign in as the buyer company manager and create a public RFQ with a future required-by date.
2. Sign in as a supplier company member and locate the RFQ.
3. Submit a quotation with amount, currency, lead time, validity date and notes.
4. Return as the buyer. Confirm the quotation appears with amount, lead time and validity date.
5. Shortlist the quote; confirm the status changes. Reject a different submitted quote; confirm the status changes.
6. Open a conversation from the RFQ and send a message. Sign in as the other party and confirm it can read and reply.
7. Accept one valid quotation. Confirm one order is created and RFQ becomes awarded. Confirm no payment/escrow is represented as processed.
8. Sign in as supplier and move the order through confirmed, in progress, ready for dispatch and dispatched.
9. Sign in as buyer and move it through delivered and completed. Check the order event history after each transition.
10. Confirm a supplier cannot manage another supplier's quote, a non-party cannot read a conversation, and a non-member cannot update an RFQ/order.
11. Test an expired quotation: it must not be accepted; the buyer response RPC marks it expired when a decision is attempted.
12. Close an open RFQ as its buyer manager and confirm it no longer accepts new quotes.

## Important product boundaries
- Messaging uses the existing `conversations` and `messages` tables.
- Quote decisions use existing `quotes` and `rfqs` tables.
- Order status updates use the existing `update_order_status` RPC and `order_events` history.
- No new marketplace, payment, escrow, or recruitment data is fabricated.
- Delivery status is marked by the buyer; it is not courier-verified.
- The browser smoke tests do not replace the two-account acceptance flow above.
