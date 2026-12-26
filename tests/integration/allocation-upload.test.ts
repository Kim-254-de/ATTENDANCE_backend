import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { parse } from 'dotenv';
import type { Express } from 'express';
import pg from 'pg';
import request from 'supertest';
import { Document, Packer, Paragraph, Table, TableCell, TableRow } from 'docx';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A department uploads its course allocation (Word) on the Teaching page,
 * against a real Postgres database with the Timetable Generator stubbed at
 * `fetch`: the document is read and reviewed, saved as the department's
 * courses, lecturers, units and groups, uploaded again to update it, and
 * another department lists the same unit and class for its own students.
 * Made-up people; the shapes are the Directorate's January-April 2027 ones.
 */
const TEST_DB = 'attendance_allocation_upload_test';
const realUrl = parse(fs.readFileSync(new URL('../../.env', import.meta.url)))['DATABASE_URL']!;
const adminUrl = new URL(realUrl); adminUrl.pathname = '/postgres';

const GENERATOR = 'https://generator.test.local';
process.env.GENERATOR_BASE_URL = GENERATOR;
process.env.GENERATOR_API_KEY = 'generator-key';

const TERM = 'term-2026-1';
const generator = {
  terms: [{ id: TERM, academic_year: '2026/2027', semester: 1, name: 'September - December 2026', published_version: null as number | null }],
  times: { published_version: null as number | null, classes: {} as Record<string, unknown[]> },
};

const realFetch = globalThis.fetch;
vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.startsWith(GENERATOR)) return realFetch(input, init);
  const headers = new Headers(init?.headers);
  if (headers.get('X-API-Key') !== 'generator-key') return new Response('{}', { status: 401 });
  const path = url.slice(GENERATOR.length);
  const json = (data: unknown) => new Response(JSON.stringify({ success: true, data }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  if (path === '/api/integrations/attendance/terms') return json(generator.terms);
  if (path === `/api/integrations/attendance/terms/${TERM}/times`) return json(generator.times);
  return new Response('{}', { status: 404 });
});

let app: Express;
let pool: pg.Pool;

interface Body<T = Record<string, unknown>> { data: T; error?: { code: string; message: string; details?: unknown } }
const body = <T = Record<string, unknown>>(res: request.Response) => res.body as Body<T>;
const uniq = (() => { let n = 0; return () => ++n; })();

async function makeOfficer(fullName: string, departmentId: string) {
  const n = uniq();
  const { rows: [u] } = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, role, status, email_verified_at)
     VALUES ($1, 'x', $2, 'DEPARTMENT', 'ACTIVE', NOW()) RETURNING id`,
    [`officer${n}@uni.ac.ke`, fullName]);
  await pool.query(`INSERT INTO department_profiles (user_id, department_id, title) VALUES ($1, $2, 'Dr.')`, [u!.id, departmentId]);
  const sessionId = randomUUID();
  await pool.query(
    `INSERT INTO auth_sessions (id, user_id, refresh_token_hash, expires_at) VALUES ($1, $2, 'x', NOW() + INTERVAL '1 hour')`,
    [sessionId, u!.id]);
  const { signAccessToken } = await import('../../src/modules/auth/auth.session.js');
  return `Bearer ${await signAccessToken({ userId: u!.id, sessionId, role: 'DEPARTMENT' })}`;
}

async function makeDepartment(name: string, code: string): Promise<string> {
  const { rows: [d] } = await pool.query<{ id: string }>(`INSERT INTO departments (name, code) VALUES ($1, $2) RETURNING id`, [name, code]);
  return d!.id;
}

const api = (auth: string) => ({
  get: (path: string) => request(app).get(`/api/v1/departments/teaching${path}`).set('Authorization', auth),
  post: (path: string, data?: object) => request(app).post(`/api/v1/departments/teaching${path}`).set('Authorization', auth).send(data),
  patch: (path: string, data?: object) => request(app).patch(`/api/v1/departments/teaching${path}`).set('Authorization', auth).send(data),
  put: (path: string, data?: object) => request(app).put(`/api/v1/departments/teaching${path}`).set('Authorization', auth).send(data),
  delete: (path: string) => request(app).delete(`/api/v1/departments/teaching${path}`).set('Authorization', auth),
});


const HEAD = ['Course code', 'Course Title', 'L', 'P', 'CF', 'LECTURER', 'PHONE.NO'];

/** A .docx of headings and tables: a string is a paragraph, an array of rows a table. */
async function allocation(parts: Array<string | string[][]>): Promise<string> {
  const cell = (text: string) => new TableCell({ children: [new Paragraph(text)] });
  const doc = new Document({
    sections: [{
      children: parts.map((part) => (typeof part === 'string'
        ? new Paragraph(part)
        : new Table({ rows: part.map((r) => new TableRow({ children: r.map(cell) })) }))),
    }],
  });
  return (await Packer.toBuffer(doc)).toString('base64');
}

const computing = (withDiscrete: boolean) => allocation([
  'DEPARTMENT OF COMPUTER SCIENCE AND ICT',
  'BACHELOR OF SCIENCE IN COMPUTER SCIENCE',
  [
    ['YEAR 1 SEMESTER 2- (80 Students) - Sam 0700000001'],
    HEAD,
    ['COSC 120', 'Fundamentals of Computer Programming', '30', '30', '3.0', 'Dr. Amos Test (PT)', '0700000002'],
    ...(withDiscrete ? [['COSC 102', 'Discrete Structures', '45', '0', '3.0', 'Bea Example (FT)', '0700000003']] : []),
    ['COSC 281', 'Industrial Attachment I (INTERNAL)', '0', '120', '3.0', 'Co-ordination'],
  ],
  'SERVICING FOR OTHER DEPARTMENTS',
  '1.DEPARTMENT OF BUSINESS',
  [
    ['BACHELOR OF COMMERCE Y1S2 (75 STUDENTS) SEPT 2026 INTAKE 0700000007-Rep'],
    HEAD,
    ['COSC 103', 'Introduction to ICT skills', '30', '15', '3.0', 'Cy Sample (FT)', '0700000006'],
    [''],
    ['BACHELOR OF PROCUREMENT & LOGISTICS MANAGEMENT Y1S2(80-STUDENTS) SEPT 2026'],
    HEAD,
    ['COSC 103', 'Introduction to ICT skills', '45', '0', '3.0', 'Cy Sample (FT)', '0700000006'],
    [''],
    ['BACHELOR OF SCIENCE IN AGRICULTURAL EDUCATION AND EXTENSION Y1S2 SEPTEMBER 2026 INTAKE (820 STUDENTS)'],
    ['Group A: Rep 0700000009 (410-STUDENTS)'],
    ['Group B: (410-STUDENTS)'],
    ['COMMON UNITS'],
    HEAD,
    ['COSC 103 Group A', 'Introduction to ICT Skills', '30', '30', '3.0', 'Bea Example (FT)', '0700000003'],
    ['COSC 103 Group B', 'Introduction to ICT Skills', '30', '30', '3.0', 'DECIA', ''],
  ],
]);

interface Review {
  department: string;
  courses: Array<{ key: string; programme: string; programmeName: string; year: number | null; semester: number | null; subClass: string; students: number | null; mode: string; servicing: string | null }>;
  lecturers: Array<{ key: string; title: string; fullName: string; employmentType: 'full_time' | 'part_time'; phone: string; existingId: string | null }>;
  units: Array<{ code: string; title: string; weeklyHours: number; classLength: number; roomType: string; groups: Array<{ label: string; lecturerKey: string | null; lecturerNote: string; merged: boolean; members: Array<{ courseKey: string; students: number | null }> }> }>;
  skipped: Array<{ code: string }>;
  warnings: Array<{ code: string; message: string }>;
  removes: string[];
  keeps: string[];
  summary: { courses: number; units: number; groups: number; mergedGroups: number; newLecturers: number; mustFix: number };
}

interface BoardBody {
  courses: Array<{ id: string; label: string; students: number }>;
  units: Array<{ code: string; groups: Array<{ label: string; students: number; lecturer: string | null; lecturerNote: string }> }>;
  lecturers: Array<{ fullName: string; phone: string }>;
  problems: Array<{ code: string; message: string }>;
  notices: Array<{ code: string; message: string }>;
}

/** What the review gave, as the save takes it. */
const saveBody = (r: Review) => ({
  courses: r.courses.map((c) => ({ key: c.key, programme: c.programme, year: c.year ?? 1, semester: c.semester ?? 1, subClass: c.subClass, students: c.students ?? 1, mode: c.mode })),
  lecturers: r.lecturers.map((l) => ({ key: l.key, title: l.title, fullName: l.fullName, employmentType: l.employmentType, phone: l.phone })),
  units: r.units.map((u) => ({
    code: u.code, title: u.title, weeklyHours: u.weeklyHours, classLength: u.classLength, roomType: u.roomType,
    groups: u.groups.map((g) => ({ label: g.label, lecturerKey: g.lecturerKey, lecturerNote: g.lecturerNote, lectureHours: null, practicalHours: null, cfHours: null, members: g.members })),
  })),
});

let cs: ReturnType<typeof api>;
let biz: ReturnType<typeof api>;

beforeAll(async () => {
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${TEST_DB}`);
  await admin.end();

  const testUrl = new URL(realUrl); testUrl.pathname = `/${TEST_DB}`;
  process.env.DATABASE_URL = testUrl.toString();
  pool = new pg.Pool({ connectionString: testUrl.toString() });
  for (const f of fs.readdirSync(new URL('../../db/migrations/', import.meta.url)).sort()) {
    await pool.query(fs.readFileSync(new URL(`../../db/migrations/${f}`, import.meta.url), 'utf8'));
  }
  app = (await import('../../src/app.js')).createApp();
  cs = api(await makeOfficer('Dee Officer', await makeDepartment('Computer Science', 'DCOMP')));
  biz = api(await makeOfficer('Bo Officer', await makeDepartment('Business', 'DBUS')));
}, 60_000);

beforeEach(async () => {
  (await import('../../src/modules/teaching/teaching.service.js')).clearTermsCache();
});

afterAll(async () => {
  await pool.end();
  await (await import('../../src/db/database.js')).closeDatabase();
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await admin.end();
});

describe('a department uploads its allocation document', () => {
  let review: Review;

  it('refuses a file that is not a Word document', async () => {
    const res = await cs.post('/allocation/read', { file: Buffer.from('not a docx').toString('base64') });
    expect(res.status).toBe(422);
  });

  it('reads the document into classes, lecturers, units and groups, storing nothing', async () => {
    const res = await cs.post('/allocation/read', { file: await computing(true) });
    expect(res.status).toBe(200);
    review = body<Review>(res).data;
    expect(review.department).toBe('DEPARTMENT OF COMPUTER SCIENCE AND ICT');
    expect(review.courses.map((c) => [c.programme, c.year, c.semester, c.subClass, c.students])).toEqual([
      ['BACHELOR OF SCIENCE IN COMPUTER SCIENCE', 1, 2, '', 80],
      ['BACHELOR OF COMMERCE', 1, 2, '', 75],
      ['BACHELOR OF PROCUREMENT & LOGISTICS MANAGEMENT', 1, 2, '', 80],
      ['BACHELOR OF SCIENCE IN AGRICULTURAL EDUCATION AND EXTENSION', 1, 2, 'A', 410],
      ['BACHELOR OF SCIENCE IN AGRICULTURAL EDUCATION AND EXTENSION', 1, 2, 'B', 410],
    ]);
    const cosc103 = review.units.find((u) => u.code === 'COSC 103')!;
    expect(cosc103.groups.map((g) => [g.label, g.lecturerKey, g.lecturerNote, g.merged, g.members.length])).toEqual([
      ['C', 'cysample', '', true, 2],
      ['A', 'beaexample', '', false, 1],
      ['B', null, 'DECIA', false, 1],
    ]);
    expect(review.skipped.map((s) => s.code)).toEqual(['COSC 281']);
    expect(review.summary).toMatchObject({ courses: 5, units: 3, groups: 5, mergedGroups: 1, newLecturers: 3, mustFix: 0 });
    expect(body<BoardBody>(await cs.get('')).data.units).toEqual([]);
  });

  it('saves it as the department\'s teaching list, all at once', async () => {
    const res = await cs.post('/allocation', saveBody(review));
    expect(res.status).toBe(200);
    expect(body(res).data).toEqual({
      courses: { created: 5, updated: 0, removed: 0 },
      lecturers: { created: 3, reused: 0 },
      units: { created: 3, updated: 0, removed: 0, kept: [] },
      groups: 5,
    });
    const b = body<BoardBody>(await cs.get('')).data;
    const cosc103 = b.units.find((u) => u.code === 'COSC 103')!;
    // One class of Commerce and Procurement (same unit, same lecturer), sized for both.
    expect(cosc103.groups.map((g) => [g.label, g.students, g.lecturer])).toEqual([
      ['GR A', 410, 'Bea Example (FT)'],
      ['GR B', 410, null],
      ['GR C', 155, 'Cy Sample (FT)'],
    ]);
    expect(b.lecturers.map((l) => [l.fullName, l.phone])).toEqual([['Amos Test', '0700000002'], ['Bea Example', '0700000003'], ['Cy Sample', '0700000006']]);
    // Group B's lecturer is DECIA's to name: it says so, and doesn't hold up publishing.
    expect(cosc103.groups.find((g) => g.label === 'GR B')!.lecturerNote).toBe('DECIA');
    expect(b.problems).toEqual([]);
    expect(b.notices.map((p) => p.code)).toEqual(['no_staff_number', 'no_staff_number', 'no_staff_number']);
    // Lecturers' staff numbers can come later: the list publishes without them.
    expect((await cs.post('/publish')).status).toBe(200);
    expect((await cs.post('/reopen')).status).toBe(200);
  });

  it("keeps a course's \"choose one\" elective list on its place in the group, for the Generator", async () => {
    const withList = saveBody(review);
    const unit = withList.units.find((u) => u.code === 'COSC 103')!;
    unit.groups[0]!.members = unit.groups[0]!.members.map((m) => ({ ...m, elective: 'c1|option|PHYS|1' }));
    expect((await cs.post('/allocation', withList)).status).toBe(200);
    const kept = await pool.query<{ label: string; elective: string | null }>(
      `SELECT g.label, m.elective FROM teaching_group_members m JOIN teaching_groups g ON g.id = m.group_id
         JOIN teaching_units u ON u.id = g.unit_id WHERE u.code = 'COSC 103' ORDER BY g.label`,
    );
    // The upload's first group (C) has the list for both its classes; the other groups have none.
    expect(kept.rows.map((r) => [r.label, r.elective])).toEqual([
      ['GR A', null], ['GR B', null], ['GR C', 'c1|option|PHYS|1'], ['GR C', 'c1|option|PHYS|1'],
    ]);
  });

  it('updates the list in place when uploaded again, removing what the document no longer lists', async () => {
    const again = body<Review>(await cs.post('/allocation/read', { file: await computing(false) })).data;
    expect(again.removes).toEqual(['COSC 102']);
    expect(again.lecturers.filter((l) => l.existingId).map((l) => l.fullName)).toEqual(['Amos Test', 'Cy Sample', 'Bea Example']);
    const res = await cs.post('/allocation', saveBody(again));
    expect(body(res).data).toEqual({
      courses: { created: 0, updated: 5, removed: 0 },
      lecturers: { created: 0, reused: 3 },
      units: { created: 0, updated: 2, removed: 1, kept: [] },
      groups: 4,
    });
    expect(body<BoardBody>(await cs.get('')).data.units.map((u) => u.code)).toEqual(['COSC 103', 'COSC 120']);
  });

  it('lets another department list the same unit and class for its own students', async () => {
    const doc = await allocation([
      'DEPARTMENT OF BUSINESS',
      'BACHELOR OF COMMERCE',
      [['YEAR 1 SEMESTER 2 (75 Students)'], HEAD, ['COSC 103', 'Introduction to ICT skills', '30', '15', '3.0', 'Cy Sample (FT)', '0700000006']],
    ]);
    const r = body<Review>(await biz.post('/allocation/read', { file: doc })).data;
    const res = await biz.post('/allocation', saveBody(r));
    expect(res.status).toBe(200);
    const { rows } = await pool.query<{ code: string }>(
      `SELECT d.code FROM teaching_courses c JOIN departments d ON d.id = c.department_id
        WHERE c.programme = 'BACHELOR OF COMMERCE' AND c.year = 1 AND c.semester = 2 ORDER BY d.code`,
    );
    expect(rows.map((r) => r.code)).toEqual(['DBUS', 'DCOMP']);
    const units = await pool.query<{ code: string }>(
      `SELECT d.code FROM teaching_units u JOIN departments d ON d.id = u.department_id WHERE u.code_key = 'COSC103' ORDER BY d.code`,
    );
    expect(units.rows.map((r) => r.code)).toEqual(['DBUS', 'DCOMP']);
  });

  it('saves a document that leaves out numbers and years; the numbers are needed before publishing', async () => {
    const doc = await allocation([
      'DEPARTMENT OF BUSINESS',
      'BACHELOR OF COMMERCE',
      [['YEAR 2 SEMESTER 2 – Rep 0700000031'], HEAD, ['BCOM 201', 'Financial Accounting', '45', '0', '3.0', 'Dee Placeholder (FT)', '0700000008']],
      [['(MASTER OF BUSINESS ADMINISTRATION) 6 STUDENTS'], HEAD, ['MBAD 861', 'Computing for Management', '45', '0', '3.0', 'DECIA', '']],
    ]);
    const r = body<Review>(await biz.post('/allocation/read', { file: doc })).data;
    expect(r.courses.map((c) => [c.programme, c.year, c.semester, c.students, (c as { yearGuessed?: boolean }).yearGuessed ?? false])).toEqual([
      ['BACHELOR OF COMMERCE', 2, 2, null, false],
      // No year in the heading: year 1 of the term's semester, to check.
      ['MASTER OF BUSINESS ADMINISTRATION', 1, 1, 6, true],
    ]);
    // Exactly what the review gives, the missing number as 0.
    const body0 = saveBody(r);
    body0.courses = r.courses.map((c) => ({ key: c.key, programme: c.programme, year: c.year!, semester: c.semester!, subClass: c.subClass, students: c.students ?? 0, mode: c.mode }));
    const res = await biz.post('/allocation', body0);
    expect(res.status).toBe(200);
    const b = body<BoardBody>(await biz.get('')).data;
    // The missing number is listed, but doesn't hold up publishing (user's decision).
    expect(b.problems).toEqual([]);
    expect(b.notices.map((p) => p.message)).toContain('Give the number of students in BACHELOR OF COMMERCE Y2S2 on the Courses tab.');
    expect((await biz.post('/publish')).status).toBe(200);
    expect((await biz.post('/reopen')).status).toBe(200);
    const course = body<BoardBody>(await biz.get('')).data.courses.find((c) => c.label === 'BACHELOR OF COMMERCE Y2S2')!;
    expect((await biz.patch(`/courses/${course.id}`, { students: 40 })).status).toBe(200);
    expect(body<BoardBody>(await biz.get('')).data.notices.map((p) => p.code)).not.toContain('no_students');
  });

  it('saves two units under one code as two units, and updates both on a second upload', async () => {
    const doc = await allocation([
      'DEPARTMENT OF COMPUTER SCIENCE AND ICT',
      'DIPLOMA IN INFORMATION TECHNOLOGY',
      [
        ['YEAR 2 SEMESTER 1 – (3 Students)'], HEAD,
        ['DIIT 0275', 'Desktop Applications Development', '30', '30', '3.0', 'Pat Coder (FT)', '0700000040'],
        ['YEAR 2 SEMESTER 2 (5 Students)'], HEAD,
        ['DIIT 0275', 'Computerized Accounting', '30', '30', '3.0', 'Jo Ledger (FT)', '0700000041'],
      ],
    ]);
    const r = body<Review>(await cs.post('/allocation/read', { file: doc })).data;
    const save = () => cs.post('/allocation', { ...saveBody(r), units: saveBody(r).units.map((u, i) => ({ ...u, variant: (r.units[i] as { variant?: string }).variant })) });
    expect(body(await save()).data).toMatchObject({ units: { created: 2, updated: 0 } });
    expect(body(await save()).data).toMatchObject({ units: { created: 0, updated: 2, removed: 0 } });
    const units = body<BoardBody>(await cs.get('')).data.units.filter((u) => u.code === 'DIIT 0275');
    expect(units.map((u) => [(u as { title?: string }).title, u.groups[0]!.lecturer])).toEqual([
      ['Desktop Applications Development', 'Pat Coder (FT)'],
      ['Computerized Accounting', 'Jo Ledger (FT)'],
    ]);
  });

  it('refuses a save naming a class the upload does not have', async () => {
    const bad = saveBody(review);
    bad.units[0]!.groups[0]!.members = [{ courseKey: 'nope', students: null }];
    expect((await cs.post('/allocation', bad)).status).toBe(400);
  });

  it('removes the allocation: units, groups and classes, and lecturers who no longer teach anything', async () => {
    const r = body<Review>(await cs.post('/allocation/read', { file: await computing(true) })).data;
    expect((await cs.post('/allocation', saveBody(r))).status).toBe(200);
    // An exam paper still uses COSC 120: it stays.
    const { rows: [u] } = await pool.query<{ id: string; department_id: string }>(
      `SELECT u.id, u.department_id FROM teaching_units u JOIN departments d ON d.id = u.department_id WHERE d.code = 'DCOMP' AND u.code_key = 'COSC120'`,
    );
    const { rows: [paper] } = await pool.query<{ id: string }>(
      `INSERT INTO teaching_exam_papers (generator_term_id, department_id, title) VALUES ($1, $2, 'Programming') RETURNING id`,
      [TERM, u!.department_id],
    );
    await pool.query(`INSERT INTO teaching_exam_paper_units (paper_id, unit_id) VALUES ($1, $2)`, [paper!.id, u!.id]);

    expect((await cs.post('/publish')).status).toBe(200);
    const locked = await cs.delete('/allocation');
    expect(locked.status).toBe(409);
    expect(body(locked).error!.code).toBe('TEACHING_PUBLISHED');
    expect((await cs.post('/reopen')).status).toBe(200);

    const res = await cs.delete('/allocation?lecturers=1');
    expect(res.status).toBe(200);
    expect(body(res).data).toMatchObject({ units: 2, kept: ['COSC 120'] });
    const b = body<BoardBody>(await cs.get('')).data;
    expect(b.units.map((x) => x.code)).toEqual(['COSC 120']);
    // Amos teaches COSC 120, which stays; the others no longer teach anything here.
    expect(b.lecturers.map((l) => l.fullName)).toEqual(['Amos Test']);
    expect(b.courses.map((c) => c.label)).toEqual(['BACHELOR OF SCIENCE IN COMPUTER SCIENCE Y1S2']);
    await pool.query(`DELETE FROM teaching_exam_papers WHERE id = $1`, [paper!.id]);
  });
});

describe('a department uploads several allocation documents together', () => {
  let ed: ReturnType<typeof api>;
  const regular = () => allocation([
    'DEPARTMENT OF EDUCATION',
    'BACHELOR OF EDUCATION (ARTS)',
    [
      ['YEAR 1 SEMESTER 2 (120 Students)'], HEAD,
      ['EDFO 112', 'History of Education', '45', '0', '3.0', 'Ann Teacher (FT)', '0700000050'],
      ['EDCI 111', 'Introduction to Curriculum', '45', '0', '3.0', 'Ben Tutor (FT)', '0700000051'],
    ],
  ]);
  const odel = () => allocation([
    'DEPARTMENT OF EDUCATION (ODEL)',
    'BACHELOR OF EDUCATION (SCIENCE)',
    [
      ['YEAR 1 SEMESTER 2 (60 Students)'], HEAD,
      ['EDFO 112', 'History of Education', '45', '0', '3.0', 'Ann Teacher (FT)', '0700000050'],
      ['EDPS 140', 'Educational Psychology', '45', '0', '3.0', 'Cal Mentor (PT)', '0700000052'],
    ],
  ]);

  beforeAll(async () => {
    ed = api(await makeOfficer('Eve Officer', await makeDepartment('Education', 'DEDU')));
  });

  it('reads them as one allocation: the same unit and lecturer in both is one class', async () => {
    const res = await ed.post('/allocation/read', { files: [{ name: 'regular.docx', file: await regular() }, { name: 'odel.docx', file: await odel() }] });
    expect(res.status).toBe(200);
    const r = body<Review & { parts: Array<{ name: string; firstLine: number; lastLine: number; classes: number; rows: number }> }>(res).data;
    expect(r.parts).toEqual([
      { name: 'regular.docx', firstLine: 1, lastLine: 2, classes: 1, rows: 2 },
      { name: 'odel.docx', firstLine: 3, lastLine: 4, classes: 1, rows: 2 },
    ]);
    expect(r.department).toBe('DEPARTMENT OF EDUCATION · DEPARTMENT OF EDUCATION (ODEL)');
    expect(r.courses.map((c) => [c.programmeName, c.students])).toEqual([
      ['BACHELOR OF EDUCATION (ARTS)', 120],
      ['BACHELOR OF EDUCATION (SCIENCE)', 60],
    ]);
    expect(new Set(r.courses.map((c) => c.key)).size).toBe(2);
    expect(r.units.map((u) => u.code).sort()).toEqual(['EDCI 111', 'EDFO 112', 'EDPS 140']);
    const edfo = r.units.find((u) => u.code === 'EDFO 112')!;
    expect(edfo.groups.map((g) => [g.lecturerKey, g.merged, g.members.length])).toEqual([['annteacher', true, 2]]);

    const saved = await ed.post('/allocation', saveBody(r));
    expect(saved.status).toBe(200);
    expect(body(saved).data).toMatchObject({ courses: { created: 2 }, units: { created: 3 }, lecturers: { created: 3 } });
    const b = body<BoardBody>(await ed.get('')).data;
    expect(b.units.find((u) => u.code === 'EDFO 112')!.groups.map((g) => g.students)).toEqual([180]);
  });

  it('keeps what both list when they are uploaded again; one alone would remove the other\'s units', async () => {
    const both = body<Review>(await ed.post('/allocation/read', { files: [{ name: 'regular.docx', file: await regular() }, { name: 'odel.docx', file: await odel() }] })).data;
    expect(both.removes).toEqual([]);
    const one = body<Review>(await ed.post('/allocation/read', { files: [{ name: 'regular.docx', file: await regular() }] })).data;
    expect(one.removes).toEqual(['EDPS 140']);
  });

  it('names the document that cannot be read, and refuses the same document twice', async () => {
    const bad = await ed.post('/allocation/read', { files: [{ name: 'regular.docx', file: await regular() }, { name: 'notes.docx', file: Buffer.from('no').toString('base64') }] });
    expect(bad.status).toBe(422);
    expect(body(bad).error!.message).toMatch(/^notes\.docx: That is not a Word document/);
    const same = await regular();
    const twice = await ed.post('/allocation/read', { files: [{ name: 'a.docx', file: same }, { name: 'b.docx', file: same }] });
    expect(twice.status).toBe(422);
    expect(body(twice).error!.message).toBe('b.docx is the same document as a.docx: upload it once.');
  });
});

describe('a large allocation, and two classes that are one', () => {
  let big: ReturnType<typeof api>;
  beforeAll(async () => {
    big = api(await makeOfficer('Lee Officer', await makeDepartment('Health Sciences', 'DHSC')));
  });

  it('refuses two classes of the upload that would be one class, saying which', async () => {
    const unit = (key: string) => ({ code: 'HRIM 151', title: 'Fundamentals', weeklyHours: 3, classLength: 3, roomType: 'lecture_hall',
      groups: [{ label: '', lecturerKey: null, lectureHours: null, practicalHours: null, cfHours: null, members: [{ courseKey: key, students: null }] }] });
    const res = await big.post('/allocation', {
      courses: ['a', 'b'].map((key) => ({ key, programme: 'BSC HRIM', year: 1, semester: 1, subClass: '', students: 4, mode: 'regular' })),
      lecturers: [],
      units: [unit('a'), { ...unit('b'), code: 'HRIM 152' }],
    });
    expect(res.status).toBe(400);
    expect(body(res).error!.message).toBe('BSC HRIM Y1S1 is in the upload twice: give one of them another group or year.');
  });

  it('saves some 1,700 units in one go, and again as an update', async () => {
    // Lecturers are matched by name without digits: 0 -> 'Aa', 1 -> 'Ab'...
    const letters = (i: number) => String.fromCharCode(65 + Math.floor(i / 26)) + String.fromCharCode(97 + (i % 26));
    const courses = Array.from({ length: 450 }, (_, i) => ({ key: `c${i}`, programme: `PROGRAMME ${i % 90}`, year: 1 + Math.floor(i / 90), semester: 2, subClass: '', students: 30, mode: 'regular' }));
    const lecturers = Array.from({ length: 300 }, (_, i) => ({ key: `l${i}`, title: '', fullName: `Lecturer ${letters(i)}`, employmentType: 'full_time', phone: '' }));
    const units = Array.from({ length: 1700 }, (_, i) => ({
      code: `UNIT ${1000 + i}`, title: `Unit ${i}`, weeklyHours: 3, classLength: 3, roomType: 'lecture_hall',
      groups: [0, 1].map((g) => ({ label: g ? 'B' : 'A', lecturerKey: `l${(i + g) % 300}`, lectureHours: null, practicalHours: null, cfHours: null,
        members: [{ courseKey: `c${(i + g) % 450}`, students: null }] })),
    }));
    const first = await big.post('/allocation', { courses, lecturers, units });
    expect(first.status).toBe(200);
    expect(body(first).data).toMatchObject({ courses: { created: 450 }, lecturers: { created: 300 }, units: { created: 1700 }, groups: 3400 });
    const again = await big.post('/allocation', { courses, lecturers, units });
    expect(again.status).toBe(200);
    expect(body(again).data).toMatchObject({ courses: { updated: 450, created: 0 }, lecturers: { reused: 300 }, units: { updated: 1700, created: 0, removed: 0 }, groups: 3400 });
    const board = body<BoardBody>(await big.get('')).data;
    expect(board.units).toHaveLength(1700);
    expect(board.units.find((u) => u.code === 'UNIT 1001')!.groups.map((g) => [g.label, g.lecturer])).toEqual([['GR A', 'Lecturer Ab (FT)'], ['GR B', 'Lecturer Ac (FT)']]);
  }, 300_000);
});

