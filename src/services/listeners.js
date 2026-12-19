// Wires reactions to events. Called once at start-up (server.js) and by tests.
import appEvents, { EVENTS } from './events.js';
import { sendEmail } from './email.js';
import { applicationReceivedEmail, statusChangedEmail } from '../lib/email-templates.js';

let registered = false;

export function registerEmailListeners() {
  if (registered) return;
  registered = true;

  appEvents.onAsync(EVENTS.APPLICATION_CREATED, 'confirmation email', async function sendConfirmation(event) {
    const email = applicationReceivedEmail(event);
    await sendEmail({ to: event.applicantEmail, ...email });
  });

  appEvents.onAsync(EVENTS.APPLICATION_STATUS_CHANGED, 'status email', async function sendStatusUpdate(event) {
    const email = statusChangedEmail(event);
    if (email) await sendEmail({ to: event.applicantEmail, ...email });
  });
}
