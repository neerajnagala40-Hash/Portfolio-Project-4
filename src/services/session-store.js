// A MongoDB session store for express-session, written as a small class
// instead of connect-mongo (not a course tool). express-session only needs
// get / set / destroy / touch.
// Why not the default MemoryStore: it leaks memory and forgets every login
// when the process restarts, and Render restarts the free service often.
import session from 'express-session';
import Session from '../models/session.js';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function expiryOf(sess) {
  const expires = sess && sess.cookie && sess.cookie.expires;
  return expires ? new Date(expires) : new Date(Date.now() + ONE_DAY_MS);
}

export default class MongoSessionStore extends session.Store {
  get(sid, callback) {
    // The TTL index deletes expired documents only about once a minute, so
    // expiry is also checked here.
    Session.findOne({ _id: sid, expires: { $gt: new Date() } }).lean()
      .then(function found(doc) { callback(null, doc ? JSON.parse(doc.data) : null); })
      .catch(function failed(error) { callback(error); });
  }

  set(sid, sess, callback) {
    Session.updateOne({ _id: sid }, { data: JSON.stringify(sess), expires: expiryOf(sess) }, { upsert: true })
      .then(function saved() { callback(null); })
      .catch(function failed(error) { callback(error); });
  }

  destroy(sid, callback) {
    Session.deleteOne({ _id: sid })
      .then(function removed() { callback(null); })
      .catch(function failed(error) { callback(error); });
  }

  // Called on every request with rolling sessions: only the expiry moves.
  touch(sid, sess, callback) {
    Session.updateOne({ _id: sid }, { expires: expiryOf(sess) })
      .then(function touched() { callback(null); })
      .catch(function failed(error) { callback(error); });
  }
}
