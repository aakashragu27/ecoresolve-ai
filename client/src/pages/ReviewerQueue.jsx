import { useEffect, useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Card,
  CardActionArea,
  Checkbox,
  Chip,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Pagination,
  Paper,
  Select,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import StatusChip from '../components/StatusChip.jsx';
import PriorityBadge from '../components/PriorityBadge.jsx';
import { fetchQueue } from '../api/incidents.js';
import { readError } from '../api/client.js';
import {
  CATEGORY_LABELS,
  CATEGORY_OPTIONS,
  STATUS_OPTIONS,
  effectiveCategory,
  timeAgo,
} from '../constants/labels.js';

const FILTERS = ['status', 'category', 'band', 'needsReview', 'sort', 'page'];

function CategoryCell({ inc }) {
  const cat = effectiveCategory(inc);
  if (inc.ai?.status === 'pending') return <Typography variant="body2" color="text.secondary">Analysing…</Typography>;
  if (inc.ai?.status === 'failed') return <Chip size="small" label="AI failed" color="warning" variant="outlined" />;
  const waiting = inc.ai?.needsReview && !inc.reviewerCategory;
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
      <span>{CATEGORY_LABELS[cat] || '—'}</span>
      {waiting && (
        <WarningAmberIcon fontSize="small" sx={{ color: '#8D5A00' }} titleAccess="Needs review" aria-label="Needs review" />
      )}
      {inc.ai?.duplicate?.isDuplicate && <Chip size="small" variant="outlined" label="Dup?" />}
    </Stack>
  );
}

function FilterSelect({ label, value, onChange, options, allLabel = 'All' }) {
  const id = `filter-${label.toLowerCase()}`;
  return (
    <FormControl size="small" sx={{ minWidth: 140 }}>
      <InputLabel id={id}>{label}</InputLabel>
      <Select labelId={id} label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {allLabel && <MenuItem value="">{allLabel}</MenuItem>}
        {options.map((o) => (
          <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}

// FR-08: all incidents with filters for status, category, priority and "Needs review".
// Sorted by priority score, highest first. The filters live in the URL, so Back keeps them.
export default function ReviewerQueue() {
  const theme = useTheme();
  const isPhone = useMediaQuery(theme.breakpoints.down('md'));
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const query = Object.fromEntries(FILTERS.map((k) => [k, params.get(k) || '']));
  const queryKey = params.toString();
  // Passed to the incident page so its Back button returns to this filtered list
  const linkState = { queueSearch: queryKey };

  useEffect(() => {
    let cancelled = false;
    const clean = Object.fromEntries(Object.entries(Object.fromEntries(params)).filter(([, v]) => v));
    fetchQueue(clean)
      .then((d) => !cancelled && (setData(d), setError('')))
      .catch((err) => !cancelled && setError(readError(err).message));
    return () => {
      cancelled = true;
    };
    // queryKey changes whenever a filter changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);

  function setFilter(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page'); // a new filter starts at page 1
    setParams(next);
  }

  const incidents = data?.incidents;

  return (
    <>
      <Typography variant="h1" component="h1" gutterBottom>Reviewer queue</Typography>

      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 2, alignItems: 'center' }}>
          <FilterSelect label="Status" value={query.status} onChange={(v) => setFilter('status', v)} options={STATUS_OPTIONS} />
          <FilterSelect label="Category" value={query.category} onChange={(v) => setFilter('category', v)} options={CATEGORY_OPTIONS} />
          <FilterSelect
            label="Priority"
            value={query.band}
            onChange={(v) => setFilter('band', v)}
            options={['High', 'Medium', 'Low'].map((b) => ({ value: b, label: b }))}
          />
          <FilterSelect
            label="Sort"
            value={query.sort || 'priority'}
            onChange={(v) => setFilter('sort', v === 'priority' ? '' : v)}
            options={[{ value: 'priority', label: 'Priority' }, { value: 'newest', label: 'Newest' }]}
            allLabel={null}
          />
          <FormControlLabel
            control={<Checkbox checked={query.needsReview === 'true'} onChange={(e) => setFilter('needsReview', e.target.checked ? 'true' : '')} />}
            label="Needs review"
          />
          {data && (
            <Typography variant="body2" color="text.secondary" sx={{ ml: 'auto' }}>
              {data.total} incident{data.total === 1 ? '' : 's'}
            </Typography>
          )}
        </Stack>
      </Paper>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {!incidents && !error && (
        <Stack spacing={1}>{[1, 2, 3, 4].map((k) => <Skeleton key={k} variant="rounded" height={64} />)}</Stack>
      )}

      {incidents?.length === 0 && (
        <Card sx={{ textAlign: 'center', py: 5 }}>
          <Typography>No incidents match these filters.</Typography>
        </Card>
      )}

      {incidents?.length > 0 && !isPhone && (
        <TableContainer component={Paper} variant="outlined">
          <Table size="small" aria-label="Incidents">
            <TableHead>
              <TableRow>
                <TableCell>Photo</TableCell>
                <TableCell>Category</TableCell>
                <TableCell>Priority</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Reported</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {incidents.map((inc) => (
                <TableRow
                  key={inc._id}
                  hover
                  sx={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/admin/incidents/${inc._id}`, { state: linkState })}
                >
                  <TableCell>
                    <Box
                      component="img"
                      src={inc.image?.url}
                      alt={`Photo: ${inc.description.slice(0, 60)}`}
                      loading="lazy"
                      sx={{ width: 64, height: 48, objectFit: 'cover', borderRadius: 1, bgcolor: 'grey.100', display: 'block' }}
                    />
                  </TableCell>
                  <TableCell>
                    <RouterLink to={`/admin/incidents/${inc._id}`} state={linkState} style={{ color: 'inherit', textDecoration: 'none' }} onClick={(e) => e.stopPropagation()}>
                      <CategoryCell inc={inc} />
                    </RouterLink>
                    <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', maxWidth: 320 }}>
                      {inc.description}
                    </Typography>
                  </TableCell>
                  <TableCell><PriorityBadge priority={inc.ai?.priority} /></TableCell>
                  <TableCell><StatusChip status={inc.status} /></TableCell>
                  <TableCell>{timeAgo(inc.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {incidents?.length > 0 && isPhone && (
        <Stack spacing={1.5}>
          {incidents.map((inc) => (
            <Card key={inc._id}>
              <CardActionArea component={RouterLink} to={`/admin/incidents/${inc._id}`} state={linkState} sx={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'stretch' }}>
                <Box
                  component="img"
                  src={inc.image?.url}
                  alt={`Photo: ${inc.description.slice(0, 60)}`}
                  loading="lazy"
                  sx={{ width: 88, minHeight: 88, objectFit: 'cover', flexShrink: 0, bgcolor: 'grey.100' }}
                />
                <Box sx={{ p: 1.5, minWidth: 0 }}>
                  <Stack direction="row" spacing={1} sx={{ mb: 0.5, flexWrap: 'wrap', rowGap: 0.5 }}>
                    <StatusChip status={inc.status} />
                    <PriorityBadge priority={inc.ai?.priority} />
                  </Stack>
                  <CategoryCell inc={inc} />
                  <Typography variant="caption" color="text.secondary">{timeAgo(inc.createdAt)}</Typography>
                </Box>
              </CardActionArea>
            </Card>
          ))}
        </Stack>
      )}

      {data?.pages > 1 && (
        <Stack sx={{ alignItems: 'center', mt: 2 }}>
          <Pagination count={data.pages} page={data.page} onChange={(e, p) => setFilter('page', p > 1 ? String(p) : '')} />
        </Stack>
      )}
    </>
  );
}
