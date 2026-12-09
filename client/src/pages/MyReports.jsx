import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import AddAPhotoIcon from '@mui/icons-material/AddAPhoto';
import StatusChip from '../components/StatusChip.jsx';
import PriorityBadge from '../components/PriorityBadge.jsx';
import { fetchMyIncidents } from '../api/incidents.js';
import { readError } from '../api/client.js';
import { CATEGORY_LABELS, formatDate } from '../constants/labels.js';

function categoryText(inc) {
  const ai = inc.ai;
  const cat = inc.reviewerCategory || ai?.category;
  if (ai?.status === 'done' && cat) return CATEGORY_LABELS[cat] || cat;
  if (ai?.status === 'failed') return 'AI analysis pending';
  return 'AI is analysing…';
}

// FR-06: status, category and date, newest first
export default function MyReports() {
  const [incidents, setIncidents] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchMyIncidents()
      .then(setIncidents)
      .catch((err) => setError(readError(err).message));
  }, []);

  return (
    <>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 2, gap: 2 }}>
        <Typography variant="h1" component="h1">
          My reports
        </Typography>
        {incidents?.length > 0 && (
          <Button variant="contained" component={RouterLink} to="/report" startIcon={<AddAPhotoIcon />}>
            New report
          </Button>
        )}
      </Stack>

      {error && <Alert severity="error">{error}</Alert>}

      {!incidents && !error && (
        <Stack spacing={2}>
          {[1, 2, 3].map((k) => (
            <Skeleton key={k} variant="rounded" height={96} />
          ))}
        </Stack>
      )}

      {incidents?.length === 0 && (
        <Card sx={{ textAlign: 'center', py: 5, px: 2 }}>
          <Typography sx={{ mb: 2 }}>No reports yet.</Typography>
          <Button variant="contained" component={RouterLink} to="/report" startIcon={<AddAPhotoIcon />}>
            Report an issue
          </Button>
        </Card>
      )}

      <Stack spacing={2}>
        {incidents?.map((inc) => (
          <Card key={inc._id}>
            <CardActionArea component={RouterLink} to={`/incidents/${inc._id}`} sx={{ display: 'flex', alignItems: 'stretch', justifyContent: 'flex-start' }}>
              <Box
                component="img"
                src={inc.image?.url}
                alt={`Photo for report: ${inc.description.slice(0, 60)}`}
                loading="lazy"
                sx={{ width: { xs: 96, sm: 140 }, minHeight: 96, objectFit: 'cover', flexShrink: 0, bgcolor: 'grey.100' }}
              />
              <Box sx={{ p: 2, minWidth: 0, flexGrow: 1 }}>
                <Stack direction="row" spacing={1} sx={{ mb: 0.5, flexWrap: 'wrap', rowGap: 0.5 }}>
                  <StatusChip status={inc.status} />
                  <PriorityBadge priority={inc.ai?.priority} />
                </Stack>
                <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                  {categoryText(inc)}
                </Typography>
                <Typography variant="body2" color="text.secondary" noWrap>
                  {inc.description}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {formatDate(inc.createdAt)}
                </Typography>
              </Box>
            </CardActionArea>
          </Card>
        ))}
      </Stack>
    </>
  );
}
