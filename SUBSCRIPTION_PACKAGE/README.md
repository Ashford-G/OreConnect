# OreConnect subscriptions — current launch policy

This folder contains an older subscription implementation and is retained for historical reference. It is not the active subscription screen. The active screen is `src/components/SubscriptionCenter.jsx`.

## Current plans

OreConnect has exactly two plans:

- **Free — $0 permanently.** Basic company profile, directory and marketplace access, basic messaging, RFQs/quotations, up to 5 active listings and up to 2 team accounts. Standard company verification is free.
- **Pro — $49.99/month.** One combined paid package containing the complete Pro feature set, including unlimited active listings, up to 30 team accounts, team roles, full procurement workflows, Dealbook, media gallery, advanced reporting, multiple sites, extended audit logs, priority support and custom onboarding.

The former $74.99 price is cancelled. There are no other plans, add-ons or tiers.

## Payment status

Subscription checkout is disabled until secure Visa/Mastercard checkout is configured and verified. EcoCash subscription payments and manual payment approval are not available. Do not request or collect payment details. Historical payment records remain read-only for audit purposes.

## Backend update

The SQL file in `SUPABASE_SQL/20261211_free_pro_and_free_verification.sql` updates the live subscription entitlements and makes standard company verification free. Review it and apply it to the existing OreConnect Supabase project using the Supabase SQL Editor. Do not rerun the original subscription migrations or delete historical rows.
