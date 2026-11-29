import mongoose from 'mongoose';
import { ROLES } from '../constants/enums.js';

// users: one document per person (Requirements doc · Database schema)
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // bcrypt hash only; select:false keeps it out of every query unless asked for
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'citizen' },
  },
  { timestamps: true },
);

// Never send the hash, even if a query selected it
userSchema.set('toJSON', {
  transform(doc, ret) {
    delete ret.passwordHash;
    delete ret.__v;
    return ret;
  },
});

export default mongoose.model('User', userSchema);
