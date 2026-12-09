// Demo data for reviews, the dashboard and the tests (Development strategy, rule 3).
//
//   npm run seed                      10 incidents (Thu 3 Dec)
//   npm run seed -- --count 80        60-100 incidents for the dashboard (Sat 5 Dec)
//   npm run seed -- --photos ../ai-service/eval_images   upload real photos to Cloudinary
//   npm run seed -- --analyze         afterwards run the REAL AI pipeline on each incident
//
// Safe to re-run: it creates or updates 7 demo accounts (all @ecoresolve.demo) and
// deletes ONLY incidents reported by those demo citizens. Real users' data is untouched.
//
// Without --analyze, AI results are synthetic but follow the same rules as the AI
// service (0.45 threshold, priority formula and weights from ai-service/app/config.py,
// recommendation copied from kb.json), so the queue, the incident page and the
// analytics dashboard look realistic. They have no embeddings, so they never match
// as duplicates; use --analyze for that.
import 'dotenv/config';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { AgentRun, Incident, StatusHistory, User } from '../models/index.js';
import { STATUS_TRANSITIONS } from '../constants/enums.js';
import { runAnalysis } from '../services/analysisService.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const KB = JSON.parse(readFileSync(resolve(HERE, '../../../ai-service/knowledge_base/kb.json'), 'utf8'));

// ---------- Arguments ----------
const args = process.argv.slice(2);
const argValue = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const COUNT = Number(argValue('--count') || 10);
const PHOTOS_DIR = argValue('--photos');
const ANALYZE = args.includes('--analyze');
const PASSWORD = process.env.SEED_PASSWORD || 'Demo@2026';
if (!Number.isInteger(COUNT) || COUNT < 1 || COUNT > 300) {
  console.error('--count must be a whole number from 1 to 300');
  process.exit(1);
}

// ---------- Deterministic random numbers, so every run gives the same data ----------
let seed = 20261203;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) % 2 ** 32;
  return seed / 2 ** 32;
};
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const weighted = (pairs) => {
  let r = rand() * pairs.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of pairs) if ((r -= w) <= 0) return v;
  return pairs[0][0];
};
const round3 = (x) => Math.round(x * 1000) / 1000;

// ---------- Demo accounts ----------
const DEMO_USERS = [
  { name: 'Demo Admin', email: 'admin@ecoresolve.demo', role: 'admin' },
  { name: 'Priya (Reviewer)', email: 'reviewer1@ecoresolve.demo', role: 'reviewer' },
  { name: 'Karthik (Reviewer)', email: 'reviewer2@ecoresolve.demo', role: 'reviewer' },
  { name: 'Anitha Citizen', email: 'citizen1@ecoresolve.demo', role: 'citizen' },
  { name: 'Rahul Citizen', email: 'citizen2@ecoresolve.demo', role: 'citizen' },
  { name: 'Meena Citizen', email: 'citizen3@ecoresolve.demo', role: 'citizen' },
  { name: 'Vijay Citizen', email: 'citizen4@ecoresolve.demo', role: 'citizen' },
];

// ---------- Chennai localities: the heavier the weight, the bigger the hotspot ----------
const AREAS = [
  { name: 'Kodungaiyur dump yard', lat: 13.1347, lng: 80.2595, w: 5, cats: ['smoke', 'mixed_waste'] },
  { name: 'Perungudi dump yard', lat: 12.9568, lng: 80.2398, w: 4, cats: ['smoke', 'mixed_waste', 'plastic_waste'] },
  { name: 'T. Nagar market', lat: 13.0418, lng: 80.2341, w: 4, cats: ['plastic_waste', 'mixed_waste'] },
  { name: 'Velachery main road', lat: 12.9791, lng: 80.2209, w: 3, cats: ['water_leak', 'sewage'] },
  { name: 'Adyar riverbank', lat: 13.0067, lng: 80.2570, w: 3, cats: ['plastic_waste', 'sewage'] },
  { name: 'Anna Nagar 2nd Avenue', lat: 13.0850, lng: 80.2101, w: 2, cats: ['fallen_tree', 'water_leak'] },
  { name: 'Mylapore tank', lat: 13.0339, lng: 80.2694, w: 2, cats: ['plastic_waste', 'sewage'] },
  { name: 'Tambaram station', lat: 12.9249, lng: 80.1275, w: 2, cats: ['mixed_waste', 'fallen_tree'] },
];

const DESCRIPTIONS = {
  plastic_waste: [
    'Plastic bags and bottles dumped next to the bus stop for a week now',
    'Canal near the bridge is full of plastic waste, water is not flowing',
    'Shops are throwing plastic covers on the road every evening, call me on 9876543210',
  ],
  mixed_waste: [
    'Garbage bin overflowing, waste spread on the road and dogs tearing the bags',
    'Someone dumped household waste and construction debris on the empty plot',
    'Market waste rotting on the footpath, very bad smell near the school',
  ],
  water_leak: [
    'Drinking water pipe burst near the junction, water flowing on the road since morning',
    'Water leaking from the valve chamber and the road is getting damaged',
    'Public tap is broken and water is wasted the whole day',
  ],
  smoke: [
    'Garbage is being burned in the open every night, thick smoke entering houses',
    'Fire at the dump yard again, black smoke all over the area',
    'Plastic and tyres burned behind the market, smell is unbearable',
  ],
  sewage: [
    'Sewage overflowing from the manhole on our street for three days',
    'Open drain full of black waste water, mosquitoes everywhere',
    'Sewage water entering the lake near the temple, contact ravi.k@gmail.com',
  ],
  fallen_tree: [
    'Big tree fell across the road after the rain, traffic is blocked',
    'Branch broken and hanging over the footpath, dangerous for walkers',
    'Tree fallen on the electric wires near the park, please send help',
  ],
};

// ---------- Mirrors ai-service/app/config.py (synthetic results only) ----------
const SEVERITY = { smoke: 0.9, sewage: 0.85, fallen_tree: 0.75, water_leak: 0.7, mixed_waste: 0.6, plastic_waste: 0.5, uncertain: 0.5 };
const SENSITIVE = { hospital: 1, school: 1, water_body: 0.9, residential: 0.7 };
const AREA = { small: 0.3, medium: 0.6, large: 1 };
const WEIGHTS = { issueSeverity: 0.3, sensitiveLocation: 0.25, affectedArea: 0.25, recurrence: 0.2 };
const THRESHOLD = 0.45;

function syntheticPriority(category, sensitiveLocations, affectedArea, nearby30d) {
  const values = {
    issueSeverity: SEVERITY[category],
    sensitiveLocation: Math.max(0, ...sensitiveLocations.map((s) => SENSITIVE[s])),
    affectedArea: AREA[affectedArea],
    recurrence: Math.min(nearby30d / 5, 1),
  };
  const factors = Object.entries(WEIGHTS).map(([name, weight]) => ({
    name, value: round3(values[name]), weight, contribution: round3(values[name] * weight),
  }));
  const score = round3(factors.reduce((s, f) => s + f.value * f.weight, 0));
  const band = score >= 0.7 ? 'High' : score >= 0.4 ? 'Medium' : 'Low';
  return { score, band, factors, basedOnCategory: category };
}

function syntheticRecommendation(category) {
  const e = pick(KB.filter((k) => k.category === category));
  return {
    department: e.department, precautions: e.precautions, actionSteps: e.actionSteps,
    sources: [e.source], entryKey: e.key, matchScore: round3(0.45 + rand() * 0.3),
    retrieval: 'seed', basedOnCategory: category,
  };
}

const mask = (text) =>
  text
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]')
    .replace(/(?<!\d)[6-9]\d{9}(?!\d)/g, '[PHONE]');

// ---------- Photos ----------
async function uploadPhotos(dir) {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    throw new Error('--photos needs CLOUDINARY_* in server/.env');
  }
  cloudinary.config({ cloud_name: CLOUDINARY_CLOUD_NAME, api_key: CLOUDINARY_API_KEY, api_secret: CLOUDINARY_API_SECRET, secure: true });
  const photos = {};
  for (const category of Object.keys(DESCRIPTIONS)) {
    const folder = join(dir, category);
    let files = [];
    try {
      if (statSync(folder).isDirectory()) {
        files = readdirSync(folder).filter((f) => ['.jpg', '.jpeg', '.png'].includes(extname(f).toLowerCase()));
      }
    } catch { /* no folder for this category */ }
    photos[category] = [];
    for (const f of files.slice(0, 4)) {
      // Same public_id every run: re-seeding overwrites instead of filling Cloudinary
      const r = await cloudinary.uploader.upload(join(folder, f), {
        folder: 'ecoresolve/seed', public_id: `${category}-${f.replace(/\.[^.]+$/, '')}`, overwrite: true,
        transformation: [{ width: 1600, height: 1600, crop: 'limit' }],
      });
      photos[category].push({ url: r.secure_url, publicId: r.public_id, width: r.width, height: r.height });
    }
    console.log(`  ${category}: ${photos[category].length} photo(s) uploaded`);
  }
  return photos;
}

const LABELS = { plastic_waste: 'Plastic waste', mixed_waste: 'Mixed waste', water_leak: 'Water leak', smoke: 'Smoke', sewage: 'Sewage', fallen_tree: 'Fallen tree' };
const placeholder = (category) => ({
  url: `https://placehold.co/800x600/2E7D32/FFFFFF/png?text=${encodeURIComponent(`Demo photo: ${LABELS[category]}`)}`,
  width: 800,
  height: 600,
});

// ---------- Status history: a realistic path through the status flow ----------
const HAPPY_PATH = ['submitted', 'verified', 'assigned', 'in_progress', 'resolved'];

function planStatus(ageDays) {
  // Older reports have travelled further along the flow
  const r = rand();
  if (r < 0.06) return 'rejected';
  if (r < 0.1) return 'duplicate';
  const maxStep = Math.min(4, Math.floor(ageDays / 3) + 1);
  return HAPPY_PATH[Math.floor(rand() * (maxStep + 1))];
}

function buildHistory(finalStatus, createdAt, now, reporterId, reviewers, department) {
  let path;
  if (finalStatus === 'rejected') path = rand() < 0.5 ? ['submitted', 'rejected'] : ['submitted', 'verified', 'rejected'];
  else if (finalStatus === 'duplicate') path = ['submitted', 'duplicate'];
  else path = HAPPY_PATH.slice(0, HAPPY_PATH.indexOf(finalStatus) + 1);

  const span = now - createdAt;
  const entries = [{ from: null, to: 'submitted', changedBy: reporterId, createdAt }];
  let t = createdAt.getTime();
  for (let i = 1; i < path.length; i += 1) {
    if (!STATUS_TRANSITIONS[path[i - 1]].includes(path[i])) throw new Error(`bad path ${path}`);
    t += (span / path.length) * (0.4 + rand() * 0.6);
    const to = path[i];
    const note =
      to === 'rejected' ? 'Not an environmental issue: photo shows a private compound' :
      to === 'duplicate' ? 'Same dump already reported nearby' :
      to === 'assigned' ? `Assigned to ${department}` :
      to === 'resolved' ? 'Cleared by the field team; photo verified' : undefined;
    entries.push({ from: path[i - 1], to, note, changedBy: pick(reviewers)._id, createdAt: new Date(t) });
  }
  return entries;
}

// ---------- Main ----------
async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is missing (copy server/.env.example to server/.env)');
  await mongoose.connect(process.env.MONGODB_URI.trim(), { serverSelectionTimeoutMS: 15_000 });
  console.log('Connected to', mongoose.connection.name);

  // 1. Demo accounts (created or reset)
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const users = {};
  for (const u of DEMO_USERS) {
    users[u.email] = await User.findOneAndUpdate(
      { email: u.email },
      { $set: { name: u.name, role: u.role, passwordHash } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }
  const citizens = Object.values(users).filter((u) => u.role === 'citizen');
  const reviewers = Object.values(users).filter((u) => u.role !== 'citizen');

  // 2. Remove the previous demo incidents (and only those)
  const old = await Incident.find({ reporterId: { $in: citizens.map((c) => c._id) } }).select('_id').lean();
  const oldIds = old.map((o) => o._id);
  await Promise.all([
    StatusHistory.deleteMany({ incidentId: { $in: oldIds } }),
    AgentRun.deleteMany({ incidentId: { $in: oldIds } }),
    Incident.deleteMany({ _id: { $in: oldIds } }),
  ]);
  console.log(`Removed ${oldIds.length} old demo incident(s)`);

  // 3. Photos
  const photos = PHOTOS_DIR ? await uploadPhotos(resolve(PHOTOS_DIR)) : {};

  // 4. Incidents, spread over the last 8 weeks (or 10 days for a small seed)
  const now = new Date();
  const spreadDays = COUNT <= 15 ? 10 : 56;
  const placed = [];
  for (let i = 0; i < COUNT; i += 1) {
    const area = weighted(AREAS.map((a) => [a, a.w]));
    const category = rand() < 0.7 ? pick(area.cats) : pick(Object.keys(DESCRIPTIONS));
    const lat = area.lat + (rand() - 0.5) * 0.006; // about +-330 m
    const lng = area.lng + (rand() - 0.5) * 0.006;
    const ageDays = rand() ** 1.3 * spreadDays; // a few more recent reports than old ones
    const createdAt = new Date(now - ageDays * 86_400_000);
    const sensitiveLocations = [...new Set([weighted([[null, 4], ['school', 2], ['hospital', 1], ['water_body', 2], ['residential', 4]])].filter(Boolean))];
    const affectedArea = weighted([['small', 3], ['medium', 4], ['large', 2]]);
    const raw = pick(DESCRIPTIONS[category]);
    const nearby30d = placed.filter((p) => Math.abs(p.lat - lat) < 0.002 && Math.abs(p.lng - lng) < 0.002 && createdAt - p.createdAt < 30 * 86_400_000 && createdAt > p.createdAt).length;
    placed.push({ lat, lng, createdAt });

    // Vision: usually right, sometimes unsure, occasionally wrong
    const confidence = round3(0.3 + rand() * 0.65);
    const needsReview = confidence < THRESHOLD;
    const wrong = !needsReview && rand() < 0.12;
    const aiCategory = needsReview ? 'uncertain' : wrong ? pick(Object.keys(DESCRIPTIONS).filter((c) => c !== category)) : category;
    const recommendation = syntheticRecommendation(category);
    const status = planStatus(ageDays);
    const reviewed = status !== 'submitted';
    // A reviewer who looked at it fixed wrong or uncertain categories (FR-16)
    const reviewerCategory = reviewed && (wrong || needsReview) ? category : undefined;
    const history = buildHistory(status, createdAt, now, pick(citizens)._id, reviewers, recommendation.department);
    const last = history.at(-1);

    const photo = photos[category]?.length ? pick(photos[category]) : placeholder(category);
    const doc = await Incident.create({
      reporterId: history[0].changedBy,
      description: mask(raw),
      descriptionRaw: raw,
      image: photo,
      location: { type: 'Point', coordinates: [lng, lat] },
      address: `Near ${area.name}`,
      sensitiveLocations,
      affectedArea,
      status,
      assignedDepartment: HAPPY_PATH.indexOf(status) >= 2 ? recommendation.department : undefined,
      reviewerCategory,
      reviewedBy: reviewed ? last.changedBy : undefined,
      resolvedAt: status === 'resolved' ? last.createdAt : undefined,
      ai: {
        status: 'done',
        category: aiCategory,
        confidence,
        needsReview,
        bestGuess: category,
        scores: { [category]: confidence },
        intake: { valid: true, maskedCount: raw === mask(raw) ? 0 : 1, errors: [] },
        duplicate: { isDuplicate: false, matchId: null, distanceM: null, candidatesChecked: 0, reason: 'Seed data' },
        priority: syntheticPriority(reviewerCategory || aiCategory, sensitiveLocations, affectedArea, nearby30d),
        recommendation,
        analyzedAt: createdAt,
      },
      createdAt,
      updatedAt: last.createdAt,
    });
    await StatusHistory.insertMany(history.map((h) => ({ ...h, incidentId: doc._id })));
  }
  console.log(`Created ${COUNT} demo incident(s)`);

  // 5. Optional: the real pipeline, one incident at a time (needs the AI service running)
  if (ANALYZE) {
    const ids = await Incident.find({ reporterId: { $in: citizens.map((c) => c._id) } }).sort({ createdAt: 1 }).select('_id').lean();
    console.log(`Running the AI pipeline on ${ids.length} incident(s) via ${process.env.AI_SERVICE_URL} ...`);
    for (const [i, { _id }] of ids.entries()) {
      await runAnalysis(_id, 'rerun');
      const inc = await Incident.findById(_id).select('ai.status ai.category ai.priority.band').lean();
      console.log(`  ${i + 1}/${ids.length} ${inc.ai.status} ${inc.ai.category || ''} ${inc.ai.priority?.band || ''}`);
    }
  }

  console.log('\nDemo accounts (password: %s)', PASSWORD);
  for (const u of DEMO_USERS) console.log(`  ${u.role.padEnd(9)} ${u.email}`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
