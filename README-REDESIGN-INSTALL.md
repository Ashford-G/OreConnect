# OreConnect authenticated workspace redesign

## Files in this patch
- `src/OreConnectApp.jsx` — loads the new theme after the existing brand and 3D styles.
- `src/oreconnect-auth-dark.css` — new charcoal / white / gold theme scoped to `.app-shell.authenticated`.
- `src/MessagingPanel.jsx` — adds conversation search, conversation count, selected-company header and an improved empty state.

## Preserved
- Public landing page, sign-in and registration styling: the new CSS only targets `.app-shell.authenticated`.
- Original OreConnect logo and assets.
- Supabase schema, RLS, RPCs, authentication, payment logic and existing workflows.
- Existing conversation loading, sending, editing, realtime updates and read-status calls.

## Messages behaviour
Inbox, Sent, Archived and Starred remain available. The existing archive/star markers are stored in browser local storage for the current user and company; they are not shared across devices. Search filters conversations by company name, city and business type.

## Install
Copy the included files into the matching paths in your repository, replacing `src/OreConnectApp.jsx` and `src/MessagingPanel.jsx`, and adding `src/oreconnect-auth-dark.css`. Commit and deploy using your usual GitHub / Vercel workflow.

## Test after deployment
1. Confirm the public landing page, sign-in and registration are visually unchanged.
2. Sign in and inspect Overview, Directory, Listings, RFQs, Messages, Workspace, Dealbook and Subscriptions.
3. Test headings, body text, cards, forms, tables and modals for readability.
4. In Messages, test search, folders, new conversation, sending, editing, unread counts and refresh.
5. Test on mobile; the conversation list and thread should stack vertically.
6. Confirm company roles and permissions still govern access.

This is a frontend redesign patch. It does not change Supabase configuration or claim to complete a backend security audit.
