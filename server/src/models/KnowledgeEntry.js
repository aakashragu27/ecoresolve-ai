import mongoose from 'mongoose';
import { CATEGORIES } from '../constants/enums.js';

// knowledgeentries: curated guidance. Source of truth is ai-service/knowledge_base/kb.json;
// a script copies it into ChromaDB and into this collection.
const lengthBetween = (min, max) => ({
  validator: (a) => a.length >= min && a.length <= max,
  message: `must have ${min} to ${max} items`,
});

const sourceSchema = new mongoose.Schema(
  { title: { type: String, required: true }, url: { type: String, required: true } },
  { _id: false },
);

const knowledgeEntrySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true }, // e.g. sewage-overflow-01
    category: { type: String, enum: CATEGORIES, required: true },
    title: { type: String, required: true, trim: true },
    precautions: { type: [String], validate: lengthBetween(2, 5) },
    department: { type: String, required: true }, // e.g. Solid Waste Management
    actionSteps: { type: [String], validate: lengthBetween(3, 6) },
    source: { type: sourceSchema, required: true },
  },
  { timestamps: true },
);

export default mongoose.model('KnowledgeEntry', knowledgeEntrySchema);
