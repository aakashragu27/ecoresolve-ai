import { Chip } from '@mui/material';
import { STATUS_META } from '../constants/labels.js';

// NFR-09: colour is never the only signal, the status word is always shown
export default function StatusChip({ status, size = 'small' }) {
  const meta = STATUS_META[status] || { label: status, bg: '#ECEFF1', fg: '#37474F' };
  return (
    <Chip
      size={size}
      label={meta.label}
      variant={meta.outlined ? 'outlined' : 'filled'}
      sx={{ bgcolor: meta.bg, color: meta.fg, borderColor: meta.fg, fontWeight: 500 }}
    />
  );
}
