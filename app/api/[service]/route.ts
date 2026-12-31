import { intent, distance } from "../../search";
import { z } from "zod";

export const dynamic = "force-dynamic";

const UPSTREAM_TIMEOUT_MS = 8500;
const RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_MINUTE = 120;
const MAX_FEED_SEARCHES_PER_MINUTE = 12;
const FEED_CACHE_TTL_MS = 180_000;

const coordsSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  r: z.coerce.number().positive().max(25).default(5),
});

// In-memory cache & rate-limit state per server instance
const feedCache = new Map<string, { until: number; data: Promise<Response> }>();
let windowResetAt = 0;
let requestCount = 0;
let feedSearchCount = 0;

function jsonResponse(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function fetchJson(url: string, params: Record<string, string>) {
  const res = await fetch(`${url}?${new URLSearchParams(params)}`, {
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    cache: "no-store",
    headers: { "User-Agent": "NESCA-Discovery/1.0" },
  });
  if (!res.ok) throw Error(String(res.status));
  return res.json();
}

/** Allow only http(s) URLs to prevent unsafe links from external APIs. */
function sanitizeUrl(url: string) {
  return /^https?:\/\//i.test(url) ? url : "";
}

function decodeHtmlEntities(text: string) {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

/**
 * Fetches recent posts/videos in parallel from DEV, Hacker News, and (optionally) YouTube.
 * Uses Promise.allSettled so one failing platform does not break the whole feed.
 */
async function fetchDiscoverFeed(query: string) {
  const youtubeKey = process.env.YOUTUBE_API_KEY;
  const topic = query.replace(/#|\blatest\b|\bupdates\b/gi, "").trim() || query;

  const sources: Record<string, Promise<any[]>> = {
    DEV: fetchJson("https://dev.to/api/articles", {
      tag: topic.toLowerCase().replace(/[^a-z0-9]/g, ""),
      per_page: "25",
    }).then((rows) =>
      rows.map((article: any) => ({
        title: article.title,
        author: article.user.name,
        url: article.url,
        image: article.cover_image,
        avatar: article.user.profile_image_90,
        date: article.published_at,
        body: article.description,
      })),
    ),

    "Hacker News": fetchJson("https://hn.algolia.com/api/v1/search_by_date", {
      query: topic,
      restrictSearchableAttributes: "title",
      queryType: "prefixNone",
      typoTolerance: "false",
      tags: "story",
      hitsPerPage: "25",
    }).then((res) =>
      res.hits.map((story: any) => ({
        title: story.title,
        author: story.author,
        url: `https://news.ycombinator.com/item?id=${story.objectID}`,
        date: story.created_at,
        body:
          story.url ||
          story.story_text?.replace(/<[^>]*>/g, " ").slice(0, 230),
      })),
    ),
  };

  if (youtubeKey) {
    sources.YouTube = fetchJson("https://www.googleapis.com/youtube/v3/search", {
      key: youtubeKey,
      part: "snippet",
      type: "video",
      q: topic,
      order: "date",
      maxResults: "12",
    }).then((res) =>
      res.items.map(({ id, snippet }: any) => ({
        title: decodeHtmlEntities(snippet.title),
        author: decodeHtmlEntities(snippet.channelTitle),
        url: `https://www.youtube.com/watch?v=${id.videoId}`,
        image: snippet.thumbnails.medium.url,
        date: snippet.publishedAt,
        body: snippet.description,
      })),
    );
  }

  const sourceNames = Object.keys(sources);
  const settled = await Promise.allSettled(Object.values(sources));
  const warnings: string[] = [];
  const seenTitles = new Set<string>();

  const items = settled
    .flatMap((result, index) => {
      const source = sourceNames[index];
      if (result.status === "rejected") {
        warnings.push(`${source} unavailable`);
        return [];
      }
      return result.value
        .filter((item) => item.title && sanitizeUrl(item.url) && item.author && item.date)
        .map((item) => ({ ...item, source }));
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .filter((item) => {
      const normalizedTitle = item.title.trim().toLowerCase();
      if (seenTitles.has(normalizedTitle)) return false;
      seenTitles.add(normalizedTitle);
      return true;
    });

  const allFailed = warnings.length === settled.length;
  return jsonResponse(
    { items, warnings, sources: sourceNames },
    allFailed ? 503 : 200,
  );
}

/** Handles `/api/feed` with 3-minute caching and concurrent request coalescing. */
async function handleFeedRequest(query: string, now: number) {
  const cacheKey = query.toLowerCase().replace(/\s+/g, " ");
  const cached = feedCache.get(cacheKey);
  if (cached && cached.until > now) {
    return (await cached.data).clone();
  }

  if (++feedSearchCount > MAX_FEED_SEARCHES_PER_MINUTE) {
    return jsonResponse({ error: "Search limit reached. Retry in a minute." }, 429);
  }

  for (const [key, entry] of feedCache) {
    if (entry.until <= now) feedCache.delete(key);
  }

  const pendingResponse = fetchDiscoverFeed(query);
  feedCache.set(cacheKey, { until: now + FEED_CACHE_TTL_MS, data: pendingResponse });

  const response = await pendingResponse;
  const body = await response.clone().json();
  if (!response.ok || body.warnings.length > 0) {
    feedCache.delete(cacheKey);
  }
  return response.clone();
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const service = url.pathname.split("/").pop();
  const params = url.searchParams;
  const query = params.get("q")?.trim() || "";

  if (query.length > 100 || (!query && service !== "reverse")) {
    return jsonResponse({ error: "Enter a search of 1–100 characters." }, 400);
  }

  try {
    const now = Date.now();
    if (now >= windowResetAt) {
      windowResetAt = now + RATE_LIMIT_WINDOW_MS;
      requestCount = 0;
      feedSearchCount = 0;
    }
    if (++requestCount > MAX_REQUESTS_PER_MINUTE) {
      return jsonResponse({ error: "Too many requests. Retry in a minute." }, 429);
    }

    if (service === "feed") {
      return await handleFeedRequest(query, now);
    }

    const geoapifyKey = process.env.GEOAPIFY_API_KEY;
    if (!geoapifyKey) {
      return jsonResponse(
        {
          error:
            "Nearby needs GEOAPIFY_API_KEY in .env.local. Restart the server after adding it.",
        },
        503,
      );
    }

    const callGeoapify = (path: string, args: Record<string, string>) =>
      fetchJson(`https://api.geoapify.com/${path}`, {
        ...args,
        apiKey: geoapifyKey,
        lang: "en",
      });

    if (service === "location") {
      const data = await callGeoapify("v1/geocode/search", {
        text: query,
        limit: "5",
      });
      return jsonResponse({
        items: data.features.map((feature: any) => ({
          lat: feature.properties.lat,
          lon: feature.properties.lon,
          label: feature.properties.formatted,
        })),
      });
    }

    const parsed = coordsSchema.safeParse(Object.fromEntries(params));
    if (!parsed.success) {
      return jsonResponse({ error: "Choose a valid location and radius." }, 400);
    }

    const { lat, lon, r } = parsed.data;

    if (service === "reverse") {
      const data = await callGeoapify("v1/geocode/reverse", {
        lat: String(lat),
        lon: String(lon),
      });
      return jsonResponse({ label: data.features[0]?.properties.formatted });
    }

    if (service !== "nearby") {
      return jsonResponse({}, 404);
    }

    const { category, name, radius } = intent(query, r);
    const data = await callGeoapify("v2/places", {
      categories: category,
      ...(name ? { name } : {}),
      filter: `circle:${lon},${lat},${radius}`,
      bias: `proximity:${lon},${lat}`,
      limit: "40",
    });

    const items = data.features
      .map(({ properties }: any) => ({
        title: properties.name || properties.address_line1 || properties.formatted,
        address: properties.formatted,
        lat: properties.lat,
        lon: properties.lon,
        id: properties.place_id,
        meters: distance(lat, lon, properties.lat, properties.lon),
        phone: properties.contact?.phone,
        hours: properties.opening_hours,
        website: sanitizeUrl(properties.website || ""),
      }))
      .sort((a: any, b: any) => a.meters - b.meters);

    return jsonResponse({ items, radius });
  } catch (err) {
    const isRateLimited = String(err).includes("429");
    return jsonResponse(
      {
        error: isRateLimited
          ? "Request limit reached. Please try again later."
          : "Location service unavailable. Check the key or retry shortly.",
      },
      502,
    );
  }
}
