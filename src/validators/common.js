// Validation rules shared by the portal and the API (express-validator).
// Every field starts with isString(): a repeated form field or a JSON object
// ({ "$gt": "" }) is refused before it can reach a MongoDB query (NoSQL injection).
// Text is not HTML-escaped here: EJS escapes on output (<%= %>) and the API
// returns JSON, so escaping on input would show "&amp;" to users.
import { body, validationResult, matchedData } from 'express-validator';
import { normaliseSkills, MAX_SKILLS, MAX_SKILL_LENGTH } from '../lib/skills.js';
import { JOB_TYPES, CURRENCIES } from '../models/job.js';
import { ValidationFailedError } from '../errors/app-error.js';

export const PASSWORD_MIN = 8;
// bcrypt ignores everything after 72 bytes; refusing longer passwords keeps
// "the password you typed is the password that's checked" true.
export const PASSWORD_MAX_BYTES = 72;

export function emailRule(field = 'email') {
  return body(field).isString().withMessage('Enter your email address').bail()
    .trim().toLowerCase()
    .isEmail().withMessage('Enter a valid email address').bail()
    .isLength({ max: 254 }).withMessage('Email is too long');
}

export function newPasswordRule(field = 'password') {
  return body(field).isString().withMessage('Enter a password').bail()
    .isLength({ min: PASSWORD_MIN }).withMessage(`Password must be at least ${PASSWORD_MIN} characters`).bail()
    .custom(function maxBytes(value) { return Buffer.byteLength(value) <= PASSWORD_MAX_BYTES; }).withMessage(`Password must be at most ${PASSWORD_MAX_BYTES} bytes`);
}

// Login only checks the shape; the rules for new passwords may change later
// and old accounts must still be able to log in.
export function loginPasswordRule(field = 'password') {
  return body(field).isString().withMessage('Enter your password').bail()
    .isLength({ min: 1, max: 200 }).withMessage('Enter your password');
}

export function nameRule(field = 'name', label = 'Name', { optional = false } = {}) {
  const chain = body(field);
  if (optional) chain.optional();
  return chain.isString().withMessage(`${label} is required`).bail()
    .trim().isLength({ min: 2, max: 80 }).withMessage(`${label} must be 2–80 characters`);
}

export function skillsRule(field = 'skills', { required = false, optional = false } = {}) {
  const chain = body(field);
  if (optional) chain.optional();
  return chain
    .custom(function shape(value) {
      if (Array.isArray(value)) return value.every(function isText(item) { return typeof item === 'string'; });
      return typeof value === 'string';
    }).withMessage('Skills must be a list of words, or words separated by commas').bail()
    .customSanitizer(normaliseSkills)
    .custom(function count(list) { return !required || list.length > 0; }).withMessage('Add at least one skill').bail()
    .custom(function maxCount(list) { return list.length <= MAX_SKILLS; }).withMessage(`At most ${MAX_SKILLS} skills`).bail()
    .custom(function maxLength(list) { return list.every(function short(skill) { return skill.length <= MAX_SKILL_LENGTH; }); }).withMessage(`Each skill must be ${MAX_SKILL_LENGTH} characters or fewer`);
}

function salaryRule(field) {
  return body(field).optional({ values: 'falsy' })
    .isString().bail()
    .isInt({ min: 0, max: 100_000_000 }).withMessage('Enter a whole number, 0 or more').bail()
    .toInt();
}

// Job fields as the portal form sends them (flat names, skills as "a, b, c").
export const jobFormRules = [
  body('title').isString().withMessage('Title is required').bail().trim().isLength({ min: 3, max: 120 }).withMessage('Title must be 3–120 characters'),
  body('description').isString().withMessage('Description is required').bail().trim().isLength({ min: 20, max: 5000 }).withMessage('Description must be 20–5,000 characters'),
  body('location').isString().withMessage('Location is required').bail().trim().isLength({ min: 2, max: 100 }).withMessage('Location must be 2–100 characters'),
  body('type').isString().bail().isIn(JOB_TYPES).withMessage('Choose a job type'),
  skillsRule('skills', { required: true }),
  salaryRule('salaryMin'),
  salaryRule('salaryMax').custom(function atLeastMin(max, { req }) {
    const min = Number(req.body.salaryMin);
    return !req.body.salaryMin || Number.isNaN(min) || max >= min;
  }).withMessage('Maximum must be at least the minimum'),
  body('currency').isString().bail().isIn(CURRENCIES).withMessage('Choose a currency')
];

// { field: 'first message' } for forms.
export function formErrors(req) {
  const result = validationResult(req);
  if (result.isEmpty()) return null;
  const errors = {};
  for (const error of result.array()) {
    if (!errors[error.path]) errors[error.path] = error.msg;
  }
  return errors;
}

// For the API: stop with a 400 listing every invalid field.
export function rejectInvalid(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();
  const details = result.array().map(function toDetail(error) { return { field: error.path, message: error.msg }; });
  next(new ValidationFailedError(details));
}

// Only fields that a rule declared (matchedData), so a request can't set
// fields it shouldn't ("status": "hired", "recruiter": "…"): no mass assignment.
export function validData(req, locations = ['body']) {
  return matchedData(req, { locations, includeOptionals: false });
}
