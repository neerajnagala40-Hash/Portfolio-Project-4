// Live dashboard updates with Socket.io. A recruiter's browser connects with
// its normal session cookie; the same express-session middleware reads it,
// and the socket joins a private room "recruiter:<id>". When someone applies
// to one of their jobs, only that room is told.
import { Server } from 'socket.io';
import appEvents, { EVENTS } from './events.js';
import logger from '../config/logger.js';

export function roomFor(recruiterId) {
  return `recruiter:${recruiterId}`;
}

// Kept separate from Socket.io itself so tests can pass a fake `io`.
export function forwardApplicationEvents(io) {
  appEvents.on(EVENTS.APPLICATION_CREATED, function notifyRecruiter(event) {
    io.to(roomFor(event.recruiterId)).emit('application:new', {
      applicationId: event.applicationId,
      jobId: event.jobId,
      jobTitle: event.jobTitle,
      applicantName: event.applicantName,
      matchScore: event.matchScore,
      appliedAt: event.appliedAt
    });
  });
}

export function attachRealtime(httpServer, sessionMiddleware) {
  // Same origin only (no cors option): the portal page is served by this app.
  const io = new Server(httpServer, { serveClient: true });
  // Socket.io 4.6+: run Express middleware on the handshake request.
  io.engine.use(sessionMiddleware);

  io.on('connection', function onConnection(socket) {
    const recruiterId = socket.request.session && socket.request.session.recruiterId;
    if (!recruiterId) {
      socket.disconnect(true);
      return;
    }
    socket.join(roomFor(recruiterId));
    logger.debug('Live connection opened', { recruiterId });
  });

  forwardApplicationEvents(io);
  return io;
}
