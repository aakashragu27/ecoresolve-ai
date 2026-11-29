import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Card, CardContent, Grid, Stack, Typography } from '@mui/material';
import AddAPhotoIcon from '@mui/icons-material/AddAPhoto';
import PsychologyIcon from '@mui/icons-material/Psychology';
import TrackChangesIcon from '@mui/icons-material/TrackChanges';
import { homeFor, isReviewer, useAuth } from '../context/useAuth.js';

const FEATURES = [
  {
    icon: <AddAPhotoIcon color="primary" fontSize="large" />,
    title: 'Report in a minute',
    text: 'Take a photo, drop a pin on the map and add a short description.',
  },
  {
    icon: <PsychologyIcon color="primary" fontSize="large" />,
    title: 'AI sorts it out',
    text: 'The issue is categorised, checked for duplicates nearby and given a priority with reasons.',
  },
  {
    icon: <TrackChangesIcon color="primary" fontSize="large" />,
    title: 'Follow every step',
    text: 'See each status change, the department it went to and the recommended action.',
  },
];

// Hero text, two buttons, three feature cards
export default function Home() {
  const { user } = useAuth();
  const reviewer = isReviewer(user);

  return (
    <>
      <Box sx={{ py: { xs: 3, md: 6 } }}>
        <Typography variant="h1" component="h1" sx={{ fontSize: { xs: '1.9rem', md: '2.6rem' }, mb: 2 }}>
          Spot an environmental problem? Report it, we route it.
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 640, mb: 3, fontSize: '1.1rem' }}>
          EcoResolve AI turns a geotagged photo into a categorised, prioritised report that reaches
          the right department, and keeps you updated until it is resolved.
        </Typography>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          {reviewer ? (
            <Button variant="contained" size="large" component={RouterLink} to={homeFor(user)}>
              Open the queue
            </Button>
          ) : (
            <>
              <Button variant="contained" size="large" component={RouterLink} to="/report" startIcon={<AddAPhotoIcon />}>
                Report an issue
              </Button>
              <Button variant="outlined" size="large" component={RouterLink} to="/my-reports">
                My reports
              </Button>
            </>
          )}
        </Stack>
      </Box>

      <Grid container spacing={2}>
        {FEATURES.map((f) => (
          <Grid key={f.title} size={{ xs: 12, md: 4 }}>
            <Card sx={{ height: '100%' }}>
              <CardContent>
                {f.icon}
                <Typography variant="h3" component="h2" sx={{ mt: 1, mb: 1 }}>
                  {f.title}
                </Typography>
                <Typography color="text.secondary">{f.text}</Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
    </>
  );
}
