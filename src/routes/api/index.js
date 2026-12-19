// Applicant REST API routes (JSON, JWT). Filled in from Phase 4.
import express from 'express';

const router = express.Router();

router.get('/', function apiIndex(req, res) {
  res.json({ name: 'HireHub API', docs: '/api-docs' });
});

export default router;
