// Skill matching (the brief's DSA): the reference skills go into a Set, so
// each lookup is O(1) instead of scanning an array (O(s) per lookup).
import MinHeap from './min-heap.js';

// Share of `required` skills found in `offered`, from 0 to 1, plus the lists.
export function matchSkills(required, offered) {
  const offeredSet = offered instanceof Set ? offered : new Set(offered);
  const matched = [];
  const missing = [];
  for (const skill of required) {
    (offeredSet.has(skill) ? matched : missing).push(skill);
  }
  const score = required.length === 0 ? 0 : matched.length / required.length;
  return { score, matched, missing };
}

// Applicants for one job, best match first; ties go to whoever applied first.
// O(n·s) to score n applications with s required skills, O(n log n) to sort.
export function rankApplications(jobSkills, applications) {
  return applications
    .map(function score(application) {
      const skills = (application.applicant && application.applicant.skills) || [];
      return { ...application, match: matchSkills(jobSkills, skills) };
    })
    .sort(function byScoreThenDate(a, b) {
      return b.match.score - a.match.score || new Date(a.createdAt) - new Date(b.createdAt);
    });
}

// Better recommendation = higher score, then newer job.
function compareRecommendations(a, b) {
  return a.match.score - b.match.score || new Date(a.job.createdAt) - new Date(b.job.createdAt);
}

// Top k jobs for an applicant's skills. A min-heap of size k keeps the k best
// seen so far, with the weakest on top: each new job is compared with that
// weakest one and replaces it only if better. O(n log k) time and O(k) memory,
// instead of O(n log n) time and O(n) memory to score and sort every job.
// Accepts any iterable, so jobs can stream from a database cursor.
export async function topMatchingJobs(jobs, applicantSkills, k) {
  const skills = new Set(applicantSkills);
  const heap = new MinHeap(compareRecommendations);
  if (k <= 0 || skills.size === 0) return [];
  for await (const job of jobs) {
    const match = matchSkills(job.skills, skills);
    if (match.score === 0) continue;
    const candidate = { job, match };
    if (heap.size < k) heap.push(candidate);
    else if (compareRecommendations(candidate, heap.peek()) > 0) heap.replaceTop(candidate);
  }
  const best = [];
  while (heap.size > 0) best.push(heap.pop());
  return best.reverse();
}
