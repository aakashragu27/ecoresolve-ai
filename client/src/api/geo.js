import api from './client.js';

// Readable place name for a map pin: { name, fullAddress, source } or null
export const reverseGeocode = (lat, lng) =>
  api.get('/geo/reverse', { params: { lat, lng } }).then((r) => r.data.place);

// A link that opens the pin in the phone's map app or Google Maps
export const mapsLink = (lat, lng) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
