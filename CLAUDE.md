# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Jordan Christensen's personal site (jordan-christensen.com): an Xcode-themed developer portfolio, a Markdown blog, and the privacy policy and support pages for his App Store apps. There's no database or CMS: content is JSON files on disk, media is WebP files, and a small Express server reads and writes them. It's hosted on Namecheap cPanel shared hosting (Phusion Passenger + LiteSpeed/Apache), which rules out Docker, managed databases, background workers, and root access. Keep solutions within that constraint.

- `backend/`: Express 4 + TypeScript (ESM, `NodeNext`, `strict`). REST API for projects, posts, app pages, and media uploads (`sharp` → WebP). See `backend/DEVDOC.md`.
- `frontend/`: React 19 + Vite + Tailwind 3 + React Router 7 SPA (`BrowserRouter`). See `frontend/DEVDOC.md`.
- `Folio/`: a separate git repository (gitignored here) with the SwiftUI CMS app that edits the site through the API. It has its own `CLAUDE.md` and `DEVDOC.md`. Don't change it from this repo's tasks unless asked, but check it when you change the API (see "API contract").

The DEVDOCs are the detailed reference (API shapes, storage model, minimap, layout), and `DEPLOY.md` covers deployment. Read the relevant section before changing a subsystem, and update the DEVDOC when you change how something works. `AUDIT.md` is an October 2026 audit of the frontend and backend; it lists known defects, so check it before "discovering" a bug. `TASKS.md` is the work list (Frontend, Backend, Folio), organized by the five-phase fix plan plus planned features. Check off items as they're done. The user batches manual testing, so add anything that needs checking by hand to its **Testing and deploying** section.

## Setup

`backend/.env` (gitignored; template `backend/.env.example`) holds `API_SECRET` (the Bearer token for writes) and optional overrides: `PORT` (default 3001), `FRONTEND_URL` (CORS), `SITE_URL`, `DATA_DIR`, `PUBLIC_DIR`, and `MEDIA_DIR`. On the server they're environment variables on cPanel's Setup Node.js App page (not in `.htaccess`). **Never commit `.env` or print the secret.** The frontend's variables are `VITE_API_BASE_URL` (default `""`, same origin) and `VITE_MAPBOX_TOKEN` (the trail map's public Mapbox token: the dev one in `frontend/.env.local`, the prod one in `frontend/.env.production.local`, both gitignored; never commit either).

Content is gitignored: `backend/data/projects/*.json`, `backend/data/posts/*.json`, `backend/data/apps/*/*.json`, `backend/data/apps/*/trails/`, `backend/data/apps/*/scans/`, and `backend/public_html/media/`. The local copies are real content, not fixtures, and git can't restore them, so never delete or overwrite them. They're also **not current**: Folio edits go straight to the live site, so the live site is the source of truth (on October 29, 2026 the local copy was missing the whole Hyperline app, Flask Master's support page, and some TrekPoint edits). `npm run snapshot` downloads the live content for a fresh copy or a backup. For experiments, point `DATA_DIR`, `PUBLIC_DIR`, and `MEDIA_DIR` at a scratch directory (the backend tests do this). The generated `backend/public_html/{sitemap.xml,feed.xml,_meta/}` are gitignored too.

**The live site is production.** Never send anything but `GET`/`HEAD` to jordan-christensen.com (no `POST`, `PUT`, `DELETE`, or upload, not even a malformed one to test an error path) without asking the user and getting an explicit yes, every time. Test error handling against a local or scratch backend instead.

## Commands

```sh
# Backend (port 3001)
cd backend
npm run dev           # tsx watch src/index.ts
npm test              # node:test + supertest against temp dirs (test/*.test.ts)
npm run regen         # rebuild index.json/nav.json, sitemap.xml, feed.xml, share pages, then exit
npm run check         # read-only integrity report: bad records, stale indexes, missing/orphaned media
npm run media:derive  # create missing 640/1280 px image sizes (-- --dry-run to preview)
npm run smoke -- https://jordan-christensen.com   # read-only checks against a deployed site (add --trail <id> for a TrekPoint trail)
npm run snapshot      # download the live content (GETs only) to ~/Developer/portfolio-backups/<date>-live
npm run build         # tsc → dist/
npx tsc --noEmit      # type-check only

# Frontend (port 5173; proxies /api and /media to localhost:3001, so run the backend too)
cd frontend
npm run dev
npm test              # Vitest + Testing Library (jsdom, TZ=America/Denver)
npm run lint          # eslint (clean: keep it that way)
npm run build         # tsc -b (strict) && vite build → dist/
npm run preview
```

Before calling a change done, run both test suites, both builds, and frontend lint. CI (`.github/workflows/ci.yml`) runs the same checks plus `npm audit`. Every fix gets a regression test: backend tests in `backend/test/` (one temp data directory per file, via `setup()` in `test/helpers.ts`), and frontend tests next to the code as `*.test.ts(x)`. For behavior the tests can't show (layout, real browsers), run the built frontend against a scratch backend.

Port 3001 may already be in use, by the user's own `npm run dev` or by another local project. Check with `lsof -nP -iTCP:3001 -sTCP:LISTEN` before assuming the Vite proxy reaches this backend, run scratch servers on other ports, and don't stop processes you didn't start.

## Git workflow

`main` is the only branch. Commit only when the user asks. The user often has staged and unstaged work in progress, so commit only your own files, by explicit path (never `git add -A` or `git commit -a`), and leave changes you didn't make alone. If they would get in the way, ask instead of stashing or discarding them.

## Deployment

Deployment is manual; follow `DEPLOY.md`. `deploy/public_html.htaccess` is a copy of the live file (cPanel's AutoSSL block, both legacy app-link forms, the `_meta` share-page rule, the SPA fallback, and caching headers); change the copy first, then the server.

The backend runs as a cPanel "Setup Node.js App" (CloudLinux, Node 22; 20.9+ is required by sharp 0.35), with its settings as environment variables on that page. On the server, Node isn't on the terminal's `PATH`: scripts run after `source ~/nodevenv/backend-server/22/bin/activate && cd ~/backend-server`. Never suggest `npm ci`/`npm install` there (`node_modules` is a link into that environment); dependencies go in with the page's **Run NPM Install** button. After a frontend upload, the share pages need regenerating (restart the backend or `node scripts/regenerate.js`). `npm run smoke -- https://jordan-christensen.com` checks a deploy.

## Architecture

### Backend

- `src/app.ts` builds the Express app (`createApp()`, no `listen`), and `src/index.ts` starts it: bootstrap, listen, graceful shutdown. Tests import `createApp()`.
- `src/lib/files.ts` resolves `data/` (`DATA_DIR`) and `public_html/` (`PUBLIC_DIR`, with `media/` inside unless `MEDIA_DIR` is set) relative to `import.meta.dirname/../..`. Locally that's `backend/`. On the server, compiled files live in `~/backend-server/lib/`, so it's the home directory. Moving files between `src/lib/` and other directories changes where data resolves. The values are read when `files.ts` first loads. The logger writes to `logs/app.log` relative to `process.cwd()`, not the file.
- Each project/post is `data/<kind>/<id>.json`. Every write route (POST/PUT/DELETE) then calls `regenerateProjects()`/`regeneratePosts()` (`src/lib/regenerate.ts`), which reads every record and rewrites `index.json` (list/preview shape) and `nav.json` (sidebar shape). List and nav endpoints only read those files. `index` and `nav` are therefore reserved and can't be content IDs. Regeneration skips and logs records it can't list rather than failing, and the server rebuilds missing indexes at startup (`src/lib/bootstrap.ts`). Projects sort featured-first, then by `updatedAt ?? createdAt` descending. Posts sort by `createdAt` descending.
- App pages are `data/apps/<appId>/privacy-policy.json` and `support.json`, with no index file (`GET /api/apps` reads the folders). The site only reaches them by URL (App Store links point at them, so their URLs must keep working).
- Trails (TrekPoint's trailhead QR codes) are `data/apps/<appId>/trails/<id>.gpx` plus `<id>.json`, for apps whose entry in `src/lib/appCatalog.ts` lists the `trails` feature (`src/routes/trails.ts`; "Trails" in `backend/DEVDOC.md`). Trail and sign IDs are printed on signs: never reuse one (retired IDs get 410), and keep the GPX route's status codes and headers as they are, since TrekPoint depends on them. Each `200`/`304` GPX download is counted per Denver day, trail, and sign in `data/apps/<appId>/scans/<yyyy-mm>.json` (`src/lib/scans.ts`), with nothing about the visitor stored. The site's own tools send `X-Count-Scan: no` when they download a trail, so they aren't counted; keep that in anything new that reads trails.
- `authenticate` (`src/middleware/auth.ts`) guards every write route and the scan totals (`GET /api/apps/:id/scans`). Every other GET is public. Uploads authenticate before Multer runs. Keep that order.
- Any ID, appId, or filename taken from a URL or request body becomes a filesystem path. Validate it with the rules in `src/lib/paths.ts` (`isValidContentId`, `isValidSlug`, `isValidMediaFilename`), using `router.param(…, validParam(…))` for route parameters, and build the path with `resolveInside(root, …)`, never `join`. Authentication doesn't make a path safe. Uploaded filenames go through `safeMediaBaseName`. See "IDs and Paths" in `backend/DEVDOC.md`.
- Writes:
  - Always write through `writeJSON` (a temp file, then an atomic rename). Never use `writeFile` on a content file.
  - Wrap every read-merge-write(-regenerate) sequence in `withLock('<projects|posts|apps|media>', …)` (`src/lib/lock.ts`). The lock is in-process only (see "Writes and concurrency" in the DEVDOC).
- Validate every write body with `parse(schema, body, 'create' | 'update')` from `src/lib/schemas.ts`, and merge updates with `applyUpdate`. A new field needs adding to its schema, or it's silently dropped.
- Errors are JSON (`src/middleware/errors.ts`). Don't let Express's HTML error pages back in.
- Media uploads (`src/routes/media.ts`, `src/lib/images.ts`):
  - Uploads go to `os.tmpdir()`, and the server checks the decoded format (not the client's MIME type).
  - `sharp` writes `name.webp` (at most 2560 px) plus `name.w640.webp` and `name.w1280.webp`. All are staged as temp files and renamed into place together.
  - Conversions run one at a time.
  - Uploads that would overwrite an existing file get 409 unless `overwrite=true`.
  - Deleting `name.webp` also deletes its sizes. A media delete gets 409 while any record still uses the file (`findUsers` in `src/lib/references.ts`), and deleting a project or post deletes the files in its media folder that nothing else uses.
  - HEIC gets 415, because prebuilt sharp can't decode HEVC.
- `src/lib/site.ts` writes `sitemap.xml`, `feed.xml`, and the share pages (`_meta/<path>.html`: the deployed `index.html` with per-page title and Open Graph tags, plus Safari's `apple-itunes-app` banner or App Clip card on TrekPoint's pages, from `src/lib/appCatalog.ts`) after every content change and at startup. Anything rendered into them must go through its `escape()`.

### API contract

The data shapes are defined in `backend/src/lib/types.ts`; `frontend/src/types/index.ts` only re-exports them, type-only. Folio's Swift models are a separate copy, so changing a shape means updating Folio too (ask first: Folio is out of scope unless the user says otherwise).

Folio depends on the current write semantics, so don't break them without updating Folio:
- PUT is a merge (it behaves like PATCH): omitted fields keep their stored values, and `null` on an optional field (like `category`) removes it.
- Folio sends `createdAt` on updates so posts and projects can be backdated. Keep it editable.
- `id`, `updatedAt` (also set on app pages), and `readingTime` (200 words/min, recalculated on every write) are server-owned and ignored if sent. Unknown fields are dropped. Invalid bodies get 400 with all problems in `error`.
- `PUT`/`DELETE` with `X-Expected-Version` (the `updatedAt ?? createdAt` the client loaded) get 409 with `current` if the record changed since; without it they're unconditional. A `POST` repeating the create that made a record gets 200 with it instead of 409. See "Conditional writes" in `backend/DEVDOC.md`.
- Existing media URLs can contain spaces and odd characters (like `1. Launch.webp`), so URL validation and the media delete route accept them.
- Folio uses the `url` an upload returns rather than building media URLs itself.

### Frontend

- `src/lib/api.ts` is the only typed client. A non-OK response throws `ApiError` (with a numeric `status`); check `isNotFound(err)`, not the message. Every function takes an optional `AbortSignal`.
- Lists and nav (`useProjects`, `usePosts`, `useProjectNav`, `usePostNav`) go through `useCachedList` and the shared cache in `src/lib/cache.ts`: versioned, validated entries; 5-minute TTL with stale-while-revalidate; refetched in the background when the visitor returns to the tab (`onPageReturn`); failures never cached; identical in-flight requests shared. The console uses the same nav hooks with `enabled: open`. Wrap any new `localStorage` access in `try`/`catch`. Detail pages load with `useResource(key, load)` (`src/hooks/useResource.ts`), which aborts superseded requests, ignores stale results, and returns state only for the current key. Use it for anything loaded by a route parameter, and pass a stable `load` (a module-level `api.*` function). Don't go back to `useEffect` + `setLoading(true)`: that reintroduces the race (AUDIT.md #8) and the lint error. Both hooks set state only in request callbacks.
- Routes are in `App.tsx`. `ProjectDetailPage`, `Blog`, `BlogPost`, `AppPage`, and `TrailPage` are lazy-loaded (and `TrailMap`, so Mapbox GL loads only on trail pages). Each trail GPX request counts as a scan, so `TrailPage` fetches it once and downloads that copy. Render errors are caught by `ErrorBoundary` at the route level (in `App.tsx`; it resets on navigation and keeps the navbar) and at the top level (`main.tsx`). Missing items show `NotFoundMessage` and failed loads show `LoadErrorMessage` (`components/shared/LoadProblem.tsx`), not redirects. Still guard against bad data in components (`Array.isArray` before mapping, fallbacks for enums): the boundary is a backstop.
- Styling uses the Tailwind `xcode` palette in `tailwind.config.js`, with class-based dark mode (`index.html` sets `dark` on `<html>` before React loads, from the `theme` value in `localStorage` or the system setting). Backgrounds, borders, and body text come in light/dark pairs (`text-xcode-text-light dark:text-xcode-text`). The accent colors (`accent`, `muted`, `green`, `yellow`, `red`, `orange`, `pink`, `teal`) are CSS variables that switch with the theme, darker in light mode for 4.5:1 contrast, so they need no `dark:` variant. Always-dark panels add `xcode-dark-tokens`. Use the tokens, not new hex values, and check contrast for new text colors. The exceptions are deliberately hardcoded colors in the decorative code views (`Home`, `NotFound`, `CrashReport`, `ScrollMinimap`).
- Uploaded images: render them with `ResponsiveImage` (srcset from the `.w640`/`.w1280` sizes, lazy by default, falls back to `src` if a size is missing) and a `sizes` hint.
- Accessibility basics to keep: real links for navigation (not `onClick` on non-interactive elements), visible focus, names on icon-only buttons, `useDocumentTitle` on every page, and reduced motion respected (`prefersReducedMotion()` from `src/lib/motion.ts` for JS motion; CSS is handled globally).
- Detail pages are three columns: `Sidebar` (hidden below `lg`), the content, and `ScrollMinimap` (hidden below `xl`). `ScrollMinimap` scans the real article DOM. Pass `contentKey` (the item's ID, or `null` while loading) so it rescans when the content changes. It does nothing below `xl`. `Minimap` is the decorative seeded one on project cards, shown only for code projects with no hero image (or one that fails to load).
- `MarkdownRenderer` overrides every element with its own component (react-markdown + remark-gfm + rehype-slug + rehype-highlight). Site links go through the router, other sites open in a new tab, and fences are blocks via the `pre` context. Syntax colors are in `index.css`. Never enable raw HTML (`rehype-raw`).
- A line holding only `![SwiftNES]` in any Markdown becomes the NES emulator (`src/lib/embeds.ts`, `components/swiftnes/`). Its WebAssembly build is vendored in `src/vendor/swiftnes/` by `frontend/scripts/sync-swiftnes.sh` from `~/Developer/SwiftNES/SwiftNES-Backend`; don't edit those files here. It loads nothing until the visitor presses Run. See "Embeds" in `frontend/DEVDOC.md`.
- Project cards get a fake file extension from `category` (`Web` → `.ts`, `<platform> App` → `.swift`, `Hardware` → `.phys`), from `src/lib/category.ts`.

### Personality features

These are deliberate, so keep them working when you change nearby code:
- `Navbar` shortcuts: ⌘B shows "Build Succeeded" and ⌘⇧K shows "Clean Build Folder". They're ignored while typing. ⌘R deliberately isn't intercepted (browsers need it to reload); the planned "⌘R actually runs something" feature would reclaim it only on pages with a demo.
- The `>_` console offers `ls`, `cd`, `open`, `whoami`, `contact`, and tab completion.
- `CrashReport` is a joke macOS crash log shown when a list fails to load.
- `NotFound` is a fake compiler error.
- The home page has a typed-name animation over a code minimap.
