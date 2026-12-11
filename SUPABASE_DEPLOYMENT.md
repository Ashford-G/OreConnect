# Supabase launch update — deployment order

This update is separate from the Vercel frontend deployment. Uploading files to GitHub does not apply SQL or deploy Supabase Edge Functions.

## 1. Apply the database update

1. Open the existing OreConnect project in Supabase.
2. Open **SQL Editor** and create a new query.
3. Copy the complete contents of `SUPABASE_SQL/20261211_free_pro_and_free_verification.sql` into the editor.
4. Review the SQL, then run it once. It is designed to be safe to re-run and does not delete historical plans, subscriptions, payment attempts or audit records.
5. Verify that the active plans are only **Free ($0)** and **Pro ($49.99/month)**, and that a company without an active Pro subscription receives Free entitlements.

Do not run the original full schema or replay old subscription migrations against the live project. The repository migration history is behind the live database history; this SQL file is deliberately supplied as a reviewed manual update.

## 2. Deploy the verification payment shutdown functions

Deploy these three function folders from this repository to the existing Supabase project, keeping **Verify JWT** enabled:

- `supabase/functions/verification-create-payment/`
- `supabase/functions/verification-check-payment/`
- `supabase/functions/ecocash-check-verification-payment/`

They return HTTP 410 and do not contact EcoCash. Standard company verification is submitted through the existing document-review workflow and remains free. Existing verification payment records are not deleted.

The subscription EcoCash functions are already disabled in the live project:

- `ecocash-create-payment`
- `ecocash-check-payment`

Do not re-enable them.

## 3. Deploy the frontend

Upload the replacement files to GitHub using the exact paths in the ZIP. Vercel should then build and deploy the updated Free + Pro subscription screen.

## Important plan-limit mapping

The SQL uses the existing Starter plan's limits as the initial Free baseline (5 active listings and 2 team accounts). Pro combines the old Professional and Enterprise feature flags, with unlimited active listings and up to 30 team accounts. These limits are mapped from the existing database records because a different Free/Pro quota split was not specified in the launch decision. Review these limits before running the SQL if you want different allowances.
