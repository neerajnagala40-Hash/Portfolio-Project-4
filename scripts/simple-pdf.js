// Builds a small, valid one-page PDF from lines of text, with no library.
// Used by the seed script (sample résumés) and the upload tests, so neither
// needs binary fixture files in the repo.
function escapePdfText(text) {
  return String(text).replace(/[\\()]/g, function escapeChar(char) { return '\\' + char; }).replace(/[^\x20-\x7e]/g, '?');
}

export function makePdf(lines) {
  const content = ['BT', '/F1 12 Tf', '14 TL', '72 760 Td']
    .concat(lines.map(function toLine(line) { return `(${escapePdfText(line)}) Tj T*`; }))
    .concat(['ET'])
    .join('\n');

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach(function addObject(body, index) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map(function entry(offset) { return `${String(offset).padStart(10, '0')} 00000 n \n`; }).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}
