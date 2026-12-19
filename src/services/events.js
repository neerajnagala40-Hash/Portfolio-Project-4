// The app's event bus (Node's core EventEmitter). Controllers announce what
// happened ("application.created"); email and live notifications listen.
// Controllers don't know about email or Socket.io, and a new reaction
// (an audit log, say) is one more listener, not a change to every controller.
import { EventEmitter } from 'node:events';
import logger from '../config/logger.js';

export const EVENTS = Object.freeze({
  APPLICATION_CREATED: 'application.created',
  APPLICATION_STATUS_CHANGED: 'application.statusChanged'
});

class AppEvents extends EventEmitter {
  // Listeners are often async (sending email). A rejected promise inside an
  // EventEmitter listener would be an unhandled rejection, so every async
  // listener is wrapped: its failure is logged and nothing else breaks.
  onAsync(event, name, listener) {
    this.on(event, function runListener(payload) {
      Promise.resolve()
        .then(function call() { return listener(payload); })
        .catch(function logFailure(error) {
          logger.error(`Listener "${name}" failed for ${event}`, { error: error.message, applicationId: payload && payload.applicationId });
        });
    });
  }
}

const appEvents = new AppEvents();
export default appEvents;
