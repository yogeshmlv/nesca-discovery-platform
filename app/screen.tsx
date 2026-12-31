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
  CircleAlert,
  RefreshCw,
  WifiOff,
  LoaderCircle,
} from "lucide-react";
import MapView from "./map";

const EMPTY_ITEMS: any[] = [];
const NEARBY_PAGE_SIZE = 8;
const CLIENT_TIMEOUT_MS = 15_000;
const DEBOUNCE_MS = 600;
const STALE_TIME_MS = 180_000;

const FEED_TOPICS = ["AI", "Technology", "React", "Startups", "Python"];
const NEARBY_CATEGORIES = [
  "Pharmacies",
  "Health",
  "Groceries",
  "Cafés",
  "Restaurants",
  "ATM",
  "Hotels",
];
const RADIUS_OPTIONS = [1, 2, 5, 10, 25];

async function fetchApi(
  path: string,
  params: Record<string, string>,
  signal?: AbortSignal,
) {
  const timeoutSignal = AbortSignal.timeout(CLIENT_TIMEOUT_MS);
  const combinedSignal = signal
    ? AbortSignal.any([signal, timeoutSignal])
    : timeoutSignal;

  const res = await fetch(`/api/${path}?${new URLSearchParams(params)}`, {
    signal: combinedSignal,
  }).catch((err) => {
    if (signal?.aborted) throw err;
    throw Error(
      err.name === "TimeoutError"
        ? "The search took too long. Please retry."
        : "Couldn’t connect. Check your connection and try again.",
    );
  });

  const data = await res.json().catch(() => {
    throw Error("The service didn’t respond as expected. Please retry.");
  });

  if (!res.ok) {
    throw Error(
      data.error || data.warnings?.join(" · ") || "Service unavailable",
    );
  }
  if (path !== "reverse" && !Array.isArray(data?.items)) {
    throw Error("Couldn’t read these results. Try again.");
  }
  return data;
}

function LoadingSkeleton({ feed }: { feed: boolean }) {
  return (
    <div className="loading" role="status">
      <div className="progress">
        <LoaderCircle />
        {feed ? "Finding recent posts…" : "Finding nearby places…"}
      </div>
      {[0, 1, 2].map((index) => (
        <article key={index} aria-hidden="true" className="placeholder">
          {feed && index === 0 && <div className="shimmer cover" />}
          <div className="row">
            <div className="shimmer dot" />
            <div className="lines">
              <div className="shimmer" />
              <div className="shimmer" />
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

/** Delays updating a value until the user pauses typing for 600 ms. */
function useDebouncedValue(value: string) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return debounced;
}

export default function Screen({ feed }: { feed: boolean }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            staleTime: STALE_TIME_MS,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <MainScreen feed={feed} />
    </QueryClientProvider>
  );
}

function MainScreen({ feed }: { feed: boolean }) {
  const [searchInput, setSearchInput] = useState(
    feed ? "Latest AI updates" : "Pharmacies near me",
  );
  const [locationInput, setLocationInput] = useState("");
  const [selectedPlace, setSelectedPlace] = useState<any>(null);
  const [radiusKm, setRadiusKm] = useState("5");
  const [visibleCount, setVisibleCount] = useState(NEARBY_PAGE_SIZE);
  const [sortLatest, setSortLatest] = useState(false);
  const [selectedSource, setSelectedSource] = useState("All");
  const [selectedDetail, setSelectedDetail] = useState<any>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [savedPosts, setSavedPosts] = useState<any[]>([]);
  const [showSavedOnly, setShowSavedOnly] = useState(false);

  const debouncedQuery = useDebouncedValue(searchInput);
  const debouncedAddress = useDebouncedValue(locationInput);

  // Load saved Discover bookmarks from localStorage on mount
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("pulse") || "[]");
      if (Array.isArray(stored)) {
        setSavedPosts(
          stored.filter((item) => item?.title && /^https?:\/\//i.test(item.url)),
        );
      }
    } catch {
      setStatusMessage("Saved posts are unavailable in this browser.");
    }
  }, []);

  // Reset pagination whenever search inputs change
  useEffect(() => {
    setVisibleCount(NEARBY_PAGE_SIZE);
  }, [debouncedQuery, selectedPlace, radiusKm]);

  const locationQuery = useQuery({
    queryKey: ["location", debouncedAddress],
    enabled:
      !feed &&
      !selectedPlace &&
      debouncedAddress.length > 1 &&
      debouncedAddress === locationInput.trim(),
    queryFn: ({ signal }) =>
      fetchApi("location", { q: debouncedAddress }, signal),
  });

  const resultsQuery = useQuery({
    queryKey: [feed, debouncedQuery, selectedPlace, radiusKm],
    enabled:
      Boolean(debouncedQuery) &&
      debouncedQuery === searchInput.trim() &&
      (feed || Boolean(selectedPlace)) &&
      !showSavedOnly,
    queryFn: ({ signal }) =>
      feed
        ? fetchApi("feed", { q: debouncedQuery }, signal)
        : fetchApi(
            "nearby",
            {
              q: debouncedQuery,
              lat: selectedPlace.lat,
              lon: selectedPlace.lon,
              r: radiusKm,
            },
            signal,
          ),
  });

  function selectPlace(place: any) {
    setSelectedPlace(place);
    setLocationInput(place.label);
    setStatusMessage("");
    setSelectedDetail(null);
  }

  function handleUseCurrentLocation() {
    if (!navigator.geolocation) {
      return setStatusMessage(
        "Enter a city or address. This browser doesn’t support location access.",
      );
    }
    setStatusMessage("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = String(pos.coords.latitude);
        const lon = String(pos.coords.longitude);
        const reversed = await fetchApi("reverse", { lat, lon }).catch(
          () => null,
        );
        selectPlace({
          lat: Number(lat),
          lon: Number(lon),
          label: reversed?.label || "Current location",
        });
      },
      () =>
        setStatusMessage("Location unavailable. Enter a city or address instead."),
      { timeout: 10_000 },
    );
  }

  function handleSearchChange(value: string) {
    setSearchInput(value);
    setSelectedSource("All");
    setShowSavedOnly(false);
    setSelectedDetail(null);
  }

  function stripInlineRadius(text: string) {
    return text.replace(/(?:within\s*)?\d+(?:\.\d+)?\s*km/i, "").trim();
  }

  function toggleBookmark(post: any, isSaved: boolean) {
    const updated = isSaved
      ? savedPosts.filter((item) => item.url !== post.url)
      : [post, ...savedPosts];
    try {
      localStorage.setItem("pulse", JSON.stringify(updated));
    } catch {
      setStatusMessage("Bookmarks are only available until you leave this page.");
    }
    setSavedPosts(updated);
  }

  const rawItems: any[] = showSavedOnly
    ? savedPosts
    : resultsQuery.data?.items || EMPTY_ITEMS;

  let filteredItems = rawItems.filter(
    (item) => selectedSource === "All" || item.source === selectedSource,
  );

  // In "Featured" mode, surface one top item from each platform first
  if (feed && !showSavedOnly && !sortLatest && selectedSource === "All") {
    const featured = ["YouTube", "DEV", "Hacker News"]
      .map((platform) => filteredItems.find((item) => item.source === platform))
      .filter(Boolean);
    filteredItems = [
      ...featured,
      ...filteredItems.filter((item) => !featured.includes(item)),
    ];
  }

  const isSelectingLocation = !selectedPlace && !feed;
  const activeQuery = isSelectingLocation ? locationQuery : resultsQuery;
  const isTyping = isSelectingLocation
    ? debouncedAddress !== locationInput.trim()
    : debouncedQuery !== searchInput.trim();
  const isOffline = activeQuery.isPaused;
  const warnings: string[] = isSelectingLocation
    ? []
    : resultsQuery.data?.warnings || [];
  const hasPartialFailure = warnings.length > 0;
  const isInitialLoading =
    !showSavedOnly &&
    !isSelectingLocation &&
    (isTyping || (!resultsQuery.data && resultsQuery.isFetching));

  const visibleItems = feed
    ? filteredItems
    : filteredItems.slice(0, visibleCount);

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
                className={showSavedOnly ? "active" : ""}
                onClick={() => {
                  setShowSavedOnly(!showSavedOnly);
                  setSelectedSource("All");
                }}
              >
                <Bookmark /> Saved {savedPosts.length || ""}
              </button>
            ) : (
              <button onClick={handleUseCurrentLocation}>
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
                  value={locationInput}
                  onFocus={(e) => e.target.select()}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !selectedPlace &&
                      debouncedAddress === locationInput.trim() &&
                      locationQuery.data?.items.length
                    ) {
                      selectPlace(locationQuery.data.items[0]);
                    }
                  }}
                  placeholder="Enter a city, area or address"
                  onChange={(e) => {
                    setLocationInput(e.target.value);
                    setSelectedPlace(null);
                    setStatusMessage("");
                  }}
                />
              </label>

              {statusMessage && <p role="status">{statusMessage}</p>}

              {!selectedPlace &&
                locationInput.trim().length > 1 &&
                (isTyping || locationQuery.isFetching) && (
                  <div className="progress" role="status">
                    <LoaderCircle />
                    Finding locations…
                  </div>
                )}

              {!selectedPlace &&
                debouncedAddress === locationInput.trim() &&
                locationQuery.data?.items.map((loc: any, index: number) => (
                  <button
                    className="option"
                    key={index}
                    onClick={() => selectPlace(loc)}
                  >
                    {loc.label}
                  </button>
                ))}

              {!selectedPlace &&
                !isTyping &&
                locationQuery.data?.items.length === 0 && (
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
              value={searchInput}
              onChange={(e) => handleSearchChange(e.target.value)}
            />
            {searchInput && (
              <button
                aria-label="Clear search"
                onClick={() => handleSearchChange("")}
              >
                <X />
              </button>
            )}
          </label>

          <div className="chips">
            {(feed ? FEED_TOPICS : NEARBY_CATEGORIES).map((chip) => (
              <button
                key={chip}
                className={
                  searchInput.toLowerCase().includes(chip.toLowerCase()) &&
                  !showSavedOnly
                    ? "active"
                    : ""
                }
                onClick={() => handleSearchChange(chip)}
              >
                {feed ? "#" : ""}
                {chip}
              </button>
            ))}
          </div>

          {feed ? (
            <>
              <h3>Source</h3>
              <div className="chips">
                {[
                  "All",
                  ...(resultsQuery.data?.sources || ["DEV", "Hacker News"]),
                ].map((src) => (
                  <button
                    className={selectedSource === src ? "active" : ""}
                    key={src}
                    onClick={() => setSelectedSource(src)}
                  >
                    {src}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="row">
              <b>Search radius</b>
              <select
                aria-label="Radius"
                value={radiusKm}
                onChange={(e) => {
                  setRadiusKm(e.target.value);
                  setSearchInput(stripInlineRadius(searchInput));
                }}
              >
                {RADIUS_OPTIONS.map((km) => (
                  <option key={km} value={km}>
                    {km} km
                  </option>
                ))}
              </select>
            </div>
          )}

          {feed && statusMessage && <p role="status">{statusMessage}</p>}

          {!showSavedOnly &&
            !isTyping &&
            (isOffline || activeQuery.error || hasPartialFailure) && (
              <div className="notice" role="alert">
                {isOffline ? <WifiOff /> : <CircleAlert />}
                <div>
                  <b>
                    {isOffline
                      ? "You’re offline"
                      : activeQuery.error
                        ? "Search interrupted"
                        : "Some sources didn’t respond"}
                  </b>
                  <p>
                    {isOffline
                      ? "Search will resume when you reconnect."
                      : activeQuery.error?.message || warnings.join(" · ")}
                  </p>
                  {!isOffline && (
                    <button
                      disabled={activeQuery.isFetching}
                      onClick={() => activeQuery.refetch()}
                    >
                      <RefreshCw />
                      {activeQuery.isFetching ? "Retrying…" : "Retry"}
                    </button>
                  )}
                </div>
              </div>
            )}
        </section>

        <div className="content" aria-busy={isInitialLoading}>
          {isInitialLoading ? (
            <LoadingSkeleton feed={feed} />
          ) : (
            <>
              {!feed && !selectedPlace && (
                <article className="intro">
                  <MapPin size={46} />
                  <h2>Find what you need, nearby.</h2>
                  Choose a location to see live results.
                </article>
              )}

              {!feed && selectedPlace && (
                <>
                  <MapView
                    place={selectedPlace}
                    items={rawItems}
                    limit={visibleCount}
                    choose={setSelectedDetail}
                  />
                  <a
                    className="credit"
                    href="https://www.geoapify.com/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Powered by Geoapify
                  </a>
                </>
              )}

              {!showSavedOnly && resultsQuery.isFetching && (
                <p role="status">Updating results…</p>
              )}

              {!showSavedOnly && !debouncedQuery && (
                <p>Enter a search to get started.</p>
              )}

              {feed &&
              !showSavedOnly &&
              selectedSource === "All" &&
              resultsQuery.data ? (
                <div className="row sort">
                  <h3>{sortLatest ? "Latest posts" : "Across platforms"}</h3>
                  <select
                    aria-label="Sort posts"
                    value={sortLatest ? "Latest" : "Featured"}
                    onChange={(e) => setSortLatest(e.target.value === "Latest")}
                  >
                    <option>Featured</option>
                    <option>Latest</option>
                  </select>
                </div>
              ) : (
                (showSavedOnly || resultsQuery.data) && (
                  <h3>
                    {showSavedOnly
                      ? "Saved"
                      : feed
                        ? "Latest posts"
                        : `${Math.min(visibleCount, rawItems.length)} of ${rawItems.length} nearby results · ${resultsQuery.data.radius / 1000} km`}
                  </h3>
                )
              )}

              {(showSavedOnly || resultsQuery.data) &&
                filteredItems.length === 0 && (
                  <article className="nohits" role="status">
                    {showSavedOnly ? <Bookmark /> : <Search />}
                    <h3>
                      {showSavedOnly
                        ? "No saved posts here"
                        : warnings.includes(`${selectedSource} unavailable`)
                          ? `${selectedSource} is unavailable`
                          : `No matches for “${debouncedQuery}”`}
                    </h3>
                    <p>
                      {showSavedOnly
                        ? "Use the bookmark on a post to keep it here."
                        : selectedSource !== "All"
                          ? "Try the other platforms."
                          : feed
                            ? "Try a shorter topic or another tag."
                            : "Try another category or search a wider area."}
                    </p>
                    {selectedSource !== "All" ? (
                      <button onClick={() => setSelectedSource("All")}>
                        Show all sources
                      </button>
                    ) : showSavedOnly ? (
                      <button onClick={() => setShowSavedOnly(false)}>
                        Explore posts
                      </button>
                    ) : !feed && resultsQuery.data.radius < 25_000 ? (
                      <button
                        onClick={() => {
                          setRadiusKm("25");
                          handleSearchChange(stripInlineRadius(searchInput));
                        }}
                      >
                        Search within 25 km
                      </button>
                    ) : (
                      <button onClick={() => handleSearchChange("")}>
                        Clear search
                      </button>
                    )}
                  </article>
                )}

              {visibleItems.map((item, index) => {
                if (!feed) {
                  const formattedDistance =
                    item.meters < 1000
                      ? `${item.meters} m`
                      : `${(item.meters / 1000).toFixed(1)} km`;
                  const shortAddress = item.address?.startsWith(
                    `${item.title}, `,
                  )
                    ? item.address.slice(item.title.length + 2)
                    : item.address;

                  return (
                    <article key={item.id} className="business">
                      <span>{index + 1}</span>
                      <div>
                        <b>{item.title}</b>
                        <small>
                          {formattedDistance} · {shortAddress}
                        </small>
                      </div>
                      <button onClick={() => setSelectedDetail(item)}>
                        View details
                      </button>
                    </article>
                  );
                }

                const isSaved = savedPosts.some((s) => s.url === item.url);
                const platformIcon =
                  item.source === "YouTube"
                    ? "▶"
                    : item.source === "DEV"
                      ? "DEV"
                      : "Y";
                const formattedDate = new Date(item.date).toLocaleString(
                  "en-GB",
                  {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  },
                );

                return (
                  <article key={item.url} className="post">
                    {item.image && (
                      <a
                        className="image"
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <img
                          alt={item.title}
                          loading="lazy"
                          src={item.image}
                          onError={(e) => {
                            e.currentTarget.parentElement!.hidden = true;
                          }}
                        />
                        {item.source === "YouTube" && <Play />}
                      </a>
                    )}
                    <div className="pad">
                      <div className="row">
                        <span className="avatar" data-platform={item.source}>
                          {platformIcon}
                        </span>
                        <div>
                          <b>
                            {item.source === "Hacker News"
                              ? "Submitted by "
                              : ""}
                            {item.author}
                          </b>
                          <small>
                            {item.source} · {formattedDate}
                          </small>
                        </div>
                        <button
                          aria-label={isSaved ? "Remove bookmark" : "Bookmark"}
                          onClick={() => toggleBookmark(item, isSaved)}
                        >
                          <Bookmark fill={isSaved ? "currentColor" : "none"} />
                        </button>
                      </div>
                      <h2>{item.title}</h2>
                      {item.source === "Hacker News" &&
                      /^https?:\/\//i.test(item.body) ? (
                        <a
                          className="story"
                          href={item.body}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Read linked article <ArrowUpRight />
                        </a>
                      ) : (
                        <p>{item.body}</p>
                      )}
                      <a href={item.url} target="_blank" rel="noreferrer">
                        {item.source === "Hacker News"
                          ? "View discussion"
                          : "View original"}{" "}
                        <ArrowUpRight />
                      </a>
                    </div>
                  </article>
                );
              })}

              {!feed && rawItems.length > visibleCount && (
                <button
                  className="more"
                  onClick={() =>
                    setVisibleCount(visibleCount + NEARBY_PAGE_SIZE)
                  }
                >
                  Show more nearby
                </button>
              )}
            </>
          )}
        </div>
      </main>

      {selectedDetail && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onClose={() => setSelectedDetail(null)}
        >
          <button aria-label="Close" onClick={() => setSelectedDetail(null)}>
            <X />
          </button>
          <h2>{selectedDetail.title}</h2>
          <p>{selectedDetail.address}</p>
          <p>{selectedDetail.hours}</p>
          <p>{selectedDetail.phone}</p>
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${selectedDetail.lat},${selectedDetail.lon}`}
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
