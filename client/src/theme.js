import { createTheme } from '@mui/material/styles';

// Visual conventions: MUI default theme, primary green, secondary teal, Roboto
const theme = createTheme({
  palette: {
    primary: { main: '#2E7D32' },
    secondary: { main: '#00796B' },
    background: { default: '#F6F8F6' },
  },
  typography: {
    fontFamily: 'Roboto, "Helvetica Neue", Arial, sans-serif',
    h1: { fontSize: '2rem', fontWeight: 700 },
    h2: { fontSize: '1.5rem', fontWeight: 600 },
    h3: { fontSize: '1.25rem', fontWeight: 600 },
  },
  shape: { borderRadius: 10 },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiCard: { defaultProps: { variant: 'outlined' } },
  },
});

export default theme;
