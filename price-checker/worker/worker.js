// Price Radar helper: Cloudflare Worker.
//   GET /catalog        -> all of our products (techdiversitybd.com), cached 1 hour
//   GET /check?q=NAME   -> matching products and prices from each vendor site
// Source: github.com/Rafee885/rafee885.github.io/tree/main/price-checker/worker

const OURS = 'https://techdiversitybd.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const HDR = { 'User-Agent': UA, 'Accept': 'text/html,application/json;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' };

const dec = s => String(s)
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();
const num = s => { const n = parseInt(String(s).replace(/[^\d]/g, ''), 10); return n > 0 ? n : null; };
const enc = encodeURIComponent;

// ---------- matching (same rules as the page) ----------
const UNIT = /^\d+(gb|tb|mb|hz|khz|mhz|ghz|w|mm|cm|mah|inch|in|pcs|pc|k|ms|dpi|v|m|ft|g|kg|l)$/;
const stripSpec = s => String(s).replace(/\d+\s*\*\s*\d+\s*(mm|cm)?/gi, ' ').replace(/\b\d+(\.\d+)?[\s-]*(dpi|mm|cm|hz|mah|w|ms|inch|mbps|keys?)\b/gi, ' ').replace(/\d+\s*°/g, ' '); const words = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean);
const isModel = t => /[a-z]/.test(t) && /\d/.test(t) && !UNIT.test(t);
function sim(a, b) { a = stripSpec(a);
  const A = new Set(words(a)), B = new Set(words(b)), flatB = String(b).toLowerCase().replace(/[^a-z0-9]/g, '');
  // model numbers must agree: every 3+ digit number of ours, and at least one strong model code
  const nums = [...A].filter(t => /^\d{3,}$/.test(t));
  if (nums.some(t => !flatB.includes(t))) return 0;
  const strong = [...A].filter(t => isModel(t) && t.length >= 3 && !SPEC.test(t));
  if (strong.length && !strong.some(t => flatB.includes(t))) return 0;
  let i = 0, mi = 0, ma = 0, mb = 0;
  for (const t of A) { if (isModel(t)) ma++; if (B.has(t)) { i++; if (isModel(t)) mi++; } }
  for (const t of B) if (isModel(t)) mb++;
  const u = A.size + B.size - i; if (!u) return 0;
  let s = i / u; if (mi) s += .25; if (ma && mb && !mi) s -= .3;
  return Math.max(0, s);
}

// Search phrases, best first: "Razer Basilisk V3", "Razer V3", "AJ039", "Razer Basilisk".
const SPEC = /^(g?ddr\d|lpddr\d|usb\d|pcie\d|wifi\d|bt\d|ipx?\d+|cl\d+|rgb\d*|x\d|\d+x)$/;
function candidates(name) {
  const clean = stripSpec(dec(name)).replace(/\(.*?\)/g, ' ').split(/\s[–—|-]\s/)[0].replace(/[^\w\s.+-]/g, ' ').replace(/\s+/g, ' ').trim();
  const w = clean.split(' ');
  const key = x => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  const strong = x => { const k = key(x); return (isModel(k) && k.length >= 4 && !SPEC.test(k)) || (/^\d{3,5}$/.test(k) && !UNIT.test(k)); };
  const weak = x => { const k = key(x); return isModel(k) && !SPEC.test(k); };
  let mi = w.findIndex((x, i) => i > 0 && strong(x));
  if (mi < 0) mi = w.findIndex((x, i) => i > 0 && weak(x));
  const out = [];
  if (mi > 0) out.push(mi <= 3 ? w.slice(0, mi + 1).join(' ') : [w[0], w[mi - 1], w[mi]].join(' '));
  else out.push(w.slice(0, 3).join(' '));
  if (mi > 1) out.push(w[0] + ' ' + w[mi]);
  if (mi > 0 && key(w[mi]).length >= 4 && !/^\d+$/.test(key(w[mi]))) out.push(w[mi]);
  out.push(w.slice(0, 2).join(' '));
  return [...new Set(out.filter(q => q.length >= 3))].slice(0, 3);
}

// ---------- vendors ----------
// Live: the Worker reads the search page. Manual: the site blocks automatic visits,
// so the page shows a button that opens the site's own search instead.
const VENDORS = [
  {
    id: 'startech', label: 'Star Tech',
    url: q => `https://www.startech.com.bd/product/search?search=${enc(q)}&limit=20`,
    parse: html => html.split('<div class="p-item">').slice(1).map(b => {
      const m = b.match(/p-item-name">\s*<a href="([^"]+)"[^>]*>([^<]+)</);
      const p = b.match(/p-item-price">[\s\S]*?([\d,]{3,})\s*৳/);
      return m && p ? { name: dec(m[2]), url: m[1], price: num(p[1]) } : null;
    }).filter(Boolean),
  },
  {
    id: 'skyland', label: 'Skyland',
    url: q => `https://www.skyland.com.bd/index.php?route=product/search&search=${enc(q)}&limit=20`,
    parse: html => html.split('class="caption"').slice(1).map(b => {
      const m = b.match(/<h4>\s*<a href="([^"]+)"[^>]*>([^<]+)</);
      const pb = (b.match(/<p class="price">([\s\S]*?)<\/p>/) || [])[1] || '';
      const p = pb.match(/price-new">\s*([\d,]{3,})/) || pb.match(/([\d,]{3,})\s*৳/);
      return m && p ? { name: dec(m[2]), url: dec(m[1]).split('&search=')[0], price: num(p[1]) } : null;
    }).filter(Boolean),
  },
  {
    id: 'binarylogic', label: 'Binary Logic',
    url: q => `https://www.binarylogic.com.bd/search/${enc(q)}`,
    parse: html => html.split(/class="p-item"/).slice(1).map(b => {
      const m = b.match(/p-item-name"[^>]*>\s*<a ([^>]*)>([^<]*)</);
      const p = b.match(/current_price">\s*৳\s*([\d,]+)/);
      if (!m || !p) return null;
      const href = (m[1].match(/href="([^"]+)"/) || [])[1];
      const title = (m[1].match(/title="([^"]*)"/) || [])[1];
      return { name: dec(title || m[2]), url: href, price: num(p[1]) };
    }).filter(x => x && x.name),
  },
  { id: 'ultratech', label: 'UltraTech',
    url: q => `https://www.ultratech.com.bd/index.php?route=product/search&search=${enc(q)}&limit=25`,
    parse: html => parseJournal(html) },
  { id: 'computervillage', label: 'Computer Village',
    url: q => `https://www.computervillage.com.bd/index.php?route=product/search&search=${enc(q)}&limit=25`,
    parse: html => parseJournal(html) },
  {
    id: 'rokomari', label: 'Rokomari',
    url: q => `https://www.rokomari.com/search?term=${enc(q)}`,
    parse: html => html.split('<a href="/').slice(1).filter(b => /^[^"]+"[^>]*data-product-id/.test(b)).map(b => {
      const u = b.match(/^([^"]+)"/);
      const n = b.match(/productContainer_productTitle__[^"]*"[^>]*>([^<]+)</);
      const p = b.match(/productContainer_productPrice__[^"]*">\s*৳\s*([\d,]+)/);
      return u && n && p ? { name: dec(n[1]), url: 'https://www.rokomari.com/' + u[1], price: num(p[1]) } : null;
    }).filter(Boolean),
  },
  { id: 'gadgetnova', label: 'Gadget Nova', url: q => `https://gadgetnovabd.com/?s=${enc(q)}&post_type=product`, parse: html => { const pr = s => { const x = s.match(/<ins[^>]*>[\s\S]*?&nbsp;<\/span>([\d,]+)\.\d\d/) || s.match(/&nbsp;<\/span>([\d,]+)\.\d\d/); return x ? num(x[1]) : null; }; const bs = html.split('wd-product-wrapper product-wrapper').slice(1); if (!bs.length) { const t = html.match(/product_title[^>]*>([^<]+)</), u = html.match(/<link rel="canonical" href="([^"]+)"/), pb = (html.match(/<p class="price">([\s\S]*?)<\/p>/) || [])[1] || ''; return t && u && pr(pb) ? [{ name: dec(t[1]), url: u[1], price: pr(pb) }] : []; } return bs.map(b => { const m = b.match(/href="([^"]+)" class="wd-product-img-link[^"]*"[^>]*aria-label="([^"]+)"/); const pb = (b.match(/class="price">([\s\S]*?)<\/span>\s*<\/div>/) || [])[1] || ''; const p = pr(pb); return m && p ? { name: dec(m[2]), url: m[1], price: p } : null; }).filter(Boolean); } },
  { id: 'techland', label: 'Techland', manual: q => `https://www.techlandbd.com/search/advance/product/result/${enc(q)}` },
  { id: 'ryans', label: 'Ryans', manual: q => `https://www.ryans.com/search?q=${enc(q)}` },
  { id: 'vibegaming', label: 'Vibe Gaming', manual: q => `https://vibegaming.com.bd/?s=${enc(q)}&post_type=product` },
];

// OpenCart "Journal" theme (UltraTech, Computer Village): name + sale/normal price; "TBA" has no price.
function parseJournal(html) {
  return html.split('class="caption"').slice(1).map(b => {
    const m = b.match(/class="name"><a href="([^"]+)"[^>]*>([^<]+)</);
    const p = b.match(/<div class="price">[\s\S]*?(?:price-new|price-normal)">\s*([\d,]{3,})\s*৳/);
    return m && p ? { name: dec(m[2]), url: dec(m[1]).split('?search=')[0], price: num(p[1]) } : null;
  }).filter(Boolean);
}

async function fetchText(url) {
  const r = await fetch(url, { headers: HDR, cf: { cacheTtl: 300, cacheEverything: true }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}

async function checkVendor(v, name) {
  const qs = candidates(name);
  if (v.manual) return { id: v.id, label: v.label, manual: true, searchUrl: v.manual(qs[0]), items: [] };
  const seen = new Map(); let lastErr = null, used = null;
  for (const q of qs) {
    try {
      for (const it of v.parse(await fetchText(v.url(q)))) if (it.price && !seen.has(it.url)) seen.set(it.url, it);
      used = used || q;
      if ([...seen.values()].some(it => sim(name, it.name) >= .5)) { used = q; break; }
    } catch (e) { lastErr = e.message; }
  }
  const items = [...seen.values()].map(it => ({ ...it, score: +sim(name, it.name).toFixed(2) }))
    .sort((a, b) => b.score - a.score || a.price - b.price).slice(0, 12);
  return { id: v.id, label: v.label, query: used, searchUrl: v.url(qs[0]).replace('&limit=20', ''), items, error: items.length ? null : lastErr };
}

// ---------- our catalog ----------
async function allPages(extra) {
  const base = `${OURS}/wp-json/wc/store/v1/products?per_page=100&_fields=id,name,sku,prices,permalink,type,variation${extra}`;
  const first = await fetch(base + '&page=1', { headers: HDR });
  if (!first.ok) throw new Error('Our store returned HTTP ' + first.status);
  const pages = parseInt(first.headers.get('x-wp-totalpages') || '1', 10);
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) =>
    fetch(base + '&page=' + (i + 2), { headers: HDR }).then(r => r.ok ? r.json() : [])));
  return [await first.json(), ...rest].flat();
}

async function catalog() {
  const [products, variations] = await Promise.all([allPages(''), allPages('&type=variation')]);
  const toTk = p => {
    const minor = p.prices?.currency_minor_unit ?? 0;
    return p.prices?.price ? Math.round(Number(p.prices.price) / 10 ** minor) : null;
  };
  const out = [], parents = new Set();
  for (const v of variations) {
    if (v.permalink) parents.add(v.permalink.split('?')[0]);
    const price = toTk(v);
    if (price) out.push({ n: dec(v.name), v: dec(v.variation || ''), s: v.sku || '', p: price, u: v.permalink });
  }
  for (const p of products) {
    if (p.type === 'variable' && parents.has(String(p.permalink).split('?')[0])) continue;
    const price = toTk(p);
    if (price) out.push({ n: dec(p.name), v: '', s: p.sku || '', p: price, u: p.permalink });
  }
  return out.sort((a, b) => a.n.localeCompare(b.n) || a.v.localeCompare(b.v));
}

export default {
  async fetch(req, env) {
    const origin = env.ALLOWED_ORIGIN || '*';
    const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Vary': 'Origin' };
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...cors } });
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const url = new URL(req.url);
    try {
      if (url.pathname === '/catalog') {
        const cache = caches.default, key = new Request(url.origin + '/catalog');
        const hit = url.searchParams.has('fresh') ? null : await cache.match(key);
        if (hit) return new Response(hit.body, { headers: { 'Content-Type': 'application/json', ...cors, 'X-Cache': 'HIT' } });
        const body = JSON.stringify({ at: Date.now(), items: await catalog() });
        await cache.put(key, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } }));
        return new Response(body, { headers: { 'Content-Type': 'application/json', ...cors } });
      }
      if (url.pathname === '/check') {
        const q = (url.searchParams.get('q') || '').trim().slice(0, 200);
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
