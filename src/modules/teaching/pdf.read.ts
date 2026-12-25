import { AppError, ErrorCode } from '../../common/errors/index.js';
import type { DocumentBlock } from './exam-list.read.js';

/**
 * A PDF allocation as the paragraphs and table rows a Word document gives (DocumentBlock), so
 * the same reader takes both. A PDF keeps only where each piece of text sits, so the rows are
 * rebuilt from the page: a line naming the columns ("UNIT CODE | UNIT NAME | L | P | C.F |
 * LECTURER | CONTACT") is a heading row, and the lines below it are split at its columns. Text
 * wrapped onto the next line of a cell ("Fundamentals of" / "Nursing Practice I", a lecturer's
 * "(PT)") joins the row above; a line running across the columns is a heading ("BACHELOR OF
 * SCIENCE IN NURSING Y1S2 (114 STUDENTS)"), and its own wrapped lines join it. The letterhead
 * and "Page 1 of 3" footers are left out.
 *
 * The same way of rebuilding rows reads a PDF in the Generator (documentTables.ts there).
 */

/** A piece of text on a page: where it starts, how wide and how big it is. y grows up the page. */
export interface PdfItem {
  page: number;
  x: number;
  y: number;
  width: number;
  size: number;
  text: string;
}

interface Line { page: number; y: number; size: number; items: PdfItem[] }
interface Cell { x0: number; x1: number; text: string }

const MAX_PAGES = 80;
const PAGE_FOOTER = /^page\s+\d+\s+(of\s+\d+)?$/i;

/** Joins pieces left to right, with a space only where there is a gap. */
function joinPieces(items: PdfItem[]): string {
  let out = '';
  let end = -Infinity;
  for (const it of items) {
    const text = it.text.trim();
    if (!text) continue;
    out += out && it.x - end > 0.15 * it.size ? ` ${text}` : text;
    end = it.x + it.width;
  }
  return out;
}

/** The cells of a line: pieces closer than half a letter's height are one cell. */
function lineCells(items: PdfItem[]): Cell[] {
  const groups: PdfItem[][] = [];
  let end = -Infinity;
  for (const it of items) {
    const last = groups[groups.length - 1];
    if (last && it.x - end <= 0.5 * it.size) last.push(it);
    else groups.push([it]);
    end = Math.max(end, it.x + it.width);
  }
  return groups.map((g) => ({ x0: g[0]?.x ?? 0, x1: Math.max(...g.map((i) => i.x + i.width)), text: joinPieces(g) }));
}

/** The text as lines, page by page and top to bottom, without the running letterhead, footer and page numbers. */
function pdfLines(items: PdfItem[]): Line[] {
  const byPage = new Map<number, PdfItem[]>();
  for (const it of items) {
    if (!it.text.trim()) continue;
    const list = byPage.get(it.page) ?? [];
    list.push(it);
    byPage.set(it.page, list);
  }
  const pages = [...byPage.entries()].sort((a, b) => a[0] - b[0]).map(([page, list]) => {
    const lines: Line[] = [];
    for (const it of [...list].sort((a, b) => b.y - a.y || a.x - b.x)) {
      const line = lines[lines.length - 1];
      if (line && Math.abs(line.y - it.y) <= 0.4 * Math.max(line.size, it.size)) line.items.push(it);
      else lines.push({ page, y: it.y, size: it.size, items: [it] });
    }
    lines.forEach((l) => l.items.sort((a, b) => a.x - b.x));
    return lines;
  });
  // A line among the first or last three of a page, repeated at the same height on most pages, is the letterhead or footer.
  const edge = (lines: Line[]) => [...lines.slice(0, 3), ...lines.slice(-3)];
  const key = (l: Line) => `${Math.round(l.y / 2)}|${joinPieces(l.items)}`;
  const seen = new Map<string, number>();
  for (const lines of pages) {
    for (const k of new Set(edge(lines).map(key))) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const repeated = (l: Line) => pages.length > 1 && (seen.get(key(l)) ?? 0) >= Math.max(2, pages.length / 2);
  return pages.flatMap((lines) => {
    const edges = new Set(edge(lines));
    return lines.filter((l) => !(edges.has(l) && repeated(l)) && !PAGE_FOOTER.test(joinPieces(l.items)));
  });
}

const COLUMN_WORDS: RegExp[] = [
  /^(unit|course)?\s*code$/i,
  /^(unit|course)$/i,
  /title|^(unit|course)\s*name$/i,
  /^(i\/)?l$/i,
  /^p(\/t)?$/i,
  /^c\.?\s?f\.?$/i,
  /lecturer/i,
  /phone|contact/i,
];

/** How many of the allocation's column names a line has: three or more make it a heading row. */
const namedColumns = (texts: string[]) => COLUMN_WORDS.filter((re) => texts.some((t) => re.test(t.trim()))).length;

/** A unit code ("CMCH 221", "MBIOC 360"): a line starting with one is a new row, however little else it has. */
const UNIT_CODE = /^[A-Za-z]{2,5}\s*-?\s*\d{2,5}\b/;

/** Starts a new heading rather than continuing one: a programme, a department or a class's year. */
const STARTS_HEADING = /^\W*(\d+\s*\.\s*)?(BACHELORS?|DIPLOMA|CERTIFICATE|MASTERS?|PHD|DOCTOR|POST\s*GRADUATE|DEPARTMENT\s+OF|SCHOOL\s+OF|YEAR\s+\d|GROUP\s+[A-Z])\b/i;

/** The paragraphs and table rows of a PDF's text pieces. */
export function pdfItemBlocks(items: PdfItem[]): DocumentBlock[] {
  const blocks: DocumentBlock[] = [];
  let bounds: number[] | null = null;
  // The last row, which a wrapped line of one of its cells joins; and a heading row, whose own wrapped lines ("UNIT" / "CODE") join it.
  let previous: { cells: string[]; page: number; y: number; filled: number } | null = null;
  // A row whose first cell is empty and sits a little above the code (a cell centred in a taller row): joins the row below.
  let pending: { cells: string[]; page: number; y: number } | null = null;
  // The last heading, which its wrapped lines join: they start at its left edge.
  type Paragraph = { block: { kind: 'p'; text: string }; page: number; y: number; x: number };
  let paragraph = null as Paragraph | null;
  const flush = () => {
    if (pending) blocks.push({ kind: 'row', cells: pending.cells });
    pending = null;
  };
  const merge = (into: string[], cells: string[], after: boolean) =>
    cells.forEach((t, i) => {
      if (!t) return;
      const [top, bottom] = after ? [into[i] ?? '', t] : [t, into[i] ?? ''];
      // A word broken at its hyphen ("Object-" / "Oriented") joins up again.
      into[i] = !top ? bottom : !bottom ? top : top.endsWith('-') ? `${top}${bottom}` : `${top} ${bottom}`;
    });
  const heading = (line: Line) => {
    const text = joinPieces(line.items);
    const x = line.items[0]?.x ?? 0;
    const p = paragraph;
    if (p && p.page === line.page && p.y - line.y <= 1.8 * line.size && Math.abs(p.x - x) <= line.size && !STARTS_HEADING.test(text)) {
      p.block.text = p.block.text.endsWith('-') ? `${p.block.text}${text}` : `${p.block.text} ${text}`;
      p.y = line.y;
      return;
    }
    const block = { kind: 'p' as const, text };
    blocks.push(block);
    paragraph = { block, page: line.page, y: line.y, x };
  };

  let lastPage = 0;
  for (const line of pdfLines(items)) {
    const firstOnPage = line.page !== lastPage;
    lastPage = line.page;
    const cells = lineCells(line.items);
    const texts = cells.map((c) => c.text);
    if (namedColumns(texts) >= 3) {
      bounds = cells.slice(1).map((c, i) => Math.max(((cells[i]?.x1 ?? c.x0) + c.x0) / 2, c.x0 - line.size));
      flush();
      blocks.push({ kind: 'row', cells: texts });
      previous = { cells: texts, page: line.page, y: line.y, filled: texts.length };
      paragraph = null;
      continue;
    }
    if (!bounds) {
      flush();
      heading(line);
      continue;
    }
    const edges = bounds;
    const columnAt = (x: number) => edges.filter((b) => x >= b).length;
    const crosses = line.items.some((it) => {
      const next = edges[columnAt(it.x)];
      return next !== undefined && it.x + it.width > next + 1.5 * it.size;
    });
    if (crosses) {
      flush();
      heading(line);
      previous = null;
      continue;
    }
    const pieces: PdfItem[][] = Array.from({ length: edges.length + 1 }, () => []);
    for (const it of line.items) pieces[columnAt(it.x)]?.push(it);
    const aligned = pieces.map(joinPieces);
    const filled = aligned.filter(Boolean).length;
    // Close below: the next line of the same cell, or the top of the next page when a row runs over it.
    const close = (above: { page: number; y: number } | null) =>
      !!above && ((above.page === line.page && above.y - line.y <= 1.8 * line.size) || (above.page === line.page - 1 && firstOnPage));
    if (close(previous) && previous && (!aligned[0] || (filled * 2 < previous.filled && !UNIT_CODE.test(aligned[0])))) {
      merge(previous.cells, aligned, true);
      previous.y = line.y;
      continue;
    }
    // A short line in the first column only, under a heading ("Y1S2 PATRICK KAMAU 0717…"), is more of it.
    if (filled === 1 && aligned[0] && paragraph && !previous && paragraph.page === line.page && paragraph.y - line.y <= 1.8 * line.size) {
      flush();
      heading(line);
      continue;
    }
    if (aligned[0] && pending && close(pending)) {
      merge(aligned, pending.cells, false);
      pending = null;
    }
    flush();
    if (!aligned[0] && filled >= 2) {
      pending = { cells: aligned, page: line.page, y: line.y };
      previous = null;
      continue;
    }
    blocks.push({ kind: 'row', cells: aligned });
    previous = filled >= 2 ? { cells: aligned, page: line.page, y: line.y, filled } : null;
    paragraph = null;
  }
  flush();
  return blocks;
}

const NOT_READABLE = 'This PDF could not be read. Upload the Word version of the same document instead.';

/** The text pieces of a PDF, read with Mozilla's PDF reader. 422 when it isn't a PDF with text. */
export async function pdfItems(file: Buffer): Promise<PdfItem[]> {
  const { getDocument, VerbosityLevel } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({
    data: new Uint8Array(file),
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: VerbosityLevel.ERRORS,
  });
  let doc;
  try {
    doc = await task.promise;
  } catch (error) {
    if ((error as { name?: string }).name === 'PasswordException') {
      throw new AppError(422, ErrorCode.VALIDATION_FAILED, 'This PDF is locked with a password. Remove the password, or upload the Word version instead.');
    }
    throw new AppError(422, ErrorCode.VALIDATION_FAILED, NOT_READABLE);
  }
  try {
    if (doc.numPages > MAX_PAGES) {
      throw new AppError(422, ErrorCode.VALIDATION_FAILED, `This PDF has more than ${MAX_PAGES} pages. Upload the allocation pages only.`);
    }
    const items: PdfItem[] = [];
    for (let page = 1; page <= doc.numPages; page++) {
      const content = await (await doc.getPage(page)).getTextContent();
      for (const it of content.items) {
        if (!('str' in it) || !it.str.trim()) continue;
        const [, , c = 0, d = 0, x = 0, y = 0] = it.transform as number[];
        items.push({ page, x, y, width: it.width, size: Math.hypot(c, d) || it.height || 10, text: it.str });
      }
    }
    if (items.length === 0) {
      throw new AppError(422, ErrorCode.VALIDATION_FAILED, 'This PDF has no text to read: it is probably a scan. Upload the Word version instead.');
    }
    return items;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(422, ErrorCode.VALIDATION_FAILED, NOT_READABLE);
  } finally {
    void task.destroy();
  }
}

/** A PDF file: it starts with "%PDF". */
export const isPdf = (file: Buffer): boolean => file.subarray(0, 1024).includes('%PDF-');

/** A PDF allocation as paragraphs and table rows. */
export async function pdfBlocks(file: Buffer): Promise<DocumentBlock[]> {
  return pdfItemBlocks(await pdfItems(file));
}
