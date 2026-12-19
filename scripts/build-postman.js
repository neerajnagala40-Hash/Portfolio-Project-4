// Writes docs/postman/HireHub.postman_collection.json (Postman v2.1).
// Generated from code so the JSON stays valid; run `npm run postman` after
// changing it. Test scripts use named functions (project rule).
import fs from 'node:fs';
import path from 'node:path';

function tests(lines) {
  return [{ listen: 'test', script: { type: 'text/javascript', exec: lines } }];
}

function status(code) {
  return `pm.test('Status is ${code}', function statusIs${code}() { pm.response.to.have.status(${code}); });`;
}

function url(raw) {
  const [pathPart, queryPart] = raw.split('?');
  const result = { raw: `{{baseUrl}}${raw}`, host: ['{{baseUrl}}'], path: pathPart.split('/').filter(Boolean) };
  if (queryPart) {
    result.query = queryPart.split('&').map(function toParam(pair) {
      const [key, value = ''] = pair.split('=');
      return { key, value };
    });
  }
  return result;
}

function request(name, method, raw, { body, auth = false, test = [], description, formdata } = {}) {
  const item = { name, request: { method, header: [], url: url(raw) } };
  if (description) item.request.description = description;
  if (auth) item.request.auth = { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}', type: 'string' }] };
  else item.request.auth = { type: 'noauth' };
  if (body) {
    item.request.header.push({ key: 'Content-Type', value: 'application/json' });
    item.request.body = { mode: 'raw', raw: JSON.stringify(body, null, 2), options: { raw: { language: 'json' } } };
  }
  if (formdata) item.request.body = { mode: 'formdata', formdata };
  if (test.length) item.event = tests(test);
  return item;
}

const saveToken = [
  status(200),
  "pm.test('Returns a Bearer token', function hasToken() { pm.expect(pm.response.json().token).to.be.a('string'); });",
  "pm.collectionVariables.set('token', pm.response.json().token);"
];

const collection = {
  info: {
    name: 'HireHub Applicant API',
    description: 'Requests for every applicant API route, with tests. Run "Log in (demo applicant)" first: it stores the token for the other requests. Set `baseUrl` to http://localhost:3000 (local) or the Render URL. "Apply" needs a PDF: choose one in the request\'s Body tab.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'
  },
  variable: [
    { key: 'baseUrl', value: 'http://localhost:3000' },
    { key: 'token', value: '' },
    { key: 'jobId', value: '' },
    { key: 'applicationId', value: '' }
  ],
  item: [
    {
      name: 'Auth',
      item: [
        request('Register a new applicant', 'POST', '/api/auth/register', {
          body: { name: 'Postman Tester', email: '{{$randomEmail}}', password: 'postman-pass-123', skills: ['Node.js', 'MongoDB', 'Git'] },
          test: [status(201), "pm.test('Password is never returned', function noPassword() { pm.expect(pm.response.text()).to.not.include('postman-pass-123'); });", "pm.collectionVariables.set('token', pm.response.json().token);"]
        }),
        request('Log in (demo applicant)', 'POST', '/api/auth/login', { body: { email: 'applicant@hirehub.demo', password: 'Applicant#2026' }, test: saveToken }),
        request('Log in with a wrong password (401)', 'POST', '/api/auth/login', {
          body: { email: 'applicant@hirehub.demo', password: 'wrong-password' },
          test: [status(401), "pm.test('Same message for every failure', function genericMessage() { pm.expect(pm.response.json().error.message).to.eql('Invalid email or password'); });"]
        })
      ]
    },
    {
      name: 'Jobs',
      item: [
        request('List open jobs', 'GET', '/api/jobs?page=1&limit=5', {
          test: [status(200), "pm.test('Has pagination metadata', function hasMeta() { const body = pm.response.json(); pm.expect(body).to.have.keys('data', 'page', 'limit', 'total', 'totalPages', 'hasNextPage', 'hasPrevPage'); });", "if (pm.response.json().data.length) pm.collectionVariables.set('jobId', pm.response.json().data[0].id);"]
        }),
        request('Search by text', 'GET', '/api/jobs?search=node developer', { test: [status(200), "pm.test('Results have a relevance score', function hasRelevance() { pm.response.json().data.forEach(function check(job) { pm.expect(job.relevance).to.be.above(0); }); });"] }),
        request('Filter by location, skills and type', 'GET', '/api/jobs?location=bengaluru&skills=node.js,mongodb&type=full-time', { test: [status(200)] }),
        request('Invalid query (400)', 'GET', '/api/jobs?limit=500', { test: [status(400), "pm.test('Lists the bad field', function listsField() { pm.expect(pm.response.json().error.details[0].field).to.eql('limit'); });"] }),
        request('Get one job', 'GET', '/api/jobs/{{jobId}}', { test: [status(200), "pm.test('Has the full description', function hasDescription() { pm.expect(pm.response.json().data.description).to.be.a('string'); });"] }),
        request('Recommended jobs for me', 'GET', '/api/jobs/recommended?limit=5', { auth: true, test: [status(200), "pm.test('Best match first', function sorted() { const scores = pm.response.json().data.map(function score(job) { return job.match.score; }); pm.expect(scores).to.eql(scores.slice().sort(function desc(a, b) { return b - a; })); });"] }),
        request('Save a job', 'POST', '/api/jobs/{{jobId}}/save', { auth: true, test: ["pm.test('Saved (201) or already saved (200)', function saved() { pm.expect(pm.response.code).to.be.oneOf([200, 201]); });"] }),
        request('Remove a saved job', 'DELETE', '/api/jobs/{{jobId}}/save', { auth: true, test: [status(204)] })
      ]
    },
    {
      name: 'Applications',
      item: [
        request('Apply with a PDF résumé', 'POST', '/api/jobs/{{jobId}}/apply', {
          auth: true,
          description: 'Choose a PDF (≤ 2 MB) for the "resume" field in the Body tab. A second application to the same job answers 409.',
          formdata: [{ key: 'resume', type: 'file', src: [] }, { key: 'coverLetter', value: 'Applying from Postman.', type: 'text' }],
          test: ["pm.test('Created (201) or already applied (409)', function applied() { pm.expect(pm.response.code).to.be.oneOf([201, 409]); });", "if (pm.response.code === 201) pm.collectionVariables.set('applicationId', pm.response.json().data.id);"]
        }),
        request('My applications', 'GET', '/api/applications/me', { auth: true, test: [status(200), "const first = pm.response.json().data[0]; if (first) pm.collectionVariables.set('applicationId', first.id);"] }),
        request('One application', 'GET', '/api/applications/{{applicationId}}', { auth: true, test: [status(200), "pm.test('Has a status history', function hasHistory() { pm.expect(pm.response.json().data.history).to.be.an('array').that.is.not.empty; });"] }),
        request('Without a token (401)', 'GET', '/api/applications/me', { test: [status(401)] })
      ]
    },
    {
      name: 'Profile',
      item: [
        request('My profile', 'GET', '/api/applicants/me', { auth: true, test: [status(200)] }),
        request('Update my profile and skills', 'PATCH', '/api/applicants/me', { auth: true, body: { headline: 'Node.js developer', skills: ['Node.js', 'Express', 'MongoDB', 'Git', 'HTML', 'CSS'] }, test: [status(200), "pm.test('Skills are normalised', function lowerCase() { pm.expect(pm.response.json().data.skills).to.include('node.js'); });"] }),
        request('My saved jobs', 'GET', '/api/applicants/me/saved-jobs', { auth: true, test: [status(200)] })
      ]
    },
    {
      name: 'Meta',
      item: [request('API index', 'GET', '/api', { test: [status(200)] })]
    }
  ]
};

const target = path.resolve('docs/postman/HireHub.postman_collection.json');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(collection, null, 2) + '\n');
console.log(`Wrote ${path.relative(process.cwd(), target)}`);
