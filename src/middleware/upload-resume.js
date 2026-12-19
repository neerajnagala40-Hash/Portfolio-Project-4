// Résumé upload (Multer). Memory storage: the file is held in RAM (≤ 2 MB)
// and streamed into GridFS by the controller, so nothing touches the server's
// disk (which Render wipes). Limits stop oversized or repeated uploads early.
import multer from 'multer';
import { BadRequestError } from '../errors/app-error.js';

export const MAX_RESUME_BYTES = 2 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_RESUME_BYTES, files: 1, fields: 5, fieldSize: 10_000, parts: 6 },
  fileFilter: function onlyPdf(req, file, callback) {
    // A first, cheap check on what the client claims; the real check is the
    // file's first bytes (below), because a name and a type can be faked.
    const looksLikePdf = file.mimetype === 'application/pdf' && /\.pdf$/i.test(file.originalname);
    callback(looksLikePdf ? null : new BadRequestError('The résumé must be a PDF file', [{ field: 'resume', message: 'Only .pdf files are accepted' }]), looksLikePdf);
  }
});

export const uploadResume = upload.single('resume');

// Every PDF starts with "%PDF-". Checking the bytes catches an .exe renamed to .pdf.
export function isPdf(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length > 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-';
}

// A safe download name: letters, digits, dot, dash and underscore only, so the
// name can't break the Content-Disposition header or carry a path.
// NFKD splits "é" into "e" + an accent mark; the marks are dropped, so "Résumé" → "Resume".
export function safeFilename(name) {
  const base = String(name || 'resume.pdf').split(/[/\\]/).pop().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100);
  const withName = base && base !== '.pdf' ? base : 'resume.pdf';
  return /\.pdf$/i.test(withName) ? withName : `${withName}.pdf`;
}
