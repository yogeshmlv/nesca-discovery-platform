# NESCA Discovery

A full-stack Next.js (App Router) and TypeScript prototype built for the **NESCA Global** screening task, combining two live-data discovery experiences in a single application:

1. **Nearby (`/nearby`)** — Hyperlocal business and service finder with GPS/manual location lookup, plain-language intent parsing, distance sorting, and an interactive Leaflet/OpenStreetMap view.
2. **Discover (`/pulse`)** — Topic-based social feed aggregating real-time posts and videos from **DEV**, **Hacker News**, and **YouTube** into one unified, filterable, and bookmarkable stream.

---

## Features

### Nearby (`/nearby`)
- **Location detection & search**: Use browser GPS (reverse-geocoded via Geoapify) or type a city/area for live address autocomplete.
- **Plain-language search**: Understands queries like `"pharmacies near me"` or `"coffee within 2 km"` by mapping keywords to Geoapify categories and extracting inline radius overrides (100 m – 25 km).
- **Interactive map & details**: Plots numbered pins on OpenStreetMap tiles, sorts results by straight-line Haversine distance, and opens a details modal with address, hours, phone, and Google Maps directions.

### Discover (`/pulse`)
- **Multi-source aggregation**: Queries DEV (`dev.to/api/articles`), Hacker News (`hn.algolia.com`), and YouTube Data API v3 (when `YOUTUBE_API_KEY` is configured) in parallel.
- **Graceful partial failures**: Uses `Promise.allSettled()` so if one platform fails or times out, the remaining sources still render with a non-blocking warning banner and retry button.
- **Filtering & bookmarks**: Filter by platform (`All`, `DEV`, `Hacker News`, `YouTube`), toggle between `Featured` (cross-platform) and `Latest` sorting, and save posts locally in `localStorage`.

---

## Tech Stack

- **Framework**: Next.js 16 (App Router), React 19, TypeScript
- **Data Fetching & Caching**: TanStack React Query (`staleTime: 3 min`, `AbortSignal` cancellation, offline detection)
- **Maps & Location**: Leaflet, OpenStreetMap tiles, Geoapify Geocoding & Places APIs
- **Validation & Testing**: Zod, Vitest, Playwright

---

## Project Structure

```text
app/
├── api/[service]/route.ts   # BFF Route Handler (/api/feed, /api/location, /api/reverse, /api/nearby)
├── nearby/page.tsx          # Nearby route (/nearby)
├── pulse/page.tsx           # Discover route (/pulse)
├── page.tsx                 # Redirects / -> /nearby
├── screen.tsx               # Shared UI, React Query hooks, debouncing, and bookmarks
├── map.tsx                  # Client-only Leaflet map component
├── search.ts                # Plain-language intent parser & Haversine distance helper
├── search.test.ts           # Unit tests for search intent and distance math
├── layout.tsx               # Root layout and metadata
└── style.css                # Application styles
smoke.mjs                    # Playwright E2E smoke test
resilience.mjs               # Playwright network-fault & recovery test
```

---

## Getting Started

### Prerequisites
- **Node.js 24+** and **npm**

### 1. Install dependencies
```bash
npm ci
```

### 2. Configure environment variables
Copy `.env.example` to `.env.local` and add your keys:
```bash
cp .env.example .env.local
```

```env
GEOAPIFY_API_KEY=your_geoapify_key_here
YOUTUBE_API_KEY=your_youtube_key_here
```

- `GEOAPIFY_API_KEY` is required for **Nearby** (`/nearby`) location autocomplete, reverse geocoding, and place search.
- `YOUTUBE_API_KEY` is optional; **DEV** and **Hacker News** work without any API keys.
- Both keys remain strictly on the server. Restart the server after editing `.env.local`, and never commit `.env.local`.

### 3. Run the development server
```bash
npm run dev
```

Open:
- Nearby: [http://localhost:3000/nearby](http://localhost:3000/nearby)
- Discover: [http://localhost:3000/pulse](http://localhost:3000/pulse)

> Note: Browser geolocation requires `localhost` or `HTTPS`.

---

## Production Build

```bash
npm run build
npm start
```

Set the same `GEOAPIFY_API_KEY` and optional `YOUTUBE_API_KEY` environment variables on your hosting provider.

---

## Testing & Verification

### Unit Tests (Vitest)
Tests plain-language category matching, inline `km` radius extraction, and Haversine distance calculation:
```bash
npm test
```

### E2E Smoke Test (Playwright)
With the app running on port `3000` and Chrome installed:
```bash
node smoke.mjs
```

### Resilience & Failure-Mode Tests (Playwright)
Runs against the running production server (`npm run build && npm start`) using network interception to simulate slow responses, `429` rate limits, partial source failures, empty results, and offline recovery:
```bash
node resilience.mjs
```

---

## Architecture & Engineering Notes

- **Backend-for-Frontend (BFF)**: All external requests go through `app/api/[service]/route.ts`, keeping API keys off the client, enforcing Zod input validation, and applying `8.5s` upstream timeouts (`15s` client-side).
- **Caching & Request Coalescing**: `/api/feed` caches in-flight `Promise<Response>` objects for 3 minutes so concurrent identical searches share a single upstream fan-out, and evicts failed or partial-warning responses immediately.
- **Rate Limiting**: Fixed-window per-instance limits (`120` requests/min total, `12` uncached feed searches/min) protect free-tier quotas. For multi-instance production deployments, replace the in-memory counters and cache with a shared store such as Redis.
