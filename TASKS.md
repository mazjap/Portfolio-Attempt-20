# Portfolio Tasks

Work for the site and for Folio. Most items come from [AUDIT.md](AUDIT.md) (numbers like `#7` refer to its findings) and from the review of it on October 29, 2026. Difficulty: **S** (under an hour or two), **M** (a few hours), **L** (a day or more, or needs design decisions).

The fixes follow a five-phase plan. Testing is batched: the user is testing everything at the end (after the Folio changes it needs), so every item to test or deploy is collected in **Testing and deploying** at the bottom. Add to it whenever something needs checking by hand.

1. **Security**: path validation, safe media names, dependency upgrades (backend first)
2. **Data integrity**: atomic and serialized writes, validation, bootstrap, JSON errors (backend)
3. **Frontend crashes**: gallery, request races, error boundary
4. **Usability and accessibility**: links, keyboard, mobile app pages, contrast, polish
5. **Tooling**: tests, CI, strict TypeScript, clean lint, deployment templates, docs

Features come after phase 3 at the earliest. Each section below is ordered by phase.

## Frontend

### Phase 1: Security

- [x] **Dependency fixes** (S): `npm audit fix` updated React Router (7.18.0 → 7.18.5), Vite (8.0.16 → 8.3.5), PostCSS, and the build tooling. `npm audit` now reports 0 vulnerabilities. Only `package-lock.json` changed. The build passes, and lint is unchanged (9 errors, 4 warnings, all pre-existing).

### Phase 3: Crashes

All checked items were verified on October 29, 2026 in headless Chrome against a production build, with a scratch backend and a proxy that delays or fails chosen requests (12 checks, all passing).

- [x] **Gallery crash when switching projects** (S, #7): `ProjectDetail` keys `MediaCarousel` by project ID, and the carousel keeps its index in range. Verified: third image selected, then a one-image project opened from the sidebar, and it shows that image with no error.
- [x] **Stale requests show the wrong page** (M, #8): a new `useResource(key, load)` hook (`src/hooks/useResource.ts`) loads a detail item for the current ID only.
  - It aborts superseded requests and ignores late results.
  - It shows the loading state straight away when the ID changes, so the old article disappears.
  - It offers `retry()`.
  - `ProjectDetail`, `PostDetail`, and `AppPage` use it.
  - `api.ts` now throws a typed `ApiError` (with `isNotFound()`), accepts an `AbortSignal`, and URL-encodes IDs.
  - Verified: A → slow B → A ends on A, and B's late response is ignored.
  - This removed 3 `set-state-in-effect` lint errors (now 6 errors and 4 warnings, all in the list hooks and console).
- [x] **Not found and load errors** (S, #22): a missing project or post now shows an Xcode-style "cannot find project '…' in scope" message with a link back, instead of silently redirecting to the list. Server or network errors show a message with **Try Again** (`components/shared/LoadProblem.tsx`).
- [x] **Error boundary** (S, #9): `ErrorBoundary` (`components/shared/ErrorBoundary.tsx`) has two levels.
  - **Route level** (in `App.tsx`): the navbar and console stay usable, and it resets when the path changes. It shows "Thread 1: Fatal error" with Try Again, Reload Page, Home, and collapsed details.
  - **Top level** (in `main.tsx`): catches errors outside the routes.
  - A lazy page whose chunk failed to load (a deploy while the tab was open) gets an "out of date, reload" message, because React caches the failed import.
  - Verified with a record whose title is an object, and with the project page's chunk blocked.
- [x] **Defensive rendering** (S, #5): `StatusBadge` shows an unknown status neutrally instead of crashing. Tags, tech stack, media, links, and Markdown content are guarded against missing or wrongly typed values, including stale `localStorage` caches. Verified with a project whose status is `nonsense`, and a cached post without tags.

### Phase 4: Usability and accessibility

Done October 29, 2026. Verified in headless Chrome against a production build (16 phase 4 checks, plus the 12 phase 3 checks still passing) and by the Vitest suite.

- [x] **Project cards as real links** (S, #15): the title link stretches over the card, so it's keyboard-focusable (with a ring), and supports open-in-new-tab and copy-link.
- [x] **Console keyboard** (S, #15):
  - Tab completes only when something is typed, so Shift+Tab and Tab on an empty line move focus.
  - Escape and the close buttons return focus to `>_`.
  - The panel is a labeled dialog, the output is a live log, and there are focus rings.
  - "Tab completes" is in `help`.
- [x] **Gallery and sidebar names** (S, #15):
  - Thumbnails are named and marked `aria-current`, and arrow keys move through the gallery.
  - Sidebar items use `aria-current="page"`, and status dots have hidden text.
  - Tag filters use `aria-pressed`.
- [x] **Mobile navigation** (S, #17): app pages show Privacy/Support tabs below `lg`. Project and post pages show "← All projects/posts".
- [x] **App pages load independently** (S, #14): done in phase 3.
- [x] **Dates shown a day early** (S, #20): `formatCalendarDate` (`src/lib/dates.ts`). Tested in `America/Denver`.
- [x] **Light-theme contrast** (M, #16): the accent colors are theme-aware CSS variables.
  - Light values are 4.6–5.8:1 on both light backgrounds (were 1.6–3.0).
  - Dark muted and red were nudged to pass on the dark surface.
  - The console keeps its dark colors via `xcode-dark-tokens`, and the home button text flips for contrast.
- [x] **⌘R** (S, #21): no longer intercepted (the browser reloads). ⌘B and ⌘⇧K remain, are ignored while typing, and their timers are cancelled on repeat and on unmount.
- [x] **Markdown fixes** (S, #30):
  - `ol start` is kept, and fences without a language render as blocks.
  - Site links use the router, files and `mailto:` are plain links, and other sites open in a new tab.
  - Headings get anchors (`rehype-slug`), tables scroll, and images are lazy.
  - The app page layout got `min-w-0`; no overflow at 375 px.
- [x] **Minimap stale height** (S, #19): the height is re-measured on each scan, and it rescans per `contentKey`. It does no work below `xl`, updates once per frame, and only the highlight re-renders while scrolling.
- [x] **Shared data layer** (M, #23): `src/lib/cache.ts` + `useCachedList`.
  - Entries are versioned and validated, use stale-while-revalidate, never cache failures, and share in-flight requests.
  - The console uses it (so it respects `VITE_API_BASE_URL`) and fetches nothing until opened.
  - The old `useCache` and the console's 24-hour cache are gone.
  - Failed lists get **Try Again**.
- [x] **Show fresh content after a publish** (S, Folio AUDIT.md #24): returning to the tab (window `focus`, or `visibilitychange` to visible) refetches every mounted list and nav in the background, even a fresh one, unless it was fetched in the last 10 seconds. The list stays on screen while it reloads, and a failed refetch keeps it instead of showing an error. Tested in `useCachedList.test.tsx`.
- [x] **Polish** (S, #31):
  - Empty blog and empty project-list messages.
  - `Home` interval cleanup.
  - `localStorage` wrapped (including the theme script in `index.html`).
  - Global `prefers-reduced-motion` rule, and no typing animation with reduced motion.
  - Skip link, plus scroll-to-top and focus on navigation (`RouteChangeHandler`).
  - The home heading reads the whole name to screen readers.
- [x] **Project card overlap** (S): the ★ moved to the top-left.
- [x] **Home code background** (S): the comments now describe Mapbox and `@Observable`.
- [x] **Page titles** (M, #24): `useDocumentTitle` on every page (title and meta description). Link previews come from the backend's share pages. `index.html` has the RSS link and a real default description, and `public/robots.txt` points at the new sitemap.
- [x] **Image loading** (S, #25): `ResponsiveImage` (srcset from the backend's sizes, lazy by default, falls back to the full image if a size is missing). No `width`/`height` yet: content records don't store dimensions, and the containers have fixed aspect ratios.

### Phase 5: Tooling

- [x] **Clean lint** (M, #29): `npm run lint` reports 0 problems (was 13).
- [x] **Strict TypeScript** (S, #29): `"strict": true` in `tsconfig.app.json`; no changes were needed.
- [x] **Tests** (M): Vitest 5 + Testing Library on jsdom, 23 tests in 7 files. They cover request races, gallery bounds and keys, the error boundary, the project card link, console focus, the Markdown fixes, the cache, and the helpers. Reverting the gallery clamp or the date fix makes them fail.
- [x] **Docs** (S, #33): the README describes the project instead of the Vite template; the DEVDOC covers the cache, images, accessibility, and tests.
- [x] **Remove dead code** (S, #32): the `ScrollMinimap` `seed`/`rows`/`ready` props and `IGNORE_TAGS`, the console's `minimized` mode, the fake "Run" toast, `useCache`, and the duplicated `getCategoryExtension` (now `src/lib/category.ts`).

### Features

- [ ] **Open Quickly (⌘⇧O)** (M): a fuzzy finder over projects, posts, and app pages, with arrow keys, Enter, and Escape, styled like Xcode's. Use the nav data (shared data layer). Make it reachable from a button for touch and mouse users too.
- [ ] **Jump bar** (S): an Xcode-style breadcrumb under the navbar on detail pages (`portfolio › projects › trekpoint.swift`), using the same file extensions as the cards. Each segment links to its level, and the last opens a menu of sibling items. It doubles as mobile navigation (#17).
- [ ] **More console commands** (M):
  - `cat <id>`: print a post's or project's text in the terminal.
  - `git log`: recent commits (from the GitHub API, cached).
  - `vim`: a fake vim that `:q` won't leave, but Escape or `:q!` will.
  - `pet koda` 🐕, `man jordan`, `exit`.
  - Add the new commands to `help` and tab completion.
- [x] **SwiftNES embed** (M): a line holding only `![SwiftNES]` in any Markdown content becomes Jordan's NES emulator, compiled to WebAssembly, in a Simulator-style window (`src/lib/embeds.ts`, `components/swiftnes/`; see "Embeds" in `frontend/DEVDOC.md`). It loads nothing until Run, plays the bundled BrickBreaker (MIT) or the visitor's own ROM, with sound, keyboard, gamepads, and touch controls. The core's build is vendored in `src/vendor/swiftnes/` by `scripts/sync-swiftnes.sh`.
- [ ] **⌘R actually runs something** (S now): on a page with an embed, ⌘R could press the embed's Run instead of reloading. Elsewhere ⌘R reloads as normal. The embed replaces the planned per-project `demo` field.
- [ ] **Trail map** (L): a `/hikes` page drawing GPX tracks exported from TrekPoint, with distance, elevation, and date. MapLibre GL is free; Mapbox GL matches TrekPoint but needs a public token. Needs the backend hikes API and Folio upload.

## Backend

### Phase 1: Security

- [x] **Path traversal** (S, #1–2): `src/lib/paths.ts` defines the ID rules (`isValidContentId`, `isValidSlug`, `isValidMediaFilename`) and `resolveInside()`.
  - Every router validates `:id` (and media's `:filename`) with `router.param`. Invalid IDs get 404 on GET and 400 on writes.
  - Creates check the body `id`, and the upload checks its `id` field.
  - `index` and `nav` are reserved (#11).
  - Verified in a scratch copy: encoded and literal traversal on every route returns 404 or 400, and no files were read, written, or deleted outside their folders.
- [x] **Safe media filenames** (S, #18): `safeMediaBaseName()` makes names URL-safe and keeps case (`photo#1.jpg` → `photo-1.webp`, `Café Ünïcode.png` → `Cafe-Unicode.webp`). Multer now reads filenames as UTF-8. Deletes are limited to image extensions.
- [x] **Upright photos** (S, #18): `.rotate()` applies the EXIF orientation before conversion. A 120×60 JPEG tagged "rotate 90°" now stores as 60×120. Animated GIFs keep their frames.
- [x] **Dependency upgrades** (S, #6): Express 4.22.3 (body-parser 1.20.9, proxy-addr 2.0.8, qs 6.16.2), Multer 2.5.0, sharp 0.35.5, and `@types/multer` 2.3.0. `npm audit` now reports 0 vulnerabilities.
- [x] **Constant-time token check** (S, found in review): `authenticate` compares SHA-256 digests with `timingSafeEqual`. A missing `API_SECRET` still rejects everything.

### Phase 2: Data integrity

All checked items were verified end to end in a scratch copy on October 29, 2026. Every record on the live site (21) passes the new validation, as does all local content.

- [x] **Atomic, serialized writes** (M, #3): `writeJSON` writes a hidden temp file and renames it into place. Every write route runs inside `withLock('<projects|posts|apps|media>')` (`src/lib/lock.ts`). Eight parallel updates to one project now all survive, where 3 of 8 were lost before. Twenty parallel creates all appear in the index, with no temp files left over. The lock is in-process only; revisit if Passenger runs several processes.
- [x] **Regeneration tolerates bad records** (S, #4):
  - Records are read separately. Unreadable files, or files missing fields the lists need, are skipped and logged by name.
  - If every record fails, the existing `index.json`/`nav.json` are kept.
  - A failed regeneration after a successful save is logged, not reported as a failed request.
  - `npm run regen` exits with 1 when it skips anything.
  - New `npm run check` (read-only) reports bad records, stale indexes, invalid app files, missing and unreferenced media, and leftover temp files.
- [x] **Request validation** (M, #5, #13): hand-written schemas in `src/lib/schemas.ts` (no new dependency) for projects, posts, privacy policies, and support pages.
  - Validates required fields, types, enums, ISO dates, calendar dates, URLs, and length limits, and returns 400 with every problem in `error`.
  - Folio's semantics are kept: PUT is a merge, `null` removes an optional field, and `createdAt` is editable.
  - `id`, `readingTime`, and `updatedAt` are server-owned. Unknown fields are dropped and logged.
  - Creates fill in defaults, so stored records always have the full shape.
- [x] **IDs can't change through PUT** (S, #10): `id` in an update body is ignored.
- [x] **First-run bootstrap** (S, #12): at startup the server creates missing storage directories, rebuilds a missing or unreadable `index.json`/`nav.json`, and logs an error if storage isn't writable. Tested from a completely empty data folder. The `.gitkeep` files are restored.
- [x] **JSON errors** (S, #22):
  - The request logger now runs first.
  - 404s and errors are JSON with no stack traces.
  - The body limit is an explicit 1 MB (413 when exceeded).
  - CORS rejections return 403.
- [x] **Media lifecycle** (M, #26):
  - The server checks the decoded format (a text file renamed `.jpg` gets 400), with limits of 100 MP and 500 frames.
  - Animated WebP now keeps its animation.
  - Output is staged in a temp file and renamed into place, and conversions run one at a time.
  - Video stays URL-only (documented).
  - `npm run check` is the orphaned-media report.
  - Found while testing: prebuilt sharp **can't decode HEIC** (before this, it was a 500). It's now a clear 415; see the Folio task.
- [x] **Logging and operations** (M, #27):
  - `app.log` rotates to `app.log.1` at 5 MB.
  - The memory buffer is capped at 5,000 lines.
  - Successful reads are logged once.
  - SIGTERM drains open requests, flushes the log, and exits (10-second timeout).
  - Startup reports a missing or short `API_SECRET` (without printing it).
  - `GET /api/health` returns 200 or 503.
  - `"engines": { "node": ">=20.9" }` is in `package.json`.
- [x] **Phase 1 fix** (found by `npm run check`): existing media have names with spaces and odd characters (`1. Launch.webp`, `Screenshot … 1.45.58â¯PM.webp`), so URL validation and the media delete route now accept them. The phase 1 delete rule had rejected them, which would have broken Folio's unused-image cleanup for trekpoint, portfolio, and hailey60.

- [x] **Conditional writes** (M, Folio AUDIT.md #4): `PUT` and `DELETE` on projects, posts, and app pages accept `X-Expected-Version`, the `updatedAt ?? createdAt` the client loaded. It's compared inside the write's `withLock` (to the millisecond, or to the second if the client sent no fractional seconds, as Swift's `.iso8601` does), and a mismatch gets 409 with the error and the `current` record. Without the header, writes are unconditional as before. See "Conditional writes" in `backend/DEVDOC.md`.
- [x] **`updatedAt` on app pages** (S, Folio #4, #10): set on every create and update (server-owned, ignored if sent). Pages last saved before this have none until their next save; a conditional write to one counts as stale.
- [x] **Media lifecycle on delete** (M, Folio #12):
  - Deleting a project or post deletes the files in `media/<context>/<id>/` that no other content uses (with their sizes), then the folder if it's empty. Files another item uses are kept and logged.
  - The media delete route returns 409 (with `usedBy`) while any project, post, or app page uses the file or one of its sizes: any string in a record containing its path, as is or percent-encoded (`src/lib/references.ts`, shared with `npm run check` and the snapshot).
- [x] **Safe retry of creates** (S, Folio #16): a `POST` for an existing ID returns 200 with the stored record when it would have created exactly that record (`createdAt` is skipped when the request left it out). A different body, or a record edited since, still gets 409. No idempotency key was needed.

### Phase 4: Usability

- [x] **App index endpoint** (S, Folio #25): `GET /api/apps` returns `[{ id, appName, pages: ['privacy-policy', 'support'] }]`, read from the folders, sorted by ID. `npm run snapshot` uses it for app IDs (falling back to the sitemap), and `npm run smoke` checks it (a WARN until it's deployed).
- [x] **Bounded image sizes** (M, #25):
  - Uploads are stored at most 2560 px, plus `.w640.webp` and `.w1280.webp`, all staged and renamed together. Deleting an image deletes its sizes.
  - `npm run media:derive` backfills older images (run once on the server).
  - Dimensions aren't stored; that would need a content-format change Folio would have to know about.
- [x] **Sitemap and RSS** (S, #24): `src/lib/site.ts` writes `sitemap.xml` and `feed.xml` to the web root after every content change and at startup.
- [x] **Share metadata** (M, #24): the share pages chosen are `_meta/<path>.html`, the deployed `index.html` with per-page title, description, canonical, and Open Graph/Twitter tags, all escaped. They're served by an `.htaccess` rule when present, and removed when content is deleted. They need regenerating after a frontend deploy (see DEPLOY.md).

### Phase 5: Tooling

- [x] **Regression tests** (M, #29): `node:test` + `supertest`, 26 tests in 5 files, each against its own temp directories. They cover:
  - traversal (encoded and literal), reserved IDs, auth;
  - validation and Folio's write semantics;
  - concurrent updates, corrupt records, error responses, app pages;
  - uploads (rotation, names, sizes, the 2560 px cap, animation, format checks) and delete containment;
  - sitemap, feed, and share pages (including escaping);
  - first-run bootstrap.

  Disabling path validation or the write lock makes them fail. `src/app.ts` (`createApp()`) was split out of `index.ts` for this.
- [x] **CI** (S): `.github/workflows/ci.yml` runs on pushes to `main` and on pull requests (Node 22):
  - Backend: type-check, tests, build, and `npm audit --omit=dev`.
  - Frontend: lint, tests, build, and `npm audit`.

  It hasn't run on GitHub yet; it runs after the next push.
- [x] **Deployment templates** (S, #28):
  - `deploy/public_html.htaccess`: HTTPS, an optional www→bare redirect, both live legacy app-link forms, the `_meta` share-page rule, the SPA fallback, and caching headers.
  - `backend/.env.example`. (A `SetEnv` template, `deploy/backend.htaccess`, was removed later: the server sets environment variables on cPanel's Setup Node.js App page.)
  - `DEPLOY.md`: layout, steps, server commands, rollback, and backups.
  - `npm run smoke -- <url>`, a read-only post-deploy check. Against the live site today it confirms what's missing until this work is deployed: `/api/health`, `feed.xml`, JSON 404s, share pages, and image sizes.
- [x] **Content snapshot** (S, added after the deploy): `npm run snapshot` backs up the live content (every project, post, and app page, the lists, and every image the content uses) with GETs only, into `~/Developer/portfolio-backups/<date>-live` plus a `.tgz`. App IDs come from the sitemap. The first run on October 29, 2026 found a fourth app, **Hyperline**, that the local data doesn't have. It's tested in `test/snapshot.test.ts`.
- [x] **Configurable content root** (S, #28): `DATA_DIR`, `PUBLIC_DIR`, `MEDIA_DIR`, and `SITE_URL`.
- [x] **Shared types** (M, #32): `frontend/src/types/index.ts` is now type-only re-exports of `backend/src/lib/types.ts`. Folio's Swift models are still separate.

### Features

- [ ] **Hikes API** (M): `data/hikes/<id>.json` plus GPX files under `public_html/media/hikes/`, with the same ID rules, regeneration (`index.json` with stats), and auth as projects. Compute distance and elevation gain at upload. Strip or blur the first and last few hundred meters of each track so it doesn't reveal home locations.

## Folio

Folio's own audit is `Folio/AUDIT.md` (numbers below like "Folio #3" refer to it). Its Folio-only fixes were done on October 29, 2026, with 100 passing unit tests on macOS (also run on iOS); see `Folio/DEVDOC.md` for how each works now. None of it has been tried by hand yet (see **Testing and deploying**).

- [x] **Show server error messages** (S): `APIError.httpError` carries the server's `error` text, which the alerts show. Also, `ContentRules` copies the server's schemas, so most problems are explained before saving (required tagline, link schemes, lengths, list sizes).
- [x] **Limit slugs to 100 characters** (S): and `index` / `nav` are refused for projects and posts. New items show their public path.
- [x] **Fix the stale path in `CLAUDE.md`** (S).
- [x] **Convert HEIC before uploading** (S): `PendingImage.prepare` converts anything the server can't (HEIC, TIFF, …) to JPEG at 0.9, keeping orientation metadata, off the main actor. Unreadable or over-25 MB images now show an error instead of being silently skipped.
- [x] **Folio audit fixes** (L, Folio #1–3, #5–20, #22, #25):
  - **Environments:** lists reload when the environment changes, and editors refuse to save, upload, or delete after a switch (#1). Base URLs are checked and saved only with Save (#15). Drafts are keyed by environment; old drafts are restored once and confirmed (#2).
  - **Saving:** an item that failed to load can't be saved (it used to erase the post), edits made while saving are kept, and saves can't overlap (#3). List deletes need confirmation (#8). App pages clear contact fields with `null` (#9) and have drafts, Preview, and validation (#10).
  - **Drafts:** write and read failures are reported (unreadable drafts are kept aside) (#5); drafts include an unuploaded hero image, show offline when the item can't load, and save when the app goes to the background (#6).
  - **Media:** the ID locks when an upload starts and stays locked in drafts (#11); uploads removed before saving are deleted, and failed cleanup is reported as "saved" and retried (#12); drag reordering works in both directions, with Move Up/Down (#13); thumbnails use the server's 640 px copies (#25).
  - **Other:** cancelled first loads retry (#7), Keychain saves update in place (#17), privacy-policy dates are saved as the day picked (#18), Dynamic Type and labels (#19), Highlight Changed Lines only where it works and alt text on inserted images (#20), the incoming-network entitlement is gone (#22), and "Remove from List" for apps (#25). The duplicate macOS Settings tab is gone.
- [x] **Send the version on save** (S): editors send the `version` they loaded (`updatedAt ?? createdAt`, or an app page's `updatedAt`) with Publish and Delete, and lists send the listed item's version when deleting. On a version conflict, the editor saves the edits as a draft and reloads, then the stale-draft alert offers **Keep Draft** (the next Publish is based on the new version, and Highlight Changed Lines compares against it) or **Discard Draft**. Lists show the error and reload.
  - 409s are now told apart by their body: `.versionConflict` (`current`), `.inUse` (`usedBy`), or `.conflict`, all with the server's message, so an upload over an existing file says so. Cleanup drops files the server says another item uses instead of retrying them on every save.
- [x] **App list from the server** (S): the Apps tab is a `ContentListViewModel<AppSummary>` loaded from `GET /api/apps`, with loading, errors, refresh, and environment switching like the other lists. Rows show which pages exist. **Add App** opens a page-less app that stays until the next reload unless a page is saved. The old UserDefaults list is deleted, and **Remove from List** is gone.
- [x] **Left from the Folio audit** (M), except the app icon:
  - One draft per open new-item editor (Folio #2): `NewDraftSlots` gives a second window `dev.new-post-2`, and so on, and a new editor restores the first draft no other editor has open.
  - UI tests and CI (#21): `FolioUITests` launches the app with `-ui-testing` (the test repositories' sample content, fresh settings and drafts) and checks the tabs, publishing an edit, and that list deletes ask first. They pass on the iPhone simulator. `.github/workflows/ci.yml` runs the unit tests, an iOS build, and the UI tests on `macos-26`, signing ad hoc. It hasn't run on GitHub yet.
  - `ProjectPreview.swift` is now `ProjectListRow.swift`. `fetchPostNavs` / `fetchProjectNavs` and the nav models are removed, and so is `Helpers/Image+Data.swift`.
- [ ] **App icon artwork** (S, Folio #22): the icon set is still empty. It needs your artwork (a 1024 px image, or an Icon Composer file).
- [x] **Phase 2 compatibility** (S): checked against the server's schemas. The payloads match (dates are whole-second ISO 8601, cleared fields are `null`, server-owned fields are ignored), and the fakes now act like the server: no `updatedAt` on create, posts' `readingTime` computed, app pages' `updatedAt` set. Still confirm by hand (see **Testing and deploying**).
- [ ] **Hikes tab** (M, Trail map feature): import a GPX file (from TrekPoint's share sheet or the Files app), preview it on a map, set a title and date, and upload it to the hikes API. Reuse the GPX import, parsing, and map from the trails work (TrekPoint trail links, step 5).
- [ ] **Trails, signs, and scans** (L): see **TrekPoint trail links**, step 5.
- [ ] **Demo field** (S, "⌘R actually runs something" feature): edit a project's `demo` in the project form.

## TrekPoint trail links (App Clip)

Trailhead QR codes open TrekPoint's App Clip (or the app, or a web page) with a trail from this site. The brief is `~/Developer/iOS Development/TrekPoint/website-app-clip-brief.md`. Planned on November 21, 2026, with two changes to the brief:

- **The GPX is at `/api/apps/trekpoint/trails/<id>`**, not `/apps/trekpoint/api/trails/<id>`. The `.htaccess` only lets `/api/` and `/media/` reach the backend, so the brief's path would get `index.html` with a `200`. The app hasn't shipped this yet, so the path can still change; once it ships, it's permanent.
- **The meta tags come from the share pages** (`_meta/…`, written by `src/lib/site.ts`), not from extra Vite HTML entries. The share-page rule already covers the support and privacy pages; it gains trail pages.

Plus a small scan counter: each GPX download counts toward a daily total per trail and per sign (`?s=<sign>`), with no IP addresses or device details. **Folio** manages all of it: uploading and replacing trails, retiring them, adding signs and making their QR codes, and reading the scan totals.

The printed URL is `https://jordan-christensen.com/apps/trekpoint/t/<id>` (optionally `?s=<sign>`). Trail and sign IDs follow `isValidSlug`, at most 64 characters (the apps' limit), and are never reused.

**Decisions (defaults in use unless you say otherwise):**
- Map: **Mapbox GL JS with TrekPoint's own styles** (Map and Satellite, without their contour lines), loaded only on trail pages, with URL-restricted public tokens (dev and prod). It replaced Leaflet with OpenStreetMap tiles on November 22, 2026, at your request. The planned `/hikes` page would reuse the same map and GPX code.
- Trail pages are **in the sitemap** (they're public, and searching a trail's name could find them). Retired ones are left out.
- The counter counts **`GET` responses with `200` or `304`**, so a repeat visit counts again. `HEAD`, `404`, and `410` don't count, and link-preview bots don't count either, because they fetch the HTML, not the GPX.
- Scan totals are read through an **authenticated** `GET`, the first one on the site. Every other `GET` stays public.
- **Signs are registered** on their trail (in Folio, when you make the QR code), rather than any `?s=` value counting. Counts then have readable names, and junk query strings can't add entries.
- Trails live in Folio's **Apps** tab, as a Trails section of an app's screen, shown for apps the server says have trails (TrekPoint for now). The scan totals get their own screen from there.
- **Maps in Folio use MapKit** (built in, no key needed), and the charts use Swift Charts.

### 1. Backend: trails (M)

- [x] **Which apps have trails:** the same table in code as step 3's App Store details marks TrekPoint as having trails. `GET /api/apps` adds `features: ["trails"]` to those apps, so Folio knows where to show the Trails section.
- [x] **Storage:** `data/apps/<appId>/trails/<id>.gpx`, plus `<id>.json` (name, description, distance, elevation gain, bounds, point and marker counts, `signs`, `createdAt`, `updatedAt`) written at upload so pages and lists don't re-parse the GPX. `data/apps/<appId>/retired-trails.json` lists retired IDs with their names and the date retired (outside `trails/`, so no trail ID is reserved). Write through `writeJSON` / `writeFileAtomic`, under `withLock('apps', …)`. `.gitignore` covers `apps/*/trails/`; `retired-trails.json` is already covered by `apps/*/*.json`.
- [x] **Read:** `GET /api/apps/:id/trails/:trailId` (`router.param` with a 64-character slug rule, paths from `resolveInside`):
  - `200` with `Content-Type: application/gpx+xml; charset=utf-8`, `Cache-Control: public, max-age=300`, and `ETag` / `Last-Modified` (`res.sendFile` sets these and answers `304`).
  - `410` (JSON) for a retired ID, `404` (JSON) for an unknown or malformed one. Never HTML.
- [x] **List and details:** `GET /api/apps/:id/trails` returns `{ trails: [{ id, name, distance, elevationGain, signCount, updatedAt }], retired: [{ id, retiredAt }] }`. `GET /api/apps/:id/trails/:trailId/details` returns the trail's whole `.json`, signs included. Both are public, like the other lists, so `npm run snapshot` can find everything.
- [x] **Upload:** `PUT /api/apps/:id/trails/:trailId`, authenticated first, then `express.raw` with a 2 MB limit (`413` above it). It creates or replaces the trail, honors `X-Expected-Version` if sent, and refuses a retired ID with `409` ("retired IDs are never reused").
  - Parse with `fast-xml-parser` (5.12), with entity processing off and DOCTYPEs refused (no XML entity tricks). Refuse (`400`) anything that isn't GPX 1.1 or 1.0 (TrekPoint reads both) with at least one `<trk>`, `<rte>`, or `<wpt>` with valid coordinates. Store the original bytes as they are (TrekPoint's `trekpoint:color` extension survives).
  - Replacing a trail keeps its signs and `createdAt`.
  - Then `refreshSiteFiles(…)`, so the share page and sitemap update.
- [x] **Signs:** `PUT /api/apps/:id/trails/:trailId/signs` (authenticated, JSON through `parse`, `X-Expected-Version` honored) takes the whole list: `[{ id, label, note?, retiredAt? }]`, at most 50 per trail. The server sets `addedAt`. A printed sign can't be taken back, so the server refuses (`400`) a list that drops an existing sign or un-retires one. Retiring a sign keeps its past counts, and its later scans count as `other`.
- [x] **Retire:** `DELETE /api/apps/:id/trails/:trailId` (authenticated) deletes the GPX and its `.json`, adds the ID to `retired-trails.json`, and refreshes the site files. There's no un-retire route; fix a mistake by editing `retired-trails.json` on the server.
- [x] **Tests** (`test/trails.test.ts`, 15 tests, done November 21, 2026): headers and `304`; `404` / `410` / malformed (including `..` and 65-character IDs); upload auth, size limit, non-GPX and empty GPX refused, replace (signs kept), retired ID refused; signs (auth, validation, can't drop or un-retire, the limit, version conflicts); list and details contents; `GET /api/apps` lists `features` and still works with a `trails/` folder present.

### 2. Backend: scan counter (S)

- [x] On each counted trail `GET` (see Decisions), after the response is sent, add 1 to `data/apps/<appId>/scans/<yyyy-mm>.json` at `{ "<yyyy-mm-dd>": { "<trailId>": { "<sign>": n } } }`. Days are in America/Denver. The sign is the request's `s` if it's one of the trail's active signs, `other` if it's anything else, and `-` if there's none. A failed count is logged, never an error for the visitor. `other` is now refused as a sign ID, and a month file that can't be read is never written over (its counts are dropped and logged). Shutdown waits for pending counts.
- [x] `GET /api/apps/:id/scans?from=yyyy-mm&to=yyyy-mm` (authenticated, at most 24 months, both default to this month) returns `{ from, to, days: { "<yyyy-mm-dd>": { "<trailId>": { "<sign>": n } } } }` for those months, with missing months left out, and `Cache-Control: private, no-store`.
- [x] Tests (`test/scans.test.ts`, 6 tests, done November 21, 2026): counts by day, trail, and sign (including `304`s and IDs like `constructor`); unknown, retired, array, and missing `s`; nothing counted for `HEAD`, `404`, and `410`; Denver days across month ends and daylight time; the read's auth, defaults, and range checks; unreadable and odd month files.
- Scans aren't public, so `npm run snapshot` (GETs without the key) doesn't save them. They're only on the server and in its backups.

### 3. Backend: share pages with the App Store tags (S)

- [x] A small table in code of each app's App Store details (TrekPoint: `6743042859`, App Clip `com.mazjap.TrekPoint.Clip`): `src/lib/appCatalog.ts`, from step 1, now with `appleItunesApp()` and a `projectId` (the trail pages' preview image is that project's hero image).
- [x] `sharePage` gains an optional `apple-itunes-app` tag, escaped like the rest:
  - TrekPoint's support and privacy pages get `app-id=6743042859`.
  - Each trail page (`/apps/trekpoint/t/<id>`) gets `app-id=6743042859, app-clip-bundle-id=com.mazjap.TrekPoint.Clip, app-clip-display=card`, plus its own title and description from the trail's `.json`. The description is the stats in miles and feet ("7.4 mi with 4,790 ft of climbing.") followed by the GPX's description.
  - No other page gets either tag.
- [x] Trail pages go in the sitemap. Retired trails' share pages are removed by the existing cleanup. Sign changes don't rewrite the site files (signs aren't on the page).
- [x] Tests (3 more in `test/site.test.ts`, done November 21, 2026): the tags appear on exactly those pages; a trail name and description with `<`, `"`, or `&` are escaped; replacing a trail updates its page; retiring removes the page and its sitemap entry; the stats wording.
- The trail pages aren't served until step 6 adds `apps/<id>/t/<trailId>` to the `.htaccess` share-page rule.

### 4. Frontend: the trail page (M)

- [x] Route `/apps/:appId/t/:trailId` → a lazy-loaded `TrailPage`, loaded with `useResource`. `api.ts` gains `api.trails.gpx(appId, trailId, sign, signal)`, which returns text and passes the page's `?s=` along so browser scans are counted too. **Download GPX** saves the copy already loaded, so it isn't another scan.
- [x] `src/lib/gpx.ts`: parse with `DOMParser` into paths (`trk`/`rte`, name, description, points with elevation, color) and markers (`wpt`, name, description, type). Distance and gain use the server's rules, checked by a test that runs both parsers. Colors and marker categories follow TrekPoint's `PathColor` and `MarkerCategory`, including its fallbacks.
- [x] The page: name and description, a map (`TrailMap`, lazy-loaded; now Mapbox GL JS 3.34.2 with TrekPoint's styles) with each path in its TrekPoint color (with a dark outline, so white paths show) and the markers by category, distance and climbing in miles and feet, a text list of the markers, **Download GPX**, and Apple's official App Store badge (loaded from Apple's marketing tools, black or white by theme) linking to `https://apps.apple.com/app/id6743042859`.
  - `404` / `410`: "This trail isn't available", with the App Store badge and a support link. Other failures: `LoadErrorMessage`.
  - `useDocumentTitle`, the site's light and dark tokens, reduced motion respected (no map animations).
- [x] Tests (done November 21, 2026): `src/lib/gpx.test.ts` (7: TrekPoint's export, matching the server, colors, routes and GPX 1.0, missing elevation, non-GPX, categories, formatting) and `src/pages/TrailPage.test.tsx` (7: loaded with one request carrying `s`, download without a second request, `404`, `410`, error and retry, a non-GPX response, an app without trails). CI's frontend job now installs the backend's dependencies for the parser comparison.
- Checked in a browser (desktop dark, phone light) against a scratch backend with a TrekPoint screenshot trail: map, markers, badge, unavailable page, and the scan counts.
- The badge images and the map come from Apple's and Mapbox's servers, so visitors' browsers contact them. Self-hosting the badge is an option if that matters; the map can't be.
- The copy under "Follow it in TrekPoint" ("Add it to the app to see it on the map along with your location.") and on the unavailable page are placeholders; adjust them to how TrekPoint describes itself.

### 5. Folio: trails, signs, and scans (L)

Done November 21, 2026, in Folio's repository (`005eb1e`; your uncommitted settings changes there were left alone). The details are in Folio's `DEVDOC.md`, "Trails, signs, and scans".

- [x] **Models and networking:** `Trail.swift` models, `AppSummary.features` (`[]` from older servers), `TrailsRepository` plus `TestTrailsRepository`, `URLProcessor.putFile` (the GPX as the body) and `authorizedGet` (scans), `APIError.gone` for `410`, and the trail and sign rules in `ContentRules`. GPX downloads send `X-Count-Scan: no`.
- [x] **GPX parsing:** `GPXFile` (`XMLParser`) with the server's rules and numbers, including TrekPoint's colors and marker categories.
- [x] **Getting GPX files in:** the file picker (`NSOpenPanel` on macOS, `.fileImporter` on iOS), drag and drop on macOS (onto the Trails section or the Add Trail sheet), and **Open in Folio** (`com.topografix.gpx` imported and declared as a document type; `OpenedGPXView` picks the app).
- [x] **Trails section** in the app's screen for apps with the `trails` feature: trails with distance, climbing, and sign count, **Add Trail…**, **Scans**, and the retired IDs.
- [x] **New trail and replacing one:** MapKit preview, stats, problems, an ID suggested from the name and checked against existing and retired IDs; replacing shows old and new stats and sends the version.
- [x] **Trail screen:** map, stats, printed link (Copy), **Open in Browser**, signs, the last 30 days of scans, **Replace GPX File…**, and **Retire Trail…** with the planned confirmation.
- [x] **Signs and QR codes:** **Add Sign** (ID from the label, optional note), level-Q QR codes on Prod's address (never `www.`), with the Dev link shown separately for testing, a 2048 px PNG (Save on macOS, which made user-selected files read-write; Share on iOS), Copy Link, and retiring with a confirmation.
- [x] **Scans screen:** last 30 days, last 12 months, or any of the last 24 months; a Swift Charts bar chart; totals by trail and by sign with "No sign" and "Unknown or retired sign". It says when the API key is missing.
- [x] **Tests:** `GPXFileTests` (7), `TrailViewModelTests.swift` (upload 6, trail screen 8, models and QR 4 (the QR test decodes the PNG back to the link), scan totals 4), 3 more `URLProcessorTests`, and a UI test that opens a trail and the scans. All Folio unit tests pass on macOS and iOS (iPhone 18 Pro Max simulator), and all 4 UI tests on iOS.
- [x] **Docs:** Folio's `DEVDOC.md` and `CLAUDE.md`.
- Not done: the **Hikes tab** item above can reuse `GPXFile`, `TrailMapView`, and `TrailUploadViewModel`'s file handling.

### 6. Deployment files and tools (S)

- [x] `frontend/public/.well-known/apple-app-site-association` with the brief's JSON, so the frontend upload carries it. The build's `dist/` includes it.
- [x] `deploy/public_html.htaccess`: `ForceType application/json` for the file, and `apps/[a-z0-9-]+/t/[a-z0-9-]+` added to the share-page rule. Tested with a local Apache 2.4 (the Mac's own) in front of a scratch backend: the association file is `200` JSON with no redirect, trail pages get their share page (with `?s=` and a trailing slash), unknown or malformed trail IDs fall through to the app, and the existing rules still work.
- [x] `npm run smoke`: the association file (`200`, JSON, no redirect, under 128 KB, with `applinks` and `appclips`); a missing trail's GPX is `404` JSON; the banner tag is on TrekPoint's support page and not on `/`. With `-- --trail <id>`, also that trail's GPX, its caching headers, and the card tag on its page.
- [x] `npm run snapshot` saves the trails (GPX, `.json`, `retired-trails.json`) from the public list. `npm run check` reports trails whose `.json` or GPX is missing or that don't match, retired IDs that still have files, bad signs, and unreadable scan files (`src/lib/trailCheck.ts`).
- [x] **Added:** tools send `X-Count-Scan: no`, and the server doesn't count those downloads, so backups, smoke tests, and Folio don't inflate the scan totals.
- Tests (done November 21, 2026): `test/trailCheck.test.ts` (3), a snapshot test with trails that checks nothing was counted, and the opt-out in `test/scans.test.ts`. The smoke test and snapshot also ran against the Apache setup above.

### 7. Docs (S)

- [x] `backend/DEVDOC.md`: Trails, Signs, and Scans (storage, routes, status codes, the counter's rules, the opt-out header, the integrity checks, and a `curl` upload for testing before Folio has it). `frontend/DEVDOC.md`: the trail page and map. `DEPLOY.md`: the association file, keeping `.well-known/` on frontend uploads, a first-deploy checklist with Apple's CDN check and App Store Connect, and backups. `CLAUDE.md`: trails, scans, the new gitignored content, and the opt-out.
- [ ] A suggested sentence for TrekPoint's privacy policy is in **Decisions for you** below, for you to edit in Folio.

### 8. TrekPoint (iOS side, in its own repo)

- [ ] Send `TREKPOINT-NOTES.md` to the TrekPoint maintainer. It's ready: it opens with a checklist of what the app needs to do, then the edge cases and gotchas from steps 1–7. The brief in TrekPoint's repository wasn't changed (the notes list where it's out of date).
- [ ] Update the brief: the API path is `/api/apps/trekpoint/trails/<id>`, and the apps pass the invocation URL's `s` along on that request.
- [ ] App changes (the brief's "not part of the website work"): the new path, forwarding `s`, and an install prompt (`SKOverlay`) in the clip after a trail is added.

### Decisions for you

- [ ] **Deploy.** Everything is built and committed but not deployed; the order and checks are in `DEPLOY.md`, "TrekPoint trail links: the first deploy" (the backend needs **Run NPM Install** for its new dependency).
- [ ] **The trail page's wording:** "Add it to the app to see it on the map along with your location." under "Follow it in TrekPoint", and "You can still record your own trails in TrekPoint." on the unavailable page are placeholders (`frontend/src/pages/TrailPage.tsx`).
- [ ] **The App Store badge** is loaded from Apple's marketing tools, so visitors' browsers contact Apple (Mapbox does the same for the map). Self-hosting the badge would avoid that one; say if you want it.
- [ ] **Frontend `npm audit`:** 9 moderate advisories in ESLint's dev-only `minimatch`, from before this work. CI only fails on high. `npm audit fix` would update the ESLint packages; say if you want that done.
- [ ] **TrekPoint's privacy policy:** add something like this (you edit the policy in Folio), and check how long Namecheap keeps access logs:

  > **Trail links.** When you open a trail from a QR code or a link to jordan-christensen.com, the app (or the website) downloads that trail from jordan-christensen.com. Like any web server, it records your IP address in its access logs, which the host keeps for a limited time. The site also counts how many times each trail is opened each day, and from which sign, without storing anything about you or your device.

## Ideas (not planned yet)

Product suggestions from AUDIT.md that haven't been scheduled. The audit's advice: make the portfolio actionable (contact, flagship work) before adding authoring conveniences. Three of its other suggestions are already done: sharing metadata and static share pages, the integrity and health checks, and a safe authoring tool (Folio).

- **Contact and GitHub links on Home, plus a footer** (S): today contact details are only on app support pages and behind the console's `contact` command. Optionally add a résumé link.
- **Flagship project case studies** (M): one or two projects featured on Home with the role, the hard problem, design tradeoffs, screenshots or a demo, the outcome, and availability. Use concrete evidence and don't invent metrics.
- **Drafts and publish state** (L): today creating content publishes it immediately (Folio's drafts are local only). An unpublished state on the server would need draft detail pages and their media protected too, not just hidden from the lists.
- **Revisions and recoverable deletion** (M): keep previous versions of a record, and move deleted content (and its media) to a trash folder instead of removing it. `npm run snapshot` covers backups, not undo.
- **Series navigation and related content** (M): `series` is only a label today. Add part ordering, previous/next links within a series, and links between related posts and projects.
- **Blog reading aids** (S): a table of contents for long posts, and Copy buttons on code blocks if code-heavy posts warrant them. The RSS feed and heading links are done.
- **Search and filters** (M, when there's more content): search, and category and status filters for projects. With 12 projects and 3 posts, tag filtering is enough for now.
- **Larger image viewing** (S): a full-size viewer (lightbox) for gallery images, and captions shown under images. Gallery keyboard support and labels are done. Video stays URL-only.

## Testing and deploying (you)

Nothing below has been tested by hand yet. Folio's prerequisites (HEIC conversion, server error messages) are done, so it can all be tested now. Run the backend with `npm run dev` in `backend/`, and the frontend with `npm run dev` in `frontend/`.

### Backend (phases 1–2)

- [ ] Run `npm run check` in `backend/` and read the report. Locally it should show only three things:
  - The stale `projects/nav.json` (your staged `featured` change; `npm run regen` fixes it).
  - Two `hero.jpg` files missing from your local media copy.
  - Two unreferenced keyboard-build images.
- [ ] `curl localhost:3001/api/health` returns `{"status":"ok"}`. `curl localhost:3001/api/nope` returns a JSON 404.

### Folio against the local backend (phases 1–2)

Point Folio's Dev environment at `http://localhost:3001`.

- [ ] Edit and save **trekpoint**, **portfolio**, and **hailey60**. Their media have legacy names with spaces, so this is the most important check.
- [ ] Remove an image from one of those three and save, so the unused-file cleanup deletes a legacy-named file.
- [ ] Create, edit, and delete a project and a post. Also create a project with only the required fields.
- [ ] Clear a project's category, and clear a post's series and hero image (each should disappear, not show `null`).
- [ ] Backdate a post's `createdAt`, and check that the list order changes.
- [ ] Upload a phone photo taken sideways (it should be upright), a file with spaces or accents in its name (it should get a clean name), and an animated GIF.
- [ ] Upload a HEIC (an iPhone camera photo from Photos, and a `.heic` file on macOS). It should just work, and stay upright.
- [ ] Edit both app pages, and clear a contact URL.
- [ ] Try a bad slug and an empty title. They should be impossible, or show the server's message.

### Folio audit fixes

- [ ] **Settings:** existing URLs and keys still load. Typing a URL changes nothing until **Save**. `localhost:3001`, `http://example.com`, and `https://…/api` show a message. On macOS there's no Settings tab, and ⌘, opens Settings.
- [ ] **Old drafts:** if you had drafts before this change, opening that item asks "Keep this older draft?" once.
- [ ] **Environments:** with Dev's Projects list showing, switch to Prod: the list reloads. Open a post in Dev, switch to Prod in Settings, and Publish: it should refuse ("opened from Development").
- [ ] **Deleting from lists:** the context menu (and swipe on iOS) asks first, naming the environment.
- [ ] **Offline:** edit a post so it has a draft, stop the backend, and reopen it: it shows the draft with a banner and can't be published. Start the backend and click **Try Again**: the draft stays, and Publish works. Without a draft, a failed load shows "Couldn't Load This Post" instead of an empty form.
- [ ] **Saving while typing:** against a slow server (or with a big hero image), keep typing after Publish: what you typed afterwards stays, as a draft.
- [ ] **Gallery:** drag an image onto the one below it (they swap) and onto the last one (it moves to the end). Try Move Up/Down in the row's context menu, and with VoiceOver's actions.
- [ ] **Uploads:** insert an image, delete its markdown, and Publish: the file is deleted from `public_html/media`. On a new post, the slug field locks as soon as the upload starts.
- [ ] **Privacy policy date:** the picker shows the stored date. Pick a date in the evening (Denver time) and save: the stored `lastUpdated` is the day you picked, and the site shows the same day.
- [ ] **Previews:** the Preview toggle works for project descriptions and both app pages.
- [ ] **iOS:** the editor text follows Dynamic Type (Settings → Accessibility → Larger Text), and the toolbar buttons are easy to tap.
- [ ] **⌘⌫ in the editor (macOS):** check whether ⌘⌫ (delete to the start of the line) in the markdown editor opens the Delete dialog instead, since Delete Post uses that shortcut. It wasn't changed; pick a different shortcut if it does.
- [ ] **Thumbnails:** list and gallery thumbnails show for both older images (before `npm run media:derive` gives them smaller copies) and newer ones.

### Frontend (phase 3)

With both dev servers running, open `http://localhost:5173`.

- [ ] Click through every project, post, and app page (privacy and support for `trekpoint`, `numbase`, and `flask-master`). Everything should look as before.
- [ ] On a project with several images (like trekpoint), select the last image, then open a project with fewer images from the sidebar. It should show that project's first image.
- [ ] Click quickly between several projects in the sidebar. The heading should always match the URL.
- [ ] Open `/projects/nope` and `/blog/nope`: you should see "cannot find … in scope" with a link back, not a redirect.
- [ ] Stop the backend and open a project: you should see "couldn't load this project". Start the backend and click **Try Again**.
- [ ] Open an app page: the requested page should appear without waiting for the other.
- [ ] Toggle dark mode on the new error and not-found screens.

### November 25 batch: scroll minimap (#1, #2, #4)

At 1280 px or wider unless noted.

- [ ] Open a post with several images (keyboard-build) and scroll down the first time: the bars should not shift or resize, and the page itself should not jump as you reach each image.
- [ ] At phone width (below 1280 px), load a long post with devtools Network open: its images should not download until you scroll near them.
- [ ] Drag the blue indicator: the page follows, and the spot you grabbed stays under the pointer. Letting go doesn't jump. Click elsewhere in the minimap: that spot is centered. Try a touch screen or trackpad too.
- [ ] Headings show their text, images show a box with a picture icon (the real image on hover), code shows lines (green for comment-only lines). Hover a heading or image (away from the indicator) for the larger preview, and click one to scroll to it. Check light and dark themes, and with reduce motion on.
- [ ] The console's `>_` button sits left of the scroll minimap on project and post pages from 1280 px up (and its floating panel lines up with it), and back in the corner on other pages, below 1280 px, and after navigating from a detail page to a list.

### Frontend (phases 4–5)

- [ ] Switch to light mode: muted text, links, the status colors, and inline code should be darker and still look right. Dark mode should look as before.
- [ ] Keyboard only on `/projects`:
  - The first Tab shows "Skip to content".
  - Tab reaches each card (a ring around it), and Enter opens it.
  - Open the console with Enter on `>_`, and check that Shift+Tab leaves it and Escape returns to `>_`.
- [ ] Press ⌘R on any page: it should reload. ⌘B and ⌘⇧K still show the toasts, but not while typing in the console.
- [ ] Narrow the window below 1024 px:
  - App pages show Privacy/Support tabs.
  - Project and post pages show "← All projects/posts".
  - At phone width, nothing scrolls sideways.
- [ ] In a post or project with Markdown:
  - Internal links stay in the tab and don't flash.
  - External links open a new tab.
  - Hovering a heading shows `#`.
  - Wide tables scroll.
- [ ] Turn on Reduce Motion (System Settings → Accessibility → Display): the home page shows the name without typing it out, and nothing blinks or slides.
- [ ] Check the tab titles on a few pages ("TrekPoint · Jordan Christensen", and so on).

### October 31 batch (conflicts, media cleanup, app list, fresh lists)

Deploy the backend before using the new Folio against Prod: the old server ignores the version header, but it has no `GET /api/apps`, so Folio's Apps tab shows "Couldn't Load Apps" there. The new server works with the old Folio (its writes are just unconditional).

- [ ] **Backend:** after deploying, `npm run smoke -- https://jordan-christensen.com` shows `app list` as PASS with every app.
- [ ] **Fresh lists (site):** open `/projects` in a browser tab, publish a change from Folio, then switch back to the tab: the change appears within a second or two without reloading. With the backend stopped, switching back keeps the list on screen.
- [ ] **Conflicts (Folio, against Dev):** open the same post in two windows (or on the Mac and an iPhone). Publish an edit in one, then edit and Publish in the other: it asks "This post changed since your draft was saved". **Keep Draft** then Publish saves yours; **Discard Draft** shows the other edit. Try a project and a support page too.
- [ ] **Delete conflicts:** edit a post in one window, then delete it from the other window's list without reloading: it refuses, explains, and reloads the list.
- [ ] **Two new posts at once:** open New Post in two windows and type different titles. Close both, open New Post twice: each draft comes back.
- [ ] **Apps tab:** it lists every app on Dev (and on Prod, after the deploy), with its pages. Add an app, create its privacy policy, and go back: it's listed. Add one and go back without creating a page: it's gone after a refresh.
- [ ] **Media in use:** embed one post's image in another post (copy its `/media/…` path into the Markdown). Remove it from the first post and Publish: no cleanup error, and the image still shows in the second post. Then delete the first post: its folder keeps only that image (`ls public_html/media/posts/<id>`).
- [ ] **Retried creates:** nothing to do by hand; it's covered by tests.
- [ ] **Folio on iPhone against the Mac's dev server:** with `npm run dev` running in `backend/`, set Dev to `http://Jordans-Mac-Studio.local:3001` and save. Allow local network access when iOS asks (and incoming connections for `node` if macOS asks), then check that the lists load and a save works. Also try the Mac's IP (`ipconfig getifaddr en0`): Folio accepts it, but I couldn't confirm that iOS's transport security allows plain IP addresses, so if it fails, use the `.local` name.
- [ ] **UI tests on macOS:** run `FolioUITests` once from Xcode on My Mac and allow it to control the computer (it times out until then).
- [ ] **Folio CI:** after the next push to `Folio-App`, check the Actions run. The `macos-26` runner's Xcode and simulator names are the likely things to adjust.

### November 25 batch (GitHub issues)

- [ ] **Project card minimap (#5):** on `/projects`, cards with a hero image (TrekPoint, this portfolio, Flask Master) show no minimap. A code project with no image, or whose image fails to load (SwiftNES), shows the `.swift` placeholder and the minimap, with its star on the left if featured. Check light and dark.
- [ ] **Decision: SwiftNES's hero image.** Its `heroImage` is `/media/projects/nes-emulator/hero.jpg`, which returns 404 on the live site (and in the local copy). The card's fallback covers it for now. The project's detail page (`ProjectDetail.tsx`, which shows `heroImage` when there's no media) also still requests the missing file; it renders nothing visible (empty `alt`), but it's another reason to fix the data. Either upload a hero in Folio or clear the field.

### Deploy (phases 1–5 together)

Deployed October 29, 2026. Checked items were confirmed against the live site with read-only requests (`npm run smoke` passed every required check).

- [x] Check the host's Node version first: sharp 0.35 needs 20.9 or later.
- [x] Merge `deploy/public_html.htaccess` into the live `~/public_html/.htaccess`: the share-page rule and caching headers are live (HTML `no-cache`, `/assets` immutable). The www→bare redirect wasn't added, so both hosts still serve the site.
- [x] **Backend:** `npm run build`, then upload `dist/` contents, `package.json`, and `package-lock.json` to `~/backend-server/`. Press **Run NPM Install** on the app's cPanel page, and restart.
- [x] **Frontend:** `npm run build`, then upload `dist/` contents to `public_html/`. Then restart the backend again (or run `node scripts/regenerate.js`), so the share pages use the new `index.html`.
- [x] Once: run `node scripts/derive-media.js` in `~/backend-server`, to create the smaller sizes for existing images. (148 files for 74 images.)
  - On the server, first enter the app's Node environment: `source ~/nodevenv/backend-server/22/bin/activate && cd ~/backend-server` (the command at the top of cPanel's Setup Node.js App page). Node isn't on the normal `PATH`. Don't run `npm ci` there; use the page's **Run NPM Install** button.
- [x] The first start replaces the old hand-written `public_html/sitemap.xml` (it lists `www.` URLs from the previous site), and the new `robots.txt` points at it. The old one is saved in the October 29 content snapshot (`~/Developer/portfolio-backups/2026-10-29-live/`).
- [x] Run `npm run smoke -- https://jordan-christensen.com` from `backend/`. Everything passed; the one WARN (no smaller image sizes) goes away after `derive-media`.
- [x] Run `node scripts/check.js` in `~/backend-server`. It found:
  - a stale `projects/nav.json`, written by the old code before nav included `featured`: fixed with `node scripts/regenerate.js` on the server;
  - the two missing heroes below (the only warnings left);
  - two unused keyboard-build images and their new sizes: deleted.

  The smoke test now passes with no warnings.
- [ ] **Re-upload two hero images in Folio:** SwiftNES (`/media/projects/nes-emulator/hero.jpg`) and the SwiftUI Coordinator post (`/media/posts/swiftui-coordinator/hero.jpg`) point at files that aren't on the server, so they show broken images on the live site.
- [ ] After deploying (the old app link redirect already passed the smoke test):
  - Paste a project URL into iMessage or Slack and check the preview.
  - Do one Folio edit and one upload against Prod.
- [ ] Find out what Namecheap's backups (JetBackup or whatever the plan includes) cover, and how often. They should include `~/data/` and `public_html/media/`.

### SwiftNES embed

- [ ] **Add it in Folio:** put `![SwiftNES]` on a line of its own in the SwiftNES project's content (live, after deploying).
- [ ] **Try it locally** with a scratch copy of a project containing `![SwiftNES]`: Run BrickBreaker with sound, keys after clicking the screen (and that arrows scroll the page when it isn't focused), P to pause, mute (remembered after a reload), Reset, full screen, opening and dropping your own `.nes` (Donkey Kong), a gamepad, and the touch controls on an iPhone. Scroll it out of view: it should stop and go quiet.
- [ ] **Try the emulator's settings** (the gear in its title bar): add and remove keys (and that a key added to one button leaves the other), keys still working after a reload, Restore default keys, Reset all settings (everything back to the default, sound unmuted), settings still there after closing the tab and coming back, Escape and clicking outside closing it (a running game pauses while it's open and resumes after), the volume slider while playing (and that it unmutes), Swap A and B on a gamepad, scanlines and smooth pixels (also in full screen, where the picture should now fill the height without stretching), and the panel fitting on an iPhone.
- [ ] **Deploy:** upload the new frontend build (its `/assets` now include `swiftnes-*.wasm`), then paste the `.htaccess` changes. Check with `curl -sI https://jordan-christensen.com/assets/swiftnes-<hash>.wasm` that it says `Content-Type: application/wasm` and, with `-H 'Accept-Encoding: gzip'`, that it's compressed.

### TrekPoint trail links (after it's built)

- [ ] **Folio's Dev test links:** set Dev's address to the Vite server (`http://<name>.local:5173`, which passes `/api` to the backend), so a sign's test link opens the trail page. With Dev on the backend alone (`:3001`), uploads and scans work but the link shows Express's 404.
- [ ] **Open in Folio:** check Folio appears for a `.gpx` file in TrekPoint's share sheet and in Files on iPhone, and under Open With in Finder. TrekPoint has to share the export as a `.gpx` file (not as text) for that.
- [ ] **Folio against the dev backend:** export a trail from TrekPoint and use **Open in Folio** on the iPhone, and the file picker and drag and drop on the Mac. Check the preview, upload it, replace it with an edited export, add a sign, and export its QR code (print one to check it scans from a few feet away). Retire a test trail and a test sign, and check the confirmations.
- [ ] **The trail page in Safari on an iPhone:** the map pans and pinches without trapping the page's scrolling, the markers' tooltips open on tap, and **Download GPX** saves `<id>.gpx` (or offers to open it in TrekPoint).
- [ ] **The map with Mapbox:** restart `npm run dev` first (it keeps a stale copy of the new `mapbox-gl` package and reads `frontend/.env.local` at startup). On a trail page: your style without its contour lines (in both Map and Satellite), the Map/Satellite toggle, a marker's popup, ⌘-scroll to zoom, and two-finger panning on an iPhone.
- [ ] **The trail page locally:** scan the printed test code's Dev link (or open `/apps/trekpoint/t/<id>?s=<sign>`) on an iPhone and a desktop browser: map, stats, markers, Download GPX, App Store badge. Then check that Folio's Scans screen shows the visit under that sign. A made-up ID and a retired one show "This trail isn't available".
- [ ] **Deploy:** backend first (new dependency, so press **Run NPM Install**), then the frontend (check that `~/public_html/.well-known/apple-app-site-association` arrived, next to whatever AutoSSL keeps in `.well-known/`), then the `.htaccess` changes, then restart for the share pages.
- [ ] **Check the live site:** `npm run smoke -- https://jordan-christensen.com --trail <id>`, the `curl` checks in the brief, and Apple's CDN copy (`https://app-site-association.cdn-apple.com/a/v1/jordan-christensen.com`, up to a day behind).
- [ ] **App Store Connect:** register the advanced App Clip experience for `https://jordan-christensen.com/apps/trekpoint/t/`.
- [ ] **Privacy policy:** update TrekPoint's in Folio before the app version ships. Check how long Namecheap keeps access logs.
- [ ] **At a trailhead:** scan a test code where the sign will go, to check the signal is enough for the App Clip and the trail.
