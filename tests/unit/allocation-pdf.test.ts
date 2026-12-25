import { describe, expect, it } from 'vitest';
import { readAllocation } from '../../src/modules/teaching/allocation.read.js';
import { isPdf, pdfItemBlocks, type PdfItem } from '../../src/modules/teaching/pdf.read.js';

/** A one-page PDF with each text at its place (x, y from the bottom left, 10 pt Helvetica). */
function pdfOf(texts: Array<[number, number, string]>): Buffer {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`);
  const stream = texts.map(([x, y, t]) => `BT /F1 10 Tf ${x} ${y} Td (${esc(t)}) Tj ET`).join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const HEADING: Array<[number, string]> = [[40, 'UNIT CODE'], [110, 'UNIT NAME'], [300, 'L'], [330, 'P'], [360, 'C.F'], [400, 'LECTURER'], [500, 'CONTACT']];
const row = (y: number, cells: string[]): Array<[number, number, string]> =>
  cells.map((t, i) => [HEADING[i]![0], y, t] as [number, number, string]).filter(([, , t]) => t);

describe('allocation documents as PDF', () => {
  it('reads a PDF allocation as the Word document would be read', async () => {
    const file = pdfOf([
      [200, 760, 'DEPARTMENT OF NURSING'],
      [40, 730, 'BACHELOR OF SCIENCE IN NURSING Y1S2 (40 STUDENTS)'],
      ...HEADING.map(([x, t]) => [x, 710, t] as [number, number, string]),
      ...row(696, ['NURS 121', 'Human Anatomy and', '45', '15', '3', 'Jane Wanjiru (FT)', '0700000001']),
      [110, 684, 'Physiology'],
      ...row(670, ['NURS 122', 'Fundamentals of Nursing', '60', '15', '4', 'Peter Otieno', '0700000002']),
      [400, 658, '(PT)'],
      // A last row with only its code and title still starts its own row.
      ...row(644, ['NURS 160', 'Clinical attachment']),
      [280, 40, 'Page 1 of 1'],
    ]);
    expect(isPdf(file)).toBe(true);
    const doc = await readAllocation(file);
    expect(doc.department).toBe('DEPARTMENT OF NURSING');
    expect(doc.cohorts).toHaveLength(1);
    expect(doc.cohorts[0]).toMatchObject({ year: 1, semester: 2, students: 40 });
    expect(doc.rows.map((r) => [r.code, r.title, r.lecture, r.practical, r.cf, r.lecturer?.fullName ?? null])).toEqual([
      ['NURS 121', 'Human Anatomy and Physiology', 45, 15, 3, 'Jane Wanjiru'],
      ['NURS 122', 'Fundamentals of Nursing', 60, 15, 4, 'Peter Otieno'],
      ['NURS 160', 'Clinical attachment', null, null, null, null],
    ]);
    expect(doc.rows[1]!.lecturer?.employmentType).toBe('part_time');
  });

  it('says plainly when a PDF cannot be read or has no text', async () => {
    const broken = readAllocation(Buffer.from('%PDF-1.4\nnot really a pdf'));
    await expect(broken).rejects.toMatchObject({ statusCode: 422 });
    await expect(broken).rejects.toThrow(/could not be read|no text/i);
    const empty = readAllocation(pdfOf([]));
    await expect(empty).rejects.toMatchObject({ statusCode: 422 });
    await expect(empty).rejects.toThrow(/no text to read/i);
    await expect(readAllocation(Buffer.from('just some text'))).rejects.toThrow(/not a Word document \(\.docx\) or a PDF/);
  });

  it('joins a class heading that wraps onto the next line, and a heading row split over two lines', () => {
    const item = (x: number, y: number, text: string): PdfItem => ({ page: 1, x, y, width: text.length * 5, size: 10, text });
    const blocks = pdfItemBlocks([
      item(40, 740, 'BACHELOR OF SCIENCE CLINICAL MEDICINE Y1S2 LUCKY-0700000003, YVONNE-'),
      item(40, 727, '0700000004(69 STUDENTS)'),
      item(40, 700, 'UNIT'), item(110, 700, 'UNIT NAME'), item(300, 700, 'L'), item(330, 700, 'P'), item(360, 700, 'C.F'), item(400, 700, 'LECTURER'),
      item(40, 688, 'CODE'),
      item(40, 674, 'CMCH 121'), item(110, 674, 'Critical Thinking'), item(300, 674, '45'), item(330, 674, '0'), item(360, 674, '3'), item(400, 674, 'Humanities'),
    ]);
    expect(blocks).toEqual([
      { kind: 'p', text: 'BACHELOR OF SCIENCE CLINICAL MEDICINE Y1S2 LUCKY-0700000003, YVONNE-0700000004(69 STUDENTS)' },
      { kind: 'row', cells: ['UNIT CODE', 'UNIT NAME', 'L', 'P', 'C.F', 'LECTURER'] },
      { kind: 'row', cells: ['CMCH 121', 'Critical Thinking', '45', '0', '3', 'Humanities'] },
    ]);
  });
});
