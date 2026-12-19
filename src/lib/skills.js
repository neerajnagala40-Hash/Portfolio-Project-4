// Skills are compared everywhere (search, ranking, recommendations), so they
// are stored in one canonical form: trimmed, lower-case, single-spaced, unique.
// "Node.js", " node.js " and "NODE.JS" are the same skill.
export const MAX_SKILLS = 30;
export const MAX_SKILL_LENGTH = 40;

export function normaliseSkill(skill) {
  return String(skill).trim().toLowerCase().replace(/\s+/g, ' ');
}

// Accepts an array or a comma-separated string (forms send "a, b, c").
export function normaliseSkills(input) {
  if (input === undefined || input === null || input === '') return [];
  const list = Array.isArray(input) ? input : String(input).split(',');
  const seen = new Set();
  const result = [];
  for (const item of list) {
    const skill = normaliseSkill(item);
    if (skill && !seen.has(skill)) {
      seen.add(skill);
      result.push(skill);
    }
  }
  return result;
}
