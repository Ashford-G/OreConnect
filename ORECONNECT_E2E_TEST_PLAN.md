# OreConnect full end-to-end test plan

Run this only after the frontend is frozen for the test pass.

## Environment and safety
- Preferred target: a dedicated staging Supabase project and Vercel Preview deployment.
- Do not run destructive acceptance tests against real company records in production.
- Use temporary test identities and test companies only. Keep test credentials out of Git.
- Record each test-created company, Auth user, Storage object, RFQ, quote, order, deal and attachment so cleanup is deterministic.
- The current project has live schema and policy changes already applied. Do not blindly replay migrations on the live project; reconcile migration history first.

## Test identities
Create separate identities so buyer and supplier actions are unambiguous:
- Buyer owner/manager
- Supplier owner/manager
- Sales employee
- Finance employee
- Standard member
- Read-only viewer
- Platform administrator

## Acceptance flows

### 1. Public marketplace
- Homepage renders without console/page errors.
- Current categories are equipment, supplies, logistics, services and rentals.
- Jobs/recruitment and escrow claims are absent.
- Search, category filters, company cards, listing cards and public RFQs work.
- Company gallery thumbnails load and have useful alt text.
- Narrow viewport has no horizontal page overflow.

### 2. Company profile and media
- Owner/manager edits legal name, trading name, business type, registration, location, description and website.
- Sales/member/viewer cannot edit management-only profile fields.
- Upload, replace and remove logo and cover images.
- Upload multiple gallery photos; save captions and alt text; reorder earlier/later; replace and delete photos.
- Confirm the public directory displays the ordered gallery.
- Confirm unsupported MIME types and files over the bucket limit are rejected.
- Confirm an unauthorised company member cannot upload, replace or delete media.

### 3. Team and role permissions
- Invite a new email and confirm the Supabase invitation flow.
- Invite an existing Auth email and accept the pending company membership after sign-in.
- Confirm a user cannot accept another user's invitation.
- Verify roles: owner/admin/manager, sales, finance, member and viewer.
- Verify management-only controls are hidden or disabled for non-managers.
- Verify viewer cannot send messages or perform write actions.
- Verify suspended members lose active workspace access.

### 4. Verification and audit
- Manager uploads a supported verification document.
- Confirm the private file is readable only by uploader, company managers and platform admins.
- Platform admin approves and rejects documents with reviewer notes and expiry dates.
- Confirm one approved document does not automatically mark a company verified.
- Confirm expired documents show expired state and cannot be reviewed as current.
- Confirm company profile, membership, media, verification and commercial actions create audit events.
- Confirm only company managers and platform admins can read the relevant audit log.

### 5. Procurement, logistics and communication
- Buyer creates an RFQ for transport/logistics and a second RFQ for another marketplace category.
- Confirm logistics RFQ guidance captures load type, tonnage, vehicle/payload, pickup, destination, access and schedule.
- Supplier creates a logistics listing and includes vehicle type, payload, fleet availability, service routes, materials and pricing basis.
- Supplier discovers the public RFQ or receives an invited RFQ.
- Supplier submits a quotation; buyer compares, shortlists and rejects quotes.
- Confirm expired quotes cannot be accepted.
- Start a conversation from an RFQ and exchange messages from both company accounts.
- Accept a valid quote and confirm exactly one order is created.
- Move order through confirmation, in progress, ready for dispatch, dispatched, delivered and completed.
- Test dispute transition and confirm terminal-state handling.
- Verify order event history and participant-only access.
- Confirm no payment or escrow is shown as processed.

### 6. Dealbook
- Create, edit and delete a deal.
- Record invoices, payments and expenses with due dates, references and notes.
- Confirm summaries keep currencies separate.
- Link a deal to an OreConnect order.
- Upload, view through signed URL and delete private attachments.
- Confirm unauthorized roles cannot upload or delete attachments.
- Confirm a deal with remaining attachments cannot be deleted.
- Export CSV and print/save the report as PDF.

### 7. Mobile and responsive workspace
Test at 390×844 and 320×720:
- Open and close the navigation drawer.
- Close drawer using backdrop, Escape and route selection.
- Reach Overview, Company directory, Marketplace listings, RFQs, My workspace and Dealbook.
- Use company selector and sign out.
- Profile, gallery, team, verification, activity log, messaging, quotation and Dealbook controls remain usable.
- Tables and long forms do not cause horizontal page overflow.

## Evidence and cleanup
- Capture pass/fail for each scenario and browser console errors.
- Keep screenshots/traces for failures only; do not store real identity documents.
- Remove test Storage objects and test business records, then remove temporary Auth users.
- Recheck that test company rows, media objects, documents and deals have been cleaned up.
- Produce a final report with passed, failed, blocked and not-run counts.
