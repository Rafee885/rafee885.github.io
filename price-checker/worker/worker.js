// Price Checker helper: Cloudflare Worker.
//   GET /catalog        -> all of our products (techdiversitybd.com), cached 1 hour
//   GET /check?q=NAME   -> matching products and prices from each vendor site
// Deploy: see ../README.md. Set ALLOWED_ORIGIN (a variable) to the site that may call this.

const OURS = 'https://techdiversitybd.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const HDR = { 'User-Agent': UA, 'Accept': 'text/html,application/json;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' };

const dec = s => String(s).replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const num = s => { const n = parseInt(String(s).replace(/[^\d]/g, ''), 10); return n > 0 ? n : null; };
const enc = encodeURIComponent;

// Each vendor: url(q) builds the search page; parse(html) returns [{name, price, url}]
const VENDORS = [
  {
    id: 'startech', label: 'Star Tech',
    url: q => `https://www.startech.com.bd/product/search?search=${enc(q)}&limit=12`,
    parse: html => html.split('<div class="p-item">').slice(1).map(b => {
      const m = b.match(/p-item-name">\s*<a href="([^"]+)"[^>]*>([^<]+)</);
      const p = b.match(/p-item-price">\s*<span>\s*([\d,]+)\s*৳/);
      return m && p ? { name: dec(m[2]), url: m[1], price: num(p[1]) } : null;
    }).filter(Boolean),
  },
  {
    id: 'binarylogic', label: 'Binary Logic',
    url: q => `https://www.binarylogic.com.bd/search/${enc(q)}`,
    parse: html => html.split(/<div class="p-item">|class="p-item"/).slice(1).map(b => {
      const m = b.match(/p-item-name"[^>]*>\s*<a ([^>]*)>([^<]*)</);
      const p = b.match(/current_price">\s*৳\s*([\d,]+)/);
      if (!m || !p) return null;
      const href = (m[1].match(/href="([^"]+)"/) || [])[1];
      const title = (m[1].match(/title="([^"]*)"/) || [])[1];
      return { name: dec(title || m[2]), url: href, price: num(p[1]) };
    }).filter(x => x && x.name),
  },
  {
    id: 'techland', label: 'Techland',
    url: q => `https://www.techlandbd.com/search/advance/product/result/${enc(q)}`,
    parse: html => html.split('wire:key="listing-card-').slice(1).map(b => {
      const u = b.match(/href="(https:\/\/www\.techlandbd\.com\/[^"?#]+)"/);
      const n = b.match(/line-clamp-2[^>]*>\s*([^<]+?)\s*</);
      const p = b.match(/bengali-text">\s*৳\s*([\d,]+)\s*</);
      return u && n && p ? { name: dec(n[1]), url: u[1], price: num(p[1]) } : null;
    }).filter(Boolean),
  },
  // To add a vendor: copy a block above, change url() and parse(). Sites that need
  // JavaScript to show results, or that block automated visits, cannot be read.
];

// Shorter search phrases to try when the full product name finds nothing.
function candidates(name) {
  const clean = name.replace(/[^\w\s.-]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = clean.split(' ');
  const model = words.find(w => /[a-z]/i.test(w) && /\d/.test(w));
  const out = [clean];
  if (words.length > 4) out.push(words.slice(0, 4).join(' '));
  if (model) out.push(words[0] + ' ' + model);
  return [...new Set(out)];
}

async function fetchText(url) {
  const r = await fetch(url, { headers: HDR, cf: { cacheTtl: 300, cacheEverything: true } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}

async function checkVendor(v, name) {
  let lastErr = null;
  for (const q of candidates(name)) {
    try {
      const items = v.parse(await fetchText(v.url(q))).slice(0, 12);
      if (items.length) return { id: v.id, label: v.label, query: q, items };
    } catch (e) { lastErr = e.message; }
  }
  return { id: v.id, label: v.label, items: [], error: lastErr };
}

// Reads every page of one Store API listing (100 per page, pages fetched in parallel).
async function allPages(extra) {
  const base = `${OURS}/wp-json/wc/store/v1/products?per_page=100&_fields=id,name,sku,prices,permalink,type,variation${extra}`;
  const first = await fetch(base + '&page=1', { headers: HDR });
  if (!first.ok) throw new Error('Our store returned HTTP ' + first.status + ' (check the Cloudflare bot rule for this Worker)');
  const pages = parseInt(first.headers.get('x-wp-totalpages') || '1', 10);
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) =>
    fetch(base + '&page=' + (i + 2), { headers: HDR }).then(r => r.ok ? r.json() : [])));
  return [await first.json(), ...rest].flat();
}

// Our catalog: every product, with variable products replaced by their variants
// (each variant has its own price). n = product name, v = variant label, p = price.
async function catalog() {
  const [products, variations] = await Promise.all([allPages(''), allPages('&type=variation')]);
  const toTk = p => {
    const minor = p.prices?.currency_minor_unit ?? 0;
    return p.prices?.price ? Math.round(Number(p.prices.price) / 10 ** minor) : null;
  };
  const out = [];
  const parentsWithVariants = new Set();
  for (const v of variations) {
    const price = toTk(v);
    if (!price) continue;
    out.push({ n: dec(v.name), v: dec(v.variation || ''), s: v.sku || '', p: price, u: v.permalink });
  }
  for (const v of variations) if (v.permalink) parentsWithVariants.add(v.permalink.split('?')[0]);
  for (const p of products) {
    if (p.type === 'variable' && parentsWithVariants.has(String(p.permalink).split('?')[0])) continue;
    const price = toTk(p);
    if (!price) continue;
    out.push({ n: dec(p.name), v: '', s: p.sku || '', p: price, u: p.permalink });
  }
  return out.sort((a, b) => a.n.localeCompare(b.n) || a.v.localeCompare(b.v));
}

export default {
  async fetch(req, env) {
    const origin = env.ALLOWED_ORIGIN || '*';
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Vary': 'Origin' };
    const json = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...cors, ...extra } });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const url = new URL(req.url);
    try {
      if (url.pathname === '/catalog') {
        const cache = caches.default, key = new Request(url.origin + '/catalog');
        let hit = url.searchParams.has('fresh') ? null : await cache.match(key);
        if (hit) return new Response(hit.body, { headers: { 'Content-Type': 'application/json', ...cors, 'X-Cache': 'HIT' } });
        const items = await catalog();
        const res = new Response(JSON.stringify({ at: Date.now(), items }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } });
        await cache.put(key, res.clone());
        return new Response(res.body, { headers: { 'Content-Type': 'application/json', ...cors } });
      }
      if (url.pathname === '/check') {
        const q = (url.searchParams.get('q') || '').trim();
        if (!q) return json({ error: 'q is required' }, 400);
        const results = await Promise.all(VENDORS.map(v => checkVendor(v, q)));
        return json({ q, at: Date.now(), results });
      }
      return json({ ok: true, endpoints: ['/catalog', '/check?q='] });
    } catch (e) {
      return json({ error: e.message }, 502);
    }
  },
};
