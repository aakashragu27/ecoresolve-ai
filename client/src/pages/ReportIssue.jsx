import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  FormControl,
  FormControlLabel,
  FormGroup,
  FormHelperText,
  FormLabel,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import AddAPhotoIcon from '@mui/icons-material/AddAPhoto';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import MapPicker from '../components/MapPicker.jsx';
import { createIncident } from '../api/incidents.js';
import { readError } from '../api/client.js';
import { AFFECTED_AREA_OPTIONS, SENSITIVE_LOCATION_OPTIONS } from '../constants/labels.js';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png'];
const DESC_MIN = 20;
const DESC_MAX = 1000;

// FR-04 rules, checked before upload so the citizen gets instant feedback.
// The API checks the same rules again.
function photoError(photo) {
  if (!photo) return 'Add one photo of the issue';
  if (!PHOTO_TYPES.includes(photo.type)) return 'Photo must be a JPG or PNG image';
  if (photo.size > MAX_PHOTO_BYTES) return 'Photo must be 5 MB or smaller';
  return undefined;
}

function validate({ photo, description, location, affectedArea }) {
  const errors = {};
  if (photoError(photo)) errors.photo = photoError(photo);
  const len = description.trim().length;
  if (len < DESC_MIN || len > DESC_MAX) errors.description = `Description must be ${DESC_MIN} to ${DESC_MAX} characters`;
  if (!location) errors.lat = 'Tap the map or use your location to place the pin';
  if (!affectedArea) errors.affectedArea = 'Choose how large the affected area is';
  return errors;
}

export default function ReportIssue() {
  const navigate = useNavigate();
  const fileInput = useRef(null);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState('');
  const [location, setLocation] = useState(null); // { lat, lng }
  const [gps, setGps] = useState(() =>
    'geolocation' in navigator
      ? { state: 'locating', message: '' }
      : { state: 'error', message: 'This browser cannot share its location. Tap the map instead.' },
  );
  const [sensitive, setSensitive] = useState([]);
  const [affectedArea, setAffectedArea] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  // Free the preview's memory when it changes or the page closes
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  // FR-05: location defaults to the browser's GPS.
  // Only the browser's callbacks set state, so this is safe to start from an effect.
  const requestPosition = useCallback(() => {
    if (!('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGps({
          state: 'done',
          message: `Located to within about ${Math.round(pos.coords.accuracy)} m. Drag the pin if it is off.`,
        });
      },
      (err) => {
        const message =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was denied. Tap the map to place the pin.'
            : 'Could not find your location. Tap the map to place the pin.';
        setGps({ state: 'error', message });
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  }, []);

  useEffect(() => {
    requestPosition(); // ask once when the form opens
  }, [requestPosition]);

  // "Use my location" button
  function locateMe() {
    if (!('geolocation' in navigator)) return;
    setGps({ state: 'locating', message: '' });
    requestPosition();
  }

  function handlePhoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
    setErrors((prev) => ({ ...prev, photo: photoError(file) }));
  }

  function toggleSensitive(value) {
    setSensitive((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  }

  const handleLocation = useCallback((ll) => {
    setLocation(ll);
    setErrors((prev) => ({ ...prev, lat: undefined }));
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    const found = validate({ photo, description, location, affectedArea });
    setErrors(found);
    if (Object.keys(found).length) {
      setFormError('Please fix the highlighted fields.');
      return;
    }

    const data = new FormData();
    data.append('photo', photo);
    data.append('description', description.trim());
    data.append('lat', String(location.lat));
    data.append('lng', String(location.lng));
    data.append('affectedArea', affectedArea);
    data.append('sensitiveLocations', JSON.stringify(sensitive));
    if (address.trim()) data.append('address', address.trim());

    setBusy(true);
    try {
      const incident = await createIncident(data);
      navigate(`/incidents/${incident._id}`, { state: { justSubmitted: true } });
    } catch (err) {
      const { message, fields } = readError(err);
      setFormError(message);
      setErrors(fields);
      setBusy(false);
    }
  }

  const descLength = description.trim().length;

  return (
    <Box component="form" onSubmit={handleSubmit} noValidate sx={{ maxWidth: 720, mx: 'auto' }}>
      <Typography variant="h1" component="h1" gutterBottom>
        Report an issue
      </Typography>

      <Stack spacing={3}>
        {formError && <Alert severity="error">{formError}</Alert>}

        {/* Photo */}
        <Card>
          <CardContent>
            <FormControl error={Boolean(errors.photo)} fullWidth>
              <FormLabel sx={{ mb: 1 }}>Photo</FormLabel>
              {preview ? (
                <Box
                  component="img"
                  src={preview}
                  alt="Preview of the photo you selected"
                  sx={{ width: '100%', maxHeight: 320, objectFit: 'contain', borderRadius: 2, bgcolor: 'grey.100', mb: 1 }}
                />
              ) : (
                <Box sx={{ border: '2px dashed', borderColor: 'divider', borderRadius: 2, py: 4, textAlign: 'center', mb: 1 }}>
                  <Typography color="text.secondary">A clear photo helps the AI categorise the issue.</Typography>
                </Box>
              )}
              <Button variant="outlined" startIcon={<AddAPhotoIcon />} onClick={() => fileInput.current?.click()}>
                {photo ? 'Change photo' : 'Add photo'}
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png"
                capture="environment"
                hidden
                onChange={handlePhoto}
                aria-label="Photo of the issue"
              />
              <FormHelperText>{errors.photo || 'JPG or PNG, up to 5 MB'}</FormHelperText>
            </FormControl>
          </CardContent>
        </Card>

        {/* Description */}
        <TextField
          label="Description"
          placeholder="What did you see? How long has it been there?"
          multiline
          minRows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          error={Boolean(errors.description)}
          helperText={errors.description || `${descLength} / ${DESC_MAX} characters (at least ${DESC_MIN})`}
          slotProps={{ htmlInput: { maxLength: DESC_MAX } }}
          required
          fullWidth
        />

        {/* Location */}
        <FormControl error={Boolean(errors.lat)} fullWidth>
          <FormLabel sx={{ mb: 1 }}>Location</FormLabel>
          <MapPicker value={location} onChange={handleLocation} />
          <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button
              size="small"
              startIcon={<MyLocationIcon />}
              onClick={locateMe}
              disabled={gps.state === 'locating'}
            >
              {gps.state === 'locating' ? 'Finding you…' : 'Use my location'}
            </Button>
          </Stack>
          <FormHelperText>
            {errors.lat || gps.message || 'Tap the map or drag the pin to the exact spot.'}
          </FormHelperText>
        </FormControl>

        <TextField
          label="Landmark or address (optional)"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          error={Boolean(errors.address)}
          helperText={errors.address}
          slotProps={{ htmlInput: { maxLength: 200 } }}
          fullWidth
        />

        {/* Sensitive locations */}
        <FormControl component="fieldset">
          <FormLabel component="legend">Is it near any of these?</FormLabel>
          <FormGroup row>
            {SENSITIVE_LOCATION_OPTIONS.map((o) => (
              <FormControlLabel
                key={o.value}
                control={<Checkbox checked={sensitive.includes(o.value)} onChange={() => toggleSensitive(o.value)} />}
                label={o.label}
              />
            ))}
          </FormGroup>
        </FormControl>

        {/* Affected area */}
        <FormControl error={Boolean(errors.affectedArea)}>
          <FormLabel id="area-label" sx={{ mb: 1 }}>
            Affected area
          </FormLabel>
          <ToggleButtonGroup
            exclusive
            color="primary"
            value={affectedArea}
            onChange={(e, v) => {
              if (v) {
                setAffectedArea(v);
                setErrors((prev) => ({ ...prev, affectedArea: undefined }));
              }
            }}
            aria-labelledby="area-label"
            fullWidth
          >
            {AFFECTED_AREA_OPTIONS.map((o) => (
              <ToggleButton key={o.value} value={o.value}>
                {o.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          {errors.affectedArea && <FormHelperText>{errors.affectedArea}</FormHelperText>}
        </FormControl>

        <Button type="submit" variant="contained" size="large" disabled={busy}>
          {busy ? 'Sending report…' : 'Submit report'}
        </Button>
      </Stack>
    </Box>
  );
}
