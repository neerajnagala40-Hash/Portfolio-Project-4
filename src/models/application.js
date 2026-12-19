import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';
import { APPLICATION_STATUSES } from '../lib/status-workflow.js';

const historySchema = new mongoose.Schema({
  status: { type: String, enum: APPLICATION_STATUSES, required: true },
  at: { type: Date, default: Date.now }
}, { _id: false });

const applicationSchema = new mongoose.Schema({
  job: { type: mongoose.Schema.Types.ObjectId, ref: 'Job', required: true },
  applicant: { type: mongoose.Schema.Types.ObjectId, ref: 'Applicant', required: true },
  // GridFS file id instead of the brief's "résumé path": Render's disk is
  // wiped on restart, MongoDB isn't (owner's decision B-Q1).
  resume: {
    fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
    filename: { type: String, required: true, maxlength: 200 },
    size: { type: Number, required: true }
  },
  coverLetter: { type: String, trim: true, maxlength: 3000, default: '' },
  status: { type: String, enum: APPLICATION_STATUSES, default: 'applied' },
  // Every change is kept, so an applicant can see when they were shortlisted.
  history: { type: [historySchema], default: function startHistory() { return [{ status: 'applied', at: new Date() }]; } }
}, { timestamps: true });

// The brief's rule: no double-applying. A unique compound index makes it a
// database guarantee, even when two requests arrive at the same moment.
applicationSchema.index({ job: 1, applicant: 1 }, { unique: true });
// "My applications", newest first.
applicationSchema.index({ applicant: 1, createdAt: -1 });

applicationSchema.plugin(toJsonPlugin);

export default mongoose.model('Application', applicationSchema);
