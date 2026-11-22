# Backend Developer Documentation

## Motivation

This backend exists to serve a personal portfolio website with full content-management capability via a simple REST API — no CMS, no database, no cloud service. The philosophy is deliberate minimalism: content lives as JSON files on disk, media lives as WebP images in a static directory, and the server is a thin Express layer that reads and writes those files.

The deployment target is **cPanel shared hosting (Namecheap)** running Phusion Passenger with Node.js. This rules out Docker, managed databases, background workers, and anything requiring root access. Every architectural choice was made with that constraint in mind.

---

## Tech Stack

- **Runtime**: Node.js (ESM, `"type": "module"`)
- **Runtime version**: Node.js 20.9 or later (required by `sharp` 0.35)
- **Framework**: Express 4 (4.22.3+, which pulls in the patched body-parser 1.20.9)
- **Language**: TypeScript 5 with `NodeNext` module resolution
- **Image processing**: `sharp` 0.35.5+ (WebP conversion, auto-orientation, metadata stripping)
- **File upload**: `multer` 2 (multipart/form-data → tmpdir)
- **Auth**: Bearer token via `API_SECRET` env var
- **Logging**: Custom buffered logger → `logs/app.log`

---

## Project Structure

```
backend/
├── src/
│   ├── app.ts                # createApp(): middleware and route mounting (no listen; tests use it)
│   ├── index.ts              # Entry point: startup checks, listen, graceful shutdown
│   ├── lib/
│   │   ├── bootstrap.ts      # Startup: create storage dirs, rebuild missing indexes, config warnings
│   │   ├── files.ts          # Path constants (env-overridable), readJSON, atomic writes, fileExists
│   │   ├── images.ts         # WebP conversion: bounded main image + 640/1280 px sizes
│   │   ├── lock.ts           # withLock(): serializes writes per content type
│   │   ├── logger.ts         # Buffered, rotating file logger
│   │   ├── paths.ts          # ID/filename rules, resolveInside(), safe media names
│   │   ├── references.ts     # Which content uses which media; item media cleanup on delete
│   │   ├── regenerate.ts     # Index/nav regeneration (skips and reports bad records)
│   │   ├── schemas.ts        # Request/record validation, update merging, reading time
│   │   ├── site.ts           # sitemap.xml, feed.xml, and share pages (_meta/*.html)
│   │   ├── types.ts          # The API contract (the frontend re-exports these types)
│   │   └── versions.ts       # Conditional writes (X-Expected-Version) and create retries
│   ├── middleware/
│   │   ├── auth.ts           # Bearer token authentication middleware
│   │   ├── errors.ts         # JSON 404 and error handler, CORS rejection, body limit
│   │   └── validateParams.ts # router.param validator (404 on GET, 400 on writes)
│   ├── routes/
│   │   ├── projects.ts       # CRUD for projects
│   │   ├── posts.ts          # CRUD for blog posts
│   │   ├── media.ts          # Media upload/delete
│   │   └── apps.ts           # App index, privacy policy + support pages for iOS apps
│   └── scripts/
│       ├── regenerate.ts     # npm run regen: rebuild indexes and site files, then exit
│       ├── check.ts          # npm run check: read-only integrity report
│       ├── derive-media.ts   # npm run media:derive: create missing 640/1280 px image sizes
│       ├── smoke.ts          # npm run smoke -- <url>: read-only checks against a deployed site
│       └── snapshot.ts       # npm run snapshot: back up the live content with GETs (lib/snapshot.ts)
├── test/                     # node:test + supertest (npm test); each file runs against temp dirs
├── data/
│   ├── projects/             # One JSON file per project + index.json + nav.json
│   ├── posts/                # One JSON file per post + index.json + nav.json
│   └── apps/
│       └── <appId>/          # privacy-policy.json and/or support.json
├── public_html/              # The web root (PUBLIC_DIR); locally only media and generated files
│   ├── media/                # Uploaded media (served statically by cPanel)
│   │   ├── projects/<id>/
│   │   └── posts/<id>/
│   ├── sitemap.xml           # Generated
│   ├── feed.xml              # Generated
│   └── _meta/                # Generated share pages
└── logs/
    ├── app.log               # Buffered log output
    └── app.log.1             # Previous log, after rotation at 5 MB
```

> **On cPanel**: Phusion Passenger requires a compiled entry point. TypeScript is compiled with `tsc` and the resulting JS files are extracted directly into `backend-server/` (there is no `dist/` folder in the repo). Passenger reads `backend-server/index.js`.

---

## Path Resolution

Path constants are defined in `src/lib/files.ts`. `import.meta.dirname` resolves to the directory of the compiled file at runtime. On the server, compiled files live at `backend-server/lib/`, so `../..` resolves to the home directory (`/home/micrjlbr/`). Locally, `../../` from `backend/src/lib/` lands at `backend/`.

| Constant | Default (relative to that root) | Override |
|----------|---------------------------------|----------|
| `dataDir` (`projects/`, `posts/`, `apps/`) | `data/` | `DATA_DIR` |
| `publicDir` (web root: sitemap, feed, share pages) | `public_html/` | `PUBLIC_DIR` |
| `mediaDir` | `$publicDir/media` | `MEDIA_DIR` |
| `siteUrl` (absolute URLs) | `https://jordan-christensen.com` | `SITE_URL` |

The values are read once, when `files.ts` is first imported, so the tests set the environment before importing anything from `src/`.

---

## Storage Model

There is no database. All content is stored as pretty-printed JSON files.

### Content files

Each piece of content has its own file, named by its `id`:
- `data/projects/my-project.json` → full `ProjectDetail` object
- `data/posts/my-post.json` → full `PostDetail` object
- `data/apps/<id>/privacy-policy.json` and `support.json`, an app's trails under `data/apps/<id>/trails/`, and its scan totals under `data/apps/<id>/scans/` (see Trails and Scans in the API reference)

### Index files

List endpoints (`GET /api/projects`, `GET /api/posts`) do **not** scan the filesystem on every request. Instead, they read pre-generated `index.json` files containing only the fields needed for list views (previews). These are regenerated whenever any content is created, updated, or deleted.

### Nav files

`nav.json` files contain an even smaller shape (just `id`, `title`, `status`, and for projects `featured`) for powering the sidebar navigator on the frontend.

### Regeneration

`src/lib/regenerate.ts` exports two functions:

- `regenerateProjects()` — scans `data/projects/*.json`, sorts featured projects first then by `updatedAt ?? createdAt` descending, writes `index.json` and `nav.json`
- `regeneratePosts()` — scans `data/posts/*.json`, sorts by `createdAt` descending, writes `index.json` and `nav.json`

Both are called automatically by every write route (POST, PUT, DELETE), and at startup when either file is missing or unreadable. They can also be triggered manually:

```bash
npm run regen   # runs src/scripts/regenerate.ts; exits with 1 if any file was skipped
```

One bad file doesn't block publishing. Each record is read separately. A file that isn't valid JSON, or lacks a field the lists use (`title`, `createdAt`, plus `tagline` and a valid `status` for projects, or `tags` and `readingTime` for posts), is **skipped and logged** at error level. Everything else is still listed. If *every* record fails, the existing `index.json` and `nav.json` are kept rather than replaced with empty lists. The filename is the record's ID (it's what `GET /:id` reads), so a record whose `id` field disagrees is listed under its filename, with a warning.

A write route only fails if the record itself couldn't be saved. If the save succeeds but regeneration then fails, the response is still a success, and the error is logged with a hint to run `npm run regen`. That way a retry can't hit "already exists" for content that was actually saved.

### Integrity check

```bash
npm run check   # read-only; exits with 1 if there are errors
```

`src/scripts/check.ts` reports:
- **Errors:** unreadable records, and records left out of the lists.
- **Warnings:**
  - Records that would fail today's validation, or whose `id` doesn't match the filename.
  - Out-of-date or missing `index.json`/`nav.json`.
  - Unexpected files in `data/apps`.
  - Media referenced by content but missing from the media directory.
- **Trails and scans** (`src/lib/trailCheck.ts`, for each app folder): errors for a trail with only its GPX or only its details, details or a GPX that can't be read, an unreadable `retired-trails.json` (every trail request would get `500`), and unreadable scan month files; warnings for details that don't match their GPX (re-upload to fix), invalid or repeated sign IDs, retired IDs whose files are still there, unexpected files, and trails on an app without the `trails` feature in `src/lib/appCatalog.ts`.
  - Leftover upload temp files.
- **Notes:** media files that no content references.

It never deletes anything. Use it before and after deploying, and before cleaning up media by hand.

### Writes and concurrency

- `writeJSON` writes a hidden temporary file (`.name.json.<random>.tmp`) in the same directory, then `rename`s it over the target. Readers always see a whole file, the old version or the new one.
- Every write route runs its read-merge-write-regenerate sequence inside `withLock('<projects|posts|apps|media>', …)` (scan counts use `scans`) (`src/lib/lock.ts`), so concurrent requests to one content type run one at a time and can't lose each other's changes.
- The lock is **in-process**. If Passenger ever runs more than one Node process for the site, two processes could still interleave writes: files stay whole, but the last writer wins. With one author (Folio), that's an accepted risk; a file lock would be the next step if it ever matters.

---

## Authentication

All write operations (POST, PUT, DELETE) require a `Bearer` token:

```
Authorization: Bearer <API_SECRET>
```

`API_SECRET` is read from the environment (`.env` file locally, an environment variable on cPanel's Setup Node.js App page in production). The `authenticate` middleware in `src/middleware/auth.ts` checks the header and returns 401 if missing or incorrect. GET routes are public, except the scan totals (`GET /api/apps/:id/scans`).

---

## IDs and Paths

Every ID becomes part of a filesystem path, so `src/lib/paths.ts` defines the rules and each router enforces them with `router.param` (`src/middleware/validateParams.ts`) before any handler runs:

- **Project and post IDs** (and the media `id`) must be slugs, `^[a-z0-9]+(-[a-z0-9]+)*$`, at most 100 characters, and not `index` or `nav` (those names belong to the generated files). This is the same format Folio's `slugified` produces.
- **App IDs** use the same slug format, but `index` and `nav` are allowed.
- **Media filenames** in the delete route must be a single name (letters, digits, `.`, `_`, `-`, with no separators or leading dot) ending in an image extension (`webp`, `jpg`, `jpeg`, `png`, `gif`, or `avif`).

An invalid route parameter returns **404** on a GET and **400** on a write. Because Express runs `router.param` before route middleware, an invalid ID on a write gets 400 even without a token. A create request (`POST`) with an invalid `id` in its body returns 400 with an explanation.

Paths are built with `resolveInside(root, ...segments)`, which throws if the result would land outside `root`. Use it, not `join`, for any path containing a request value.

---

## API Reference

### Authentication header (write routes and the scan totals)
```
Authorization: Bearer <API_SECRET>
```

### Write semantics and validation

Every write body is validated by `src/lib/schemas.ts` before anything is saved. Folio depends on these rules:

- **POST** creates. The required fields are listed per resource below. Missing optional fields get defaults (empty strings, empty arrays, `featured: false`, `createdAt`: now), so stored records always have the full shape the frontend expects.
- **PUT** is a merge (it behaves like PATCH): omitted fields keep their stored values, and `null` on an optional field (`category`, a post's `heroImage` or `series`, `contactUrl`, `contactText`) **removes** it. `null` on a required field is a 400.
- **Server-owned fields** (`id`, `updatedAt`, `readingTime`) are ignored if sent. The ID comes from the URL (or from the body on create) and can't be changed by PUT. **Unknown fields** are dropped and logged.
- `createdAt` is editable, so content can be backdated.
- **Conditional writes** (optional): see below. **Retried creates** get the stored record: see below.
- **Formats:**
  - `createdAt` is an ISO 8601 date-time (`2025-01-31T12:00:00Z`, with optional fractional seconds or offset). `lastUpdated` is a calendar date (`2025-01-31`).
  - URLs (`heroImage`, `media[].url`, link values, `contactUrl`) are a site-relative path starting with `/`, or an absolute URL. `http(s)` is accepted everywhere; `mailto:` is also accepted for links and `contactUrl`.
  - Paths may contain spaces, because older media have names like `1. Launch.webp`.
- **Limits:** title 200 characters, tagline 300, excerpt 1000, Markdown bodies 500,000, 50 tech-stack items, 30 tags, 20 links, 100 media items, and a 1 MB request body.

A validation failure returns 400 with every problem in one message, for example:
```json
{ "error": "Invalid project: title is required; status must be one of: active, in-progress, archived" }
```

### Conditional writes

So a save from one device can't silently overwrite a save from another, `PUT` and `DELETE` on projects, posts, and app pages accept an `X-Expected-Version` header (`src/lib/versions.ts`):

- A record's **version** is its `updatedAt`, or its `createdAt` if it has never been updated. App pages have no `createdAt`; they get `updatedAt` on every create and update, so only pages last saved before October 31, 2026 have no version.
- The client sends the version it loaded. If the stored record's version differs, the write is refused with **409** and the current record:
  ```json
  { "error": "This post was changed on the server (at 2026-10-31T18:02:11.482Z) after you opened it. Reload it to see the current version.", "current": { "id": "my-post", … } }
  ```
  A record with no version counts as changed when a version is sent.
- A value with fractional seconds is compared to the millisecond. One without (Swift's `.iso8601` coding strategy drops them) is compared to the second, so `2026-10-31T18:02:11Z` matches `2026-10-31T18:02:11.482Z`. Two saves within the same second can't be told apart that way.
- The comparison runs inside the write's `withLock`, so it can't race another write in the same process.
- Without the header, writes are unconditional, as before. A header that isn't an ISO 8601 date-time gets 400.

### Retrying a create

If a create was saved but its response was lost, the client's retry used to get 409. Now a `POST` for an ID that already exists returns **200** with the stored record when the request would have created exactly that record: every schema field (with defaults filled in) matches what's stored, except `createdAt` when the request left it out (its default is "now"). Anything else, including a record edited since, is still a 409. There's no idempotency key, so two identical creates from different places look the same, which is harmless: they'd have made the same record.

### Errors

Every error response is JSON, `{ "error": "<message>" }`, without stack traces (server errors are logged with theirs):
- `400`: malformed JSON, a body that isn't an object, invalid fields, or an invalid ID on a write.
- `401`: a missing or wrong token.
- `403`: a request from an origin that isn't in the CORS allowlist.
- `404`: unknown routes, missing content, and invalid IDs on GET.
- `409`: it already exists (a create), the record changed since the version the client sent (a conditional write; the body has `current`), or a media file is still in use (a media delete; the body has `usedBy`).
- `413`: the body is over 1 MB.
- `415`: an unsupported image format.
- `500`: anything unexpected.

### Health — `GET /api/health`

Returns `200 {"status":"ok"}` when every storage directory is readable and writable, and `503` otherwise. It reveals nothing else, so it's safe for uptime monitors.

---

### Projects — `/api/projects`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/projects` | — | List all projects (preview shape) |
| GET | `/api/projects/nav` | — | List all projects (nav shape: id, title, status, featured) |
| GET | `/api/projects/:id` | — | Fetch full project detail |
| POST | `/api/projects` | ✓ | Create a new project (requires `id`, `title`, `tagline`, `status`) |
| PUT | `/api/projects/:id` | ✓ | Update a project (merges with existing, sets `updatedAt`) |
| DELETE | `/api/projects/:id` | ✓ | Delete a project and its unused media |

**`ProjectDetail` shape:**
```json
{
  "id": "my-project",
  "title": "My Project",
  "tagline": "A short one-liner",
  "description": "Markdown content for the detail page",
  "heroImage": "/media/projects/my-project/hero.webp",
  "category": "iOS App",
  "status": "active",
  "featured": true,
  "techStack": ["Swift", "SwiftUI", "CloudKit"],
  "links": { "GitHub": "https://...", "App Store": "https://..." },
  "media": [
    { "type": "image", "url": "/media/projects/my-project/screen1.webp", "caption": "Main screen" }
  ],
  "createdAt": "2025-01-01T00:00:00.000Z",
  "updatedAt": "2025-06-01T00:00:00.000Z"
}
```

`status` must be one of: `"active"` | `"in-progress"` | `"archived"`.

**`ProjectPreview`** (returned by list endpoint) omits `description`, `media`, `techStack`, `links`.

**`ProjectNav`** (returned by nav endpoint) contains only `id`, `title`, `status`, `featured`.

**Deleting** a project or post also deletes its media folder (`media/projects/<id>/`), in the `media` lock after the record is gone (`deleteUnusedItemMedia` in `src/lib/references.ts`). Files that other content still uses are kept, with a warning in the log, since deleting them would break that page; the folder stays while they're there. A failed cleanup is logged and doesn't fail the request.

---

### Posts — `/api/posts`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/posts` | — | List all posts (preview shape) |
| GET | `/api/posts/nav` | — | List all posts (nav shape) |
| GET | `/api/posts/:id` | — | Fetch full post detail |
| POST | `/api/posts` | ✓ | Create a new post (requires `id`, `title`; `readingTime` auto-calculated) |
| PUT | `/api/posts/:id` | ✓ | Update a post (merges, sets `updatedAt`, recalculates `readingTime`) |
| DELETE | `/api/posts/:id` | ✓ | Delete a post and its unused media |

**`PostDetail` shape:**
```json
{
  "id": "my-post",
  "title": "My Post",
  "excerpt": "A short summary shown in list views",
  "content": "Full markdown body",
  "heroImage": "/media/posts/my-post/hero.webp",
  "tags": ["Swift", "Tutorial"],
  "series": "Building in Public",
  "readingTime": 4,
  "createdAt": "2025-01-01T00:00:00.000Z",
  "updatedAt": "2025-06-01T00:00:00.000Z"
}
```

`readingTime` is computed server-side at 200 words/minute on every create and update. A `readingTime` sent by the client is ignored.

**`PostNav`** contains `id`, `title`, `tags`, `createdAt`, `series`.

---

### Media — `/api/media`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/media/upload` | ✓ | Upload and convert an image to WebP |
| DELETE | `/api/media/:context/:id/:filename` | ✓ | Delete a media file |

**Upload** is `multipart/form-data` with these fields:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `file` | File | ✓ | The image file |
| `context` | string | ✓ | `"projects"` or `"posts"` |
| `id` | string | ✓ | The project/post id (determines subfolder) |
| `overwrite` | string | — | `"true"` to replace an existing file |

Accepted formats: JPEG, PNG, WebP, GIF, and AVIF. Maximum size: 25 MB, at most 100 megapixels, and at most 500 animation frames.

- The client's MIME type is only a first filter. The server then reads the file itself, and returns 400 if it isn't a readable image or 415 if the format isn't supported.
- **HEIC isn't supported:** the prebuilt `sharp` binaries can read a HEIC file's dimensions but can't decode HEVC, so HEIC uploads get a 415 asking for JPEG or PNG. Folio should convert HEIC before uploading.
- Videos aren't uploaded. A `video` media item's `url` points to wherever the video is hosted.

All uploads are converted to WebP at 85% quality using `sharp`. The EXIF orientation is applied (the pixels are rotated) before metadata is stripped, so phone photos come out upright. Animated GIFs and animated WebPs keep their animation (detected from the file, not the MIME type).

Conversions run one at a time, behind the `media` lock (`src/lib/images.ts`):

- **Main image:** `name.webp`, at most 2560 px on its longest side. It's never enlarged, and the original upload isn't kept.
- **Smaller sizes:** `name.w640.webp` and `name.w1280.webp`, by width. The frontend uses them in `srcset`, for cards, thumbnails, and phones. They're also never enlarged, so a small image's "1280" file is just its own size.
- **Staging:** every file is written to a hidden temporary file beside its destination. Nothing is renamed into place until all of them succeeded, and the smaller sizes go first, so a failed conversion (or a failed overwrite) never leaves a damaged or partial set.
- **Deleting:** deleting `name.webp` through the API also deletes its smaller sizes.
- **Older images:** `npm run media:derive` (on the server, `node scripts/derive-media.js`) creates any missing sizes. It never changes originals. Until it runs, the frontend falls back to the full image.

The output filename is made URL-safe from the original name: the extension is replaced with `.webp`, accents are removed, any run of characters other than letters, digits, `_`, and `-` becomes a single `-`, and case is kept. For example, `Screenshot 2026-10-29 at 1.05.33 PM.jpg` becomes `Screenshot-2026-10-29-at-1-05-33-PM.webp`, and `4D7E28F0-….heic` becomes `4D7E28F0-….webp`. A name with no letters or digits returns 400. Multer reads filenames as UTF-8 (`defParamCharset: 'utf8'`). Always use the `url` in the response rather than predicting the name.

Files are stored at `public_html/media/<context>/<id>/<filename>.webp` (plus `.w640.webp` and `.w1280.webp`).

Successful response:
```json
{ "url": "/media/projects/my-project/hero.webp" }
```

Returns `409 Conflict` if the file already exists and `overwrite` is not `"true"`.

**Delete** removes the file, and for a main image its smaller sizes. It's refused with **409** while any content uses the file or one of its sizes, so a cleanup in one item can't break another item's page:
```json
{ "error": "This file is still used by post \"hello\". Remove it from there first.", "usedBy": ["post \"hello\""] }
```
"Uses" is deliberately broad (`findUsers` in `src/lib/references.ts`): any string in any project, post, or app page that contains the file's path, as is or percent-encoded. That covers hero images, galleries, Markdown (including `<…>` links with spaces), absolute URLs, and fields added later. A file that isn't valid JSON is searched as text. The check reads every record, without the content locks, so a save that adds a reference at the same moment as the delete could still lose; with one author that's accepted.

---

### Apps — `/api/apps`

For hosting privacy policy and support pages for iOS/macOS apps submitted to the App Store. These pages are publicly browsable at `/apps/:appId/privacy-policy` and `/apps/:appId/support` on the frontend.

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/apps` | — | List apps and which pages they have |
| GET | `/api/apps/:id/privacy-policy` | — | Fetch privacy policy |
| POST | `/api/apps/:id/privacy-policy` | ✓ | Create privacy policy (requires `appName`, `lastUpdated`, `content`) |
| PUT | `/api/apps/:id/privacy-policy` | ✓ | Update privacy policy (merges) |
| DELETE | `/api/apps/:id/privacy-policy` | ✓ | Delete privacy policy |
| GET | `/api/apps/:id/support` | — | Fetch support page |
| POST | `/api/apps/:id/support` | ✓ | Create support page (requires `appName`, `version`, `content`) |
| PUT | `/api/apps/:id/support` | ✓ | Update support page (merges) |
| DELETE | `/api/apps/:id/support` | ✓ | Delete support page |

**`AppPrivacyPolicy` shape:**
```json
{
  "id": "myapp",
  "appName": "My App",
  "lastUpdated": "2025-01-01",
  "content": "Markdown body",
  "contactUrl": "https://...",
  "contactText": "Visit support site",
  "updatedAt": "2026-10-31T18:02:11.482Z"
}
```

**`AppSupport` shape:**
```json
{
  "id": "myapp",
  "appName": "My App",
  "version": "1.2",
  "subtitle": "Free text subtitle shown below the heading",
  "content": "Markdown body",
  "contactUrl": "https://...",
  "contactText": "Visit support site",
  "updatedAt": "2026-10-31T18:02:11.482Z"
}
```

`updatedAt` is server-owned: set on every create and update, and ignored if sent. Pages last saved before October 31, 2026 don't have it.

Files are stored at `data/apps/<id>/privacy-policy.json` and `data/apps/<id>/support.json`. There are no index or nav files. The site reaches these pages only by URL.

**`GET /api/apps`** lists the apps (for Folio and `npm run snapshot`), read from the folders on each request, sorted by ID. Folders whose names aren't valid app IDs, and folders without either page, are left out:
```json
[{ "id": "trekpoint", "appName": "TrekPoint", "pages": ["privacy-policy", "support"], "features": ["trails"] }]
```
`appName` comes from the privacy policy, else the support page, else the ID (when the page can't be read). `features` comes from the app table in `src/lib/appCatalog.ts` (which also holds App Store IDs), and is empty for most apps. `trails` means the app has the trail routes below.

### Trails — `/api/apps/:id/trails`

For TrekPoint's trailhead QR codes. A code holds `https://jordan-christensen.com/apps/trekpoint/t/<trail>` (optionally `?s=<sign>`); TrekPoint, its App Clip, and the trail page download the trail as GPX from here. The routes exist only for apps with the `trails` feature (others get 404) and live in `src/routes/trails.ts`, registered on the apps router.

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/apps/:id/trails` | — | `{ trails: TrailSummary[], retired: RetiredTrail[] }`, trails sorted by name |
| GET | `/api/apps/:id/trails/:trailId` | — | The GPX file (what the apps and the trail page load) |
| GET | `/api/apps/:id/trails/:trailId/details` | — | `TrailDetails`, signs included |
| PUT | `/api/apps/:id/trails/:trailId` | ✓ | Upload or replace the GPX: the file itself as the body, at most 2 MB |
| PUT | `/api/apps/:id/trails/:trailId/signs` | ✓ | Replace the list of signs (JSON) |
| DELETE | `/api/apps/:id/trails/:trailId` | ✓ | Retire the trail |

**IDs are permanent.** Trail and sign IDs are printed on signs, so they follow the slug rule with at most 64 characters (`isValidTrailId`, the apps' own limit), and are never reused. Retiring a trail deletes its files and adds its ID to `retired-trails.json`; from then on every route for it gets **410**, including an upload. A sign can be retired but never removed or put back up.

**The GPX download** (`GET …/:trailId`) is what TrekPoint depends on, so its responses are fixed: `200` with `Content-Type: application/gpx+xml; charset=utf-8`, `Cache-Control: public, max-age=300`, `ETag`, and `Last-Modified` (`res.sendFile`, which answers `If-None-Match` / `If-Modified-Since` with `304`); `410` for a retired trail; JSON `404` for anything else, including malformed IDs. The apps tell "taken down" from "no signal" by the status, so it must never fall through to HTML.

**Uploading** takes the raw file as the body (any `Content-Type`; JSON is refused), authenticated before the body is read. `src/lib/gpx.ts` checks it the way TrekPoint reads files: GPX 1.0 or 1.1, no DOCTYPE (so no entity tricks; the parser also expands no entities), at least one track, route, or marker, valid coordinates and elevations, at least two points per path, and names and descriptions under 200 and 5,000 characters. Problems get `400` with all of them listed, a file over 2 MB gets `413`, and a retired ID gets `409`. The file is stored exactly as sent, so TrekPoint's `trekpoint:color` extension survives. Replacing a trail keeps its signs and `createdAt`. Uploads honor `X-Expected-Version` (the trail's `updatedAt`); one sent for a trail that doesn't exist gets `404`. Every upload and retirement refreshes the site files.

```sh
# Testing against a local backend (Folio is the normal way to upload)
curl -X PUT --data-binary @timp-summit.gpx -H "Authorization: Bearer $API_SECRET" http://localhost:3001/api/apps/trekpoint/trails/timp-summit
```

**`TrailDetails`** is computed at upload, so lists and pages never re-parse the GPX:
```json
{
  "id": "timp-summit",
  "name": "Timp Summit",
  "description": "",
  "distance": 11920,
  "elevationGain": 1460,
  "bounds": { "minLat": 40.38, "minLon": -111.65, "maxLat": 40.39, "maxLon": -111.64 },
  "pathCount": 1,
  "pointCount": 2841,
  "markerCount": 3,
  "bytes": 214332,
  "signs": [{ "id": "aspen-grove", "label": "Aspen Grove kiosk", "note": "On the map board", "addedAt": "…" }],
  "createdAt": "2026-11-21T18:00:00.000Z",
  "updatedAt": "2026-11-21T18:00:00.000Z"
}
```
- `name` is the first path's name, else the file's (`<metadata><name>`, or `<name>` on `<gpx>` in 1.0), else the first marker's, else the ID. `description` follows the same order.
- `distance` is in meters along every path (great-circle, segment by segment). `elevationGain` is meters climbed, counting a change only once it reaches 3 m from the last counted elevation (GPS noise otherwise inflates it), or `null` when no point has an elevation. The trail page and Folio should compute it the same way.
- `TrailSummary` (in the list) is `id`, `name`, `distance`, `elevationGain`, `signCount` (signs not retired), and `updatedAt`. `RetiredTrail` is `{ id, name, retiredAt }`.

**Signs** (`PUT …/signs`) take the whole list, `{ "signs": [{ "id", "label", "note"?, "retired"? }] }`, at most 50 per trail with retired ones included. The server sets `addedAt` and `retiredAt` (`retired: true` retires a sign; leaving `retired` out keeps it as it was). A list that drops an existing sign or sets `retired: false` on a retired one gets `400`. Sign IDs follow the trail ID rule, and `other` is reserved (scans with an unknown sign are counted under it; see Scans). Signs bump the trail's `updatedAt` (so `X-Expected-Version` works) but not the GPX's `Last-Modified`.

**Storage:** `data/apps/<id>/trails/<trailId>.gpx` and `<trailId>.json` (`TrailDetails`), and `data/apps/<id>/retired-trails.json`. Writes run under `withLock('apps', …)`. If `retired-trails.json` can't be read, trail routes fail with `500` rather than treating the list as empty, so a retired ID can't come back by accident.

### Scans — `GET /api/apps/:id/scans`

A minimal counter for the trail QR codes: how often each trail's GPX was downloaded, per day and per sign. It stores no IP address, device, referrer, or time of day, only daily totals (`src/lib/scans.ts`).

**What counts:** a `GET /api/apps/:id/trails/:trailId` answered with `200` or `304` (a repeat visit counts again). `HEAD` requests, `404`s, `410`s, and errors don't, and neither do requests with `X-Count-Scan: no`, which the site's own tools send when they read a trail (Folio, `npm run snapshot`, `npm run smoke`). Anyone can send that header, but it can only lower the counts. It's counted after the response is sent, under `withLock('scans', …)`; a failed count is logged and never affects the download.

**Which sign:** the request's `s` (TrekPoint and the trail page pass the link's `?s=` along) if it's one of the trail's signs that isn't retired; `other` for any other value (a retired sign, a typo, an array); `-` when there's none or it's empty. `other` is therefore reserved and can't be a sign ID.

**Reading** needs the API key, the only `GET` that does:

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/apps/:id/scans?from=yyyy-mm&to=yyyy-mm` | ✓ | `ScanReport` for those months, inclusive |

Both default to this month (in Denver). A bad month, `from` after `to`, or more than 24 months gets `400`. The response has `Cache-Control: private, no-store`.
```json
{
  "from": "2026-11",
  "to": "2026-11",
  "days": {
    "2026-11-21": { "timp-summit": { "aspen-grove": 3, "other": 1, "-": 2 } }
  }
}
```
Days with no scans, and months with none, are left out. The totals are a floor: a browser or app that downloaded the GPX in the last 5 minutes (`max-age=300`) may use its cached copy without asking, and that visit isn't counted. Days are in America/Denver, so a scan at 11 pm on a summer evening counts on that day, not the next.

**Storage:** `data/apps/<id>/scans/<yyyy-mm>.json`, the same shape as `days` for that month. A month file that can't be read is never written over: counts for it are dropped (and logged), and reading that month gets `500`. Scans aren't public, so `npm run snapshot` doesn't save them (it does save the trails); they're only on the server (and in its backups). Shutdown waits for pending counts to be written.

---

## Logging

`src/lib/logger.ts` provides a simple `logger` object with `info`, `warn`, and `error` methods. All three levels write to stdout/stderr immediately and also buffer the line in memory.

Every 5 seconds, the buffer is flushed asynchronously to `logs/app.log` (relative to `process.cwd()`). On `exit` (last resort) it flushes synchronously. The interval timer uses `.unref()` so it never prevents the process from exiting naturally.

- **Rotation:** when `app.log` reaches 5 MB, it's renamed to `app.log.1` (replacing the previous one), so logs use about 10 MB at most.
- **Buffer cap:** if the disk refuses writes, at most 5,000 lines are kept in memory. A warning records how many lines were dropped.
- **Shutdown:** on `SIGTERM`/`SIGINT`, `index.ts` stops accepting connections and waits for in-flight requests (and the writes they're doing) to finish. It then flushes the log and exits, giving up after 10 seconds.

At startup, `bootstrap.ts` creates any missing storage directories, rebuilds a missing or unreadable `index.json`/`nav.json`, logs an error if storage isn't writable, and checks `API_SECRET`. A missing secret is an error, because every write would be rejected; one shorter than 32 characters is a warning. The secret itself is never logged.

Log format:
```
[2026-01-01T12:00:00.000Z] [INFO ] Server started on port 3001
[2026-01-01T12:00:01.123Z] [WARN ] Auth failed (bad token): DELETE /api/projects/foo
[2026-01-01T12:00:02.456Z] [ERROR] POST /api/projects → 500 (3ms)
```

Every HTTP request is logged on response finish via the first middleware in `index.ts`, so requests rejected by CORS or the body parser are logged too. 5xx responses log at `error`, everything else at `info`. Routes don't log successful reads themselves (that would double them), only write outcomes and failures.

---

## Site Files: sitemap, feed, and share pages

`src/lib/site.ts` writes three kinds of public files into `publicDir`. They're rebuilt after every content change (projects, posts, app pages, and trail uploads and retirements, but not sign changes), at startup, and by `npm run regen`. The writes are atomic, behind the `site` lock.

- **`sitemap.xml`:** the home page, both list pages, every listed project and post, every app page, and every trail page (`/apps/<id>/t/<trailId>`; retired trails are left out), with `lastmod` dates.
- **`feed.xml`:** an RSS 2.0 feed of the 20 newest posts (title, link, date, excerpt, tags).
- **Share pages** (`_meta/<path>.html`): one per page in the sitemap except `/`. Each is the deployed `index.html` with that page's `<title>`, meta description, canonical URL, and Open Graph and Twitter tags filled in. Every value is HTML-escaped.
  - The `.htaccess` rule in `deploy/public_html.htaccess` serves `_meta/projects/<id>.html` for `/projects/<id>` (and so on) when the file exists. Link previews then get real metadata without running JavaScript, and the page still boots the app.
  - Pages for deleted content are removed.
  - If there's no `index.html` in `publicDir` (local development), no share pages are written.
- **Safari's `apple-itunes-app` tag**, for apps with App Store details in `src/lib/appCatalog.ts` (only TrekPoint so far). Safari reads it only from the HTML the server sends, which is why it's in the share pages and not added by the app's JavaScript.
  - The app's support and privacy pages get the plain App Store banner: `app-id=6743042859`.
  - Its trail pages get the App Clip card: `app-id=6743042859, app-clip-bundle-id=com.mazjap.TrekPoint.Clip, app-clip-display=card`.
  - No other page gets either. Adding an app's `appStoreId` to the catalog gives its support and privacy pages the banner.
- **Trail share pages** use the trail's name as the title, and the description is its stats (`7.4 mi with 4,790 ft of climbing.`, from `trailStats`) followed by the GPX's description. Both come from the uploaded file, so they're escaped like everything else. The preview image is the hero image of the app's project (`projectId` in the catalog). The `.htaccess` rule needs `apps/<id>/t/<trailId>` added before these are served (step 6 of the TrekPoint plan in `TASKS.md`).

Because share pages copy `index.html`, they need rewriting after a frontend deploy: restart the backend, or run `node scripts/regenerate.js`. Until then, they reference the previous build's assets.

The share images use the 1280 px size when it exists. The site's canonical host is `SITE_URL`, with no `www`.

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `API_SECRET` | ✓ | Bearer token for write operations (32+ random characters) |
| `PORT` | — | Server port (default: `3001`) |
| `FRONTEND_URL` | — | Production frontend origin added to CORS allowlist |
| `SITE_URL` | — | Public origin for absolute URLs (default `https://jordan-christensen.com`) |
| `DATA_DIR` | — | Content directory (see Path Resolution) |
| `PUBLIC_DIR` | — | Web root (see Path Resolution) |
| `MEDIA_DIR` | — | Media directory (see Path Resolution) |

Locally, set these in `backend/.env` (gitignored; template: `.env.example`). On the server, set them as environment variables on cPanel's Setup Node.js App page (see `../DEPLOY.md`). They reach the running app, not the cPanel terminal, and the scripts don't need them.

---

## Development

```bash
cd backend
npm install
npm run dev           # tsx watch — restarts on file change
npm test              # node:test + supertest, against temporary directories
npm run regen         # one-shot: regenerate indexes, sitemap, feed, and share pages, then exit
npm run check         # read-only integrity report (bad records, stale indexes, missing/orphaned media)
npm run media:derive  # create missing 640/1280 px image sizes (-- --dry-run to preview)
npm run smoke -- https://jordan-christensen.com   # read-only checks against a deployed site
npm run snapshot      # back up the live content (GETs only) to ~/Developer/portfolio-backups/<date>-live(.tgz)
npm run build         # tsc — compile to dist/ for deployment
```

The dev server runs on port 3001. The frontend Vite dev server proxies `/api` and `/media` to it.

### Tests

`test/` uses Node's built-in runner (`node:test`) with `supertest`. Each file runs in its own process: `setup()` in `test/helpers.ts` points `DATA_DIR`, `PUBLIC_DIR`, and `MEDIA_DIR` at a fresh temp directory, quiets the logger, then imports `createApp()`. The suites are:

- `unit`: ID and filename rules, containment, validation and merge semantics.
- `api`: traversal, auth, validation, Folio semantics, concurrency, corrupt records, error responses, app pages.
- `media`: orientation, names, sizes, the 2560 px cap, animation, format checks, delete containment.
- `site`: sitemap, feed, share pages, escaping.
- `bootstrap`: first run from nothing.
- `trails`: GPX parsing and stats, upload, download headers and `304`s, details, the list, signs, retiring, and the app list's `features`.
- `trailCheck`: `npm run check`'s trail and scan checks.
- `scans`: what counts and under which sign (and the `X-Count-Scan: no` opt-out), Denver days, the authenticated read and its range, unreadable month files.
- `writes`: conditional writes, create retries, app page versions, the app index, and media cleanup and in-use refusal on delete.
- `snapshot`: the content backup against a running local server (app IDs, legacy media names, missing files, trails without counting scans). The script gets app IDs from `GET /api/apps`, falling back to the sitemap for a server deployed before that existed.

Add a regression test with every fix. CI (`.github/workflows/ci.yml`) runs the type-check, tests, build, and audit.

---

## Deployment (cPanel / Phusion Passenger)

See [`../DEPLOY.md`](../DEPLOY.md): the server layout, the Node app's cPanel settings, the copy of the live `.htaccess`, the step-by-step deploy, running scripts on the server (Node lives in a cPanel-managed environment), rollback, and backups. The `public_html/media/` directory is served directly by LiteSpeed/Apache as static files; the Node process doesn't serve media in production.
