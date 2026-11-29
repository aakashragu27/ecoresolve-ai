import { Chip } from '@mui/material';

const BAND_COLOURS = {
  High: { bg: '#FFEBEE', fg: '#B71C1C' },
  Medium: { bg: '#FFF8E1', fg: '#8D5A00' },
  Low: { bg: '#E8F5E9', fg: '#1B5E20' },
};

// Always the word and the score, e.g. "High · 0.74". Renders nothing until agent 4 has run.
export default function PriorityBadge({ priority, size = 'small' }) {
  if (!priority?.band) return null;
  const c = BAND_COLOURS[priority.band];
  return (
    <Chip
      size={size}
      label={`${priority.band} · ${Number(priority.score).toFixed(2)}`}
      sx={{ bgcolor: c.bg, color: c.fg, fontWeight: 600 }}
    />
  );
}
