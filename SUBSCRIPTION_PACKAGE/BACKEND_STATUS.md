# Backend deployment status (live Supabase)

The following is already configured in the live project:

- USD plans: Starter $19, Professional $39, Enterprise $99, monthly.
- Three-day introductory trial record and automatic company-creation trial trigger.
- One-trial-per-account and one-trial-per-company uniqueness controls.
- subscription_payments table with pending/approved/rejected statuses.
- Private subscription-payment-proofs storage bucket with company/admin access policies.
- Server-side payment submission and admin review RPCs.
- Admin bypass through private.platform_admins.
- RLS enabled on private.platform_admins, with FORCE ROW LEVEL SECURITY.
- The admin table has no grants to anon or authenticated; only its owner has table privileges.
- A single RLS policy grants access only to the postgres owner role, which is needed for the SECURITY DEFINER admin-check function to continue working under FORCE RLS.
- Subscription tables have RLS enabled; direct authenticated writes to subscription state have been revoked. Customers submit via the checked RPC; admins approve via the checked RPC.

All three platform admin accounts were tested under the authenticated database role and each returned true.

The Supabase security advisor still reports three SECURITY DEFINER RPC warnings because signed-in users can call the RPC endpoints. These functions are intentionally callable: they validate company-manager permissions or platform-admin status internally before performing writes. Continue reviewing these warnings and test all authorization paths before launch.

Additional Auth security controls such as leaked-password protection, MFA requirements, and CAPTCHA have intentionally not been changed. The owner plans to enable the remaining launch security controls after upgrading to Pro.
