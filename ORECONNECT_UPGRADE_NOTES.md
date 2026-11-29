# OreConnect procurement workflow upgrade

This package is based on the current `main` branch of `Ashford-G/OreConnect`.

## Included
- Buyer/supplier messaging panel using the existing `conversations` and `messages` tables, with realtime message updates when the project's Realtime publication is enabled.
- Secure conversation-start RPC that verifies the signed-in user's company membership and requires an RFQ buyer plus a supplier that has actually quoted on that RFQ.
- Buyer quote comparison fields, shortlisting, rejection, expiry display and expiry enforcement when accepting.
- RFQ review and close controls for the buyer company.
- Order status actions and event history using the existing order-status RPC and `order_events` table.
- Playwright public-marketplace/mobile smoke tests and a two-account procurement acceptance checklist.

## Supabase
The SQL migration in `supabase/migrations/20261128190000_procurement_communication_workflows.sql` records the new RPCs and the expired-quote guard. These functions were applied to the connected Supabase project during this upgrade and verified by checking their grants and running the Supabase security advisor. The new public RPC wrappers are SECURITY INVOKER; the guarded private routines are executable only by authenticated users and perform explicit auth/company checks.

Do not run this SQL manually against the already-updated connected project. For a separate environment, review its migration history and apply the migration through the project's normal migration workflow.

No new tables were created. No existing production listings, RFQs, quotes, messages or orders were fabricated or changed as test data.

## Validation
- `npm run build`: passed.
- `npx playwright test --list`: passed; both smoke tests were discovered.
- Full browser execution was attempted but this sandbox image could not launch Chromium because its system browser dependencies are unavailable. Run `npx playwright install --with-deps chromium` in a supported CI runner or local development machine, then `npm run test:e2e`.
- The buyer/supplier workflow still requires two real test accounts in a non-production Supabase project; see `PROCUREMENT_TESTING.md`.

## Deploy
Upload the full project contents to the existing GitHub repository and commit. Vercel will build from the repository as usual. Do not upload `.env` files or service-role keys.

## Company profile, employee access, verification and audit upgrade

### Frontend included in this package
- Company profile editor for legal/trading name, registration number, business type, address, website, location and description.
- Private company contact details stored in `company_private`, with manager-only editing and a configurable visibility setting.
- Company logo and cover image uploads using the existing `company-media` bucket.
- Company photo gallery with captions, alt text, replace, reorder and delete controls. Images are resized/compressed in the browser before upload where supported; public directory cards show company branding and gallery previews.
- Contact visibility is enforced by a restricted RPC: public contacts appear in the directory, verified-member contacts are visible to verified company members, and members-only contacts stay inside the company workspace.
- Employee invitation form using the deployed `invite-company-member` Edge Function. Roles available for invitation are sales, finance, member and viewer.
- Team member list, role changes, suspension and re-invitation. A re-invited employee must accept again; the UI never activates an invitation just because a manager restored it.
- Pending invitation banner and acceptance flow using the authenticated `accept_company_invitation` RPC. The previously deployed Edge Function source remains included for compatibility.
- Verification document upload/status tracking, private signed file access, expiry warnings and manager submission for review.
- Platform-admin verification review queue with approve/reject, reviewer notes, optional expiry dates and explicit company verification-status changes.
- Company activity feed using the existing append-only audit events.
- Expiry dates are checked in the interface and renewal warnings are shown; an automated scheduled job to change document status to `expired` is not part of this package yet.

### Supabase migrations and Edge Functions
- `20261128192000_company_profile_media_and_verification.sql`: company gallery table and Storage policies, private media path helper, verification review RPC and private document controls.
- `20261128193000_company_roles_and_audit_events.sql`: role-based write policies and append-only audit triggers/events.
- `20261128195000_company_member_directory.sql`: safe company-member directory RPC that exposes only member display names and avatar paths to authorised company members.
- `20261128200000_company_admin_and_audit_read_models.sql`: platform-admin status RPC, audit feed RPC and company verification submission RPC.
- `20261128201000_accept_company_invitation_rpc.sql`: authenticated employee invitation acceptance. The frontend uses this RPC so the audit event records the employee who accepted, not the manager who invited them.
- `supabase/functions/invite-company-member/index.ts` and `supabase/functions/accept-company-invitation/index.ts` are the source for the two deployed Supabase Edge Functions.

These Supabase changes were already applied to the connected production project during this work. The migration files are included for source control and future environment setup. Do not blindly replay them against the already-updated production database; check its migration history first.

### Security notes
- Company gallery media is public-read but uploads, updates and deletes require active company management permissions.
- Verification documents remain in the private `verification-documents` bucket. Their object paths start with the uploading user's UUID to match the existing Storage policies.
- The verification review wrapper is SECURITY DEFINER with a fixed empty search path; the private review routine independently checks platform-admin status. Anonymous execution is revoked.
- Employee accounts remain individual accounts. Sharing a manager's credentials is not part of the workflow.
- The audit trigger records allowlisted metadata and changed field names, not message bodies or document contents.

### Validation status
- Production frontend build passed after the company profile/team and verification/audit screens were added.
- Playwright test discovery passed; two existing public/mobile smoke tests were found.
- Authenticated end-to-end tests still need to be run with separate manager, employee and platform-admin test accounts. No test users, company records, verification files or sample photos were created during this work.
- `20261128202000_secure_public_rpc_wrappers.sql`: keeps public API wrappers SECURITY INVOKER while sensitive logic remains in private SECURITY DEFINER routines with explicit role checks.

The final Supabase security-advisor check after the RPC wrapper refactor reports no new database-function or RLS warnings. The only remaining warning is the pre-existing Auth setting for leaked-password protection being disabled; enable it in Supabase Auth settings before public launch.

## Company Dealbook (29 November 2026)

- Added a company-private Dealbook navigation area and responsive spreadsheet-style deal register.
- Companies can record deals made outside OreConnect or link a record to an existing OreConnect order belonging to that company.
- Deal records include reference, title, counterparty, source, dates, currency, deal value, description and status.
- Financial entries support invoices issued (with due dates), payments received and expenses incurred. The register calculates invoiced totals, receipts, outstanding balances and recorded expenses from those entries.
- Includes search, status/source filters, summary metrics and CSV export.
- Financial records are visible only to owner/admin/manager/sales/finance roles. Deal creation and editing permissions are enforced by RLS for management and sales; financial-entry writes are limited to management, finance and sales. Deletion is limited to management for deals and management/finance for financial entries.
- Dealbook changes write append-only audit events without recording free-text notes.
- Supabase migrations: `20261129090000_create_company_dealbook.sql` and `20261129100000_secure_dealbook_read_and_audit.sql`.
- Both migrations have been applied to the connected production Supabase project. The SQL files are included for source control and future environment setup; do not blindly replay them against a database where these objects already exist.
- Current interface supports adding deals, recording invoices/payments/expenses, changing deal status and CSV export. Full editing of deal details, transaction correction/deletion, invoice/receipt attachments and PDF reports remain follow-up work.
- No test accounts or sample company records have been created. End-to-end tests remain deliberately deferred until the remaining frontend workflows and buttons are complete.

### Dealbook completion pass (29 November 2026)

- Added deal editing and deletion, plus financial-entry editing and deletion with role restrictions.
- Added private invoice/receipt/document attachments (PDF, JPEG, PNG, WebP; max 10 MB), signed URL access, and attachment removal.
- Added printable Dealbook report that can be saved as PDF from the browser, alongside CSV export.
- Added secure Storage bucket dealbook-documents, company/deal/user-scoped object paths, RLS for metadata, and private Storage policies. Attachments are included in audit events by file name only; file contents are never logged.
- Deal deletion is blocked while attachments remain, so private Storage objects cannot be orphaned.
- Added migrations 20261129110000_dealbook_attachments_and_storage.sql and 20261129120000_secure_dealbook_attachment_paths.sql.
- Live Supabase migration records were applied through the connected project; the source migration files are for version control and future environments. Reconcile with the actual Supabase migration history before applying through CLI.
- Verified the three Dealbook tables have RLS enabled and their policies are present; verified the private Storage bucket and its file restrictions.
- No live company records, financial entries, uploaded files, or test accounts have been created. End-to-end testing remains deferred until the remaining frontend work is complete.

## Frontend completion pass — mobile navigation and launch-scope accuracy

- Added an accessible authenticated mobile navigation drawer with an explicit open/close state, Escape-key dismissal, a backdrop close target, and automatic dismissal after navigation.
- Kept the active-company selector and sign-out action visible in the compact mobile header; adjusted control sizing for narrow screens.
- Removed the postponed jobs/recruitment category from the public and authenticated marketplace filters and from the legacy static category catalogue.
- Corrected the public hero copy so it no longer claims escrow protection or universal supplier verification. Payments/escrow remain disabled.
- Company profile editing, private contact settings, logo/cover uploads, gallery captions/replacement/reordering/deletion, team invitations/roles, verification review, activity logs, and Dealbook remain reachable from My workspace.
- No test users or business records were created in this pass. Full end-to-end tests remain deferred until the frontend is complete.

## Logistics marketplace listing and RFQ guidance

- Logistics-category listings now prompt providers for truck types (including articulated dump trucks, rigid tippers and lowbeds), payload capacity, fleet availability, routes/service areas, materials handled, site-access limits and pricing basis.
- Logistics RFQs now prompt buyers for material/load type, estimated tonnage, required vehicle/payload, pickup point, destination/route, site conditions, loading arrangements and delivery schedule.
- These prompts use the existing listing/RFQ description, quantity and unit fields; no new database columns or structured route-matching claims were introduced in this frontend pass.
- Deferred-loads the company-management, governance, messaging and Dealbook screens with React lazy loading and lightweight fallbacks. The latest production build now emits separate feature chunks; the main JavaScript bundle fell from about 502 KB to about 441 KB minified.
