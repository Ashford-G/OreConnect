# OreConnect backend subscription status — launch policy

This file replaces the earlier backend status notes, which described a legacy three-tier EcoCash workflow.

## Current launch configuration

- Two plans only: Free ($0 permanently) and Pro ($49.99/month).
- The former $74.99 Pro price is cancelled.
- Free access must not expire after a trial period.
- Pro includes the combined feature set; no add-ons or additional tiers.
- Subscription checkout remains disabled until secure Visa/Mastercard checkout is configured and verified.
- EcoCash subscription payment functions are disabled.
- Standard company verification is free and remains subject to administrator review.
- Legacy payment and verification-attempt rows are retained; they are not proof of a new subscription or a requirement for free verification.

## Required database behavior

The active entitlement functions must return Free entitlements when a company has no current Pro subscription. Active Pro subscriptions use the Pro feature set. Expired trials and legacy plans must fall back to Free rather than blocking company access.

The `submit_company_verification` RPC must require an authorised company manager and at least one pending verification document, but must not require a paid verification attempt.

Apply `SUPABASE_SQL/20261211_free_pro_and_free_verification.sql` to the existing OreConnect project after reviewing it. This is a manual SQL update; Vercel deployment does not apply Supabase SQL automatically.
