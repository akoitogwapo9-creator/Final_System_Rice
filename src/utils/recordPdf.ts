// A small PDF writer for one-record forms: A4 pages, Helvetica text, a label and a value on each row.
const PAGE = { width: 595, height: 842, margin: 50, bottom: 70 };
const LABEL = 170;

/** PDF text uses one byte per character. Latin letters such as ñ fit, anything else becomes a question mark. */
const PUNCTUATION: Record<string, string> = { '–': '-', '—': '-', '‘': "'", '’': "'", '“': '"', '”': '"', '•': '-', '\u00a0': ' ' };
const plain = (value: string) => [...value.normalize('NFC')].map((letter) => PUNCTUATION[letter] ?? (letter.charCodeAt(0) > 255 || letter.length > 1 ? '?' : letter)).join('').replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ').trim();
const escape = (value: string) => value.replace(/[\\()]/g, '\\$&');

export function wrap(value: string, limit: number) {
  const lines: string[] = [];
  let line = '';
  for (let word of plain(value).split(/\s+/)) {
    while (word.length > limit) { if (line) { lines.push(line); line = ''; } lines.push(word.slice(0, limit)); word = word.slice(limit); }
    if (line && line.length + word.length + 1 > limit) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word;
  }
  return line || !lines.length ? [...lines, line] : lines;
}

export function recordPdf({ heading, title, rows, signatories, footer }: { heading: string[]; title: string; rows: [string, string][]; signatories: string[]; footer: string }) {
  const pages: string[][] = [[]];
  let y = PAGE.height - PAGE.margin;
  const text = (value: string, x: number, size: number, bold = false) => pages.at(-1)!.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${escape(plain(value))}) Tj ET`);
  const rule = (x1: number, x2: number) => pages.at(-1)!.push(`0.7 w ${x1} ${y} m ${x2} ${y} l S`);
  const room = (height: number) => { if (y - height < PAGE.bottom) { pages.push([]); y = PAGE.height - PAGE.margin; } };

  for (const line of heading) { text(line, PAGE.margin, 10); y -= 14; }
  y -= 12;
  text(title, PAGE.margin, 16, true);
  y -= 14;
  rule(PAGE.margin, PAGE.width - PAGE.margin);
  y -= 18;
  for (const [label, value] of rows) {
    const [names, values] = [wrap(label, 27), wrap(value || 'Not recorded', 46)];
    const height = Math.max(names.length, values.length) * 13;
    room(height + 8);
    const top = y;
    for (const line of names) { text(line, PAGE.margin, 10, true); y -= 13; }
    y = top;
    for (const line of values) { text(line, PAGE.margin + LABEL, 10); y -= 13; }
    y = top - height - 3;
  }
  if (signatories.length) {
    room(70);
    y -= 50;
    const width = (PAGE.width - 2 * PAGE.margin) / signatories.length;
    signatories.forEach((name, index) => { const x = PAGE.margin + index * width; rule(x, x + width - 20); y -= 13; text(name, x, 9); y += 13; });
  }
  y = 40;
  pages.forEach((page, index) => page.push(`BT /F1 8 Tf ${PAGE.margin} ${y} Td (${escape(plain(`${footer}  Page ${index + 1} of ${pages.length}`))}) Tj ET`));

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${5 + index * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    ...pages.flatMap((page, index) => { const content = page.join('\n'); return [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + index * 2} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`]; })
  ];
  let file = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => { const offset = file.length; file += `${index + 1} 0 obj\n${object}\nendobj\n`; return offset; });
  const start = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Uint8Array.from(file, (letter) => letter.charCodeAt(0));
}
