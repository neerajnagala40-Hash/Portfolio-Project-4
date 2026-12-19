// Helpers for portal tests: read the CSRF token from a page, register and log in.
import { createClient } from './http-client.js';

export function csrfFrom(html) {
  const match = /name="_csrf" value="([^"]+)"/.exec(html);
  if (!match) throw new Error('No CSRF token in page');
  return match[1];
}

export async function csrfFor(client, path = '/login') {
  const page = await client.get(path);
  return csrfFrom(page.body);
}

export const recruiterForm = { name: 'Riya Recruiter', email: 'riya@example.com', company: 'Acme Hiring', password: 'password123', confirmPassword: 'password123' };

export async function registeredClient(baseUrl, overrides = {}) {
  const client = createClient(baseUrl);
  const _csrf = await csrfFor(client, '/register');
  const response = await client.post('/register', { form: { ...recruiterForm, ...overrides, _csrf } });
  if (response.status !== 302) throw new Error(`Registration failed with ${response.status}`);
  return client;
}

export const jobForm = { title: 'Node.js Developer', description: 'Build and run REST APIs with Express and MongoDB.', location: 'Remote', type: 'full-time', skills: 'Node.js, Express, MongoDB', salaryMin: '50000', salaryMax: '90000', currency: 'USD' };

export async function postJob(client, overrides = {}) {
  const _csrf = await csrfFor(client, '/jobs/new');
  const response = await client.post('/jobs', { form: { ...jobForm, ...overrides, _csrf } });
  if (response.status !== 302) throw new Error(`Posting a job failed with ${response.status}`);
  return response.headers.get('location').split('/').pop();
}
