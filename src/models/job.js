import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';
import { skillsField } from './shared.js';

export const JOB_TYPES = ['full-time', 'part-time', 'contract', 'internship'];
export const JOB_STATUSES = ['open', 'closed'];
export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];

const salarySchema = new mongoose.Schema({
  min: { type: Number, min: 0, max: 100_000_000 },
  max: { type: Number, min: 0, max: 100_000_000 },
  currency: { type: String, enum: CURRENCIES, default: 'INR' }
}, { _id: false });

const jobSchema = new mongoose.Schema({
  title: { type: String, required: [true, 'Title is required'], trim: true, minlength: 3, maxlength: 120 },
  description: { type: String, required: [true, 'Description is required'], trim: true, minlength: 20, maxlength: 5000 },
  location: { type: String, required: [true, 'Location is required'], trim: true, maxlength: 100 },
  salary: { type: salarySchema, default: function emptySalary() { return {}; } },
  skills: { ...skillsField, validate: [...skillsField.validate, { validator: function atLeastOne(list) { return list.length > 0; }, message: 'Add at least one required skill' }] },
  type: { type: String, enum: JOB_TYPES, required: true, default: 'full-time' },
  status: { type: String, enum: JOB_STATUSES, default: 'open', index: true },
  // A reference, not an embedded copy: the recruiter's name or company can
  // change without rewriting every job.
  recruiter: { type: mongoose.Schema.Types.ObjectId, ref: 'Recruiter', required: true, index: true },
  closedAt: { type: Date }
}, { timestamps: true });

// The salary range must make sense; this runs on every save, whichever side
// (portal or seed) creates the job.
jobSchema.pre('validate', function checkSalaryRange() {
  const { min, max } = this.salary || {};
  if (min !== undefined && max !== undefined && min > max) {
    this.invalidate('salary.max', 'Maximum salary must be at least the minimum');
  }
});

// Full-text search for the API (brief): one text index on title + description,
// title matches weighted higher so "Node developer" in a title beats a passing mention.
jobSchema.index({ title: 'text', description: 'text' }, { weights: { title: 5, description: 1 }, name: 'job_text' });
// Newest open jobs first is the default listing.
jobSchema.index({ status: 1, createdAt: -1 });
// Skill filters ($all) use this multikey index.
jobSchema.index({ status: 1, skills: 1 });

jobSchema.plugin(toJsonPlugin);

export default mongoose.model('Job', jobSchema);
