import { Card, CardContent, Typography } from '@mui/material';

// Placeholder for pages whose feature lands in a later phase of the plan
export default function ComingSoon({ title, when, children }) {
  return (
    <>
      <Typography variant="h1" component="h1" gutterBottom>
        {title}
      </Typography>
      <Card>
        <CardContent>
          <Typography color="text.secondary">{children}</Typography>
          <Typography variant="body2" sx={{ mt: 1 }}>
            Planned for {when}.
          </Typography>
        </CardContent>
      </Card>
    </>
  );
}
