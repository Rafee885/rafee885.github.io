# Price Radar (Tech Diversity)

Pick one of our products (variants included) to compare it with Star Tech, Skyland and Binary Logic, or search a brand and press **Check all**. Techland, Ryans and Vibe Gaming block automatic checks, so they get one-click search buttons. Recent results show side by side and export to CSV.
**Refresh our prices** re-reads techdiversitybd.com and reports how many prices changed.

Two parts:
- `index.html` — the page (GitHub Pages).
- `worker/worker.js` — a free Cloudflare Worker that reads our store and the vendor sites (browsers cannot do this directly).

## Deploy the Worker (one time, ~5 minutes)
1. Make a free account at cloudflare.com, then Workers & Pages > Create > Hello World Worker, name it `price-checker`.
2. Edit code, paste in `worker/worker.js`, Deploy.
3. Settings > Variables: add `ALLOWED_ORIGIN` = `https://rafee885.github.io`.
4. Copy the Worker address (`https://price-checker.<you>.workers.dev`), open the page and paste it into the setup box.
5. If "Could not load products" mentions HTTP 403: in the Cloudflare dashboard for techdiversitybd.com, add a WAF custom rule that skips bot protection for requests to `/wp-json/wc/store/*`.
