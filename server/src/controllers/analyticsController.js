// FR-17: analytics for reviewers. Pure helpers (median, agreement, week grid)
// are exported and unit-tested in tests/analytics.test.js.
import { Incident } from '../models/index.js';
import { CATEGORIES, OPEN_STATUSES } from '../constants/enums.js';
import HttpError from '../utils/httpError.js';

const DAY_MS = 24 * 60 * 60 * 1000;
// Weeks start on Monday in India Standard Time, so a report at 1 a.m. IST on
// Monday counts in the new week (UTC would put it in the old one)
const TZ = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60 * 1000;

// The reviewer's correction wins over the AI's category
const EFFECTIVE_CATEGORY = { $ifNull: ['$reviewerCategory', '$ai.category'] };

export function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// AI-vs-reviewer agreement. Counted over incidents a reviewer has looked at
// (moved past "submitted" or corrected the category) where the AI gave a real
// category. Agreement = the reviewer kept the AI's category.
export function agreement(rows) {
  const reviewed = rows.filter(
    (r) => r.aiCategory && r.aiCategory !== 'uncertain' && (r.status !== 'submitted' || r.reviewerCategory),
  );
  const agreed = reviewed.filter((r) => !r.reviewerCategory || r.reviewerCategory === r.aiCategory).length;
  return {
    reviewed: reviewed.length,
    agreed,
    percent: reviewed.length ? Math.round((agreed / reviewed.length) * 1000) / 10 : null,
  };
}

// Monday 00:00 IST of the week containing `date`, as "YYYY-MM-DD"
export function weekStartIST(date) {
  const ist = new Date(new Date(date).getTime() + IST_OFFSET_MS);
  const daysSinceMonday = (ist.getUTCDay() + 6) % 7;
  ist.setUTCDate(ist.getUTCDate() - daysSinceMonday);
  return ist.toISOString().slice(0, 10);
}

// One row per week (oldest first), a count per category, zeros filled in
export function buildTrendRows(groups, weeks, now = new Date()) {
  const keys = [];
  for (let i = weeks - 1; i >= 0; i -= 1) keys.push(weekStartIST(new Date(now.getTime() - i * 7 * DAY_MS)));
  const rows = keys.map((week) => ({ week, ...Object.fromEntries(CATEGORIES.map((c) => [c, 0])) }));
  const byWeek = Object.fromEntries(rows.map((r) => [r.week, r]));
  for (const g of groups) {
    const row = byWeek[g.week];
    if (row && g.category in row) row[g.category] += g.count;
  }
  return rows;
}

// GET /api/analytics/summary
export async function summary(req, res) {
  const [facet] = await Incident.aggregate([
    {
      $facet: {
        total: [{ $count: 'n' }],
        byStatus: [{ $group: { _id: '$status', n: { $sum: 1 } } }],
        byCategory: [
          { $match: { 'ai.status': 'done' } },
          { $group: { _id: EFFECTIVE_CATEGORY, n: { $sum: 1 } } },
        ],
        resolution: [
          { $match: { status: 'resolved', resolvedAt: { $ne: null } } },
          { $project: { _id: 0, ms: { $subtract: ['$resolvedAt', '$createdAt'] } } },
        ],
        agreementRows: [
          { $match: { 'ai.status': 'done' } },
          { $project: { _id: 0, status: 1, reviewerCategory: 1, aiCategory: '$ai.category' } },
        ],
        unresolvedHigh: [
          { $match: { status: { $in: OPEN_STATUSES }, 'ai.priority.band': 'High' } },
          { $sort: { 'ai.priority.score': -1, createdAt: 1 } },
          {
            $project: {
              status: 1,
              createdAt: 1,
              address: 1,
              category: EFFECTIVE_CATEGORY,
              score: '$ai.priority.score',
            },
          },
        ],
        needsReview: [{ $match: { 'ai.needsReview': true, reviewerCategory: null } }, { $count: 'n' }],
        aiFailed: [{ $match: { 'ai.status': 'failed' } }, { $count: 'n' }],
      },
    },
  ]);

  const toMap = (arr) => Object.fromEntries(arr.map((x) => [x._id ?? 'unknown', x.n]));
  const medianMs = median(facet.resolution.map((r) => r.ms));
  res.json({
    total: facet.total[0]?.n || 0,
    byStatus: toMap(facet.byStatus),
    byCategory: toMap(facet.byCategory),
    resolvedCount: facet.resolution.length,
    medianResolutionDays: medianMs === null ? null : Math.round((medianMs / DAY_MS) * 10) / 10,
    agreement: agreement(facet.agreementRows),
    unresolvedHighCount: facet.unresolvedHigh.length,
    unresolvedHigh: facet.unresolvedHigh.slice(0, 20),
    needsReview: facet.needsReview[0]?.n || 0,
    aiFailed: facet.aiFailed[0]?.n || 0,
  });
}

// GET /api/analytics/trend?weeks=8 — incidents per category per week
export async function trend(req, res) {
  const weeks = req.query.weeks === undefined ? 8 : Number(req.query.weeks);
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 26) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'weeks must be a whole number from 1 to 26');
  }
  const now = new Date();
  const from = new Date(`${weekStartIST(new Date(now.getTime() - (weeks - 1) * 7 * DAY_MS))}T00:00:00+05:30`);
  const groups = await Incident.aggregate([
    { $match: { createdAt: { $gte: from }, 'ai.status': 'done' } },
    {
      $group: {
        _id: {
          week: {
            $dateToString: {
              format: '%Y-%m-%d',
              timezone: TZ,
              date: { $dateTrunc: { date: '$createdAt', unit: 'week', startOfWeek: 'monday', timezone: TZ } },
            },
          },
          category: EFFECTIVE_CATEGORY,
        },
        count: { $sum: 1 },
      },
    },
  ]);
  res.json({
    categories: CATEGORIES,
    rows: buildTrendRows(groups.map((g) => ({ ...g._id, count: g.count })), weeks, now),
  });
}

// GET /api/analytics/hotspots?open=true — points for the map, coloured by band
export async function hotspots(req, res) {
  const filter = req.query.open === 'true' ? { status: { $in: OPEN_STATUSES } } : {};
  const docs = await Incident.find(filter)
    .sort({ createdAt: -1 })
    .limit(1000)
    .select('location status ai.category ai.priority.band ai.priority.score reviewerCategory')
    .lean();
  res.json({
    points: docs.map((d) => ({
      id: d._id,
      lat: d.location.coordinates[1],
      lng: d.location.coordinates[0],
      category: d.reviewerCategory || d.ai?.category || null,
      band: d.ai?.priority?.band || null,
      score: d.ai?.priority?.score ?? null,
      status: d.status,
    })),
  });
}
