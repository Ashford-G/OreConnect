# OreConnect Subscription Upgrade

This package contains the subscription frontend integrated into the current OreConnect source.

## Included
- src/components/SubscriptionCenter.jsx: customer subscription and admin payment-review screen.
- src/components/subscription-center.css: isolated styles for the subscription screens.
- Updated src/App.jsx: adds a Subscriptions navigation item and renders the new screen.
- BACKEND_STATUS.md: describes the live Supabase implementation and what is already configured.

## Live Supabase backend
The subscription database changes have already been applied directly to OreConnect's Supabase project. Do not run a duplicate migration manually. The active RPCs are is_platform_admin, submit_subscription_payment, review_subscription_payment and has_company_subscription_access.

The private admin registry has RLS enabled and forced, with a narrowly scoped policy for the postgres function owner only. The three designated admin users were tested using authenticated-role checks and each returned true.

## Payment workflow
1. A company manager selects a monthly USD plan.
2. The app displays EcoCash number 0786231767.
3. The manager submits the EcoCash reference and optional proof.
4. The payment appears in the Admin > Subscriptions queue.
5. An admin verifies the transaction in the actual EcoCash account/statement and clicks Approve or Reject.
6. Approval activates the plan for one month. A rejected payment does not grant access.

A proof upload is optional. A screenshot or payment reference alone is not proof that funds were received.

## Pricing
- Starter: $19/month
- Professional: $39/month
- Enterprise: $99/month
- Eligible company owners receive one three-day trial.

## Important
- This is a manual EcoCash review process, not an automated EcoCash API integration.
- Company verification remains separate from paid subscription.
- Enterprise capabilities that are not yet built remain marked unavailable in feature metadata.
- Do not advertise or enforce feature gates until end-to-end tests have been completed.
- The app has been production-built successfully. Real payment submission, private file upload, and admin approval still require live authenticated testing.
