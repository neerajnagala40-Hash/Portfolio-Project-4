// Starts the real app on a random free port against the local hirehub-test
// database, so integration tests send real HTTP requests with Node's fetch
// (instead of supertest, which isn't a course tool).
import http from 'node:http';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { createApp } from '../../src/app.js';
import '../../src/models/index.js';
import { registerEmailListeners } from '../../src/services/listeners.js';

export async function startTestServer() {
  if (mongoose.connection.readyState !== 1) await connectDatabase();
  // Indexes (unique email, unique job+applicant) must exist before tests
  // rely on them; autoIndex builds them in the background otherwise.
  await Promise.all(Object.values(mongoose.models).map(function sync(model) { return model.syncIndexes(); }));
  registerEmailListeners();
  const app = createApp();
  const server = http.createServer(app);
  await new Promise(function listen(resolve) { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address();
  return {
    app,
    server,
    baseUrl: `http://127.0.0.1:${port}`,
    async close() {
      await new Promise(function closeServer(resolve) { server.close(resolve); });
      await disconnectDatabase();
    }
  };
}

// Empties every collection (and GridFS) between tests: each test arranges its own data.
export async function clearDatabase() {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map(function empty(collection) { return collection.deleteMany({}); }));
}
