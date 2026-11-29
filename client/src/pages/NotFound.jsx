import { Link as RouterLink } from 'react-router-dom';
import { Button, Stack, Typography } from '@mui/material';

export default function NotFound() {
  return (
    <Stack spacing={2} sx={{ alignItems: 'flex-start', py: 4 }}>
      <Typography variant="h1" component="h1">Page not found</Typography>
      <Typography color="text.secondary">The address may be mistyped, or the page has moved.</Typography>
      <Button variant="contained" component={RouterLink} to="/">Go to the home page</Button>
    </Stack>
  );
}
