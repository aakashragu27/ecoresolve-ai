import { Alert } from '@mui/material';
import IncidentDetail from './IncidentDetail.jsx';

// Incident Detail plus the reviewer action panel (status change, category correction, re-run AI)
export default function ReviewIncident() {
  return (
    <IncidentDetail
      backTo="/admin"
      reviewerPanel={
        <Alert severity="info" sx={{ mt: 3 }}>
          Status changes arrive Thu 3 Dec. Category correction and Re-run AI arrive Fri 4 Dec.
        </Alert>
      }
    />
  );
}
