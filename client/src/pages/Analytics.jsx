import { useEffect, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Card,
  CardContent,
  FormControlLabel,
  Grid,
  Link,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import { CircleMarker, MapContainer, TileLayer, Tooltip as MapTooltip } from 'react-leaflet';
import StatusChip from '../components/StatusChip.jsx';
import { fetchHotspots, fetchSummary, fetchTrend } from '../api/analytics.js';
import { readError } from '../api/client.js';
import { CATEGORY_LABELS, DEFAULT_MAP_CENTER, STATUS_META, shortId, timeAgo } from '../constants/labels.js';

// Categorical colours: reference palette slots 1-7 in fixed order, one per category,
// so a category keeps its colour whatever the filter (validated: CVD and normal-vision
// separation pass; light hues are below 3:1 contrast, hence the legend and table view).
const CATEGORY_COLOURS = {
  plastic_waste: '#257de0',
  mixed_waste: '#f47230',
  water_leak: '#00b894',
  smoke: '#f2a600',
  sewage: '#ee7fac',
  fallen_tree: '#008a17',
  uncertain: '#6a4ce2',
};
// Priority bands use status colours (reserved, never used for categories), always with the word
const BAND_DOT = { High: '#dc3c3d', Medium: '#fbb315', Low: '#0aac23' };
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const shortWeek = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

function StatCard({ label, value, hint }) {
  return (
    <Card sx={{ height: '100%' }}>
      <CardContent>
        <Typography variant="body2" color="text.secondary">{label}</Typography>
        <Typography component="p" sx={{ fontSize: '2rem', fontWeight: 700, lineHeight: 1.2 }}>{value}</Typography>
        {hint && <Typography variant="caption" color="text.secondary">{hint}</Typography>}
      </CardContent>
    </Card>
  );
}

function TrendChart({ trend, asTable }) {
  // Only categories that appear in the period get a line; colours stay fixed per category
  const used = trend.categories.filter((c) => trend.rows.some((r) => r[c] > 0));
  if (!used.length) return <Typography color="text.secondary">No analysed incidents in this period.</Typography>;

  if (asTable) {
    return (
      <TableContainer>
        <Table size="small" aria-label="Incidents per week by category">
          <TableHead>
            <TableRow>
              <TableCell>Week of</TableCell>
              {used.map((c) => <TableCell key={c} align="right">{CATEGORY_LABELS[c]}</TableCell>)}
            </TableRow>
          </TableHead>
          <TableBody>
            {trend.rows.map((r) => (
              <TableRow key={r.week}>
                <TableCell>{shortWeek(r.week)}</TableCell>
                {used.map((c) => <TableCell key={c} align="right">{r[c]}</TableCell>)}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    );
  }

  return (
    <Box sx={{ width: '100%', height: 300 }}>
      <ResponsiveContainer>
        <LineChart data={trend.rows} margin={{ top: 8, right: 16, bottom: 0, left: -16 }}>
          <CartesianGrid stroke="#eeeeee" vertical={false} />
          <XAxis dataKey="week" tickFormatter={shortWeek} tick={{ fill: '#666666', fontSize: 12 }} stroke="#cccccc" />
          <YAxis allowDecimals={false} tick={{ fill: '#666666', fontSize: 12 }} stroke="#cccccc" />
          <ChartTooltip
            labelFormatter={(w) => `Week of ${shortWeek(w)}`}
            formatter={(v, key) => [v, CATEGORY_LABELS[key]]}
            itemSorter={(item) => -item.value}
            contentStyle={{ borderRadius: 8, borderColor: '#dddddd', color: '#191919' }}
          />
          <Legend formatter={(key) => <span style={{ color: '#191919' }}>{CATEGORY_LABELS[key]}</span>} />
          {used.map((c) => (
            <Line
              key={c}
              type="monotone"
              dataKey={c}
              stroke={CATEGORY_COLOURS[c]}
              strokeWidth={2}
              dot={{ r: 4, strokeWidth: 2, stroke: '#ffffff', fill: CATEGORY_COLOURS[c] }}
              activeDot={{ r: 6, strokeWidth: 2, stroke: '#ffffff' }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </Box>
  );
}

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function HotspotMap({ points }) {
  const navigate = useNavigate();
  // Median, not mean: a few reports far from the main cluster (for example test
  // reports from another city) would drag a mean off-centre (M5 check 11)
  const center = points.length
    ? { lat: median(points.map((p) => p.lat)), lng: median(points.map((p) => p.lng)) }
    : DEFAULT_MAP_CENTER;
  return (
    <>
      <MapContainer center={[center.lat, center.lng]} zoom={11} style={{ height: 300, width: '100%', borderRadius: 10 }} scrollWheelZoom={false}>
        <TileLayer attribution={OSM_ATTRIBUTION} url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {points.map((p) => (
          <CircleMarker
            key={p.id}
            center={[p.lat, p.lng]}
            radius={8}
            // 2px white ring keeps overlapping dots apart
            pathOptions={{ color: '#ffffff', weight: 2, fillColor: BAND_DOT[p.band] || '#9e9e9e', fillOpacity: 0.85 }}
            eventHandlers={{ click: () => navigate(`/admin/incidents/${p.id}`) }}
          >
            <MapTooltip>
              {CATEGORY_LABELS[p.category] || 'Not analysed'} · {p.band ? `${p.band} ${Number(p.score).toFixed(2)}` : 'no priority'} · {STATUS_META[p.status]?.label}
            </MapTooltip>
          </CircleMarker>
        ))}
      </MapContainer>
      <Stack direction="row" spacing={2} sx={{ mt: 1, flexWrap: 'wrap' }} aria-label="Map legend">
        {Object.entries(BAND_DOT).map(([band, colour]) => (
          <Stack key={band} direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
            <Box sx={{ width: 12, height: 12, borderRadius: '50%', bgcolor: colour }} aria-hidden="true" />
            <Typography variant="body2">{band} priority</Typography>
          </Stack>
        ))}
        <Typography variant="body2" color="text.secondary">Click a dot to open the incident</Typography>
      </Stack>
    </>
  );
}

// FR-17: stat cards, incidents per week by category, hotspot map, unresolved High list
export default function Analytics() {
  const [weeks, setWeeks] = useState(8);
  const [openOnly, setOpenOnly] = useState(false);
  const [asTable, setAsTable] = useState(false);
  const [summary, setSummary] = useState(null);
  const [trend, setTrend] = useState(null);
  const [points, setPoints] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchSummary().then(setSummary).catch((e) => setError(readError(e).message));
  }, []);
  useEffect(() => {
    fetchTrend(weeks).then(setTrend).catch((e) => setError(readError(e).message));
  }, [weeks]);
  useEffect(() => {
    fetchHotspots(openOnly).then(setPoints).catch((e) => setError(readError(e).message));
  }, [openOnly]);

  const agreement = summary?.agreement;

  return (
    <>
      <Typography variant="h1" component="h1" gutterBottom>Analytics</Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {/* Filters: one row above the charts */}
      <Paper variant="outlined" sx={{ p: 1.5, mb: 2 }}>
        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 2, alignItems: 'center' }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography variant="body2" id="weeks-label">Trend period</Typography>
            <Select size="small" value={weeks} onChange={(e) => setWeeks(e.target.value)} inputProps={{ 'aria-labelledby': 'weeks-label' }}>
              {[4, 8, 12, 26].map((w) => <MenuItem key={w} value={w}>Last {w} weeks</MenuItem>)}
            </Select>
          </Stack>
          <FormControlLabel control={<Switch checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />} label="Map: unresolved only" />
          <FormControlLabel control={<Switch checked={asTable} onChange={(e) => setAsTable(e.target.checked)} />} label="Trend as table" />
        </Stack>
      </Paper>

      <Grid container spacing={2} sx={{ mb: 2 }}>
        {summary ? (
          <>
            <Grid size={{ xs: 6, md: 3 }}><StatCard label="Total incidents" value={summary.total} hint={`${summary.needsReview} need review · ${summary.aiFailed} AI failed`} /></Grid>
            <Grid size={{ xs: 6, md: 3 }}><StatCard label="Unresolved High" value={summary.unresolvedHighCount} /></Grid>
            <Grid size={{ xs: 6, md: 3 }}>
              <StatCard
                label="Median resolution"
                value={summary.medianResolutionDays === null ? '—' : `${summary.medianResolutionDays} days`}
                hint={`${summary.resolvedCount} resolved`}
              />
            </Grid>
            <Grid size={{ xs: 6, md: 3 }}>
              <StatCard
                label="AI agreement"
                value={agreement.percent === null ? '—' : `${agreement.percent}%`}
                hint={`${agreement.agreed} of ${agreement.reviewed} reviewed kept the AI category`}
              />
            </Grid>
          </>
        ) : (
          [1, 2, 3, 4].map((k) => <Grid key={k} size={{ xs: 6, md: 3 }}><Skeleton variant="rounded" height={110} /></Grid>)
        )}
      </Grid>

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid size={{ xs: 12, md: 7 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h3" component="h2" gutterBottom>Incidents per week by category</Typography>
              {trend ? <TrendChart trend={trend} asTable={asTable} /> : <Skeleton variant="rounded" height={300} />}
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, md: 5 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h3" component="h2" gutterBottom>Hotspot map</Typography>
              {points ? <HotspotMap points={points} /> : <Skeleton variant="rounded" height={300} />}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h3" component="h2" gutterBottom>Unresolved High incidents</Typography>
          {summary?.unresolvedHigh?.length === 0 && <Typography color="text.secondary">None. Well done.</Typography>}
          {summary?.unresolvedHigh?.length > 0 && (
            <TableContainer>
              <Table size="small" aria-label="Unresolved High incidents">
                <TableHead>
                  <TableRow>
                    <TableCell>Incident</TableCell>
                    <TableCell>Category</TableCell>
                    <TableCell align="right">Score</TableCell>
                    <TableCell>Age</TableCell>
                    <TableCell>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {summary.unresolvedHigh.map((i) => (
                    <TableRow key={i._id} hover>
                      <TableCell>
                        <Link component={RouterLink} to={`/admin/incidents/${i._id}`}>#{shortId(i._id)}</Link>
                        {i.address && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{i.address}</Typography>}
                      </TableCell>
                      <TableCell>{CATEGORY_LABELS[i.category] || '—'}</TableCell>
                      <TableCell align="right">{Number(i.score).toFixed(2)}</TableCell>
                      <TableCell>{timeAgo(i.createdAt)}</TableCell>
                      <TableCell><StatusChip status={i.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>
    </>
  );
}
