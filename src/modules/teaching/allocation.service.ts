import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { AppError, ErrorCode } from '../../common/errors/index.js';
import { AuditAction } from '../../db/types.js';
import { smartttClient } from '../../integrations/smarttt/index.js';
import { combineAllocations, lecturerKey, readAllocation, type AllocationDocument, type DocPart } from './allocation.read.js';
import { planAllocation, type AllocationPlan, type Programme } from './allocation.plan.js';
import * as repo from './teaching.repository.js';
import { compact, type CourseMode, type RoomType } from './teaching.repository.js';
import {
  audit,
  createCourseIn,
  createLecturerIn,
  createUnitIn,
  setGroupsIn,
  updateCourseIn,
  updateLecturerIn,
  updateUnitIn,
  writeTeaching,
  type Ctx,
} from './teaching.service.js';

/**
 * "Upload allocation document" on the Teaching page: the department's course
 * allocation (Word) read into its courses, lecturers, units and groups
 * (allocation.read.ts, allocation.plan.ts), reviewed, and saved in one go as
 * the department's teaching list for the term. A department with several
 * documents (regular and ODEL, one per programme…) uploads them together: they
 * are read as one allocation. Uploading again updates the list in place: courses by programme, year, semester and group; units by
 * code; and the department's units the document no longer lists are removed
 * (unless an exam paper or practical still uses them).
 */

export interface AllocationReview extends AllocationPlan {
  /** SMARTTT's programmes, to choose one for a class by hand. Empty when SMARTTT can't be read. */
  programmes: Programme[];
  /** Your units this upload removes, and those it would remove but keeps for their exam papers or practicals. */
  removes: string[];
  keeps: string[];
  /** The documents read, in order, with the lines that are each one's (lines are numbered across them). */
  parts: DocPart[];
  summary: { courses: number; lecturers: number; newLecturers: number; units: number; groups: number; mergedGroups: number; mustFix: number };
}

export interface AllocationFile {
  name: string;
  data: Buffer;
}

const NO_ROWS = 'No unit rows were found under a class heading (a programme with its year and semester) in this document.';

/** Reads each document; an error names the document it is about when there are several. */
async function readAll(files: AllocationFile[]): Promise<AllocationDocument & { parts: DocPart[] }> {
  const seen = new Map<string, string>();
  const docs: Array<{ name: string; doc: AllocationDocument }> = [];
  for (const f of files) {
    const about = (message: string) => (files.length > 1 ? `${f.name}: ${message}` : message);
    const hash = createHash('sha256').update(f.data).digest('hex');
    const twin = seen.get(hash);
    if (twin !== undefined) {
      throw new AppError(422, ErrorCode.VALIDATION_FAILED, `${f.name} is the same document as ${twin}: upload it once.`);
    }
    seen.set(hash, f.name);
    let doc: AllocationDocument;
    try {
      doc = await readAllocation(f.data);
    } catch (error) {
      if (error instanceof AppError && files.length > 1) throw new AppError(error.statusCode, error.code, about(error.message));
      throw error;
    }
    if (doc.rows.length === 0) throw new AppError(422, ErrorCode.VALIDATION_FAILED, about(NO_ROWS));
    docs.push({ name: f.name, doc });
  }
  return combineAllocations(docs);
}

/** Reads and plans the department's allocation document, or several of them read as one allocation. */
export async function review(ctx: Ctx, files: AllocationFile[]): Promise<AllocationReview> {
  if (files.length === 0) throw AppError.badRequest('Choose at least one allocation document.');
  const doc = await readAll(files);
  const [programmes, own, data] = await Promise.all([
    smartttClient.programs(),
    repo.listLecturers(ctx.department.id),
    repo.loadTerm(ctx.term.id),
  ]);
  const plan = planAllocation(doc, programmes, own.map((l) => ({ id: l.id, fullName: l.fullName })));
  // Nothing in the review stops a save: a class whose heading gives no year is taken as year 1
  // of this term's semester, marked for the department to check.
  for (const c of plan.courses) {
    if (c.year === null || c.semester === null) {
      c.year ??= 1;
      c.semester ??= ctx.term.semester;
      c.yearGuessed = true;
    }
  }
  const listed = new Set(plan.units.map(unitKey));
  const gone = data.units.filter((u) => u.departmentId === ctx.department.id && !listed.has(u.codeKey));
  const inExams = await repo.unitsInExams(gone.map((u) => u.id));
  return {
    ...plan,
    programmes,
    removes: gone.filter((u) => !inExams.has(u.id)).map((u) => u.code),
    keeps: gone.filter((u) => inExams.has(u.id)).map((u) => u.code),
    parts: doc.parts,
    summary: {
      courses: plan.courses.length,
      lecturers: plan.lecturers.length,
      newLecturers: plan.lecturers.filter((l) => !l.existingId).length,
      units: plan.units.length,
      groups: plan.units.reduce((n, u) => n + u.groups.length, 0),
      mergedGroups: plan.units.reduce((n, u) => n + u.groups.filter((g) => g.merged).length, 0),
      mustFix: plan.warnings.filter((w) => w.code === 'needs_students' || w.code === 'needs_year').length,
    },
  };
}

export interface AllocationSaveInput {
  courses: Array<{ key: string; programme: string; year: number; semester: number; subClass: string; students: number; mode: CourseMode }>;
  lecturers: Array<{ key: string; title: string; fullName: string; employmentType: 'full_time' | 'part_time'; phone: string }>;
  units: Array<{
    code: string;
    /** '' for the first unit with this code; another unit under the same code has a short form of its title. */
    variant?: string;
    title: string;
    weeklyHours: number;
    classLength: number;
    roomType: RoomType;
    groups: Array<{
      label: string;
      lecturerKey: string | null;
      lecturerNote?: string;
      lectureHours: number | null;
      practicalHours: number | null;
      cfHours: number | null;
      members: Array<{ courseKey: string; students: number | null; elective?: string | null }>;
    }>;
  }>;
}

export interface AllocationSaved {
  courses: { created: number; updated: number; removed: number };
  lecturers: { created: number; reused: number };
  units: { created: number; updated: number; removed: number; kept: string[] };
  groups: number;
}

/** A unit's key on the department's list: its code, and for another unit under the same code a short form of its title. */
const unitKey = (u: { code: string; variant?: string }): string => {
  const v = compact(u.variant ?? '').slice(0, 24);
  return v ? `${compact(u.code)}~${v}` : compact(u.code);
};

const squash = (s: string) => s.split(/\s+/).filter(Boolean).join(' ').toUpperCase();

/** Writes the reviewed document as the department's teaching list for the term: all of it, or nothing. */
export async function save(ctx: Ctx, input: AllocationSaveInput): Promise<AllocationSaved> {
  const courseKeys = new Set(input.courses.map((c) => c.key));
  const lecturerKeys = new Set(input.lecturers.map((l) => l.key));
  for (const u of input.units) {
    for (const g of u.groups) {
      if (g.lecturerKey && !lecturerKeys.has(g.lecturerKey)) throw AppError.badRequest(`${u.code}: a group names a lecturer that isn't in the upload.`);
      for (const m of g.members) if (!courseKeys.has(m.courseKey)) throw AppError.badRequest(`${u.code}: a group names a class that isn't in the upload.`);
    }
  }
  // Two classes of the upload that are one class on the list (same programme, year, semester and
  // group): the second would be refused as already on the list, so say which they are.
  const classes = new Map<string, AllocationSaveInput['courses'][number]>();
  for (const c of input.courses) {
    const k = [squash(c.programme), c.year, c.semester, squash(c.subClass)].join('|');
    const twin = classes.get(k);
    if (twin) {
      const label = `${squash(c.programme)} Y${c.year}S${c.semester}${c.subClass ? ` group ${squash(c.subClass)}` : ''}`;
      throw AppError.badRequest(`${label} is in the upload twice: give one of them another group or year.`);
    }
    classes.set(k, c);
  }
  const codes = input.units.map(unitKey);
  if (new Set(codes).size !== codes.length) throw AppError.badRequest('A unit is in the upload twice (same code and title).');

  const result = await writeTeaching(ctx, async (client: PoolClient): Promise<AllocationSaved> => {
    const out: AllocationSaved = {
      courses: { created: 0, updated: 0, removed: 0 },
      lecturers: { created: 0, reused: 0 },
      units: { created: 0, updated: 0, removed: 0, kept: [] },
      groups: 0,
    };

    // Lecturers: one already on the list by this name is used (and given a phone it lacks).
    const own = new Map((await repo.listLecturers(ctx.department.id, client)).map((l) => [lecturerKey(l.fullName), l]));
    const lecturerIds = new Map<string, string>();
    for (const l of input.lecturers) {
      const found = own.get(lecturerKey(l.fullName));
      if (found) {
        if (!found.phone && l.phone) await updateLecturerIn(client, ctx, found, { phone: l.phone });
        lecturerIds.set(l.key, found.id);
        out.lecturers.reused++;
        continue;
      }
      const made = await createLecturerIn(client, ctx, { title: l.title, fullName: l.fullName, employmentType: l.employmentType, phone: l.phone, staffNumber: null });
      own.set(lecturerKey(made.fullName), made);
      lecturerIds.set(l.key, made.id);
      out.lecturers.created++;
    }

    // Courses: your own course of that programme, year, semester and group is updated, else added.
    let data = await repo.loadTerm(ctx.term.id, [], client);
    // The department's lecturers, as the groups below name them (each checked without a query).
    for (const l of own.values()) data.lecturers.set(l.id, l);
    const courseIds = new Map<string, string>();
    for (const c of input.courses) {
      const programme = squash(c.programme);
      const subClass = squash(c.subClass);
      const existing = data.courses.find(
        (x) => x.departmentId === ctx.department.id && x.programme === programme && x.year === c.year && x.semester === c.semester && x.subClass === subClass,
      );
      if (existing) {
        await updateCourseIn(client, ctx, existing.id, { students: c.students, mode: c.mode }, data);
        courseIds.set(c.key, existing.id);
        out.courses.updated++;
      } else {
        const made = await createCourseIn(client, ctx, { programme, year: c.year, semester: c.semester, subClass, students: c.students, mode: c.mode }, data);
        courseIds.set(c.key, made.id);
        out.courses.created++;
      }
    }

    // Units and their groups. `data` is the term as the course writes above left it: each write
    // below reads it and keeps it current, instead of loading the whole term again for each row.
    const ownUnits = new Map(data.units.filter((u) => u.departmentId === ctx.department.id).map((u) => [u.codeKey, u]));
    for (const u of input.units) {
      const taking = [...new Set(u.groups.flatMap((g) => g.members.map((m) => courseIds.get(m.courseKey)!)))];
      const fields = {
        code: u.code, variant: u.variant ?? '', title: u.title, weeklyHours: u.weeklyHours,
        classLength: Math.min(u.classLength, u.weeklyHours), roomType: u.roomType, courseIds: taking,
      };
      const existing = ownUnits.get(unitKey(u));
      let unitId: string;
      if (existing) {
        await updateUnitIn(client, ctx, existing.id, fields, data);
        unitId = existing.id;
        out.units.updated++;
      } else {
        unitId = (await createUnitIn(client, ctx, fields, data)).id;
        out.units.created++;
      }
      await setGroupsIn(
        client,
        ctx,
        unitId,
        u.groups.map((g) => ({
          label: g.label,
          lecturerId: g.lecturerKey ? (lecturerIds.get(g.lecturerKey) ?? null) : null,
          lecturerNote: g.lecturerKey ? '' : (g.lecturerNote ?? ''),
          lectureHours: g.lectureHours,
          practicalHours: g.practicalHours,
          cfHours: g.cfHours,
          members: g.members.map((m) => ({ courseId: courseIds.get(m.courseKey)!, students: m.students, elective: m.elective ?? null })),
        })),
        data,
      );
      out.groups += u.groups.length;
    }

    // What the document no longer lists.
    const listed = new Set(input.units.map(unitKey));
    const gone = [...ownUnits.values()].filter((u) => !listed.has(u.codeKey));
    const inExams = await repo.unitsInExams(gone.map((u) => u.id), client);
    for (const u of gone) {
      if (inExams.has(u.id)) {
        out.units.kept.push(u.code);
        continue;
      }
      await repo.deleteUnit(client, u.id);
      out.units.removed++;
    }
    data = await repo.loadTerm(ctx.term.id, [], client);
    const used = new Set(data.units.flatMap((u) => u.courseIds));
    const kept = new Set(courseIds.values());
    for (const c of data.courses) {
      if (c.departmentId === ctx.department.id && !kept.has(c.id) && !used.has(c.id)) {
        await repo.deleteCourse(client, c.id);
        out.courses.removed++;
      }
    }
    return out;
  });
  await audit(ctx, AuditAction.TEACHING_CHANGED, { what: 'allocation.upload', ...result });
  return result;
}


export interface AllocationRemoved {
  units: number;
  /** Units kept for their exam papers or practicals. */
  kept: string[];
  courses: number;
  lecturers: number;
}

/**
 * "Remove allocation": the department's teaching list for the term taken off, as before any
 * upload: its units and their groups, and its classes no unit takes any more (another
 * department's unit may still take one). With `lecturers`, also the lecturers on its list who
 * no longer teach, set a paper or invigilate in any term. Units an exam paper or a practical
 * still uses stay. Refused while the list is published (reopen it first).
 */
export async function removeAllocation(ctx: Ctx, options: { lecturers: boolean }): Promise<AllocationRemoved> {
  const result = await writeTeaching(ctx, async (client: PoolClient): Promise<AllocationRemoved> => {
    let data = await repo.loadTerm(ctx.term.id, [], client);
    const own = data.units.filter((u) => u.departmentId === ctx.department.id);
    const inExams = await repo.unitsInExams(own.map((u) => u.id), client);
    const out: AllocationRemoved = { units: 0, kept: [], courses: 0, lecturers: 0 };
    for (const u of own) {
      if (inExams.has(u.id)) {
        out.kept.push(u.code);
        continue;
      }
      await repo.deleteUnit(client, u.id);
      out.units++;
    }
    data = await repo.loadTerm(ctx.term.id, [], client);
    const used = new Set(data.units.flatMap((u) => [...u.courseIds, ...u.groups.flatMap((g) => g.members.map((m) => m.courseId))]));
    for (const c of data.courses) {
      if (c.departmentId === ctx.department.id && !used.has(c.id)) {
        await repo.deleteCourse(client, c.id);
        out.courses++;
      }
    }
    if (options.lecturers) {
      const list = await repo.listLecturers(ctx.department.id, client);
      const inUse = await repo.lecturerUses(list.map((l) => l.id), client);
      const free = list.filter((l) => !inUse.has(l.id)).map((l) => l.id);
      if (free.length) await repo.deleteLecturers(client, free);
      out.lecturers = free.length;
    }
    return out;
  });
  await audit(ctx, AuditAction.TEACHING_CHANGED, { what: 'allocation.remove', ...result });
  return result;
}
