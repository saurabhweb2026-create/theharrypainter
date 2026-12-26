# theharrypainter.com

Painting, interior design and mural studio website: guided design studio, bookings, customer account and staff portal.

- `public/` static site (index.html, img/)
- `functions/api/[[path]].js` API on Cloudflare Pages Functions
- `schema.sql` D1 table for bookings

## Hosting: Cloudflare Pages, connected to this repo
Every push to `main` deploys automatically.

Project settings (Settings, then Functions or Variables):
- Build command: none. Build output directory: `public`
- D1 binding `DB` → database `harrypainter` (run `schema.sql` once)
- KV binding `FILES` → namespace `harrypainter-files`
- Secret `STAFF_PASSWORD` → the team password for the staff portal
