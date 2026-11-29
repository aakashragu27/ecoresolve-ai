import bcrypt from 'bcryptjs';
import { User } from '../models/index.js';
import { signToken } from '../middleware/auth.js';
import HttpError from '../utils/httpError.js';

const BCRYPT_ROUNDS = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Pure function, so it can be unit-tested without a database
export function validateRegister({ name, email, password } = {}) {
  const errors = {};
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

  if (cleanName.length < 2 || cleanName.length > 60) errors.name = 'Name must be 2 to 60 characters';
  if (!EMAIL_RE.test(cleanEmail)) errors.email = 'Enter a valid email address';
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
    errors.password = 'Password must be 8 to 72 characters'; // bcrypt reads at most 72 bytes
  }
  return { errors, value: { name: cleanName, email: cleanEmail, password } };
}

// POST /api/auth/register — FR-01. Every new account is a citizen;
// only an admin can promote someone (FR-20).
export async function register(req, res) {
  const { errors, value } = validateRegister(req.body);
  if (Object.keys(errors).length) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Please fix the highlighted fields', errors);
  }

  if (await User.exists({ email: value.email })) {
    throw new HttpError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(value.password, BCRYPT_ROUNDS);
  const user = await User.create({ name: value.name, email: value.email, passwordHash });

  // Sign the user in straight away
  res.status(201).json({ token: signToken(user), user });
}

// POST /api/auth/login — FR-02. Same message for wrong email and wrong password,
// so the API never reveals which emails are registered.
export async function login(req, res) {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || !password) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Email and password are required');
  }

  const user = await User.findOne({ email }).select('+passwordHash');
  const ok = user && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');

  res.json({ token: signToken(user), user });
}

// GET /api/auth/me — the current user from the token
export async function me(req, res) {
  const user = await User.findById(req.user.id);
  if (!user) throw new HttpError(401, 'UNAUTHORIZED', 'Account no longer exists');
  res.json({ user });
}
