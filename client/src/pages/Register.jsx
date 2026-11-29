import { useState } from 'react';
import { Link as RouterLink, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, Link, Stack, TextField, Typography } from '@mui/material';
import AuthCard from '../components/AuthCard.jsx';
import { homeFor, useAuth } from '../context/useAuth.js';
import { readError } from '../api/client.js';

// Same rules as the API (server/src/controllers/authController.js)
function validate({ name, email, password }) {
  const errors = {};
  if (name.trim().length < 2 || name.trim().length > 60) errors.name = 'Name must be 2 to 60 characters';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errors.email = 'Enter a valid email address';
  if (password.length < 8 || password.length > 72) errors.password = 'Password must be 8 to 72 characters';
  return errors;
}

// FR-01: every new account is a citizen
export default function Register() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homeFor(user)} replace />;

  const update = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const errors = validate(form);
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;

    setBusy(true);
    try {
      const u = await register(form);
      navigate(location.state?.from || homeFor(u), { replace: true });
    } catch (err) {
      const { message, fields } = readError(err);
      setError(message);
      setFieldErrors(fields);
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Create an account" subtitle="Report issues and follow them until they are resolved.">
      <Stack component="form" spacing={2} onSubmit={handleSubmit} noValidate>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField
          label="Full name"
          autoComplete="name"
          value={form.name}
          onChange={update('name')}
          error={Boolean(fieldErrors.name)}
          helperText={fieldErrors.name}
          required
          fullWidth
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={update('email')}
          error={Boolean(fieldErrors.email)}
          helperText={fieldErrors.email}
          required
          fullWidth
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={update('password')}
          error={Boolean(fieldErrors.password)}
          helperText={fieldErrors.password || 'At least 8 characters'}
          required
          fullWidth
        />
        <Button type="submit" variant="contained" size="large" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </Button>
        <Typography variant="body2">
          Already registered?{' '}
          <Link component={RouterLink} to="/login" state={location.state}>
            Log in
          </Link>
        </Typography>
      </Stack>
    </AuthCard>
  );
}
