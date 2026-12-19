// Swagger UI at /api-docs and the raw spec at /api-docs.json.
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { buildOpenApiSpec } from '../docs/openapi.js';
import { cspFor } from '../middleware/security-headers.js';

export function createDocsRouter() {
  const router = express.Router();
  const spec = buildOpenApiSpec();

  router.get('/api-docs.json', function serveSpec(req, res) {
    res.json(spec);
  });

  // Swagger UI's page has inline <style> blocks, so this one route allows
  // inline styles. Scripts stay 'self' only (Swagger's are served from here).
  router.use('/api-docs', function relaxStyles(req, res, next) {
    res.setHeader('Content-Security-Policy', cspFor({ 'style-src': "'self' 'unsafe-inline'" }));
    next();
  }, swaggerUi.serve, swaggerUi.setup(spec, {
    customSiteTitle: 'HireHub API docs',
    swaggerOptions: {
      // Keeps the pasted token across page reloads while trying the API.
      persistAuthorization: true,
      // Swagger UI would otherwise send the spec to an external validator (blocked by our CSP anyway).
      validatorUrl: null,
      tryItOutEnabled: true
    }
  }));

  return router;
}
