// Field definitions shared by more than one schema.
import { normaliseSkills, MAX_SKILLS, MAX_SKILL_LENGTH } from '../lib/skills.js';

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const emailField = {
  type: String,
  required: [true, 'Email is required'],
  trim: true,
  lowercase: true,
  maxlength: 254,
  match: [EMAIL_PATTERN, 'Email is not valid']
};

export const nameField = {
  type: String,
  required: [true, 'Name is required'],
  trim: true,
  minlength: 2,
  maxlength: 80
};

export const skillsField = {
  type: [String],
  // A setter, so every write path (API, portal, seed) stores canonical skills.
  set: normaliseSkills,
  validate: [
    { validator: function maxCount(list) { return list.length <= MAX_SKILLS; }, message: `At most ${MAX_SKILLS} skills` },
    { validator: function maxLength(list) { return list.every(function short(skill) { return skill.length <= MAX_SKILL_LENGTH; }); }, message: `Each skill must be ${MAX_SKILL_LENGTH} characters or fewer` }
  ],
  default: []
};
