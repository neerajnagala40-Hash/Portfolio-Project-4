// npm run seed: fills a database with demo data so the app can be tried in 30 seconds.
// It wipes the target database first, so it asks before running (readline,
// a core module) and refuses to run with NODE_ENV=production.
// For the live demo, seeding Atlas needs `--remote` AND typing the database
// name back, so it can't happen by accident from a .env that points at Atlas.
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import config from '../src/config/index.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { Recruiter, Applicant, Job, Application, Session } from '../src/models/index.js';
import { saveFile } from '../src/services/files.js';
import { makePdf } from './simple-pdf.js';
import mongoose from 'mongoose';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEMO = {
  recruiter: { name: 'Priya Sharma', email: 'recruiter@hirehub.demo', password: 'Recruiter#2026', company: 'Northwind Labs' },
  applicant: { name: 'Arjun Mehta', email: 'applicant@hirehub.demo', password: 'Applicant#2026' }
};

const JOBS = [
  { title: 'Backend Developer (Node.js)', location: 'Bengaluru', type: 'full-time', skills: ['node.js', 'express', 'mongodb', 'rest api', 'git'], salary: { min: 900000, max: 1600000, currency: 'INR' }, description: 'Build and run the REST APIs behind our logistics platform. You will design MongoDB schemas, write Express services with tests and own features from design to production.' },
  { title: 'Full-Stack Engineer', location: 'Remote (India)', type: 'full-time', skills: ['javascript', 'react', 'node.js', 'mongodb', 'css'], salary: { min: 1200000, max: 2000000, currency: 'INR' }, description: 'Work across our React front end and Node.js back end. You will ship features end to end, review code and help shape our component library.' },
  { title: 'Junior Web Developer', location: 'Hyderabad', type: 'full-time', skills: ['html', 'css', 'javascript', 'git'], salary: { min: 400000, max: 650000, currency: 'INR' }, description: 'A first role for a developer who knows the web platform well. You will build accessible pages, fix bugs and learn our Node.js stack with a mentor.' },
  { title: 'Frontend Intern', location: 'Pune', type: 'internship', skills: ['html', 'css', 'javascript', 'react'], salary: { min: 20000, max: 30000, currency: 'INR' }, description: 'A six-month internship building React components and pages with our design team. Strong HTML and CSS basics matter more than experience.' },
  { title: 'API Developer (Contract)', location: 'Remote', type: 'contract', skills: ['node.js', 'express', 'swagger', 'jwt', 'testing'], salary: { min: 60000, max: 90000, currency: 'USD' }, description: 'A six-month contract to document and harden our public API: OpenAPI docs, JWT auth, rate limiting and a proper test suite.' },
  { title: 'Data Engineer', location: 'Bengaluru', type: 'full-time', skills: ['python', 'sql', 'mongodb', 'etl'], salary: { min: 1500000, max: 2400000, currency: 'INR' }, description: 'Design the pipelines that move shipment data between our services and the warehouse. Python and SQL every day, MongoDB on the source side.', status: 'closed' }
];

const OTHER_JOBS = [
  { title: 'DevOps Engineer', location: 'Chennai', type: 'full-time', skills: ['linux', 'docker', 'ci/cd', 'aws', 'node.js'], salary: { min: 1400000, max: 2200000, currency: 'INR' }, description: 'Own our build pipelines and cloud infrastructure. You will automate deployments, watch production and help developers ship safely.' },
  { title: 'Part-time Technical Writer', location: 'Remote', type: 'part-time', skills: ['writing', 'markdown', 'rest api', 'git'], salary: { min: 25000, max: 40000, currency: 'GBP' }, description: 'Write clear guides and API references for developers. You will work with engineers to turn features into documentation people enjoy reading.' },
  { title: 'Mobile Developer (React Native)', location: 'Mumbai', type: 'full-time', skills: ['react native', 'javascript', 'rest api', 'git'], salary: { min: 1000000, max: 1800000, currency: 'INR' }, description: 'Build our customer app for iOS and Android with React Native, working closely with the API team on the endpoints it needs.' }
];

const APPLICANTS = [
  { name: 'Arjun Mehta', email: DEMO.applicant.email, password: DEMO.applicant.password, headline: 'Node.js developer', location: 'Bengaluru', skills: ['node.js', 'express', 'mongodb', 'javascript', 'git', 'html', 'css'] },
  { name: 'Sara Khan', email: 'sara.khan@hirehub.demo', headline: 'Backend engineer', location: 'Pune', skills: ['node.js', 'express', 'mongodb', 'rest api', 'git', 'testing'] },
  { name: 'Rahul Verma', email: 'rahul.verma@hirehub.demo', headline: 'Frontend developer', location: 'Hyderabad', skills: ['html', 'css', 'javascript', 'react'] },
  { name: 'Meera Iyer', email: 'meera.iyer@hirehub.demo', headline: 'Full-stack developer', location: 'Chennai', skills: ['javascript', 'react', 'node.js', 'css', 'mongodb'] },
  { name: 'Vikram Rao', email: 'vikram.rao@hirehub.demo', headline: 'Python developer', location: 'Bengaluru', skills: ['python', 'sql', 'git'] },
  { name: 'Ananya Das', email: 'ananya.das@hirehub.demo', headline: 'Graduate developer', location: 'Kolkata', skills: ['html', 'css', 'git'] }
];

// [applicant index, job index, status] for the demo recruiter's jobs.
const APPLICATIONS = [
  [1, 0, 'shortlisted'], [0, 0, 'applied'], [3, 0, 'applied'], [4, 0, 'rejected'],
  [3, 1, 'applied'], [2, 1, 'applied'],
  [5, 2, 'applied'], [2, 2, 'shortlisted'], [0, 2, 'applied'],
  [2, 3, 'applied'],
  [1, 4, 'applied']
];

function isLocal(uri) {
  return /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri);
}

function databaseName(uri) {
  const match = uri.match(/\/([^/?]+)(\?|$)/);
  return match ? match[1] : '';
}

async function confirm() {
  if (config.isProduction) {
    console.error('Refusing to seed: NODE_ENV is production.');
    return false;
  }
  const remote = !isLocal(config.mongoUri);
  if (remote && !process.argv.includes('--remote')) {
    console.error('Refusing to seed a remote database. Use `npm run seed -- --remote` if you really mean it.');
    return false;
  }
  if (process.argv.includes('--yes') && !remote) return true;

  const rl = readline.createInterface({ input: stdin, output: stdout });
  try {
    const name = databaseName(config.mongoUri);
    if (remote) {
      const typed = await rl.question(`This will WIPE the remote database "${name}". Type its name to continue: `);
      return typed.trim() === name;
    }
    const answer = await rl.question(`This will wipe ${name}. Continue? (y/N) `);
    return answer.trim().toLowerCase() === 'y';
  } finally {
    rl.close();
  }
}

export async function seed() {
  await Promise.all([Recruiter, Applicant, Job, Application, Session].map(function clear(model) { return model.deleteMany({}); }));
  // Résumé files and their chunks.
  await mongoose.connection.db.collection('resumes.files').deleteMany({});
  await mongoose.connection.db.collection('resumes.chunks').deleteMany({});

  // create() runs save hooks one by one, so every password is hashed.
  const recruiter = await Recruiter.create(DEMO.recruiter);
  const otherRecruiter = await Recruiter.create({ name: 'Daniel Brooks', email: 'daniel.brooks@hirehub.demo', password: 'Recruiter#2026', company: 'Bluefin Software' });

  const jobs = [];
  for (const [index, job] of JOBS.entries()) {
    // Spread createdAt over the last few weeks so "newest first" means something.
    const createdAt = new Date(Date.now() - (index + 1) * 3 * 24 * 60 * 60 * 1000);
    jobs.push(await Job.create({ ...job, recruiter: recruiter._id, createdAt, closedAt: job.status === 'closed' ? new Date() : undefined }));
  }
  for (const job of OTHER_JOBS) await Job.create({ ...job, recruiter: otherRecruiter._id });

  const applicants = [];
  for (const applicant of APPLICANTS) {
    applicants.push(await Applicant.create({ password: 'Applicant#2026', ...applicant }));
  }
  applicants[0].savedJobs = [jobs[1]._id, jobs[4]._id];
  await applicants[0].save();

  for (const [applicantIndex, jobIndex, status] of APPLICATIONS) {
    const applicant = applicants[applicantIndex];
    const pdf = makePdf([applicant.name, applicant.headline, applicant.email, '', 'Skills: ' + applicant.skills.join(', '), '', 'Sample résumé generated by the HireHub seed script.']);
    const filename = applicant.name.toLowerCase().replace(/\s+/g, '-') + '-resume.pdf';
    const fileId = await saveFile(pdf, { filename, contentType: 'application/pdf', metadata: { applicant: applicant._id } });
    const history = [{ status: 'applied', at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) }];
    if (status !== 'applied') history.push({ status, at: new Date() });
    await Application.create({ job: jobs[jobIndex]._id, applicant: applicant._id, resume: { fileId, filename, size: pdf.length }, status, history });
  }

  return { recruiters: 2, jobs: JOBS.length + OTHER_JOBS.length, applicants: applicants.length, applications: APPLICATIONS.length };
}

async function main() {
  if (!(await confirm())) {
    console.log('Nothing was changed.');
    process.exitCode = 1;
    return;
  }
  await connectDatabase();
  try {
    await Promise.all([Recruiter, Applicant, Job, Application].map(function sync(model) { return model.syncIndexes(); }));
    const counts = await seed();
    console.log('Seeded:', counts);
    console.log(`Recruiter login: ${DEMO.recruiter.email} / ${DEMO.recruiter.password}`);
    console.log(`Applicant login (API): ${DEMO.applicant.email} / ${DEMO.applicant.password}`);
  } finally {
    await disconnectDatabase();
  }
}

// Run only when called as a script (tests import seed() directly).
// fileURLToPath, not a string compare: import.meta.url encodes spaces as %20,
// and this project's folder name has spaces.
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch(function onError(error) {
    console.error('Seeding failed:', error.message);
    process.exit(1);
  });
}
