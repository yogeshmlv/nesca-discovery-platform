"use client";
import { useEffect, useState } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import {
  MapPin,
  LocateFixed,
  Search,
  Bookmark,
  ArrowUpRight,
  X,
  Compass,
  Navigation,
  Play,
  Layers,
  CircleAlert, RefreshCw, WifiOff, LoaderCircle,
} from "lucide-react";
import MapView from "./map";
const empty: any[] = [];
async function api(
  path: string,
  params: Record<string, string>,
  signal?: AbortSignal,
) {
  const res = await fetch("/api/" + path + "?" + new URLSearchParams(params), {
    signal: signal ? AbortSignal.any([signal,AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
  }).catch((e)=>{
    if(signal?.aborted) throw e;
    throw Error(e.name==="TimeoutError"?"The search took too long. Please retry.":"Couldn’t connect. Check your connection and try again.");
  });
  const data = await res.json().catch(()=>{throw Error("The service didn’t respond as expected. Please retry.")});
  if (!res.ok)
    throw Error(
      data.error || data.warnings?.join(" · ") || "Service unavailable",
    );
  if(path!=="reverse"&&!Array.isArray(data?.items)) throw Error("Couldn’t read these results. Try again.");
  return data;
}
function Loading({feed}:{feed:boolean}){
  return <div className="loading" role="status">
    <div className="progress"><LoaderCircle/>{feed?"Finding recent posts…":"Finding nearby places…"}</div>
    {[0,1,2].map(i=><article key={i} aria-hidden="true" className="placeholder">
      {feed && i===0 && <div className="shimmer cover"/>}
      <div className="row"><div className="shimmer dot"/><div className="lines"><div className="shimmer"/><div className="shimmer"/></div></div>
    </article>)}
  </div>
}
function useDelay(value: string) {
  const [v, set] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => set(value.trim()), 600);
    return () => clearTimeout(t);
  }, [value]);
  return v;
}
export default function Screen({ feed }: { feed: boolean }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            staleTime: 180000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <Main feed={feed} />
    </QueryClientProvider>
  );
}
function Main({ feed }: { feed: boolean }) {
  const [input, set] = useState(
      feed ? "Latest AI updates" : "Pharmacies near me",
    ),
    [loc, type] = useState(""),
    [place, pick] = useState<any>(null),
    [radius, range] = useState("5"),
    [limit, expand] = useState(8),
    [latest, sortLatest] = useState(false),
    [source, filter] = useState("All"),
    [detail, choose] = useState<any>(null),
    [message, say] = useState(""),
    [saved, save] = useState<any[]>([]),
    [only, show] = useState(false);
  const q = useDelay(input),
    address = useDelay(loc);
  useEffect(() => {
    try {
      const stored=JSON.parse(localStorage.getItem("pulse") || "[]");
      if(Array.isArray(stored)) save(stored.filter(a=>a?.title && /^https?:\/\//i.test(a.url)));
    } catch {say("Saved posts are unavailable in this browser.")}
  }, []);
  const locations = useQuery({
    queryKey: ["location", address],
    enabled: !feed && !place && address.length > 1 && address===loc.trim(),
    queryFn: ({ signal }) => api("location", { q: address }, signal),
  });
  const results = useQuery({
    queryKey: [feed, q, place, radius],
    enabled: !!q && q===input.trim() && (feed || !!place) && !only,
    queryFn: ({ signal }) =>
      feed
        ? api("feed", { q }, signal)
        : api(
            "nearby",
            { q, lat: place.lat, lon: place.lon, r: radius },
            signal,
          ),
  });
  const items: any[] = only ? saved : results.data?.items || empty;
  useEffect(()=>expand(8),[q,place,radius]);
  function select(a: any) {
    pick(a);
    type(a.label);
    say("");
    choose(null);
  }
  function gps() {
    if(!navigator.geolocation) return say("Enter a city or address. This browser doesn’t support location access.");
    say("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = String(pos.coords.latitude),
          lon = String(pos.coords.longitude);
        const label =
          (await api("reverse", { lat, lon }).catch(() => null))?.label ||
          "Current location";
        select({ lat: +lat, lon: +lon, label });
      },
      () => say("Location unavailable. Enter a city or address instead."),
      { timeout: 10000 },
    );
  }
  function search(v: string) {
    set(v);
    filter("All");
    show(false);
    choose(null);
  }
  let list = items.filter((a) => source === "All" || a.source === source);
  if(feed && !only && !latest && source==="All"){
    const featured=["YouTube","DEV","Hacker News"].map(s=>list.find(a=>a.source===s)).filter(Boolean);
    list=[...featured,...list.filter(a=>!featured.includes(a))];
  }
  const locating=!place&&!feed;
  const query=locating?locations:results;
  const typing=locating?address!==loc.trim():q!==input.trim();
  const paused=query.isPaused;
  const warnings=locating?[]:results.data?.warnings||[];
  const partial=warnings.length>0;
  const pending=!only&&!locating&&(typing||(!results.data&&results.isFetching));
  return (
    <>
      <header>
        <nav>
          <strong>
            <Layers /> nesca
          </strong>
          <a className={!feed ? "active" : ""} href="/nearby">
            <MapPin />
            Nearby
          </a>
          <a className={feed ? "active" : ""} href="/pulse">
            <Compass />
            Discover
          </a>
        </nav>
      </header>
      <main className={feed ? "feed" : ""}>
        <section>
          <div className="row">
            <h1>{feed ? "Discover" : "Nearby"}</h1>
            {feed ? (
              <button
                className={only ? "active" : ""}
                onClick={() => {
                  show(!only);
                  filter("All");
                }}
              >
                <Bookmark /> Saved {saved.length || ""}
              </button>
            ) : (
              <button onClick={gps}>
                <LocateFixed />
                Use my location
              </button>
            )}
          </div>
          {!feed && (
            <>
              <label>
                <MapPin />
                <input
                  aria-label="Location"
                  value={loc}
                  onFocus={e=>e.target.select()}
                  onKeyDown={e=>{
                    if(e.key==="Enter" && !place && address===loc.trim() && locations.data?.items.length) select(locations.data.items[0]);
                  }}
                  placeholder="Enter a city, area or address"
                  onChange={(e) => {
                    type(e.target.value);
                    pick(null);
                    say("");
                  }}
                />
              </label>
              {message && <p role="status">{message}</p>}
              {!place && loc.trim().length>1 && (typing || locations.isFetching) && <div className="progress" role="status"><LoaderCircle/>Finding locations…</div>}
              {!place &&
                address === loc.trim() &&
                locations.data?.items.map((a: any, i: number) => (
                  <button className="option" key={i} onClick={() => select(a)}>
                    {a.label}
                  </button>
                ))}
              {!place && !typing && locations.data?.items.length === 0 && (
                <p>No locations found. Try a nearby city.</p>
              )}
            </>
          )}
          <label>
            <Search />
            <input
              aria-label="Search"
              placeholder={
                feed ? "Search a topic or tag" : "Find a service nearby"
              }
              value={input}
              onChange={(e) => search(e.target.value)}
            />
            {input && (
              <button aria-label="Clear search" onClick={() => search("")}>
                <X />
              </button>
            )}
          </label>
          <div className="chips">
            {(feed
              ? ["AI", "Technology", "React", "Startups", "Python"]
              : [
                  "Pharmacies",
                  "Health",
                  "Groceries",
                  "Cafés",
                  "Restaurants",
                  "ATM",
                  "Hotels",
                ]
            ).map((t) => (
              <button
                key={t}
                className={
                  input.toLowerCase().includes(t.toLowerCase()) && !only
                    ? "active"
                    : ""
                }
                onClick={() => search(t)}
              >
                {feed ? "#" : ""}
                {t}
              </button>
            ))}
          </div>
          {feed ? (
            <>
              <h3>Source</h3>
              <div className="chips">
                {[
                  "All",
                  ...(results.data?.sources || ["DEV", "Hacker News"]),
                ].map((t) => (
                  <button
                    className={source === t ? "active" : ""}
                    key={t}
                    onClick={() => filter(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="row">
              <b>Search radius</b>
              <select
                aria-label="Radius"
                value={radius}
                onChange={(e) => {range(e.target.value);set(input.replace(/(?:within\s*)?\d+(?:\.\d+)?\s*km/i,"").trim())}}
              >
                {[1, 2, 5, 10, 25].map((n) => (
                  <option key={n} value={n}>
                    {n} km
                  </option>
                ))}
              </select>
            </div>
          )}
          {feed && message && <p role="status">{message}</p>}
          {!only && !typing && (paused||query.error||partial) && (
            <div className="notice" role="alert">
              {paused?<WifiOff/>:<CircleAlert/>}
              <div><b>{paused?"You’re offline":query.error?"Search interrupted":"Some sources didn’t respond"}</b>
              <p>{paused?"Search will resume when you reconnect.":query.error?.message||warnings.join(" · ")}</p>
              {!paused && <button disabled={query.isFetching} onClick={()=>query.refetch()}><RefreshCw/>{query.isFetching?"Retrying…":"Retry"}</button>}</div>
            </div>
          )}
        </section>
        <div className="content" aria-busy={pending}>
          {pending ? <Loading feed={feed}/> : <>
          {!feed && !place && (
            <article className="intro">
              <MapPin size={46} />
              <h2>Find what you need, nearby.</h2>Choose a location to see live
              results.
            </article>
          )}
          {!feed && place && (
            <><MapView place={place} items={items} limit={limit} choose={choose} />
            <a className="credit" href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Powered by Geoapify</a></>
          )}
          {!only && results.isFetching && (
            <p role="status">Updating results…</p>
          )}
          {!only && !q && <p>Enter a search to get started.</p>}
          {feed && !only && source==="All" && results.data ?
            <div className="row sort"><h3>{latest?"Latest posts":"Across platforms"}</h3>
              <select aria-label="Sort posts" value={latest?"Latest":"Featured"} onChange={e=>sortLatest(e.target.value==="Latest")}><option>Featured</option><option>Latest</option></select>
            </div> : (only || results.data) && (
            <h3>
              {only
                ? "Saved"
                : feed
                  ? "Latest posts"
                  : Math.min(limit,items.length)+" of "+items.length +
                    " nearby results · " +
                    results.data.radius / 1000 +
                    " km"}
            </h3>
          )}
          {(only || results.data) && !list.length && (
            <article className="nohits" role="status">
              {only?<Bookmark/>:<Search/>}
              <h3>{only?"No saved posts here":warnings.includes(source+" unavailable")?source+" is unavailable":"No matches for “"+q+"”"}</h3>
              <p>{only?"Use the bookmark on a post to keep it here.":source!=="All"?"Try the other platforms.":feed?"Try a shorter topic or another tag.":"Try another category or search a wider area."}</p>
              {source!=="All"?<button onClick={()=>filter("All")}>Show all sources</button>:only?<button onClick={()=>show(false)}>Explore posts</button>:!feed && results.data.radius<25000?<button onClick={()=>{range("25");search(input.replace(/(?:within\s*)?\d+(?:\.\d+)?\s*km/i,"").trim())}}>Search within 25 km</button>:<button onClick={()=>search("")}>Clear search</button>}
            </article>
          )}
          {(feed?list:list.slice(0,limit)).map((a, i) => {
            if (!feed)
              return (
                <article key={a.id} className="business">
                  <span>{i + 1}</span>
                  <div>
                    <b>{a.title}</b>
                    <small>
                      {a.meters < 1000
                        ? a.meters + " m"
                        : (a.meters / 1000).toFixed(1) + " km"}{" "}
                      · {a.address?.startsWith(a.title+", ")?a.address.slice(a.title.length+2):a.address}
                    </small>
                  </div>
                  <button onClick={() => choose(a)}>View details</button>
                </article>
              );
            const marked = saved.some((s) => s.url === a.url);
            return (
              <article key={a.url} className="post">
                {a.image && (
                  <a
                    className="image"
                    href={a.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <img alt={a.title} loading="lazy" src={a.image} onError={e=>{e.currentTarget.parentElement!.hidden=true}} />
                    {a.source === "YouTube" && <Play />}
                  </a>
                )}
                <div className="pad">
                  <div className="row">
                    <span className="avatar" data-platform={a.source}>{a.source==="YouTube"?"▶":a.source==="DEV"?"DEV":"Y"}</span>
                    <div>
                      <b>{a.source==="Hacker News"?"Submitted by ":""}{a.author}</b>
                      <small>
                        {a.source} · {new Date(a.date).toLocaleString("en-GB",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"})}
                      </small>
                    </div>
                    <button
                      aria-label={marked ? "Remove bookmark" : "Bookmark"}
                      onClick={() => {
                        const next = marked
                          ? saved.filter((s) => s.url !== a.url)
                          : [a, ...saved];
                        try{localStorage.setItem("pulse", JSON.stringify(next));}catch{say("Bookmarks are only available until you leave this page.")}
                        save(next);
                      }}
                    >
                      <Bookmark fill={marked ? "currentColor" : "none"} />
                    </button>
                  </div>
                  <h2>{a.title}</h2>
                  {a.source==="Hacker News" && /^https?:\/\//i.test(a.body) ? <a className="story" href={a.body} target="_blank" rel="noreferrer">Read linked article <ArrowUpRight/></a>:<p>{a.body}</p>}
                  <a href={a.url} target="_blank" rel="noreferrer">
                    {a.source==="Hacker News"?"View discussion":"View original"} <ArrowUpRight />
                  </a>
                </div>
              </article>
            );
          })}
          {!feed && items.length>limit && <button className="more" onClick={()=>expand(limit+8)}>Show more nearby</button>}
          </>}
        </div>
      </main>
      {detail && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onClose={() => choose(null)}
        >
          <button aria-label="Close" onClick={() => choose(null)}>
            <X />
          </button>
          <h2>{detail.title}</h2>
          <p>{detail.address}</p>
          <p>{detail.hours}</p>
          <p>{detail.phone}</p>
          <a
            href={
              "https://www.google.com/maps/dir/?api=1&destination=" +
              detail.lat +
              "," +
              detail.lon
            }
            target="_blank"
            rel="noreferrer"
          >
            <Navigation />
            Get directions
          </a>
        </dialog>
      )}
    </>
  );
}
