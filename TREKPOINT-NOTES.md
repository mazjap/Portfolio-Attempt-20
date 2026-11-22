# Notes for TrekPoint: trail links from jordan-christensen.com

What the TrekPoint app and App Clip need to know about the website side of the trailhead QR codes: the edge cases and gotchas that came up while building it. It goes alongside the brief (`~/Developer/iOS Development/TrekPoint/website-app-clip-brief.md`), and it's collected as the work goes (plan: "TrekPoint trail links" in `TASKS.md`). Send it to the TrekPoint maintainer when the website work is done.

## Changes from the brief

- **The GPX is at `https://jordan-christensen.com/api/apps/trekpoint/trails/<id>`**, not `/apps/trekpoint/api/trails/<id>`. The site only sends `/api/` and `/media/` to the backend; the brief's path would have returned the web page's `index.html` with a `200`.
- **The printed link is unchanged:** `https://jordan-christensen.com/apps/trekpoint/t/<id>`, optionally with `?s=<sign>`.

## IDs

- Trail and sign IDs are lowercase slugs: `^[a-z0-9]+(-[a-z0-9]+)*$`, at most 64 characters.
- **IDs are never reused.** A retired trail's ID gets `410` forever, and a retired sign's ID stays on its trail.
- **`other` can't be a sign ID**: scans with an unknown sign are counted under that name.
- Matching is case-sensitive. Pass IDs along exactly as they appear in the link; don't lowercase or trim them.

## Downloading the GPX

| Status | Meaning | What the app should do |
|--------|---------|------------------------|
| `200` | The GPX file | Use it |
| `304` | Unchanged since the `ETag` / `Last-Modified` you sent | Use the cached copy |
| `404` | Unknown or malformed trail ID | "This trail isn't available" |
| `410` | The trail was taken down (retired) | The same message; don't retry |
| `5xx` | Server trouble | Offer a retry |

- **The `Content-Type` is `application/gpx+xml; charset=utf-8`.** Don't require an exact match on `application/gpx+xml`.
- **Every error is JSON** (`{ "error": "…" }`), never HTML. Don't try to parse an error body as GPX.
- **`Cache-Control: public, max-age=300`.** A fix to a trail can take up to 5 minutes to reach a device that already has it in `URLCache`.
- **The file is served exactly as it was uploaded**, so the `trekpoint:color` extension and anything else in the export survive.
- **Other query parameters are ignored**, so adding one doesn't change the response.

## Scans (the counter)

- **Forward the link's `s`** on the GPX request: `…/trails/<id>?s=<sign>`. Without it, the scan counts as "no sign" (`-`).
- **Each `GET` that returns `200` or `304` counts as one scan**, revalidations included. So:
  - Fetch the GPX once per invocation, not on every launch, refresh, or view.
  - To check whether a saved trail has changed without counting a scan, use `HEAD`. It returns the same `ETag` and `Last-Modified`, and `HEAD` requests aren't counted.
- **These count as `other`:** an `s` that isn't one of the trail's active signs (a retired sign, a typo, different capitalization), or one sent more than once (`?s=a&s=b`). An empty `s` counts as no sign.
- **`404` and `410` responses aren't counted.**
- **The site's own tools send `X-Count-Scan: no`,** so their downloads aren't counted: Folio, the backup, and the post-deploy check. TrekPoint and the App Clip must not send it.
- **The counts are a floor.** With `max-age=300`, `URLSession`'s default cache (or a browser's) answers a repeat request within 5 minutes without asking the server, and that request isn't counted. If TrekPoint ever needs every invocation counted, it can send `Cache-Control: no-cache` on that request: the server then answers `304` (counted) when the file hasn't changed.
- **Days are America/Denver days.**
- **Nothing about the visitor is stored with the counts**: no IP address, device, or time of day. The web host's access logs do record IP addresses, as any web server's do, so TrekPoint's privacy policy should mention that trail downloads reach jordan-christensen.com.

## GPX files the site accepts

These matter if TrekPoint's export changes, since uploads go through Folio and are checked by the server:

- GPX 1.0 or 1.1, with at least one track, route, or waypoint with valid coordinates. Each track or route needs at least 2 points, counting all of a track's segments.
- **No `<!DOCTYPE>`.** Files with one are refused, to rule out XML entity tricks. Only the five standard XML entities (`&amp;` and so on) and numeric character references are understood.
- **At most 2 MB.** A very long, densely recorded track could go over.
- `<ele>` must be a number; an empty one is ignored.
- Names are at most 200 characters, and descriptions at most 5,000.

## Stats the site shows

The trail page, its share card, and Folio show stats the server works out at upload. If TrekPoint shows its own, they'll match only if it computes them the same way:

- **Distance:** great-circle (haversine) distance with an Earth radius of 6,371,008.8 m, summed over every track and route. The gap between one track segment and the next isn't counted. It's rounded to the nearest meter.
- **Elevation gain:** meters climbed, counting a change only once it passes 3 m from the last counted point, so GPS noise doesn't add up. It's `null` when no point has an elevation.
- **The name** comes from the first track or route that has a `<name>`, then the file's own (`<metadata><name>`, or `<name>` on `<gpx>` in GPX 1.0), then the first waypoint that has one, then the ID. The description works the same way, from `<desc>`, without the waypoint step.

## The trail page's App Clip card and link previews

- **The tag:** each trail's page (`/apps/trekpoint/t/<id>`) has `<meta name="apple-itunes-app" content="app-id=6743042859, app-clip-bundle-id=com.mazjap.TrekPoint.Clip, app-clip-display=card">`, written into the HTML the server sends. TrekPoint's support and privacy pages have the plain banner (`app-id=6743042859`), and no other page has either.
- **What the card shows** (its title, subtitle, and image) comes from the App Clip experience in App Store Connect, not from the page.
- **An unknown or retired trail ID has no share page,** so its page has no tag and Safari shows no card. Scanning a printed code with the Camera still opens the App Clip, though, because the App Clip experience covers the whole URL prefix. So the clip must handle `404` and `410` itself.
- **Link previews in Messages, Slack, and elsewhere use the GPX file's own text:**
  - The trail's name becomes the preview's title. It's the first track's `<name>` (see "Stats the site shows"), so whatever TrekPoint writes there is shown publicly.
  - The description is the stats in miles and feet ("7.4 mi with 4,790 ft of climbing."), followed by the GPX's `<desc>`.
  - The image is TrekPoint's project image from the site.
- **Changing a trail's signs doesn't change its page.** `?s=` is only for counting, and the page looks the same with or without it.

## The trail web page

What people see without the App Clip (or under Safari's card):

- **One GPX request per visit,** with the link's `s` passed along, so web visits count under the right sign too. **Download GPX** saves the copy the page already has, so it doesn't count again.
- **Colors and marker types follow TrekPoint's own rules,** copied from `PathColor` and `MarkerCategory`:
  - A path's `trekpoint:color` is used if it's a known color name. Otherwise the path is orange when every point has a `<time>` (recorded) and red otherwise (drawn).
  - A marker's `<type>` matches a category by name or ID, ignoring case, and anything else is "Marker".
  - **If TrekPoint adds or renames a color or category, the website needs the same change** (`frontend/src/lib/gpx.ts`).
- **The stats are in miles and feet.**
- **A `404` and a `410` both show "This trail isn't available"**, with the App Store badge and a link to TrekPoint's support page.
- **The App Store badge links to `https://apps.apple.com/app/id6743042859`.**
