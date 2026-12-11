# OreConnect — mining industry business network

React + Vite application for mining companies, contractors, suppliers, service providers, logistics operators and buyers.

## Run locally

```bash
npm install
npm run dev
npm run build
```

## Deployment

The frontend is deployed through Vercel. Supabase database changes and Edge Functions are deployed separately; a Vercel deployment does not apply Supabase SQL or deploy Edge Functions.

## Current subscription and verification policy

OreConnect has exactly two plans: Free ($0 permanently) and Pro ($49.99/month). The former $74.99 price is cancelled. Pro is one combined package; no extra tiers or add-ons are offered. Subscription checkout is disabled until secure Visa/Mastercard checkout is ready. EcoCash subscription payments are disabled.

Standard company verification is free and requires administrator review. Do not request a verification payment.

Review `SUPABASE_SQL/20261211_free_pro_and_free_verification.sql` before applying it to the existing OreConnect Supabase project through SQL Editor. It preserves legacy plan, subscription and payment records while configuring permanent Free entitlements and free standard verification.
