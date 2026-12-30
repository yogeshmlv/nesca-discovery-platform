import { intent, distance } from "../../search";
import { z } from "zod";
export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
async function get(url: string, params: Record<string, string>) {
  const res = await fetch(url + "?" + new URLSearchParams(params), {
    signal: AbortSignal.timeout(8500),
    cache: "no-store",
    headers: { "User-Agent": "NESCA-Discovery/1.0" },
  });
  if (!res.ok) throw Error(String(res.status));
  return res.json();
}
const safe = (url: string) => (/^https?:\/\//i.test(url) ? url : "");
async function feed(q: string) {
  const key = process.env.YOUTUBE_API_KEY;
  const topic = q.replace(/#|\blatest\b|\bupdates\b/gi, "").trim() || q;
  const sources: Record<string, Promise<any[]>> = {
    DEV: get("https://dev.to/api/articles", {
      tag: topic.toLowerCase().replace(/[^a-z0-9]/g, ""),
      per_page: "25",
    }).then((rows) =>
      rows.map((a: any) => ({
        title: a.title,
        author: a.user.name,
        url: a.url,
        image: a.cover_image,
        avatar: a.user.profile_image_90,
        date: a.published_at,
        body: a.description,
      })),
    ),
    "Hacker News": get("https://hn.algolia.com/api/v1/search_by_date", {
      query: topic,
      restrictSearchableAttributes: "title",
      queryType: "prefixNone",
      typoTolerance: "false",
      tags: "story",
      hitsPerPage: "25",
    }).then((r) =>
      r.hits.map((a: any) => ({
        title: a.title,
        author: a.author,
        url: "https://news.ycombinator.com/item?id=" + a.objectID,
        date: a.created_at,
        body: a.url || a.story_text?.replace(/<[^>]*>/g, " ").slice(0, 230),
      })),
    ),
  };
  if (key)
    sources.YouTube = get("https://www.googleapis.com/youtube/v3/search", {
      key,
      part: "snippet",
      type: "video",
      q: topic,
      order: "date",
      maxResults: "12",
    }).then((r) =>
      r.items.map(({ id, snippet: a }: any) => ({
        title: decode(a.title),
        author: decode(a.channelTitle),
        url: "https://www.youtube.com/watch?v=" + id.videoId,
        image: a.thumbnails.medium.url,
        date: a.publishedAt,
        body: a.description,
      })),
    );
  const results = await Promise.allSettled(Object.values(sources));
  const warnings: string[] = [],
    seen = new Set<string>();
  const items = results
    .flatMap((r, i) => {
      const source = Object.keys(sources)[i];
      if (r.status === "rejected") {
        warnings.push(source + " unavailable");
        return [];
      }
      return r.value
        .filter((a) => a.title && safe(a.url) && a.author && a.date)
        .map((a) => ({ ...a, source }));
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .filter((a) => {
      const id = a.title.trim().toLowerCase();
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  return reply(
    { items, warnings, sources: Object.keys(sources) },
    warnings.length === results.length ? 503 : 200,
  );
}
function decode(s:string){
  return s.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,"&");
}

// Bound upstream work per warm instance, including concurrent identical searches.
const feeds = new Map<string,{until:number, data:Promise<Response>}>();
let reset = 0, requests = 0, searches = 0;
export async function GET(req: Request) {
  const url = new URL(req.url),
    service = url.pathname.split("/").pop();
  const p = url.searchParams,
    q = p.get("q")?.trim() || "";
  if (q.length > 100 || (!q && service !== "reverse"))
    return reply({ error: "Enter a search of 1–100 characters." }, 400);
  try {
    const now = Date.now();
    if(now >= reset){ reset=now+60000; requests=searches=0; }
    if(++requests>120) return reply({error:"Too many requests. Retry in a minute."},429);
    if (service === "feed") {
      const id=q.toLowerCase().replace(/\s+/g," ");
      const cached=feeds.get(id);
      if(cached && cached.until>now) return (await cached.data).clone();
      if(++searches>12) return reply({error:"Search limit reached. Retry in a minute."},429);
      for(const [key,value] of feeds) if(value.until<=now) feeds.delete(key);
      const data=feed(q);
      feeds.set(id,{until:now+180000,data});
      const response=await data;
      if(!response.ok || (await response.clone().json()).warnings.length) feeds.delete(id);
      return response.clone();
    }
    const apiKey = process.env.GEOAPIFY_API_KEY;
    if (!apiKey)
      return reply(
        {
          error:
            "Nearby needs GEOAPIFY_API_KEY in .env.local. Restart the server after adding it.",
        },
        503,
      );
    const geo = (path: string, args: Record<string, string>) =>
      get("https://api.geoapify.com/" + path, { ...args, apiKey, lang: "en" });
    if (service === "location") {
      const data = await geo("v1/geocode/search", { text: q, limit: "5" });
      return reply({
        items: data.features.map((f: any) => ({
          lat: f.properties.lat,
          lon: f.properties.lon,
          label: f.properties.formatted,
        })),
      });
    }
    const coords = z
      .object({
        lat: z.coerce.number().min(-90).max(90),
        lon: z.coerce.number().min(-180).max(180),
        r: z.coerce.number().positive().max(25).default(5),
      })
      .safeParse(Object.fromEntries(p));
    if (!coords.success)
      return reply({ error: "Choose a valid location and radius." }, 400);
    const { lat, lon, r } = coords.data;
    if (service === "reverse")
      return reply({
        label: (
          await geo("v1/geocode/reverse", {
            lat: String(lat),
            lon: String(lon),
          })
        ).features[0]?.properties.formatted,
      });
    if (service !== "nearby") return reply({}, 404);
    const { category, name, radius } = intent(q, r);
    const data = await geo("v2/places", {
      categories: category,
      ...(name ? { name } : {}),
      filter: "circle:" + lon + "," + lat + "," + radius,
      bias: "proximity:" + lon + "," + lat,
      limit: "40",
    });
    const items = data.features
      .map(({ properties: a }: any) => ({
        title: a.name || a.address_line1 || a.formatted,
        address: a.formatted,
        lat: a.lat,
        lon: a.lon,
        id: a.place_id,
        meters: distance(lat, lon, a.lat, a.lon),
        phone: a.contact?.phone,
        hours: a.opening_hours,
        website: safe(a.website || ""),
      }))
      .sort((a: any, b: any) => a.meters - b.meters);
    return reply({ items, radius });
  } catch (e) {
    return reply(
      {
        error: String(e).includes("429")
          ? "Request limit reached. Please try again later."
          : "Location service unavailable. Check the key or retry shortly.",
      },
      502,
    );
  }
}
