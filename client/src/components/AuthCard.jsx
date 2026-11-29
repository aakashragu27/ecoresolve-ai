import { Card, CardContent, Typography } from '@mui/material';

// The centred card shared by Login and Register
export default function AuthCard({ title, subtitle, children }) {
  return (
    <Card sx={{ maxWidth: 420, mx: 'auto', mt: { xs: 1, md: 4 } }}>
      <CardContent sx={{ p: { xs: 2.5, sm: 4 } }}>
        <Typography variant="h2" component="h1" gutterBottom>
          {title}
        </Typography>
        {subtitle && (
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            {subtitle}
          </Typography>
        )}
        {children}
      </CardContent>
    </Card>
  );
}
