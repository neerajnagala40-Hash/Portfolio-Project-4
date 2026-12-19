import mongoose from 'mongoose';
import passwordPlugin from './plugins/password.js';
import toJsonPlugin from './plugins/to-json.js';
import { emailField, nameField, skillsField } from './shared.js';

export const MAX_SAVED_JOBS = 200;

const applicantSchema = new mongoose.Schema({
  name: nameField,
  email: { ...emailField, unique: true },
  headline: { type: String, trim: true, maxlength: 120, default: '' },
  location: { type: String, trim: true, maxlength: 100, default: '' },
  skills: skillsField,
  // Many-to-many: an applicant saves many jobs, a job is saved by many
  // applicants. The list of ids lives on the applicant because it is always
  // read from the applicant's side ("my saved jobs") and stays small.
  savedJobs: {
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Job' }],
    validate: { validator: function maxSaved(list) { return list.length <= MAX_SAVED_JOBS; }, message: `At most ${MAX_SAVED_JOBS} saved jobs` },
    default: []
  }
}, { timestamps: true });

applicantSchema.plugin(passwordPlugin);
applicantSchema.plugin(toJsonPlugin);

export default mongoose.model('Applicant', applicantSchema);
