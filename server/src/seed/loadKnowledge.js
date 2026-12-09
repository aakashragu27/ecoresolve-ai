// Copies ai-service/knowledge_base/kb.json (the source of truth) into MongoDB's
// knowledgeentries collection, so the entries can be browsed without Python.
// The AI service puts the same file into ChromaDB at its own startup.
//
//   npm run kb:load
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { KnowledgeEntry } from '../models/index.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const entries = JSON.parse(readFileSync(resolve(HERE, '../../../ai-service/knowledge_base/kb.json'), 'utf8'));

async function main() {
  await mongoose.connect(process.env.MONGODB_URI.trim(), { serverSelectionTimeoutMS: 15_000 });
  for (const e of entries) {
    // Validates with the KnowledgeEntry rules (2-5 precautions, 3-6 steps, source required)
    await new KnowledgeEntry(e).validate();
    await KnowledgeEntry.updateOne({ key: e.key }, { $set: e }, { upsert: true });
  }
  const removed = await KnowledgeEntry.deleteMany({ key: { $nin: entries.map((e) => e.key) } });
  console.log(`Loaded ${entries.length} knowledge entries (${removed.deletedCount} old ones removed)`);
}

main()
  .catch((err) => {
    console.error('Knowledge load failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
