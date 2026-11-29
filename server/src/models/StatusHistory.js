import mongoose from 'mongoose';
import { STATUSES } from '../constants/enums.js';

// statushistories: one document per status change. The first entry is null -> submitted.
const statusHistorySchema = new mongoose.Schema(
  {
    incidentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      required: true,
      index: true,
    },
    from: { type: String, enum: [...STATUSES, null], default: null },
    to: { type: String, enum: STATUSES, required: true },
    note: {
      type: String,
      trim: true,
      // FR-09: a note is mandatory for Rejected and Duplicate
      required: [
        function () {
          return ['rejected', 'duplicate'].includes(this.to);
        },
        'A note is required for this status',
      ],
    },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export default mongoose.model('StatusHistory', statusHistorySchema);
