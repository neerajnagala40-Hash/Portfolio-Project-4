// The OpenAPI 3 description of the applicant API, written by hand
// (swagger-jsdoc is not a course tool). tests/integration/api-docs.test.js
// compares it with the routes Express actually has, so an undocumented
// route fails the build.
import { JOB_TYPES, CURRENCIES } from '../models/job.js';
import { APPLICATION_STATUSES } from '../lib/status-workflow.js';

const objectId = { type: 'string', pattern: '^[0-9a-f]{24}$', example: '6764f1c2a1b2c3d4e5f60718' };

function ref(name) {
  return { $ref: `#/components/schemas/${name}` };
}

function errorResponse(description, code, message) {
  return {
    description,
    content: { 'application/json': { schema: ref('Error'), example: { error: { code, message } } } }
  };
}

const responses = {
  BadRequest: {
    description: 'Invalid input. `details` lists each field',
    content: {
      'application/json': {
        schema: ref('Error'),
        example: { error: { code: 'VALIDATION_FAILED', message: 'Some fields are not valid', details: [{ field: 'email', message: 'Enter a valid email address' }] } }
      }
    }
  },
  Unauthorized: errorResponse('Missing, invalid or expired token', 'UNAUTHORIZED', 'The token is not valid'),
  NotFound: errorResponse('Not found', 'NOT_FOUND', 'Job not found'),
  Conflict: errorResponse('Conflicts with the current state', 'CONFLICT', 'You have already applied for this job'),
  TooManyRequests: {
    description: 'Too many failed logins. Wait for `Retry-After` seconds',
    headers: { 'Retry-After': { schema: { type: 'integer' }, description: 'Seconds to wait' } },
    content: { 'application/json': { schema: ref('Error'), example: { error: { code: 'TOO_MANY_REQUESTS', message: 'Too many failed attempts. Please try again in 15 minutes', details: { retryAfterSeconds: 900 } } } } }
  }
};

const pageParams = [
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 }, description: 'Page number' },
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 10 }, description: 'Items per page' }
];

const jobIdParam = { name: 'id', in: 'path', required: true, schema: objectId, description: 'Job id' };
const bearer = [{ bearerAuth: [] }];

export function buildOpenApiSpec({ serverUrl = '/' } = {}) {
  return {
    openapi: '3.0.3',
    info: {
      title: 'HireHub Applicant API',
      version: '1.0.0',
      description: [
        'REST API for job seekers: register, search jobs, save jobs, get recommendations, apply with a PDF résumé and follow applications.',
        '',
        '**Try it:** call `POST /api/auth/login` with the demo applicant (`applicant@hirehub.demo` / `Applicant#2026`), copy the `token`, press **Authorize** and paste it.',
        '',
        'Errors always look like `{ "error": { "code", "message", "details?" } }`. Recruiters use the server-rendered portal at `/`, which is not part of this API.'
      ].join('\n')
    },
    servers: [{ url: serverUrl }],
    tags: [
      { name: 'Auth', description: 'Register and log in (JWT)' },
      { name: 'Jobs', description: 'Search and view jobs; save them; recommendations' },
      { name: 'Applications', description: 'Apply and follow your applications' },
      { name: 'Profile', description: 'Your applicant profile' },
      { name: 'Meta', description: 'About the API' }
    ],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'The `token` from register or login. Valid for 1 day.' }
      },
      responses,
      schemas: {
        Error: {
          type: 'object',
          required: ['error'],
          properties: {
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: { type: 'string', example: 'NOT_FOUND' },
                message: { type: 'string' },
                details: { description: 'Field errors (array) or extra information (object)' },
                requestId: { type: 'string', description: 'Only on 500 errors: quote it when reporting a problem' }
              }
            }
          }
        },
        Salary: {
          type: 'object',
          nullable: true,
          properties: { min: { type: 'integer', minimum: 0 }, max: { type: 'integer', minimum: 0 }, currency: { type: 'string', enum: CURRENCIES } }
        },
        JobSummary: {
          type: 'object',
          properties: {
            id: objectId,
            title: { type: 'string', example: 'Backend Developer (Node.js)' },
            company: { type: 'string', example: 'Northwind Labs' },
            location: { type: 'string', example: 'Bengaluru' },
            type: { type: 'string', enum: JOB_TYPES },
            skills: { type: 'array', items: { type: 'string' }, example: ['node.js', 'express', 'mongodb'] },
            salary: ref('Salary'),
            status: { type: 'string', enum: ['open', 'closed'] },
            postedAt: { type: 'string', format: 'date-time' },
            closedAt: { type: 'string', format: 'date-time' },
            summary: { type: 'string', description: 'First ~200 characters of the description' },
            relevance: { type: 'number', description: 'Text-search score (only with `search`)' }
          }
        },
        Job: {
          allOf: [ref('JobSummary'), { type: 'object', properties: { description: { type: 'string' } } }]
        },
        RecommendedJob: {
          allOf: [ref('JobSummary'), {
            type: 'object',
            properties: {
              match: {
                type: 'object',
                properties: {
                  score: { type: 'number', minimum: 0, maximum: 1, example: 0.75, description: 'Share of the job’s skills you have' },
                  matched: { type: 'array', items: { type: 'string' } },
                  missing: { type: 'array', items: { type: 'string' } }
                }
              }
            }
          }]
        },
        PageMeta: {
          type: 'object',
          properties: {
            page: { type: 'integer', example: 1 },
            limit: { type: 'integer', example: 10 },
            total: { type: 'integer', example: 23 },
            totalPages: { type: 'integer', example: 3 },
            hasNextPage: { type: 'boolean' },
            hasPrevPage: { type: 'boolean' }
          }
        },
        Applicant: {
          type: 'object',
          properties: {
            id: objectId,
            name: { type: 'string', example: 'Arjun Mehta' },
            email: { type: 'string', format: 'email' },
            headline: { type: 'string', example: 'Node.js developer' },
            location: { type: 'string', example: 'Bengaluru' },
            skills: { type: 'array', items: { type: 'string' } },
            savedJobCount: { type: 'integer' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' }
          }
        },
        AuthResponse: {
          type: 'object',
          properties: {
            token: { type: 'string', description: 'JWT for the Authorization header' },
            tokenType: { type: 'string', example: 'Bearer' },
            expiresIn: { type: 'integer', description: 'Seconds until the token expires', example: 86400 },
            applicant: ref('Applicant')
          }
        },
        Application: {
          type: 'object',
          properties: {
            id: objectId,
            job: {
              type: 'object',
              nullable: true,
              properties: { id: objectId, title: { type: 'string' }, company: { type: 'string' }, location: { type: 'string' }, status: { type: 'string', enum: ['open', 'closed'] } }
            },
            status: { type: 'string', enum: APPLICATION_STATUSES },
            history: { type: 'array', items: { type: 'object', properties: { status: { type: 'string', enum: APPLICATION_STATUSES }, at: { type: 'string', format: 'date-time' } } } },
            resume: { type: 'object', properties: { filename: { type: 'string' }, size: { type: 'integer', description: 'Bytes' } } },
            coverLetter: { type: 'string' },
            appliedAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' }
          }
        }
      }
    },
    paths: {
      '/api': {
        get: {
          tags: ['Meta'],
          summary: 'API name, version and where the docs are',
          responses: { 200: { description: 'API index', content: { 'application/json': { example: { name: 'HireHub API', version: '1.0.0', docs: '/api-docs' } } } } }
        }
      },
      '/api/auth/register': {
        post: {
          tags: ['Auth'],
          summary: 'Create an applicant account',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['name', 'email', 'password'],
                  properties: {
                    name: { type: 'string', minLength: 2, maxLength: 80 },
                    email: { type: 'string', format: 'email' },
                    password: { type: 'string', minLength: 8, description: '8 characters to 72 bytes' },
                    skills: { oneOf: [{ type: 'array', items: { type: 'string' }, maxItems: 30 }, { type: 'string', description: 'Comma-separated' }] }
                  }
                },
                example: { name: 'Neha Gupta', email: 'neha@example.com', password: 'correct-horse-42', skills: ['Node.js', 'MongoDB', 'Git'] }
              }
            }
          },
          responses: {
            201: { description: 'Account created; you are logged in', content: { 'application/json': { schema: ref('AuthResponse') } } },
            400: { $ref: '#/components/responses/BadRequest' },
            409: errorResponse('Email already registered', 'CONFLICT', 'An account with this email already exists. Log in instead')
          }
        }
      },
      '/api/auth/login': {
        post: {
          tags: ['Auth'],
          summary: 'Log in and get a token',
          description: 'Five failed attempts for one email (or 30 from one address) within 15 minutes lock logins with 429.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string' } } },
                example: { email: 'applicant@hirehub.demo', password: 'Applicant#2026' }
              }
            }
          },
          responses: {
            200: { description: 'Logged in', content: { 'application/json': { schema: ref('AuthResponse') } } },
            400: { $ref: '#/components/responses/BadRequest' },
            401: errorResponse('Wrong email or password (one message for both)', 'UNAUTHORIZED', 'Invalid email or password'),
            429: { $ref: '#/components/responses/TooManyRequests' }
          }
        }
      },
      '/api/jobs': {
        get: {
          tags: ['Jobs'],
          summary: 'Search open jobs',
          description: 'Only open jobs. With `search`, results are sorted by relevance (title matches count 5×); otherwise newest first.',
          parameters: [
            { name: 'search', in: 'query', schema: { type: 'string', maxLength: 100 }, description: 'Words to find in the title or description', example: 'node developer' },
            { name: 'location', in: 'query', schema: { type: 'string', maxLength: 100 }, description: 'Location contains this text (any case)', example: 'Bengaluru' },
            { name: 'skills', in: 'query', schema: { type: 'string' }, description: 'Comma-separated; the job must ask for all of them', example: 'node.js,mongodb' },
            { name: 'type', in: 'query', schema: { type: 'string', enum: JOB_TYPES } },
            ...pageParams
          ],
          responses: {
            200: {
              description: 'One page of jobs',
              content: { 'application/json': { schema: { allOf: [{ type: 'object', properties: { data: { type: 'array', items: ref('JobSummary') } } }, ref('PageMeta')] } } }
            },
            400: { $ref: '#/components/responses/BadRequest' }
          }
        }
      },
      '/api/jobs/recommended': {
        get: {
          tags: ['Jobs'],
          summary: 'Open jobs that best match your skills',
          description: 'Top matches by share of the job’s skills you have, newest first on ties. Jobs you already applied for are left out. Kept with a min-heap: O(n log k).',
          security: bearer,
          parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 20, default: 10 } }],
          responses: {
            200: {
              description: 'Best matches first (empty, with a message, if your profile has no skills)',
              content: { 'application/json': { schema: { type: 'object', properties: { data: { type: 'array', items: ref('RecommendedJob') }, message: { type: 'string' } } } } }
            },
            400: { $ref: '#/components/responses/BadRequest' },
            401: { $ref: '#/components/responses/Unauthorized' }
          }
        }
      },
      '/api/jobs/{id}': {
        get: {
          tags: ['Jobs'],
          summary: 'One job, with its full description',
          description: 'Closed jobs are returned too, with `status: "closed"`.',
          parameters: [jobIdParam],
          responses: {
            200: { description: 'The job', content: { 'application/json': { schema: { type: 'object', properties: { data: ref('Job') } } } } },
            400: { $ref: '#/components/responses/BadRequest' },
            404: { $ref: '#/components/responses/NotFound' }
          }
        }
      },
      '/api/jobs/{id}/save': {
        post: {
          tags: ['Jobs'],
          summary: 'Save a job',
          description: 'Idempotent: saving an already saved job answers 200. Up to 200 saved jobs.',
          security: bearer,
          parameters: [jobIdParam],
          responses: {
            201: { description: 'Saved', content: { 'application/json': { schema: { type: 'object', properties: { data: { type: 'object', properties: { jobId: objectId, saved: { type: 'boolean' } } } } } } } },
            200: { description: 'Was already saved' },
            401: { $ref: '#/components/responses/Unauthorized' },
            404: { $ref: '#/components/responses/NotFound' },
            409: errorResponse('Saved-jobs limit reached', 'CONFLICT', 'You can save up to 200 jobs. Remove one first')
          }
        },
        delete: {
          tags: ['Jobs'],
          summary: 'Remove a saved job',
          security: bearer,
          parameters: [jobIdParam],
          responses: { 204: { description: 'Removed (or was not saved)' }, 401: { $ref: '#/components/responses/Unauthorized' } }
        }
      },
      '/api/jobs/{id}/apply': {
        post: {
          tags: ['Applications'],
          summary: 'Apply with a PDF résumé',
          description: 'Sends a confirmation email and notifies the recruiter live. One application per job.',
          security: bearer,
          parameters: [jobIdParam],
          requestBody: {
            required: true,
            content: {
              'multipart/form-data': {
                schema: {
                  type: 'object',
                  required: ['resume'],
                  properties: {
                    resume: { type: 'string', format: 'binary', description: 'PDF, at most 2 MB' },
                    coverLetter: { type: 'string', maxLength: 3000 }
                  }
                }
              }
            }
          },
          responses: {
            201: { description: 'Application created', content: { 'application/json': { schema: { type: 'object', properties: { data: ref('Application') } } } } },
            400: errorResponse('No résumé, or not a PDF', 'BAD_REQUEST', 'The résumé is not a valid PDF file'),
            401: { $ref: '#/components/responses/Unauthorized' },
            404: { $ref: '#/components/responses/NotFound' },
            409: { $ref: '#/components/responses/Conflict' },
            413: errorResponse('Résumé over 2 MB', 'PAYLOAD_TOO_LARGE', 'The résumé must be 2 MB or smaller')
          }
        }
      },
      '/api/applications/me': {
        get: {
          tags: ['Applications'],
          summary: 'Your applications, newest first',
          security: bearer,
          parameters: [{ name: 'status', in: 'query', schema: { type: 'string', enum: APPLICATION_STATUSES } }, ...pageParams],
          responses: {
            200: { description: 'One page of applications', content: { 'application/json': { schema: { allOf: [{ type: 'object', properties: { data: { type: 'array', items: ref('Application') } } }, ref('PageMeta')] } } } },
            400: { $ref: '#/components/responses/BadRequest' },
            401: { $ref: '#/components/responses/Unauthorized' }
          }
        }
      },
      '/api/applications/{id}': {
        get: {
          tags: ['Applications'],
          summary: 'One of your applications, with its status history',
          security: bearer,
          parameters: [{ name: 'id', in: 'path', required: true, schema: objectId, description: 'Application id' }],
          responses: {
            200: { description: 'The application', content: { 'application/json': { schema: { type: 'object', properties: { data: ref('Application') } } } } },
            400: { $ref: '#/components/responses/BadRequest' },
            401: { $ref: '#/components/responses/Unauthorized' },
            404: errorResponse('Not found, or not yours', 'NOT_FOUND', 'Application not found')
          }
        }
      },
      '/api/applicants/me': {
        get: {
          tags: ['Profile'],
          summary: 'Your profile',
          security: bearer,
          responses: { 200: { description: 'Your profile', content: { 'application/json': { schema: { type: 'object', properties: { data: ref('Applicant') } } } } }, 401: { $ref: '#/components/responses/Unauthorized' } }
        },
        patch: {
          tags: ['Profile'],
          summary: 'Update your profile and skills',
          description: 'Only `name`, `headline`, `location` and `skills` can change. Skills are stored lower-case and without duplicates.',
          security: bearer,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  minProperties: 1,
                  properties: {
                    name: { type: 'string', minLength: 2, maxLength: 80 },
                    headline: { type: 'string', maxLength: 120 },
                    location: { type: 'string', maxLength: 100 },
                    skills: { oneOf: [{ type: 'array', items: { type: 'string' }, maxItems: 30 }, { type: 'string', description: 'Comma-separated' }] }
                  }
                },
                example: { headline: 'Backend developer', skills: ['Node.js', 'Express', 'MongoDB', 'REST API'] }
              }
            }
          },
          responses: {
            200: { description: 'Updated profile', content: { 'application/json': { schema: { type: 'object', properties: { data: ref('Applicant') } } } } },
            400: { $ref: '#/components/responses/BadRequest' },
            401: { $ref: '#/components/responses/Unauthorized' }
          }
        }
      },
      '/api/applicants/me/saved-jobs': {
        get: {
          tags: ['Profile'],
          summary: 'Your saved jobs, most recently saved first',
          security: bearer,
          responses: {
            200: { description: 'Saved jobs', content: { 'application/json': { schema: { type: 'object', properties: { data: { type: 'array', items: ref('JobSummary') }, total: { type: 'integer' } } } } } },
            401: { $ref: '#/components/responses/Unauthorized' }
          }
        }
      }
    }
  };
}
