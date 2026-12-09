import mongoose from 'mongoose';

// agentruns: one document per AI pipeline run (FR-18 evidence, chapter 6 timings)
const stepSchema = new mongoose.Schema(
  {
    agent: { type: String, required: true },
    ok: { type: Boolean, required: true },
    ms: Number,
    error: String,
    outputSummary: String,
  },
  { _id: false },
);

const agentRunSchema = new mongoose.Schema(
  {
    incidentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Incident',
      required: true,
      index: true,
    },
    trigger: { type: String, enum: ['submit', 'rerun', 'auto-retry'], required: true },
    ok: { type: Boolean, required: true }, // false if any agent failed
    steps: [stepSchema],
    totalMs: Number, // whole pipeline time
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export default mongoose.model('AgentRun', agentRunSchema);
