// The application status workflow as a small state machine (pure, tested).
// applied → shortlisted → hired; applied or shortlisted → rejected.
// hired and rejected are final, so "hired → applied" can't happen by mistake.
export const APPLICATION_STATUSES = ['applied', 'shortlisted', 'rejected', 'hired'];


// A Map, not a plain object: with an object, TRANSITIONS['__proto__'] or
// TRANSITIONS['constructor'] returns something truthy for user input (a test caught this).
const TRANSITIONS = new Map([
  ['applied', ['shortlisted', 'rejected']],
  ['shortlisted', ['hired', 'rejected']],
  ['rejected', []],
  ['hired', []]
]);

export function isValidStatus(status) {
  return APPLICATION_STATUSES.includes(status);
}

export function nextStatuses(current) {
  return TRANSITIONS.has(current) ? [...TRANSITIONS.get(current)] : [];
}

export function canTransition(from, to) {
  return nextStatuses(from).includes(to);
}

export function isFinal(status) {
  return TRANSITIONS.has(status) && TRANSITIONS.get(status).length === 0;
}
