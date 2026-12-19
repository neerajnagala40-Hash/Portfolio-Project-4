import { body, param, query } from 'express-validator';
import { emailRule, newPasswordRule, loginPasswordRule, nameRule, skillsRule } from './common.js';
import { JOB_TYPES } from '../models/job.js';
import { APPLICATION_STATUSES } from '../lib/status-workflow.js';
import { MAX_SEARCH_LENGTH } from '../lib/job-query.js';

function optionalText(field, max, label) {
  return body(field).optional().isString().withMessage(`${label} must be text`).bail().trim().isLength({ max }).withMessage(`${label} must be ${max} characters or fewer`);
}

export const registerRules = [
  nameRule('name', 'Name'),
  emailRule(),
  newPasswordRule(),
  skillsRule('skills', { optional: true })
];

export const loginRules = [emailRule(), loginPasswordRule()];

export const updateProfileRules = [
  nameRule('name', 'Name', { optional: true }),
  optionalText('headline', 120, 'Headline'),
  optionalText('location', 100, 'Location'),
  skillsRule('skills', { optional: true })
];

export const jobIdRule = [param('id').isMongoId().withMessage('Not a valid job id')];

// Query strings: isString first, so ?skills[$ne]=x or a repeated key (an
// array) is refused rather than reaching the query builder.
export const searchJobsRules = [
  query('search').optional().isString().withMessage('search must be text').bail().isLength({ max: MAX_SEARCH_LENGTH }).withMessage(`search must be ${MAX_SEARCH_LENGTH} characters or fewer`),
  query('location').optional().isString().withMessage('location must be text').bail().isLength({ max: 100 }).withMessage('location must be 100 characters or fewer'),
  query('skills').optional().isString().withMessage('skills must be comma-separated text').bail().isLength({ max: 400 }),
  query('type').optional().isString().bail().isIn(JOB_TYPES).withMessage(`type must be one of: ${JOB_TYPES.join(', ')}`),
  query('page').optional().isString().bail().isInt({ min: 1 }).withMessage('page must be a whole number from 1'),
  query('limit').optional().isString().bail().isInt({ min: 1, max: 50 }).withMessage('limit must be a whole number from 1 to 50')
];

export const recommendedRules = [
  query('limit').optional().isString().bail().isInt({ min: 1, max: 20 }).withMessage('limit must be a whole number from 1 to 20')
];

export const applicationIdRule = [param('id').isMongoId().withMessage('Not a valid application id')];

// Runs after Multer, which fills req.body from the multipart form.
export const applyRules = [optionalText('coverLetter', 3000, 'Cover letter')];

export const myApplicationsRules = [
  query('status').optional().isString().bail().isIn(APPLICATION_STATUSES).withMessage(`status must be one of: ${APPLICATION_STATUSES.join(', ')}`),
  query('page').optional().isString().bail().isInt({ min: 1 }).withMessage('page must be a whole number from 1'),
  query('limit').optional().isString().bail().isInt({ min: 1, max: 50 }).withMessage('limit must be a whole number from 1 to 50')
];
