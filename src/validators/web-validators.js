import { body } from 'express-validator';
import { emailRule, newPasswordRule, loginPasswordRule, nameRule } from './common.js';

export const registerRules = [
  nameRule('name', 'Name'),
  emailRule(),
  body('company').isString().withMessage('Company is required').bail().trim().isLength({ min: 2, max: 100 }).withMessage('Company must be 2–100 characters'),
  newPasswordRule(),
  body('confirmPassword').custom(function matches(value, { req }) { return value === req.body.password; }).withMessage('The passwords do not match')
];

export const loginRules = [emailRule(), loginPasswordRule()];
