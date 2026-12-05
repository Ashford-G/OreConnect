# OreConnect redesign update

This is a changed-files-only patch for the supplied `OreConnect-main` source ZIP.

## Files to replace

1. `src/App.jsx` — imports the new visual theme stylesheet. Existing routes, data loading, Supabase calls, and business workflows remain in place.
2. `src/MessagingPanel.jsx` — redesigned Messages layout with Inbox, Sent, Archived, Starred, and New Message controls. Existing Supabase conversation and message operations are retained.
3. `src/oreconnect-redesign.css` — new charcoal, white, and restrained gold theme, responsive layout refinements, card styling, form styling, and Messages styling.

## Installation

Extract this ZIP into the root of your existing OreConnect repository and allow the three files to replace the matching paths. Do not replace your `public/oreconnect-logo.png`; the original logo is intentionally unchanged.

Commit and push the changes to the repository connected to Vercel. Review the Vercel build before treating the update as live.

## Important notes

- Existing Supabase schema and backend integrations are not changed.
- Archived/starred conversation markers are currently stored in the browser's local storage, scoped to the signed-in user and active company. They are not yet synchronized between devices.
- Inbox and Sent lists are based on the existing conversation/message records. Sent includes conversations where the active company has sent at least one message.
- The project dependencies could not be installed in this environment, so a full Vite production build was not available. `App.jsx` and `MessagingPanel.jsx` passed a TypeScript JSX syntax/transpilation check.
