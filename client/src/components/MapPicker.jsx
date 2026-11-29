import { useEffect, useMemo, useRef } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { DEFAULT_MAP_CENTER } from '../constants/labels.js';
import './leafletIcon.js';

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// Moves the map when the value changes from outside (e.g. "Use my location")
function FollowValue({ value }) {
  const map = useMap();
  useEffect(() => {
    if (value) map.setView([value.lat, value.lng], Math.max(map.getZoom(), 16));
  }, [map, value]);
  return null;
}

// Tapping the map moves the pin there
function ClickToPlace({ onChange }) {
  useMapEvents({
    click(e) {
      onChange({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}

// FR-05: a Leaflet map with a draggable pin. value = { lat, lng } or null.
export default function MapPicker({ value, onChange, height = 280 }) {
  const markerRef = useRef(null);
  const center = value || DEFAULT_MAP_CENTER;

  const handlers = useMemo(
    () => ({
      dragend() {
        const ll = markerRef.current?.getLatLng();
        if (ll) onChange({ lat: ll.lat, lng: ll.lng });
      },
    }),
    [onChange],
  );

  return (
    <MapContainer
      center={[center.lat, center.lng]}
      zoom={value ? 16 : 12}
      style={{ height, width: '100%', borderRadius: 10 }}
      scrollWheelZoom={false}
    >
      <TileLayer attribution={OSM_ATTRIBUTION} url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <ClickToPlace onChange={onChange} />
      <FollowValue value={value} />
      {value && (
        <Marker
          draggable
          eventHandlers={handlers}
          position={[value.lat, value.lng]}
          ref={markerRef}
          title="Drag to the exact spot"
        />
      )}
    </MapContainer>
  );
}

// A small read-only map for the incident page
export function IncidentMap({ lat, lng, height = 200 }) {
  return (
    <MapContainer
      center={[lat, lng]}
      zoom={16}
      style={{ height, width: '100%', borderRadius: 10 }}
      scrollWheelZoom={false}
      dragging={false}
    >
      <TileLayer attribution={OSM_ATTRIBUTION} url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Marker position={[lat, lng]} />
    </MapContainer>
  );
}
