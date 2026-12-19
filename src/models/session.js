import mongoose from 'mongoose';

// Recruiter login sessions (see services/session-store.js).
const sessionSchema = new mongoose.Schema({
  _id: { type: String },
  // Stored as a JSON string so it comes back exactly as express-session wrote it.
  data: { type: String, required: true },
  // A TTL index: MongoDB deletes expired sessions by itself (about once a
  // minute), so no clean-up job is needed.
  expires: { type: Date, required: true, index: { expireAfterSeconds: 0 } }
}, { versionKey: false });

export default mongoose.model('Session', sessionSchema);
