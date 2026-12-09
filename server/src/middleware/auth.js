import jwt from 'jsonwebtoken';
import HttpError from '../utils/httpError.js';
import User from '../models/User.js';

export const TOKEN_TTL = '7d'; // FR-02: JWT valid for 7 days

export function signToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role }, process.env.JWT_SECRET, {
    expiresIn: TOKEN_TTL,
  });
}

// Reads "Authorization: Bearer <token>" and sets req.user = { id, role }.
// No database read here, so every protected request stays fast.
export function requireAuth(req, res, next) {
  const header = req.get('Authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw new HttpError(401, 'UNAUTHORIZED', 'Sign in to continue');
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: payload.sub, role: payload.role };
    next();
  } catch {
    throw new HttpError(401, 'UNAUTHORIZED', 'Your session has expired. Sign in again');
  }
}

// FR-03: requireRole('reviewer', 'admin') lets only those roles through.
// Admin is a reviewer with one extra right, so pass both where reviewers are allowed.
//
// The token's role is checked first (fast, no database). For reviewer and admin
// rights the role is then re-read from the database, because a token lives 7 days:
// without this, a reviewer demoted by an admin (FR-20) would keep access until
// the token expired. Citizen routes stay database-free.
export function requireRole(...roles) {
  return async (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this');
    }
    if (req.user.role !== 'citizen') {
      const current = await User.findById(req.user.id).select('role').lean();
      if (!current) throw new HttpError(401, 'UNAUTHORIZED', 'Account no longer exists');
      if (!roles.includes(current.role)) {
        throw new HttpError(403, 'FORBIDDEN', 'Your role has changed. Sign in again');
      }
      req.user.role = current.role;
    }
    next();
  };
}
