import { useCallback, useEffect, useState } from 'react';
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
import DownloadIcon from '@mui/icons-material/Download';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import StatusChip from '../components/StatusChip.jsx';
import PriorityBadge from '../components/PriorityBadge.jsx';
import { IncidentMap } from '../components/MapPicker.jsx';
import { downloadReport, fetchIncident } from '../api/incidents.js';
import { readError } from '../api/client.js';
import { mapsLink } from '../api/geo.js';
import { isReviewer, useAuth } from '../context/useAuth.js';
import {
  AFFECTED_AREA_OPTIONS,
  CATEGORY_LABELS,
  DEPARTMENTS,
  SENSITIVE_LOCATION_OPTIONS,
  formatDate,
  shortId,
} from '../constants/labels.js';

const POLL_MS = 5_000; // "The incident page polls every 5 seconds"
// Stop after 6 minutes; a refresh starts again. The server now waits out an AI
// cold start and retries, so a first analysis after idle can take a few minutes.
const MAX_POLLS = 72;
const SLOW_AFTER_POLLS = 6; // after ~30 s, explain the wait

const FACTOR_LABELS = {
  issueSeverity: 'Issue severity',
  sensitiveLocation: 'Sensitive location',
  affectedArea: 'Affected area',
  recurrence: 'Nearby reports (30 days)',
};

const labelFor = (options, value) => options.find((o) => o.value === value)?.label || value;
const catLabel = (c) => CATEGORY_LABELS[c] || c;

// Which category priority and recommendation were computed from (agents 4 and 5
// return basedOnCategory). A reviewer's correction takes effect after Re-run AI (D9),
// so until then the caption says the result still uses the AI's category.
function BasedOn({ category, reviewerCategory, reviewer }) {
  if (!category) return null;
  const stale = Boolean(reviewerCategory) && category !== reviewerCategory;
  const source = reviewerCategory && !stale ? "the reviewer's" : "the AI's";
  return (
    <Typography variant="caption" color={stale && reviewer ? 'warning.dark' : 'text.secondary'} sx={{ display: 'block', mt: 1 }}>
      Based on {source} category: {catLabel(category)}
      {stale && reviewer && `. Re-run AI to use the reviewer's category (${catLabel(reviewerCategory)})`}
    </Typography>
  );
}

function AiAnalysis({ ai, reviewerCategory, reviewer, slow, linkState }) {
  if (!ai || ai.status === 'pending') {
    return (
      <Stack spacing={1}>
        <Typography color="text.secondary">AI is analysing your report…</Typography>
        {slow && (
          <Typography variant="body2" color="text.secondary">
            The AI service is starting up after a quiet period. This can take a minute or two; the page updates by itself.
          </Typography>
        )}
        <Skeleton variant="text" />
        <Skeleton variant="text" width="60%" />
      </Stack>
    );
  }
  if (ai.status === 'failed') {
    return (
      <Alert severity="warning">
        AI analysis could not run yet. The report is saved and the analysis is retried automatically
        {reviewer ? '. You can also use "Re-run AI" below.' : '; a reviewer can also re-run it.'}
        {reviewer && ai.error && <Typography variant="caption" sx={{ display: 'block', mt: 0.5 }}>Reason: {ai.error}</Typography>}
      </Alert>
    );
  }

  const needsReview = ai.needsReview && !reviewerCategory;
  const dup = ai.duplicate;
  return (
    <Stack spacing={1.5}>
      <Box>
        <Typography variant="body2" color="text.secondary">Category</Typography>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
          <Typography sx={{ fontWeight: 600 }}>{catLabel(reviewerCategory || ai.category)}</Typography>
          {needsReview && <Chip size="small" label="Needs review" sx={{ bgcolor: '#FFF8E1', color: '#8D5A00' }} />}
          {reviewerCategory && reviewerCategory !== ai.category && (
            <Chip size="small" variant="outlined" label={`Corrected by reviewer (AI said ${catLabel(ai.category)})`} />
          )}
        </Stack>
        {ai.category === 'uncertain' && ai.bestGuess && !reviewerCategory && (
          <Typography variant="body2" color="text.secondary">AI&apos;s best guess: {catLabel(ai.bestGuess)}</Typography>
        )}
      </Box>
      <Box>
        <Typography variant="body2" color="text.secondary">Confidence</Typography>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <LinearProgress
            variant="determinate"
            value={Math.round((ai.confidence || 0) * 100)}
            color={ai.needsReview ? 'warning' : 'primary'}
            sx={{ flexGrow: 1, height: 6, borderRadius: 3 }}
            aria-label="AI confidence"
          />
          <Typography variant="body2">{Number(ai.confidence || 0).toFixed(2)}</Typography>
        </Stack>
      </Box>
      {dup && (
        <Box>
          <Typography variant="body2" color="text.secondary">Duplicate</Typography>
          <Typography>
            {dup.isDuplicate ? 'Likely duplicate of an earlier report' : 'No'}
            {dup.distanceM != null && ` (nearest ${Math.round(dup.distanceM)} m)`}
          </Typography>
          {dup.isDuplicate && reviewer && dup.matchId && (
            <Link component={RouterLink} to={`/admin/incidents/${dup.matchId}`} state={linkState} variant="body2">
              Open the original #{shortId(dup.matchId)}
            </Link>
          )}
          {reviewer && dup.reason && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{dup.reason}</Typography>}
        </Box>
      )}
      {ai.priority?.factors?.length > 0 && (
        <Accordion disableGutters variant="outlined">
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            <Typography variant="body2">Why {ai.priority.band}? (factor breakdown)</Typography>
          </AccordionSummary>
          <AccordionDetails>
            {ai.priority.factors.map((f) => (
              <Stack key={f.name} direction="row" sx={{ justifyContent: 'space-between', gap: 2 }}>
                <Typography variant="body2">{FACTOR_LABELS[f.name] || f.name}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {Number(f.value).toFixed(2)} × {f.weight} = {Number(f.contribution).toFixed(2)}
                </Typography>
              </Stack>
            ))}
            <Stack direction="row" sx={{ justifyContent: 'space-between', mt: 1, borderTop: 1, borderColor: 'divider', pt: 0.5 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>Score</Typography>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>{Number(ai.priority.score).toFixed(2)}</Typography>
            </Stack>
            <BasedOn category={ai.priority.basedOnCategory} reviewerCategory={reviewerCategory} reviewer={reviewer} />
          </AccordionDetails>
        </Accordion>
      )}
    </Stack>
  );
}

function Recommendation({ rec, reviewerCategory, reviewer }) {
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
        {reviewer && rec.entryKey && (
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
            Knowledge entry {rec.entryKey} · match {Number(rec.matchScore).toFixed(2)} · {rec.retrieval}
          </Typography>
        )}
        <BasedOn category={rec.basedOnCategory} reviewerCategory={reviewerCategory} reviewer={reviewer} />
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
// Also used by Review Incident, which passes reviewerPanel: a function that gets
// { incident, statusHistory, reload } and returns the action panel.
export default function IncidentDetail({ backTo: backToProp, reviewerPanel = null }) {
  const { id } = useParams();
  const { state } = useLocation();
  const { user } = useAuth();
  const reviewer = isReviewer(user);
  // Opened from the queue: go back to the same filtered list (M5 check 7)
  const queueSearch = reviewer ? state?.queueSearch : '';
  const backTo = queueSearch ? `/admin?${queueSearch}` : backToProp || (reviewer ? '/admin' : '/my-reports');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0); // bump to load again (and restart polling)
  const [pdfState, setPdfState] = useState({ busy: false, error: '' });
  const [slow, setSlow] = useState(false);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let cancelled = false;
    let timer;
    let polls = 0;

    async function load() {
      try {
        const result = await fetchIncident(id);
        if (cancelled) return;
        setData(result);
        setError('');
        // Keep polling while the AI pipeline is still running
        const pending = result.incident.ai?.status === 'pending';
        setSlow(pending && polls >= SLOW_AFTER_POLLS);
        // A failed run is retried by the server, so check back now and then
        const failed = result.incident.ai?.status === 'failed';
        if ((pending || failed) && polls < MAX_POLLS) {
          polls += 1;
          timer = setTimeout(load, failed ? 6 * POLL_MS : POLL_MS);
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
  }, [id, version]);

  async function handlePdf() {
    setPdfState({ busy: true, error: '' });
    try {
      await downloadReport(id);
      setPdfState({ busy: false, error: '' });
    } catch (err) {
      // A blob response hides the JSON error; show a plain message instead
      const message = [502, 503, 504].includes(err?.response?.status)
        ? 'The report service is still starting up. Try again in a minute.'
        : readError(err).message;
      setPdfState({ busy: false, error: message });
    }
  }

  if (error && !data) {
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
        <Box sx={{ flexGrow: 1 }} />
        <Button variant="outlined" startIcon={<DownloadIcon />} onClick={handlePdf} disabled={pdfState.busy}>
          {pdfState.busy ? 'Preparing PDF…' : 'PDF'}
        </Button>
      </Stack>
      {pdfState.busy && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Preparing the PDF. If the report service was asleep this can take up to a minute; the download starts by itself.
        </Alert>
      )}
      {pdfState.error && <Alert severity="warning" sx={{ mb: 2 }}>{pdfState.error}</Alert>}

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
              {incident.assignedDepartment && (
                <Chip size="small" variant="outlined" label={`Assigned: ${incident.assignedDepartment}`} />
              )}
            </Stack>
            <Box>
              <Typography variant="body2" color="text.secondary">Location</Typography>
              <Typography>{incident.place?.name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`}</Typography>
              <Link href={mapsLink(lat, lng)} target="_blank" rel="noopener noreferrer" variant="body2">
                Open in Google Maps
              </Link>
            </Box>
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
                <AiAnalysis
                  ai={incident.ai}
                  reviewerCategory={incident.reviewerCategory}
                  reviewer={reviewer}
                  slow={slow}
                  linkState={queueSearch ? { queueSearch } : undefined}
                />
              </CardContent>
            </Card>
            <Recommendation rec={incident.ai?.recommendation} reviewerCategory={incident.reviewerCategory} reviewer={reviewer} />
          </Stack>
        </Grid>
      </Grid>

      <Card sx={{ mt: 3 }}>
        <CardContent>
          <Typography variant="h3" component="h2" gutterBottom>Status history</Typography>
          <StatusHistory history={statusHistory} showNames={reviewer} />
        </CardContent>
      </Card>

      {typeof reviewerPanel === 'function' ? reviewerPanel({ incident, statusHistory, reload, departments: DEPARTMENTS }) : reviewerPanel}
    </>
  );
}
