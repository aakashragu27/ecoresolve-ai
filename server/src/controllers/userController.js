import mongoose from 'mongoose';
import { User } from '../models/index.js';
import { ASSIGNABLE_ROLES } from '../constants/enums.js';
import HttpError from '../utils/httpError.js';

// GET /api/users — admin: everyone, newest first (for the Users page)
export async function listUsers(req, res) {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // search text, never a regex from the user
  const filter = q ? { $or: [{ name: new RegExp(escaped, 'i') }, { email: new RegExp(escaped, 'i') }] } : {};
  const users = await User.find(filter).sort({ createdAt: -1 }).limit(500).lean();
  res.json({ users: users.map(({ __v, ...u }) => u) });
}

// PATCH /api/users/:id/role — admin switches a user between citizen and reviewer (FR-20).
// Admins themselves are not changed here, so the last admin can never lock everyone out.
export async function changeRole(req, res) {
  const { role } = req.body || {};
  if (!ASSIGNABLE_ROLES.includes(role)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Role must be citizen or reviewer', { role: 'citizen or reviewer' });
  }
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'NOT_FOUND', 'User not found');
  if (id === req.user.id) throw new HttpError(403, 'FORBIDDEN', 'You cannot change your own role');

  const user = await User.findById(id);
  if (!user) throw new HttpError(404, 'NOT_FOUND', 'User not found');
  if (user.role === 'admin') throw new HttpError(403, 'FORBIDDEN', "An admin's role cannot be changed here");

  user.role = role;
  await user.save();
  res.json({ user });
}
