# NESCA Discovery

Use Node 24 and npm. Run `npm ci`, copy .env.example to .env.local if it does not already exist, and set GEOAPIFY_API_KEY for Nearby. Optionally add YOUTUBE_API_KEY for public YouTube videos. Keep both on the server. Restart after changing environment variables.

Run `npm run dev` and open http://localhost:3000/nearby or http://localhost:3000/pulse. GPS requires localhost or HTTPS. Requests send coordinates to Geoapify and map tiles come from OpenStreetMap. Bookmarks stay in this browser.

For production run `npm run build` then `npm start`. Set the same private environment variables on the host. Before public deployment upgrade the per-instance request limit to a shared per-client limiter and check provider quotas and attribution terms.

## Checks

- `npm test` checks search parsing and distance.
- With the app running on port 3000 and Chrome installed, `node smoke.mjs` uses a fresh mobile browser profile. The full test requires both keys. It checks category and city changes, all three source filters, bookmarks, topic updates and browser errors.
- Manually choose Bengaluru, search for pharmacies, open a marker and directions, switch to cafés, then change cities. Test GPS denial and manual entry.
- In Discover compare AI and Python, switch between DEV and Hacker News, follow original links and check saved posts after reload.


 
## Recovery checks

Run `node resilience.mjs` against the running production server with Chrome installed. This browser-only test intercepts requests to simulate a slow connection, network errors, rate limits, partial platform failure and empty results. It also checks reduced motion, offline recovery and radius expansion. Location lookup uses Geoapify. No simulated responses are bundled in the app.
