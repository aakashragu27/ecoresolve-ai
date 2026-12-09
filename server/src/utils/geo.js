// Distances on the Earth's surface. MongoDB's $centerSphere wants a radius in
// radians: metres divided by the Earth's radius.
export const EARTH_RADIUS_M = 6_378_137;

export const metresToRadians = (m) => m / EARTH_RADIUS_M;

// Great-circle distance in metres between two { lat, lng } points (haversine)
export function distanceM(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}
