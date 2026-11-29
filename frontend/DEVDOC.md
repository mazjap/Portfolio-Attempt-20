# Frontend Developer Documentation

## Motivation

This frontend is the public face of a personal portfolio — a place to showcase software projects, publish blog posts, and host legal/support pages for App Store submissions. The design language is deliberately Xcode-inspired: monospace fonts, IDE-style syntax colors, a navigator sidebar, and a minimap. The goal is for the site itself to feel like the product of a developer rather than a generic portfolio template.

The stack is intentionally conventional: React with Vite, Tailwind for styling, and React Router for navigation. No state management library, no component library, no unnecessary abstraction. It's designed to be easy to understand cold and cheap to maintain.

---

## Tech Stack

- **Framework**: React 19 with TypeScript
- **Build tool**: Vite
- **Routing**: React Router v7 (`BrowserRouter`)
- **Styling**: Tailwind CSS v3 with a custom `xcode` color palette
- **Markdown**: `react-markdown` + `remark-gfm` + `rehype-highlight` (syntax highlighting)
- **Deployment**: Vite builds a static SPA; output goes into `public_html/` on cPanel

---

## Project Structure

```
frontend/
├── src/
│   ├── App.tsx                  # Router, lazy imports, skip link, layout shell, error boundary
│   ├── main.tsx                 # React DOM entry point (top-level error boundary)
│   ├── index.css                # Global styles, theme color variables, reduced motion, hljs overrides
│   ├── lib/
│   │   ├── api.ts               # Typed fetch wrappers for all backend endpoints (ApiError)
│   │   ├── cache.ts             # Shared list cache: versioned, validated, de-duplicated
│   │   ├── category.ts          # Category → fake file extension and color
│   │   ├── dates.ts             # Calendar-date formatting (no time-zone shift)
│   │   ├── media.ts             # srcset for uploaded images
│   │   ├── motion.ts            # prefers-reduced-motion check
│   │   ├── shortcuts.ts         # Xcode-style keyboard shortcuts and the Konami code (matching only)
│   │   ├── consoleCommands.ts   # Console commands that need no state: history, shortcuts, exit, the jokes
│   │   └── greeting.ts          # Hello in the browser's developer console
│   ├── types/
│   │   └── index.ts             # Type-only re-exports of the backend's API types
│   ├── hooks/
│   │   ├── useResource.ts       # Load one item by key: abortable, stale-safe, retryable
│   │   ├── useCachedList.ts     # Load a list through the shared cache
│   │   ├── useProjects.ts       # useProjects / useProjectNav hooks
│   │   ├── usePosts.ts          # usePosts / usePostNav hooks
│   │   ├── useShortcutToasts.ts # Keyboard shortcuts and the Konami code → the navbar's toast
│   │   └── useDocumentTitle.ts  # Per-page <title> and meta description
│   ├── test/
│   │   └── setup.ts             # Vitest setup (jsdom shims, cleanup)
│   ├── pages/
│   │   ├── Home.tsx
│   │   ├── Projects.tsx         # Project grid listing
│   │   ├── ProjectDetailPage.tsx
│   │   ├── Blog.tsx             # Post list with tag filtering
│   │   ├── BlogPost.tsx
│   │   ├── AppPage.tsx          # Privacy policy / support pages for iOS apps
│   │   └── NotFound.tsx
│   └── components/
│       ├── layout/
│       │   ├── Navbar.tsx
│       │   ├── RouteChangeHandler.tsx # Scroll to top and move focus on navigation
│       │   └── Sidebar.tsx      # Navigator sidebar (projects + posts)
│       ├── projects/
│       │   ├── ProjectCard.tsx
│       │   ├── ProjectGrid.tsx
│       │   ├── ProjectDetail.tsx
│       │   └── MediaCarousel.tsx
│       ├── blog/
│       │   ├── PostCard.tsx
│       │   ├── PostList.tsx
│       │   └── PostDetail.tsx
│       └── shared/
│           ├── Minimap.tsx          # Decorative seeded minimap (used on project cards)
│           ├── ScrollMinimap.tsx    # Live DOM-scanning minimap (used on detail pages)
│           ├── MarkdownRenderer.tsx # react-markdown with custom component overrides
│           ├── StatusBadge.tsx
│           ├── CrashReport.tsx      # Decorative "crash log" shown when a list fails to load
│           ├── LoadProblem.tsx      # Not-found and load-error messages for detail pages
│           ├── ErrorBoundary.tsx    # Catches render errors (class component)
│           ├── ErrorFallback.tsx    # Route-level and top-level fallback screens
│           ├── ListError.tsx        # Crash report + explanation + Try Again for failed lists
│           ├── ResponsiveImage.tsx  # <img> with srcset, lazy loading, and a fallback
│           └── Console.tsx
├── public/robots.txt            # Points crawlers at the backend-generated sitemap
├── vite.config.ts
├── vitest.config.ts
├── tailwind.config.js
└── tsconfig.json
```

---

## Design System

The entire site uses a custom Tailwind color palette under the `xcode` namespace, defined in `tailwind.config.js`. Dark mode is enabled via the `'class'` strategy — toggled by adding/removing the `dark` class on `<html>`.

### Color tokens

| Token | Light | Dark | Usage |
|-------|-------|------|-------|
| `xcode-bg` / `xcode-bg-light` | `#F5F5F0` | `#1E1E1E` | Page background |
| `xcode-surface` / `xcode-surface-light` | `#E8E8E3` | `#2D2D2D` | Cards, code blocks, input backgrounds |
| `xcode-border` / `xcode-border-light` | `#D1D1D1` | `#3C3C3C` | All borders |
| `xcode-text` / `xcode-text-light` | `#1C1C1E` | `#D4D4D4` | Body text |
| `xcode-accent` | `#0B69B5` | `#4EB8FA` | Interactive elements, links, active states |
| `xcode-muted` | `#636366` | `#9C9CA1` | Subdued labels, metadata |
| `xcode-green` | `#1B7A35` | `#28C840` | Active status, hardware accent |
| `xcode-yellow` | `#8A5A00` | `#FFB340` | In-progress status |
| `xcode-red` | `#C4271D` | `#FF6961` | Errors |
| `xcode-orange` | `#AD4A00` | `#FF7B29` | Swift category accent |
| `xcode-pink` | `#B5226A` | `#FC5FA3` | Inline code, `import` keywords |
| `xcode-teal` | `#006E8A` | `#5DD8FF` | |

The accent colors are theme-aware without a `dark:` prefix. They're CSS variables of RGB channels, set in `index.css` (`:root` for light, `.dark` for dark), and Tailwind reads them as `rgb(var(--xcode-accent) / <alpha-value>)`, so opacity modifiers like `bg-xcode-accent/10` still work.

- **Light values** are darker, to meet WCAG AA (4.5:1) for small text on both light backgrounds (`#F5F5F0` and `#E8E8E3`). The original Xcode colors scored 1.6–3.0:1 there.
- **Dark values** are Xcode's, except muted and red, which are slightly lighter so they pass on the dark surface too.
- **Always-dark panels** (the console) add `xcode-dark-tokens`, which applies the dark values in either theme.
- **On an accent background**, use `text-white dark:text-[#1C1C1E]`.

### Typography

- **Mono**: SF Mono → JetBrains Mono → Fira Code → Menlo → monospace
- **Sans**: Inter → system-ui → -apple-system → sans-serif

### Animations

- `animate-fade-in` — 0.25s opacity fade, used when content loads
- `animate-slide-up` — 0.25s slide + fade, used for modals/drawers
- `animate-blink` — cursor blink

---

## Routing

All routes are defined in `App.tsx`. The heavier pages are lazy-loaded:

| Path | Component | Notes |
|------|-----------|-------|
| `/` | `Home` | Eagerly loaded |
| `/projects` | `Projects` | Eagerly loaded |
| `/projects/:id` | `ProjectDetailPage` (lazy) | Loads `ProjectDetail` component |
| `/blog` | `Blog` (lazy) | Tag filtering via `?tag=` query param |
| `/blog/:id` | `BlogPost` (lazy) | |
| `/apps/:appId/:pageType` | `AppPage` (lazy) | `pageType` must be `privacy-policy` or `support` |
| `*` | `NotFound` | |

The routes sit inside a route-level `ErrorBoundary` (see Error Handling), inside `Suspense` for the lazy pages. React Router's `BrowserRouter` handles all client-side navigation. The `.htaccess` on the server has a catch-all `RewriteRule` that serves `index.html` for any path not matching a real file or the `/api`/`/media` prefixes.

---

## API Client

`src/lib/api.ts` is a thin typed wrapper around `fetch`. All requests resolve relative to `VITE_API_BASE_URL` (defaults to `""`, meaning same-origin), which allows the Vite dev proxy to forward to the backend without changing any call sites. IDs are URL-encoded, and every function takes an optional `AbortSignal`:

```typescript
api.projects.list(signal?)        api.posts.list(signal?)        api.apps.privacyPolicy(id, signal?)
api.projects.nav(signal?)         api.posts.nav(signal?)         api.apps.support(id, signal?)
api.projects.get(id, signal?)     api.posts.get(id, signal?)
```

A non-OK response throws an `ApiError` with a numeric `status`; its message is still `"<status> <statusText>"` (like `"404 Not Found"`). Use `isNotFound(err)` rather than parsing the message.

---

## Data Fetching Patterns

### Detail items: `useResource`

Detail pages (`ProjectDetail`, `PostDetail`, `AppPage`) load their item with `useResource(key, load)` from `src/hooks/useResource.ts`:

```typescript
const { state, retry } = useResource(id, api.projects.get);
// state: { status: 'loading' } | { status: 'ok'; data } | { status: 'not-found' } | { status: 'error' }
```

It guarantees the state belongs to the *current* key:
- When the key changes (navigating between projects), `state` is `loading` immediately, so the previous item never shows under the new URL.
- The superseded request is aborted, and a late result is ignored. A slow response can't overwrite a newer page, or trigger a stale "not found".
- `retry()` loads the same key again (the **Try Again** button).

`load` must be a stable function, like a module-level `api.*` function. An inline arrow function would reload on every render. State is only set in the request's callbacks, never synchronously in the effect, which keeps the `react-hooks/set-state-in-effect` lint rule happy.

A missing item renders `NotFoundMessage` ("cannot find project '…' in scope", with a link back), and a failed load renders `LoadErrorMessage` with **Try Again** (both in `components/shared/LoadProblem.tsx`). Detail pages no longer redirect to the list on a 404.

`AppPage` calls `useResource` once per page type, so the requested page shows as soon as it arrives. The sidebar link to the other page appears whenever that one loads. A missing page waits for the other only to decide which message to show.

### List hooks and the shared cache

Lists and nav (`useProjects`, `usePosts`, `useProjectNav`, `usePostNav`) load through `useCachedList` (`src/hooks/useCachedList.ts`) and the shared cache in `src/lib/cache.ts`:

- Successes are stored in `localStorage` for 5 minutes under versioned keys (`cache:v1:projects`, …). They're validated when read back (an array of items with string `id` and `title`), so old or malformed entries are ignored. Entries from older versions of the site are deleted.
- A fresh entry renders immediately with no request. A stale one renders while a new copy loads (stale-while-revalidate). With no entry, there's a loading state.
- Returning to the tab (window `focus`, or `visibilitychange` to visible, via `onPageReturn()` in `cache.ts`) refetches every mounted, enabled list in the background, even a fresh one, so a page left open shows what was published from Folio meanwhile. Lists fetched in the last 10 seconds (`REVALIDATE_ON_RETURN_MS`) are skipped, and the focus and visibility events of one tab switch share a request. The current list stays on screen while it reloads, and a failed refetch keeps it (no error). Detail pages don't do this.
- Failures are never cached. A failed refetch falls back to the cached entry, if there is one. A list that fails with nothing cached shows the decorative `CrashReport` plus a plain explanation and **Try Again** (`ListError`).
- Identical requests in flight share one fetch: the sidebar and the console both use the nav.
- Every `localStorage` access is in `try`/`catch`, since it throws in some private modes.

`useCachedList(key, load, isValid, { enabled })` takes stable, module-level `load` and `isValid` functions. With `enabled: false` it only reads the cache. The console passes `enabled: open`, so it fetches nothing until it's opened. Like `useResource`, it only sets state in request callbacks.
---

## Error Handling

React's `Suspense` only handles loading, so render errors are caught by `ErrorBoundary` (`components/shared/ErrorBoundary.tsx`) at two levels:

- **Route level** (`App.tsx`), around the routes. The navbar and console stay usable. Its `resetKey` is the path, so navigating anywhere clears the error. `RouteErrorFallback` shows "Thread 1: Fatal error" with **Try Again** (re-render), **Reload Page**, **Home**, and the raw message collapsed under **Details** (production React messages are minified links).
- **Top level** (`main.tsx`), around `App`, for errors in the navbar, console, or router. `AppErrorFallback` offers Reload and Home.

A lazy page whose chunk failed to load (usually a new deploy while the tab was open) is detected by its error message, and gets "this page is out of date" with **Reload Page** only. React caches the failed import, so re-rendering wouldn't help.

Error boundaries are a backstop, not validation. Components should still guard against unexpected data: `StatusBadge` shows an unknown status neutrally, and arrays like `tags`, `techStack`, and `media` are checked with `Array.isArray` before mapping.

---

## Layout Structure

The detail page layout is a three-column flex row:

```
┌──────────────────────────────────────────────────────────┐
│ Navbar (sticky top-0, h-12)                              │
├──────────────┬───────────────────────────┬───────────────┤
│ Sidebar      │ Main content (flex-1)     │ ScrollMinimap │
│ w-52         │ max-w-2xl centered        │ w-14          │
│ hidden lg:   │                           │ hidden xl:    │
└──────────────┴───────────────────────────┴───────────────┘
```

- The sidebar is hidden below `lg` breakpoint (1024px). Below that, project and post pages show a "← All projects/posts" link, and app pages show Privacy/Support tabs above the content instead.
- The scroll minimap is hidden below `xl` breakpoint (1280px)
- Both are `sticky top-12` with `h-[calc(100vh-3rem)]` to fill the viewport below the navbar
- The routed content sits in `#main-content` (`tabIndex={-1}`), the target of the "Skip to content" link. On each new path, `RouteChangeHandler` scrolls to the top (or to the `#fragment`) and moves focus there. Detail pages render their own `<main>` beside the sidebar, so the wrapper is a plain `<div>`.

---

## Navigator Sidebar (`Sidebar.tsx`)

The sidebar is shared between projects and posts. It accepts a `type` prop (`'projects'` | `'posts'`) and an `items` array. For projects it shows a `StatusBadge` and a `★` for featured items. The active item is determined by matching `item.id` against `:id` from `useParams`, and gets `aria-current="page"`. Status dots have screen-reader text (`StatusBadge` without `showLabel` renders a visually hidden label).

---

## Scroll Minimap (`ScrollMinimap.tsx`)

The minimap on detail pages is a live, DOM-scanning document map — not decorative filler. It:

1. **Scans the real DOM** (`scanBlocks` in `src/lib/minimap.ts`) via a `querySelectorAll` against the `contentRef` element for: `h1–h4`, `p`, `ul`, `ol`, `pre`, `img`, `figure`, `blockquote`, `hr`, `table`. It records where each block is and what it needs to be drawn: a heading's text (without the `#` permalink, marked `data-heading-anchor` in `MarkdownRenderer`), an image's loaded URL and alt text, a code block's line outline.
2. **Filters nested elements**: a `<p>` inside a `<li>` inside a `<ul>` is skipped; only the `<ul>` block is rendered (prevents double-counting). Markdown wraps a lone image in a `<p>`, so a paragraph that is only images is drawn as those images, and an image inside a paragraph with words stays part of the paragraph.
3. **Positions each element proportionally**: `top = absTop × (sidebarHeight / documentHeight)`
4. **Renders each type differently**:
   - Headings: the heading's own words in tiny type (7/6/5.5/5 px by level, theme accent color, ellipsized) on a patch that hides the lines under it. If the next heading is too close for the text to fit, a blue bar (width by level) instead.
   - Paragraphs: rows of 2px grey bars simulating text lines
   - Lists: same as paragraph but slightly indented
   - Code blocks: light blue background with blue left border, and one mark per line of code (indent and length relative to the longest line; a line is green when everything on it is inside an `.hljs-comment` span from `rehype-highlight`, so `#if` or `*ptr` are never mistaken for comments, and code with a trailing comment isn't a comment line; deterministic; at most 60 lines kept, sampled evenly, and fewer drawn if they don't fit)
   - Images/figures: a thumbnail of the picture, or a grey outlined box until it has loaded. The thumbnail is the URL the article itself loaded (`currentSrc`, usually the 1280 px size), so it comes from the browser's cache and costs no extra download or decode. An image `load`/`error` rescans, since a load doesn't always resize the article.
   - Blockquotes: grey left-border block
   - `<hr>`: 1px full-width grey rule
   - Tables: alternating row fills (header row is blue)
5. **Viewport indicator**: a translucent rectangle tracking scroll position, which you can drag like a scrollbar thumb
6. **Click to scroll**: clicking the minimap centers the viewport on that point

Props: `contentRef` (the article) and `contentKey` (the item's ID, or `null` while nothing is shown). The scan runs when `contentKey` changes, after React has committed the article, so it also rescans when one article replaces another of the same height. A `ResizeObserver` on the article rescans when the layout changes (images load, code wraps).

- **Document height:** re-measured with every scan, not just on scroll or resize, so content that loads after the first render doesn't leave the bars squashed at the old height.
- **Hidden below 1280 px:** a `useSyncExternalStore` media query turns off the observers and scroll handlers entirely.
- **Scrolling:** updates at most once per animation frame, and only the viewport highlight re-renders; the bars are a memoized child.
- **One mapping:** a point `y` of the document is drawn `y × scale` pixels down the minimap (`scale` = minimap height ÷ document height). The bars, the indicator (`scrollY × scale` down, `viewH × scale` tall), clicks, and drags all use it. The math is in `src/lib/minimap.ts` (pure, tested in `minimap.test.ts`).
- **Click to scroll:** centers the viewport on the click, so the indicator lands where you clicked (clamped at either end). It uses smooth scrolling unless the visitor prefers reduced motion.
- **Dragging the indicator:** pointer events with pointer capture, so mouse, touch, and pen all work and the drag keeps going outside the minimap. Pressing records how far below the indicator's top edge you grabbed, and each move scrolls so that point stays under the pointer (instantly, not smoothly, and the indicator moves with it rather than waiting for the scroll event). The indicator's `top`/`height` transition is off while dragging. The press is `preventDefault`ed (no text selection), the indicator is `touch-action: none`, and `pointerup`, `pointercancel`, and `lostpointercapture` all end the drag. A click that starts on the indicator, including the one that ends a drag, never triggers a jump.
- **Hover and click on bars:** headings and images (only those) take pointer events. Hovering one with a mouse or pen highlights it and shows a preview to the left of the minimap (the full heading text, or a larger image with its alt text); touch doesn't preview. Clicking one scrolls it to 64 px below the top of the window (clear of the navbar) instead of the minimap's own jump. The preview sits outside the track's `overflow-hidden`, and the hover state lives in `ScrollMinimap`, not in `Bars`, so scrolling still only re-renders the indicator. It is remembered as the bar's type and position (within 1 px, since positions are fractional), not its index, so a rescan that inserts or reorders elements can't point the open preview at a different one (if the bar moved, the preview closes until the mouse reaches a bar again). Hover transitions are `motion-safe:`. The indicator is above the bars, so a heading or image under it can't be hovered or clicked (pressing there drags).
- **Not interactive for keyboards:** the minimap is decorative and `aria-hidden`, with nothing focusable in it; the page scrolls with the keyboard as usual.

---

## Markdown Rendering (`MarkdownRenderer.tsx`)

All markdown is rendered via `ReactMarkdown` with custom component overrides for every block element. Key decisions:

- **`pre`** owns the block background, padding, and `overflow-x-auto` (not `code`). It provides a context so `code` knows it's a block, which catches fences without a language too (no `language-` class).
- **`code`** for block code adds `block w-full` so highlight colors extend to the full line width rather than only the text content width
- Inline `code` renders as a pink-tinted pill with the `xcode-pink` color
- **Links:**
  - `#fragments` stay in the page.
  - Links to pages of this site use the router (no reload, same tab).
  - Real files (`/feed.xml`, `/media/…`) and non-web links (`mailto:`) are plain links.
  - Other sites open in a new tab.
- **Headings** get IDs from `rehype-slug` and a `#` link on hover or focus (`scroll-mt-16` keeps them clear of the sticky navbar).
- `ol` keeps its `start` attribute.
- Tables sit in a horizontally scrolling box.
- Images use `ResponsiveImage` (with `srcset`). A lazy image has no height until it loads, so the page jumped as the reader reached each one, and the scroll minimap rescaled every bar when it did (it skipped zero-height images, then the whole document grew). So every article image holds a 4:3 box (`aspect-[auto_4/3]`, which switches to the real ratio once the image loads), and where the minimap shows (1280 px and up, `useIsXl` in `src/hooks/`) it loads eagerly, so the real sizes are known before the reader gets there (no explicit `fetchpriority`: the browser boosts an image that is in view, and an explicit `low` would opt out of that). Below that there is no minimap, so images stay lazy and a phone doesn't download a long post's images up front. An image that fails to load drops the box and shows its alt text. Hero images are not covered by this: they are already eager.
- Raw HTML stays disabled.

Syntax highlighting is via `rehype-highlight` with Xcode-flavored token colors defined in `index.css`. The `.hljs` base sets `background: transparent` so the `pre` component's background shows through cleanly.

---

## Project Cards (`ProjectCard.tsx`)

Each project card determines a "file extension" from its category:
- `"Web"` → `.ts` (blue)
- `"iOS App"`, `"macOS App"`, etc. → `.swift` (orange)
- `"Hardware"` → `.phys` (green)
- Anything else → no extension

The extension drives the color accent, and for code projects (`.ts`, `.swift`) with no hero image (or one that fails to load) it also drives a small decorative `Minimap` (seeded from the project ID) in the top-right of the hero area, next to the centered `.ext` placeholder. A project with a hero image shows the image alone, with no minimap. If the image fails to load (a dangling URL), the card drops it, using `ResponsiveImage`'s `onError` (which fires only after its own `srcset` → `src` fallback has failed too), and falls back to the placeholder and minimap; the failed URL is kept in state, so a different `heroImage` is tried again. Featured projects show a `★` in the top-left, so it never overlaps the minimap. The mapping lives in `src/lib/category.ts` and is shared with `ProjectDetail`.

The card is one real link: the title's `<Link>` stretches over the whole card with an `::after` overlay. It's keyboard-focusable (with a ring on the card) and supports open-in-new-tab and copy-link. Hero images use `ResponsiveImage` with `sizes` matching the grid.

---

## Project Sort Order

Projects are sorted by `regenerateProjects()` on the backend at write time:
1. Featured projects first
2. Within each group, sorted by `updatedAt ?? createdAt` descending (most recently touched first)

The frontend receives them pre-sorted in `index.json` and renders them as-is.

---

## Apps Feature (`AppPage.tsx`)

The `/apps/:appId/:pageType` route serves privacy policy and support pages intended for App Store compliance. Both pages for a given `appId` are loaded independently with `useResource`. The requested page renders as soon as it arrives, and the sidebar only shows links for pages that exist (404 → omitted).

Error states:
- Server error on the requested page → `LoadErrorMessage` with **Try Again**
- Requested page not found, other page exists → message with link to the other page
- Both pages not found → message with link back to projects

Below `lg`, where the sidebar is hidden, the same links appear as tabs above the content. `lastUpdated` is a calendar date, formatted with `formatCalendarDate` (`src/lib/dates.ts`) so it doesn't show as the previous day in western time zones.

A hardcoded contact email (`jordan.c4922@gmail.com`) is always shown at the bottom. Optional `contactText`/`contactUrl` fields add a secondary link.

Legacy URL redirects (`/:appId-privacy` → `/apps/:appId/privacy-policy`, etc.) are handled in the server `.htaccess` before hitting the SPA, so old links shared before the routing change still work.

---

## Images (`ResponsiveImage.tsx`)

The backend stores each upload as `name.webp` (≤ 2560 px) plus `name.w640.webp` and `name.w1280.webp`. `mediaSrcSet()` (`src/lib/media.ts`) builds a `srcset` from those names for `/media/….webp` URLs. Other URLs (external images, legacy `.jpg`) get none. `ResponsiveImage` adds it with a `sizes` hint, lazy-loads by default (pass `loading="eager"` for images visible on first paint), and decodes asynchronously.

If a smaller size is missing (older uploads, before `derive-media` has run on the server), its `onError` removes the `srcset`, and the browser loads `src` instead. So a missing size costs one 404, not a broken image.

---

## Accessibility and Motion

- **Contrast:** theme-aware tokens (see Color tokens) meet 4.5:1 for small text in both themes.
- **Keyboard:**
  - "Skip to content" is the first Tab stop.
  - Project cards, gallery thumbnails, and the console are all reachable and show focus rings.
  - The console's Tab completes only when something is typed, so Shift+Tab (and Tab on an empty line) move focus normally.
  - Escape closes the console and returns focus to its button.
- **Shortcuts and Easter eggs:** see "Easter eggs" below. Shortcuts are ignored while typing in a field, and ⌘R isn't intercepted, so the browser's reload still works.
- **Names and states:**
  - Gallery thumbnails are named ("Show TrekPoint screenshot 2 (2 of 5)"), the current one has `aria-current`, and arrow keys move through the gallery.
  - Tag filters use `aria-pressed`.
  - The console is a labeled dialog whose output is a live log.
  - The navbar toast is a status message.
- **Titles:** `useDocumentTitle(title, description)` sets `<title> · Jordan Christensen` and the meta description per page. Link previews use the backend's share pages, since crawlers don't run JavaScript.
- **Reduced motion:** a global `prefers-reduced-motion` rule turns off the animations, transitions, and smooth scrolling. The home page shows the name without typing it out.

---

## Easter eggs

Small, optional surprises. None may get in the way of reading or browsing.

**Keyboard shortcuts** (`useShortcutToasts` in `Navbar`, matching in `src/lib/shortcuts.ts`). Mac only, since they need ⌘. They show a toast in a `role="status"` region that is always mounted (so each toast is announced politely, and `pointer-events-none` keeps it from catching clicks). They're ignored while typing (`isTypingTarget`), ignore auto-repeat, and match modifiers exactly. No JS motion is involved, so there's nothing to gate on reduced motion (the toast's slide-in is CSS).

| Keys | Toast |
|------|-------|
| ⌘B | Building… → Build Succeeded (with the time) |
| ⌘⇧K | Clean Build Folder… → Done. |
| ⌃⌘J | Jump to Definition: you are already here. |
| ⌃⌘Y | Continuing… → Program ended with exit code: 0 |

Before adding one, check it against Chrome, Safari, and Firefox on macOS, and the same letters on Windows and Linux. ⌃⌘J and ⌃⌘Y were picked because no browser binds Control+Command to a letter, while plain ⌘J and ⌘Y are Downloads and History. ⌘R (reload), ⌘U (Firefox view-source), ⌘. (Safari stop), ⌘⇧O, ⌘⇧Y, ⌘⇧B, ⌘K, and ⌘0 are taken. The shortcuts are listed by the console's `shortcuts` command.

**Konami code** (↑ ↑ ↓ ↓ ← → ← → B A): an "Achievement unlocked" toast. It doesn't prevent any key's default action (the arrows still scroll), is ignored while typing, and resets on ⌘/Ctrl/Alt presses. It's hinted at by one of the `fortune` lines.

**Console** (`Console.tsx`, plus `src/lib/consoleCommands.ts` for anything that doesn't need the console's directory or nav state). The planned commands are real and appear in `help` and tab completion: `vim`, `pet koda`, `man jordan`, `history`, `shortcuts`, `exit`. The jokes (`sudo`, `rm`, `git status|log|push` (a fake `git log`, not the GitHub one planned in TASKS.md), `xcodebuild`, `emacs`, `nano`, `make coffee` and `make me a sandwich`, `fortune`, and `koda` as an alias of `pet koda`) are hidden on purpose: `help` only says a few more are hiding, and Tab doesn't complete them. `runExtraCommand` returns `null` for anything else, so the console prints "command not found". `exit` closes the console and returns focus to the toggle; the Enter key's default is prevented so it can't then press that button and reopen it. `man jordan` and `whoami` share `WHOAMI_LINES`, so the manual page can't say anything the site doesn't already say.

**Layout.** Output lines are `whitespace-pre-wrap break-words`, so indents and padded columns (`man jordan`, `help`, `history`, `shortcuts`) survive. The floating console's output is about 43 monospace columns wide on a 375 px phone (measured: 311 px of text at 7.2 px per character, with a thin scrollbar; a classic 15 px scrollbar leaves about 41) and about 62 on a desktop. Anything laid out in columns therefore stays within `COLUMN_BUDGET` (42) characters, and a test checks `help`, `man jordan`, and `shortcuts`. Prose lines (`fortune`, `whoami`) just wrap.

**Fake vim.** `vim`, `vi`, or `nvim` (with an optional file name) sets `Console`'s `vim` state to `{ file }`. While it's set:
- the output shows `~` lines and a `"name" 0L, 0B` status line, the prompt is `:`, and the title bar says "Terminal — vim";
- every line typed is an ex command, handled by `runVimLine` (a leading `:` is optional): `:q`, `:wq`, `:x`, `:qa` and friends answer `E37: No write since last change (add ! to override)` and stay; `:q!` (and `:qa!`, `:wq!`, …) leaves; `:w [name]` pretends to write (`E32` with no name); `:set` and `:syntax` are silent; `:help` gives E149; anything else is `E492: Not an editor command`;
- Escape leaves vim instead of closing the console (a second Escape closes it), and Tab doesn't complete, so it moves focus. ↑/↓ recall earlier vim lines, which are kept apart from the shell history, so `history` lists only shell commands (including the `vim notes.txt` that started it);
- `clear` wipes the screen and leaves vim (a way out for people who don't know vim), and closing the console by any route (Escape from the shell, the traffic lights, the toggle button, `exit`) resets the mode.

**Developer console greeting** (`src/lib/greeting.ts`, called from `main.tsx`): two `console.info` lines for people who open the browser's tools. Nothing is sent anywhere.

---

## Development

```bash
cd frontend
npm install
npm run dev       # Vite dev server on http://localhost:5173
npm test          # Vitest + Testing Library on jsdom (npm run test:watch to watch)
npm run lint
npm run build     # Type-check (strict), then production build → dist/
npm run preview   # Preview production build locally
```

The Vite dev server proxies `/api` and `/media` to `http://localhost:3001`, so the backend must be running for data to load. The proxy is dev-only; in production the frontend is served from the same cPanel account so both resolve to the same origin.

### Tests

Tests sit next to what they cover (`*.test.ts(x)` under `src/`). The setup is in `vitest.config.ts`, which merges the Vite config, and `src/test/setup.ts`, which has the jsdom shims for `matchMedia` and `ResizeObserver`, plus cleanup. The tests run with `TZ=America/Denver`, so date bugs reproduce.

They cover:
- request races and retry (`useResource`);
- gallery bounds, names, and keys;
- the error boundary (reset on navigation, Try Again, the chunk-failure message);
- the project card as a link;
- console focus behavior and the Easter-egg commands;
- the keyboard shortcuts (including that browser shortcuts and typing are left alone) and the Konami code;
- the Markdown fixes;
- the cache (sharing requests, no cached failures, validation);
- the helpers.

Add a test with every fix. CI runs lint, tests, build, and audit.

### Environment variables

| Variable | Description |
|----------|-------------|
| `VITE_API_BASE_URL` | Base URL for API requests. Defaults to `""` (same-origin). Set to the backend URL in dev if not using the proxy. |

---

## Deployment

`npm run build`, then upload the contents of `dist/` into `public_html/` on cPanel. See [`../DEPLOY.md`](../DEPLOY.md) for the full steps, the `.htaccess` template (HTTPS, legacy app-link redirects, share pages, SPA fallback, caching), and refreshing the share pages after a frontend upload.
