// Recruiter portal routes (MVC, server-rendered). Filled in from Phase 3.
import express from 'express';

const router = express.Router();

router.get('/', function home(req, res) {
  res.render('pages/home', { title: 'HireHub' });
});

export default router;
