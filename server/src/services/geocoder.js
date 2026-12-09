// Reverse geocoding: turns a pin's { lat, lng } into a place name people can
// read, e.g. "Nethaji Nagar, Rathinapuri, Coimbatore, Tamil Nadu 641027".
//
// Uses OpenStreetMap Nominatim (free, no key). Its usage policy asks for
// at most 1 request a second, an identifying User-Agent and caching, so:
//   - every call goes through one queue that waits >= 1.1 s between requests
//   - results are cached in memory, keyed by the point rounded to ~11 m
//   - GEOCODER_USER_AGENT names the app (set it on Render, see .env.example)
// GEOCODER_URL can point at another Nominatim-compatible server.
// A failure never breaks a report: callers get null and show the coordinates.

const DEFAULT_URL = 'https://nominatim.openstreetmap.org';
const MIN_GAP_MS = 1_100;
const TIMEOUT_MS = 6_000;
const CACHE_MAX = 1_000;
const RETRY_AFTER_FAIL_MS = 10 * 60_000; // after a failure, don't ask again for 10 min

const cache = new Map();
const failedAt = new Map();
let queue = Promise.resolve();
let lastCall = 0;

const baseUrl = () => (process.env.GEOCODER_URL || DEFAULT_URL).replace(/\/+$/, '');
const userAgent = () => process.env.GEOCODER_USER_AGENT || 'EcoResolveAI/1.0 (civic issue reporting, academic project)';
const cacheKey = (lat, lng) => `${lat.toFixed(4)},${lng.toFixed(4)}`;

// Pure: a short, readable name from Nominatim's address parts. Unit-tested.
export function formatPlace(data) {
  if (!data) return null;
  const a = data.address || {};
  const street = a.road || a.pedestrian || a.footway || a.residential;
  const area = a.neighbourhood || a.suburb || a.quarter || a.hamlet || a.city_district;
  const locality = a.suburb && a.suburb !== area ? a.suburb : undefined;
  const city = a.city || a.town || a.village || a.municipality || a.county || a.state_district;
  const state = [a.state, a.postcode].filter(Boolean).join(' ');
  const parts = [street, area, locality, city, state].filter(Boolean);
  const unique = parts.filter((p, i) => parts.indexOf(p) === i);
  const name = unique.join(', ') || data.display_name || null;
  if (!name) return null;
  return {
    name: name.slice(0, 200),
    fullAddress: (data.display_name || name).slice(0, 400),
    source: 'openstreetmap',
  };
}

function schedule(task) {
  const run = queue.then(async () => {
    const wait = lastCall + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    return task();
  });
  queue = run.catch(() => {}); // one failure must not block the queue
  return run;
}

// Returns { name, fullAddress, source } or null. Never throws.
export async function reverseGeocode(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (process.env.GEOCODER_DISABLED === '1') return null;
  const key = cacheKey(lat, lng);
  if (cache.has(key)) return cache.get(key);
  if (Date.now() - (failedAt.get(key) || 0) < RETRY_AFTER_FAIL_MS) return null;

  try {
    const place = await schedule(async () => {
      const url =
        `${baseUrl()}/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=en` +
        `&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': userAgent(), Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`geocoder returned ${res.status}`);
      const data = await res.json();
      return data?.error ? null : formatPlace(data);
    });
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(key, place);
    failedAt.delete(key);
    return place;
  } catch (err) {
    if (failedAt.size >= CACHE_MAX) failedAt.delete(failedAt.keys().next().value);
    failedAt.set(key, Date.now());
    console.warn(`Reverse geocoding failed for ${key}: ${err.message}`);
    return null;
  }
}
