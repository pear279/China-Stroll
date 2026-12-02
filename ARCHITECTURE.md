# China Stroll Architecture

## Tech Stack

- Client: React 19, TypeScript, Vite 8, Tailwind CSS 4, PWA
- Map: project-owned mapcn components on MapLibre GL JS
- API: Hono application shared by Cloudflare Pages Functions and a standalone Worker
- Database/Auth: Supabase PostgreSQL 17, Auth, Row Level Security and Realtime
- AI: provider abstraction in the Worker; current chat and embedding adapters use SiliconFlow-compatible APIs
- Validation: Zod, Vitest, oxlint, TypeScript and transactional SQL tests

Supported local runtime is Node.js 22 or 24 on Apple silicon. Dependencies are installed on the current machine with `npm ci`; copied `node_modules` directories are unsupported.

## System / Components

```mermaid
flowchart TB
  Web["React PWA: Attractions / Map / Tools / Mine"] --> API["Hono API"]
  Web --> TravelMap["TravelMap product wrapper"]
  TravelMap --> Mapcn["mapcn components"]
  Mapcn --> MapLibre["MapLibre GL JS"]
  API --> Supabase["Supabase PostgreSQL + Auth + RLS"]
  API --> AI["AI provider adapter"]
  API --> External["Map, route, exchange-rate and travel providers"]
  Supabase --> Realtime["Trip and opt-in location updates"]
  Realtime --> Web
```

The four modules are presentation boundaries, not separate data silos. `Trip`, `Place`, `TripStop`, `Reservation` and authenticated user identity are shared application state.

## Frontend Information Architecture

- `/attractions`: current/nearby place, discovery, filters, recommendations and place detail.
- `/map`: map-first view of nearby and trip places, selected-place action sheet and navigation.
- `/tools`: navigation/taxi, payment/exchange and service numbers; a compact `Translation & AI` entry card routes to the secondary `/tools/translation` page, which switches between an AI Translation tab (custom text translation, add-to-common-phrases, expandable common phrase cards) and an AI Chat tab (inline conversation with a fixed composer) through the shared `api.translateText` / `api.chat` boundaries.
- `/me`: a personal travel hub rather than a settings page — a compact profile card, a quick-options row (Saved / Visited / Language), a shared-members avatar row with an invite bottom sheet, and the full My itinerary experience embedded inline as its fourth section (a Week/Month calendar over the trip's onboarding date range, a selected-date row with an Edit-day sheet, a Schedule/Reservations toggle, a task-list Schedule with per-stop completion checkboxes and drag reorder, and a task-list Reservations tab with Add/complete/remove-confirm). Deeper screens are `/me/edit-profile` (avatar preview, nickname, country, language, single-select traveler title and optional phone/email), `/me/saved` and `/me/visited` (list-mode place collections reusing the compact place card), and `/me/member/:userId` (member profile with disabled Message/Call until contact data exists); the former `/me/itinerary` route now redirects to `/me`. Plan check and private places are retained in code and endpoints but not surfaced on the page. Location sharing is exposed from the Map module, not Mine.

The application uses React Router with `BrowserRouter`; browser back/forward and direct loads preserve the four formal module paths. Place selection crosses modules through a stable `selectedPlaceId`; module components never copy a supplier-specific place object into their own state.

Cloudflare Pages uses its default SPA fallback because the project has no top-level `404.html`. A catch-all `_redirects` rule is intentionally absent: Wrangler 4.127 identifies `/* /index.html 200` as an infinite loop. `apps/web/public/_routes.json` keeps `/health` and `/v1/*` in the Pages Functions routing scope, so module paths return `index.html` while API paths continue to return JSON.

### Desktop mobile preview

At top-level browser widths above 700px, `DevicePreview` renders the same URL inside a same-origin 390px iframe, surrounded by a centered phone frame. Nested frames render the app directly, so media queries, viewport units, fixed navigation and sheets use the actual mobile viewport without recursive previews. At 700px and below the app renders directly. The iframe delegates geolocation, microphone, camera and clipboard permissions; browser consent and existing product permission checks still apply. Desktop frame height adapts to the available window height.

### Sign-in and onboarding

The single-screen landing page ("Get started") always opens first on load and refresh, guarded by an in-memory `entered` flag that resets on every boot; it is not a route, so direct module paths still render the welcome before entering. Its only entry is the "Get started" CTA, which calls `supabase.auth.signInAnonymously()` when there is no session and then routes by persisted state: a returning user with `china-stroll-trip-id` (or an already-restored trip) skips onboarding and lands on `/attractions`, while a first-time user completes a three-step onboarding — nickname (profile `display_name`), party size (`trips.traveler_count`), and trip start/end dates — whose final "Start my trip" creates the trip and navigates to `/attractions`. Because the session is persisted by Supabase and the trip id is persisted in `localStorage`, a returning user never re-enters onboarding. A local preview remains the fallback when Supabase is not configured and skips the welcome gate. The email magic-link welcome was removed.

## Data Model

Existing core tables:

- Content: `places`, `place_localizations`, `guide_segments`, `place_sources`, `place_media`, `place_search_documents`, `place_visit_information`, `place_visit_information_sources`.
- Users/trips: `user_profiles`, `trips`, `trip_members`, `trip_invitations`, `trip_days`, `trip_stops`.
- Personal/agent: `place_library_items`, `reservations`, `agent_suggestions`, `trip_change_log`.

Implemented location-sharing tables:

- `trip_location_sharing_preferences`: one row per trip member, containing `trip_id`, `user_id`, `enabled`, `enabled_at`, `expires_at`, `updated_at`.
- `trip_member_locations`: at most one current point per trip member, containing WGS84 latitude/longitude, sharing state, update time and expiry.

RLS requires current active trip membership for reads and exposes only enabled, non-expired points. Browser clients cannot write these tables directly: service-role-only commands verify the authenticated actor and active membership before changing the preference or latest point. Enable/disable and current-point uploads serialize on the same trip-member transaction lock, so an overlapping upload cannot recreate a point after revocation. Disabling sharing revokes the current point in the same server-side command. Historical location trails are out of scope for the first version.

Implemented private-place tables:

- `private_places`: trip-scoped, user-created hotel/restaurant/meeting-point/other locations with an opaque product `id`, optional WGS84 coordinate, address, and notes. They are a separate trust class from reviewed `places` and are never returned by public place APIs. `trip_stops.private_place_id` and `reservations.private_place_id` link to them; a stop or reservation holds either a reviewed `place_id` or a `private_place_id`, never both.

Private photo/travel records still need separate tables before implementation; visibility defaults to `private`. Public community records must not reuse private storage paths or bypass moderation state.

## Place Data Publishing Pipeline

1. Source materials remain under `data/` and `references/`.
2. A version-controlled curated JSON package contains exactly the approved first 20 places.
3. Each place includes stable fields, WGS84 display coordinate, OSM traceability, `zh-CN` and `en` content, visit information and field-level sources.
4. A deterministic validator rejects missing languages, invalid coordinates, missing sources, malformed opening hours and stale review dates.
5. A deterministic generator produces an idempotent Supabase migration.
6. `npm run db:verify` rebuilds the local database twice and executes transactional permission/command tests.
7. Only published localization plus reviewed WGS84 coordinates are returned by public APIs.

Unknown dynamic facts remain explicitly unknown. Search snippets, aggregators and unsourced model output cannot publish opening times, price or booking rules.

## Display Image Pipeline

Source of truth: `data/processed/place-display-images`.

- Filename format is `<display-image-id>-stamp-square.(png|jpg)`.
- `forbidden-city` intentionally maps to the source image id `palace-museum`.
- A deterministic script validates coverage and copies/converts images to `apps/web/public/places`.
- Web code resolves a place to the generated public asset; it does not read `data/50景点图片附件`.
- Real photographs are excluded from build inputs.
- Generated images should be resized and encoded for web delivery while retaining the source mapping in a manifest.

## API Surface

Implemented:

- Public places: list, detail and guide.
- Authenticated place question and place-library endpoints.
- Place intelligence: reviewed local answers are public; paid SiliconFlow/Tavily calls are separately rate-limited per authenticated user or `CF-Connecting-IP`. The Tavily adapter validates the API payload and exposes only safe public HTTPS citations; it does not fetch search-result pages.
- Trip create/read, add day, add/update/move/remove stops, create suggestion and confirm suggestion.
- Preference-aware place recommendation.
- Reservation create/read/update/delete.
- Profile read/update.
- Membership: list members and invitations, create/preview/accept/revoke invitations, remove members.
- Stop field edits (start time, duration, transport, notes), cross-day movement, and trip-day date/title/notes edits.
- AI reservation draft (read-only; never calls a reservation write command).
- Tools: a provider-neutral exchange adapter (returns an honest unavailable state without a configured provider) and bounded text translation over the SiliconFlow chat adapter.
- Private places: trip-scoped hotels/restaurants/meeting points with create, list, and add-to-day; stops and reservations can link to either a reviewed place or a private place through one product place identity.

Next required endpoints:

- Private records and offline cache.

Implemented location-sharing endpoints:

- Read sharing state and server-filtered visible peer points.
- Enable or disable the caller's trip-scoped sharing preference.
- Replace the caller's single current WGS84 point and refresh its ten-minute expiry.

### Membership and invitation invariants

- Invitation tokens are generated in the Worker as 32 random bytes, encoded URL-safe without padding, and sent only once in the create response URL. Only a SHA-256 hex hash reaches the database; raw tokens never appear in rows or logs.
- Invitation and membership commands are audited in `trip_change_log` without incrementing `trips.version` (membership does not reorder stops or days). The former `unique (trip_id, version)` constraint is relaxed to a non-unique index; `command_id` remains the unique idempotency key.
- Only an active owner can create/revoke invitations or remove members; the owner cannot be removed; acceptance atomically locks the invitation, checks expiry/revocation/usage, upserts an active membership and increments `use_count`.

All trip writes use a command id, expected trip version, permission check and change log. AI-generated changes use the same write path as explicit user changes.

## Key Interactions

### Discover to itinerary

Attractions list → place detail → choose day → add stop command → new trip version → Mine itinerary and Map update from the same snapshot.

The active trip day is shared by Attractions, Map, and Mine. Attractions exposes it as the target-day selection for new stops; Map and Mine use it to filter both day stops and day-linked reservations.

### Mine itinerary editing

Mine adds only reviewed, not-yet-scheduled places to the selected day. Reordering normalizes the selected day's `sortOrder` values and writes the complete move set as one versioned command; deletion uses the same command boundary. The preview applies equivalent deterministic local transitions.

Stop completion ("visited") is derived from client-side `completedStopIds` (a stable-id set persisted in `localStorage`) and the rule "a place is visited when at least one of its stops is completed", so Visited stays in sync with the schedule without a second independent store. It will move to a persisted `trip_stops` completed column and a Worker command before completion is server-authoritative.

### Reservation management

Reservations are private trip records returned with the shared trip snapshot. Create, update, and delete each use a versioned command with membership, idempotency, and change-log checks; the client may create or edit a draft, while AI has no direct reservation write path. Reservation "done" is a client-side task state (`completedReservationIds`) styled identically to stop completion, and deletion asks for confirmation before calling the remove command.

### Map navigation

Map/list selection → set `selectedPlaceId` → action sheet → user chooses Apple Maps, Google Maps or a China-local provider → external app/browser handles navigation. The internal map never claims its dotted visit-order line is a calculated route.

The Map module renders the selected day's ordered itinerary separately from nearby recommendations. It shares `selectedDay` and `selectedPlaceId` with Mine; itinerary selection highlights the matching marker when coordinates exist. Private stops are rendered with a distinct trust label and never receive an invented coordinate; coordinate-less private stops stay text-only in Mine.

The visual boundary remains the project-owned MapLibre/mapcn wrapper. The formal basemap tile provider, its attribution/license, and Beijing-network verification are recorded in the Package 6 acceptance checklist; the current map is a development wrapper and is not the shipping basemap.

The map and itinerary list consume the same selected-day stop set for route-order display. The shared bottom sheet moves keyboard focus into the dialog, wraps tab navigation, and restores focus on close.

### Location sharing

The Map entry expands sharing controls without changing consent. Its panel uses the same expiration-filtered peer points as the map and exposes a dedicated retry when server revocation fails.

Mine privacy control → show associated members and sharing explanation → user enables switch → foreground geolocation permission → server stores one current point with a ten-minute expiry → RLS exposes it only to current active trip members. Turning the switch off first stops browser watches, then revokes server visibility; failed revocation remains visible and retryable while server expiry is the fallback.

Map consumes the same server-filtered snapshot. While the shared page controller is mounted, it refreshes that snapshot periodically with one request at a time; scope changes and unmounts invalidate delayed responses. It renders unexpired peer points with a visually distinct member marker, identity, relative update time and expiry context. It never connects member positions or presents a route/history trail; sharing failures leave ordinary map and itinerary browsing available.

### AI recommendation

Client sends explicit trip, preference and location scope → Worker retrieves a small set of reviewed place documents → model produces reasons and structured proposed changes → client previews impact → user confirms → server checks permission/version and writes.

## Directory Structure

- `apps/web`: React PWA and public generated display assets
- `apps/worker`: reusable Hono API
- `components/ui`: project-owned UI primitives including mapcn-derived map components
- `packages/shared`: domain types and deterministic shared logic. `src/place-contracts.ts` is the shared place contract boundary for catalog payloads plus question/recommendation trust invariants; `src/index.ts` re-exports it while place discovery logic lands separately.
- `functions`: Cloudflare Pages adapter
- `supabase`: migrations, database types and transactional SQL tests
- `scripts`: deterministic validation, generation and local verification commands
- `data`: source and processed content; most processed inputs are intentionally ignored from Git
- `references`: research, legacy PRD and historical implementation records
- `docs/superpowers`: approved feature designs and implementation plans

Root `PRODUCT.md`, `ARCHITECTURE.md`, `TASKS.md` and `AGENTS.md` are authoritative when legacy references conflict with the current product direction.

## Edge Cases & Failure Modes

- Location denied/unavailable: keep place search and manual map selection usable; do not silently keep sharing enabled without a location.
- Sharing disabled or expired: stop uploading and remove/restrict the last point immediately.
- Member removed: location and trip access end through RLS without waiting for a client refresh.
- Dynamic place information expired: display the reviewed text with a recheck warning; AI cannot convert it into a current certainty.
- Missing place image: fail the image-pipeline check before build; do not fall back to a real photograph.
- Map/route provider unavailable: keep the place list and third-party navigation links usable.
- AI unavailable: return reviewed guide excerpts or deterministic itinerary rules.
- Version conflict: do not apply stale trip or AI changes; reload and ask the user to review again.
- Offline trip write: do not queue and replay stale writes automatically.
- Build-native module failure: delete the exact project `node_modules` through `npm ci` and reinstall on this machine; never copy native bindings between machines.

## Security and Privacy

- Browser uses only publishable credentials; service-role and AI keys remain server-side.
- All public tables use RLS and explicit grants.
- Location, order numbers, preferences and private records use minimum visibility and retention.
- Logs must not contain raw access tokens, exact location history, service-role keys or AI secrets.
- Public community publishing requires a separate moderation gate and is not enabled by merely changing a record visibility field.
