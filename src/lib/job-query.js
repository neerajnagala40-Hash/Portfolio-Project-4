// Builds the MongoDB filter, sort and projection for GET /api/jobs (pure, tested).
// Input arrives already validated as strings; this decides how each filter is matched.
import escapeRegex from './escape-regex.js';
import { normaliseSkills } from './skills.js';

export const MAX_SEARCH_LENGTH = 100;
export const MAX_FILTER_SKILLS = 10;

export function buildJobSearch({ search, location, skills, type } = {}) {
  // Only open jobs are listed: closed ones can't receive applications.
  const filter = { status: 'open' };
  const projection = {};
  let sort = { createdAt: -1, _id: -1 };

  const text = typeof search === 'string' ? search.trim().slice(0, MAX_SEARCH_LENGTH) : '';
  if (text) {
    // $text uses the text index (title weighted 5×, description 1×), matches
    // word stems ("developers" finds "developer") and gives a relevance score.
    filter.$text = { $search: text };
    projection.score = { $meta: 'textScore' };
    sort = { score: { $meta: 'textScore' }, createdAt: -1, _id: -1 };
  }

  const place = typeof location === 'string' ? location.trim() : '';
  if (place) {
    // "contains", case-insensitive: "bengaluru" matches "Bengaluru (hybrid)".
    filter.location = { $regex: escapeRegex(place), $options: 'i' };
  }

  const wanted = normaliseSkills(skills).slice(0, MAX_FILTER_SKILLS);
  if (wanted.length > 0) {
    // $all: the job must ask for every listed skill. Skills are stored
    // normalised, so this is an exact, index-friendly match.
    filter.skills = { $all: wanted };
  }

  if (typeof type === 'string' && type) filter.type = type;

  // _id as the last sort key keeps the order stable between pages when two
  // jobs share a createdAt (otherwise a job could appear on two pages).
  return { filter, sort, projection };
}
