import { useState } from 'react';
import {
  Alert,
  Autocomplete,
  Button,
  Card,
  CardContent,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ReplayIcon from '@mui/icons-material/Replay';
import IncidentDetail from './IncidentDetail.jsx';
import { changeStatus, correctCategory, rerunAnalysis } from '../api/incidents.js';
import { readError } from '../api/client.js';
import {
  CATEGORY_LABELS,
  NOTE_REQUIRED,
  REVIEWER_CATEGORY_OPTIONS,
  STATUS_META,
  STATUS_TRANSITIONS,
  effectiveCategory,
} from '../constants/labels.js';

function StatusForm({ incident, reload, departments }) {
  const next = STATUS_TRANSITIONS[incident.status] || [];
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [department, setDepartment] = useState(
    incident.assignedDepartment || incident.ai?.recommendation?.department || '',
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [fields, setFields] = useState({});

  if (!next.length) {
    return <Typography color="text.secondary">{STATUS_META[incident.status]?.label} is a final status. No further changes.</Typography>;
  }

  const noteRequired = NOTE_REQUIRED.includes(to);
  const uncertain = effectiveCategory(incident) === 'uncertain' || !effectiveCategory(incident);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setFields({});
    try {
      await changeStatus(incident._id, { to, note, department: to === 'assigned' ? department : undefined });
      setTo('');
      setNote('');
      setMsg({ severity: 'success', text: `Status changed to ${STATUS_META[to].label}` });
      reload();
    } catch (err) {
      const { message, fields: f } = readError(err);
      setFields(f);
      setMsg({ severity: 'error', text: message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack component="form" spacing={2} onSubmit={submit} noValidate>
      {to === 'verified' && uncertain && (
        <Alert severity="info">The category is still uncertain. Set the correct category on the right before verifying.</Alert>
      )}
      <FormControl size="small" required>
        <InputLabel id="status-to">New status</InputLabel>
        <Select labelId="status-to" label="New status" value={to} onChange={(e) => setTo(e.target.value)}>
          {next.map((s) => (
            <MenuItem key={s} value={s}>{STATUS_META[s].label}</MenuItem>
          ))}
        </Select>
      </FormControl>
      {to === 'assigned' && (
        <Autocomplete
          freeSolo
          options={departments}
          value={department}
          onInputChange={(e, v) => setDepartment(v)}
          renderInput={(params) => (
            <TextField {...params} size="small" required label="Department" error={Boolean(fields.department)}
              helperText={fields.department || 'Pre-filled from the AI recommendation'} />
          )}
        />
      )}
      <TextField
        size="small"
        label={noteRequired ? 'Note (required)' : 'Note (optional)'}
        required={noteRequired}
        multiline
        minRows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        error={Boolean(fields.note)}
        helperText={fields.note || (to === 'duplicate' ? 'Say which report this repeats' : ' ')}
        slotProps={{ htmlInput: { maxLength: 500 } }}
      />
      <Button type="submit" variant="contained" disabled={!to || busy || (noteRequired && !note.trim())}>
        {busy ? 'Saving…' : 'Change status'}
      </Button>
      {msg && <Alert severity={msg.severity}>{msg.text}</Alert>}
    </Stack>
  );
}

function CategoryForm({ incident, reload }) {
  const [category, setCategory] = useState(incident.reviewerCategory || '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await correctCategory(incident._id, category);
      setMsg({ severity: 'success', text: 'Category saved. Re-run AI to refresh priority and recommendation.' });
      reload();
    } catch (err) {
      setMsg({ severity: 'error', text: readError(err).message });
    } finally {
      setBusy(false);
    }
  }

  const ai = incident.ai?.category;
  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">
        AI category: {CATEGORY_LABELS[ai] || '—'}
        {ai === 'uncertain' && incident.ai?.bestGuess && ` (best guess ${CATEGORY_LABELS[incident.ai.bestGuess]})`}
      </Typography>
      <FormControl size="small">
        <InputLabel id="correct-category">Correct category</InputLabel>
        <Select labelId="correct-category" label="Correct category" value={category} onChange={(e) => setCategory(e.target.value)}>
          {REVIEWER_CATEGORY_OPTIONS.map((o) => (
            <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>
          ))}
        </Select>
      </FormControl>
      <Button variant="outlined" onClick={save} disabled={!category || busy || category === incident.reviewerCategory}>
        {busy ? 'Saving…' : 'Save category'}
      </Button>
      {msg && <Alert severity={msg.severity}>{msg.text}</Alert>}
    </Stack>
  );
}

function RerunButton({ incident, reload }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const pending = incident.ai?.status === 'pending';

  async function rerun() {
    setBusy(true);
    setMsg(null);
    try {
      await rerunAnalysis(incident._id);
      setMsg({ severity: 'info', text: 'AI analysis started. This page updates when it finishes.' });
      reload(); // polling restarts while ai.status is "pending"
    } catch (err) {
      setMsg({ severity: 'error', text: readError(err).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
      <Button
        variant={incident.ai?.status === 'failed' ? 'contained' : 'outlined'}
        color={incident.ai?.status === 'failed' ? 'warning' : 'primary'}
        startIcon={<ReplayIcon />}
        onClick={rerun}
        disabled={busy || pending}
      >
        {pending ? 'AI is running…' : 'Re-run AI'}
      </Button>
      {msg && <Alert severity={msg.severity}>{msg.text}</Alert>}
    </Stack>
  );
}

// Incident Detail plus the reviewer action panel (FR-09, FR-16, FR-19)
export default function ReviewIncident() {
  return (
    <IncidentDetail
      backTo="/admin"
      reviewerPanel={({ incident, reload, departments }) => (
        <Card sx={{ mt: 3, borderColor: 'primary.main' }}>
          <CardContent>
            <Typography variant="h3" component="h2" gutterBottom>Reviewer actions</Typography>
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, md: 6 }}>
                <Typography variant="subtitle2" gutterBottom>Change status</Typography>
                <StatusForm key={incident.status} incident={incident} reload={reload} departments={departments} />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <Typography variant="subtitle2" gutterBottom>Correct the AI category</Typography>
                <CategoryForm key={incident.reviewerCategory || 'none'} incident={incident} reload={reload} />
                <Divider sx={{ my: 2 }} />
                <Typography variant="subtitle2" gutterBottom>AI pipeline</Typography>
                <RerunButton incident={incident} reload={reload} />
              </Grid>
            </Grid>
          </CardContent>
        </Card>
      )}
    />
  );
}
