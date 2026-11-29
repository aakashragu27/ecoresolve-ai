import { useEffect, useState } from 'react';
import { Link as RouterLink, useLocation, useParams } from 'react-router-dom';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  LinearProgress,
  Link,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import StatusChip from '../components/StatusChip.jsx';
import PriorityBadge from '../components/PriorityBadge.jsx';
import { IncidentMap } from '../components/MapPicker.jsx';
import { fetchIncident } from '../api/incidents.js';
import { readError } from '../api/client.js';
import { isReviewer, useAuth } from '../context/useAuth.js';
import {
  AFFECTED_AREA_OPTIONS,
  CATEGORY_LABELS,
  REVIEW_THRESHOLD,
  SENSITIVE_LOCATION_OPTIONS,
  formatDate,
  shortId,
} from '../constants/labels.js';

const POLL_MS = 5_000; // "The incident page polls every 5 seconds"
const MAX_POLLS = 24; // stop after 2 minutes; a refresh starts again

const labelFor = (options, value) => options.find((o) => o.value === value)?.label || value;

function AiAnalysis({ ai }) {
  if (!ai || ai.status === 'pending') {
    return (
      <Stack spacing={1}>
        <Typography color="text.secondary">AI is analysing your report…</Typography>
        <Skeleton variant="text" />
        <Skeleton variant="text" width="60%" />
      </Stack>
    );
  }
  if (ai.status === 'failed') {
    return (
      <Alert severity="warning">
        AI analysis could not run yet. Your report is saved and a reviewer can re-run the analysis.
      </Alert>
    );
  }

  const needsReview = ai.confidence < REVIEW_THRESHOLD;
  const dup = ai.duplicate;
  return (
    <Stack spacing={1.5}>
      <Box>
        <Typography variant="body2" color="text.secondary">Category</Typography>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Typography sx={{ fontWeight: 600 }}>{CATEGORY_LABELS[ai.category] || ai.category}</Typography>
          {needsReview && <Chip size="small" label="Needs review" sx={{ bgcolor: '#FFF8E1', color: '#8D5A00' }} />}
        </Stack>
      </Box>
      <Box>
        <Typography variant="body2" color="text.secondary">Confidence</Typography>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <LinearProgress
            variant="determinate"
            value={Math.round((ai.confidence || 0) * 100)}
            color={needsReview ? 'warning' : 'primary'}
            sx={{ flexGrow: 1, height: 6, borderRadius: 3 }}
            aria-label="AI confidence"
          />
          <Typography variant="body2">{Number(ai.confidence).toFixed(2)}</Typography>
        </Stack>
      </Box>
      {dup && (
        <Box>
          <Typography variant="body2" color="text.secondary">Duplicate</Typography>
          <Typography>
            {dup.isDuplicate ? 'Likely duplicate of an earlier report' : 'No'}
            {dup.distanceM != null && ` (nearest ${Math.round(dup.distanceM)} m)`}
          </Typography>
        </Box>
      )}
      {ai.priority?.factors?.length > 0 && (
        <Accordion disableGutters variant="outlined">
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            <Typography variant="body2">Why {ai.priority.band}? (factor breakdown)</Typography>
          </AccordionSummary>
          <AccordionDetails>
            {ai.priority.factors.map((f) => (
              <Stack key={f.name} direction="row" sx={{ justifyContent: 'space-between' }}>
                <Typography variant="body2">{f.name}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {f.value} × {f.weight} = {Number(f.contribution).toFixed(2)}
                </Typography>
              </Stack>
            ))}
          </AccordionDetails>
        </Accordion>
      )}
    </Stack>
  );
}

function Recommendation({ rec }) {
  if (!rec?.department) return null;
  return (
    <Card>
      <CardContent>
        <Typography variant="h3" component="h2" gutterBottom>Recommended action</Typography>
        <Typography variant="body2" color="text.secondary">Department</Typography>
        <Typography sx={{ mb: 1 }}>{rec.department}</Typography>
        {rec.precautions?.length > 0 && (
          <>
            <Typography variant="body2" color="text.secondary">Precautions</Typography>
            <Box component="ul" sx={{ mt: 0.5, pl: 2.5 }}>
              {rec.precautions.map((p) => <li key={p}>{p}</li>)}
            </Box>
          </>
        )}
        {rec.actionSteps?.length > 0 && (
          <>
            <Typography variant="body2" color="text.secondary">Action steps</Typography>
            <Box component="ol" sx={{ mt: 0.5, pl: 2.5 }}>
              {rec.actionSteps.map((s) => <li key={s}>{s}</li>)}
            </Box>
          </>
        )}
        {rec.sources?.map((s) => (
          <Typography key={s.url + s.title} variant="body2">
            Source: <Link href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</Link>
          </Typography>
        ))}
      </CardContent>
    </Card>
  );
}

function StatusHistory({ history, showNames }) {
  return (
    <Box component="ol" sx={{ listStyle: 'none', p: 0, m: 0 }}>
      {history.map((h, i) => (
        <Box
          component="li"
          key={h._id}
          sx={{ display: 'flex', gap: 1.5, pb: i === history.length - 1 ? 0 : 2, position: 'relative' }}
        >
          <Box sx={{ width: 12, height: 12, mt: 0.75, borderRadius: '50%', bgcolor: 'primary.main', flexShrink: 0 }} aria-hidden="true" />
          <Box>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <StatusChip status={h.to} />
              <Typography variant="body2" color="text.secondary">{formatDate(h.createdAt)}</Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary">
              by {showNames && h.changedBy?.name ? h.changedBy.name : h.changedBy?.role || 'system'}
            </Typography>
            {h.note && <Typography variant="body2">“{h.note}”</Typography>}
          </Box>
        </Box>
      ))}
    </Box>
  );
}

// FR-07: photo, AI results, recommendation and status history.
// Also used by Review Incident, which passes a reviewer panel.
export default function IncidentDetail({ backTo: backToProp, reviewerPanel = null }) {
  const { id } = useParams();
  const { state } = useLocation();
  const { user } = useAuth();
  const reviewer = isReviewer(user);
  const backTo = backToProp || (reviewer ? '/admin' : '/my-reports');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    let timer;
    let polls = 0;

    async function load() {
      try {
        const result = await fetchIncident(id);
        if (cancelled) return;
        setData(result);
        // Keep polling while the AI pipeline is still running
        if (result.incident.ai?.status === 'pending' && polls < MAX_POLLS) {
          polls += 1;
          timer = setTimeout(load, POLL_MS);
        }
      } catch (err) {
        if (!cancelled) setError(readError(err).message);
      }
    }

    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id]);

  if (error) {
    return (
      <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
        <Alert severity="error">{error}</Alert>
        <Button component={RouterLink} to={backTo} startIcon={<ArrowBackIcon />}>Back</Button>
      </Stack>
    );
  }

  if (!data) {
    return (
      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 6 }}><Skeleton variant="rounded" height={300} /></Grid>
        <Grid size={{ xs: 12, md: 6 }}><Skeleton variant="rounded" height={300} /></Grid>
      </Grid>
    );
  }

  const { incident, statusHistory } = data;
  const [lng, lat] = incident.location.coordinates;
  const reporter = reviewer && typeof incident.reporterId === 'object' ? incident.reporterId : null;

  return (
    <>
      {state?.justSubmitted && (
        <Alert severity="success" sx={{ mb: 2 }}>
          Report received. Thank you! The AI will categorise and prioritise it shortly.
        </Alert>
      )}

      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1, mb: 3 }}>
        <Button component={RouterLink} to={backTo} startIcon={<ArrowBackIcon />}>Back</Button>
        <Typography variant="h2" component="h1" sx={{ mr: 1 }}>
          Incident #{shortId(incident._id)}
        </Typography>
        <StatusChip status={incident.status} size="medium" />
        <PriorityBadge priority={incident.ai?.priority} size="medium" />
      </Stack>

      <Grid container spacing={3}>
        {/* Left column: photo, description, map */}
        <Grid size={{ xs: 12, md: 6 }}>
          <Stack spacing={2}>
            <Box
              component="img"
              src={incident.image.url}
              alt={`Photo of the reported issue: ${incident.description.slice(0, 80)}`}
              sx={{ width: '100%', maxHeight: 420, objectFit: 'cover', borderRadius: 2, bgcolor: 'grey.100' }}
            />
            <Box>
              <Typography variant="body2" color="text.secondary">Description</Typography>
              <Typography>“{incident.description}”</Typography>
              {reviewer && incident.descriptionRaw && incident.descriptionRaw !== incident.description && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  Original (reviewers only): “{incident.descriptionRaw}”
                </Typography>
              )}
            </Box>
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
              <Chip size="small" variant="outlined" label={`Area: ${labelFor(AFFECTED_AREA_OPTIONS, incident.affectedArea)}`} />
              {incident.sensitiveLocations?.map((s) => (
                <Chip key={s} size="small" variant="outlined" label={`Near: ${labelFor(SENSITIVE_LOCATION_OPTIONS, s)}`} />
              ))}
            </Stack>
            {incident.address && (
              <Typography variant="body2">Landmark: {incident.address}</Typography>
            )}
            <IncidentMap lat={lat} lng={lng} />
            <Typography variant="caption" color="text.secondary">
              Reported {formatDate(incident.createdAt)}
              {reporter && ` by ${reporter.name} (${reporter.email})`}
            </Typography>
          </Stack>
        </Grid>

        {/* Right column: AI analysis, recommendation */}
        <Grid size={{ xs: 12, md: 6 }}>
          <Stack spacing={2}>
            <Card>
              <CardContent>
                <Typography variant="h3" component="h2" gutterBottom>AI analysis</Typography>
                <AiAnalysis ai={incident.ai} />
              </CardContent>
            </Card>
            <Recommendation rec={incident.ai?.recommendation} />
          </Stack>
        </Grid>
      </Grid>

      <Card sx={{ mt: 3 }}>
        <CardContent>
          <Typography variant="h3" component="h2" gutterBottom>Status history</Typography>
          <StatusHistory history={statusHistory} showNames={reviewer} />
        </CardContent>
      </Card>

      {reviewerPanel}
    </>
  );
}
