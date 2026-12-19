import mongoose from 'mongoose';
import passwordPlugin from './plugins/password.js';
import toJsonPlugin from './plugins/to-json.js';
import { emailField, nameField } from './shared.js';

const recruiterSchema = new mongoose.Schema({
  name: nameField,
  // unique creates a unique index: the database, not only the code, refuses
  // a second account with the same email (two sign-ups at the same moment).
  email: { ...emailField, unique: true },
  company: { type: String, required: [true, 'Company is required'], trim: true, minlength: 2, maxlength: 100 }
}, { timestamps: true });

recruiterSchema.plugin(passwordPlugin);
recruiterSchema.plugin(toJsonPlugin);

export default mongoose.model('Recruiter', recruiterSchema);
