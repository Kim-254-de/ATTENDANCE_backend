import type { CourseMode, RoomType } from './teaching.repository.js';
import { compact } from './teaching.repository.js';
import { codeSubject, lecturerKey, subjectsOf, type AllocationDocument, type DocCohort, type DocGroup, type DocRow } from './allocation.read.js';

/**
 * What an allocation document means for the department's teaching list: its
 * courses (class rows), lecturers, and units with their groups. Pure: the
 * review shows it, the department corrects it, and saving writes it.
 *
 * The rules, as the Directorate gave them:
 *  - a class heading is a course, with the students it gives; a class whose
 *    heading defines groups ("Group A1: ENGL/LITT (165)") is one course per
 *    group, so each group's units are a class of their own;
 *  - a group of subject combinations ("Group C: GEO/HIST, GEO/RELI (170)") is
 *    one course per combination (BED.GEOG/HIST and BED.GEOG/RELI, sub-class C,
 *    the group's students shared evenly): the group's common units are taught
 *    to all of them together, an option only to the combinations taking the
 *    subject, so a student is kept free only for their own two subjects
 *    (user's decision, 2026-12-19);
 *  - an option is taken only by its own students, never by every group: by the
 *    combinations with the subject, or, when no combination has it or the class
 *    has no groups (B.A., PGDE, an ODEL class), by a class of its own (sub-class
 *    the subject: "ENGL", with the number its heading gives, "ENGLISH OPTION 40");
 *    a Mathematics track ("APPLIED OPTION") is a class of its own within each
 *    class taking Mathematics; the class's common units keep its option classes
 *    free, counting none of their students twice (user's decision, 2026-12-19);
 *  - a unit row for a group ("EDFO 112 / Group A1") is that group's class;
 *  - an option's rows ("GEOGRAPHY OPTION", GEOG 120 Group A-G) are taken by
 *    the groups whose combinations have the subject, each combination in one
 *    of the option's groups, a big one shared over several only when the
 *    groups outnumber the classes (the department may type the numbers);
 *  - the same unit with the same lecturer under several classes is one class
 *    of all of them, at one time, in a room for all of them; so is a group
 *    named alike with the same lecturer in two documents (the teaching
 *    department's and the students' department's listing);
 *  - a class a unit splits over several groups (Agricultural Education's A and
 *    B in every unit) is that many streams, each in one group of such a unit
 *    and all of them in the units the class takes whole (user's rule,
 *    2026-12-24);
 *  - a class heading saying "(GROUP A1)" is taught with group A1;
 *  - a lecturer cell naming a department leaves the class without a lecturer.
 */

export interface Programme {
  code: string;
  name: string;
}

export interface PlanCourse {
  key: string;
  cohortId: string;
  heading: string;
  programmeName: string;
  /** SMARTTT's programme code when the name matched one, else the name as written. */
  programme: string;
  programmeMatched: boolean;
  year: number | null;
  semester: number | null;
  subClass: string;
  students: number | null;
  /** Where the number came from: the document, an even share of the class's number, or nowhere. */
  studentsFrom: 'document' | 'shared' | 'missing';
  mode: CourseMode;
  servicing: string | null;
  /** The heading gave no year or semester: taken as year 1 of the term's semester, for the department to check. */
  yearGuessed?: boolean;
}

export interface PlanLecturer {
  key: string;
  title: string;
  fullName: string;
  employmentType: 'full_time' | 'part_time';
  phone: string;
  /** The lecturer already on the department's list with this name. */
  existingId: string | null;
}

export interface PlanMember {
  courseKey: string;
  /** Null: the whole course. */
  students: number | null;
  /**
   * The "choose one" list of electives this course takes the unit from: its students each take one
   * unit of the list, so the timetable may teach the list's units at the same time for this course.
   */
  elective?: string;
}

/** The member as it is, with the elective list it was given (if any) carried over to a new course. */
const withElective = (from: PlanMember | undefined, m: PlanMember): PlanMember => (from?.elective ? { ...m, elective: from.elective } : m);

export interface PlanGroup {
  label: string;
  lecturerKey: string | null;
  /** What the lecturer cell said when it named no person ("DECIA"). */
  lecturerNote: string;
  lectureHours: number | null;
  practicalHours: number | null;
  cfHours: number | null;
  members: PlanMember[];
  lines: number[];
  /** Taught to more than one class of the document at once (same unit, same lecturer). */
  merged: boolean;
  /** An option group whose numbers are an even share: the department may type its own. */
  shared: boolean;
}

export interface PlanUnit {
  code: string;
  /** '' for the first unit with this code; a short form of the title for another unit the document gives the same code. */
  variant: string;
  title: string;
  weeklyHours: number;
  classLength: number;
  roomType: RoomType;
  groups: PlanGroup[];
}

export interface PlanWarning {
  line: number | null;
  /** None of these stops a save. 'needs_students' must be put right before publishing. */
  code: 'needs_students' | 'needs_year' | 'no_programme_match' | 'two_titles' | 'no_option_groups' | 'listed_twice';
  message: string;
}

export interface AllocationPlan {
  department: string;
  courses: PlanCourse[];
  lecturers: PlanLecturer[];
  units: PlanUnit[];
  skipped: AllocationDocument['skipped'];
  warnings: PlanWarning[];
}

const DEGREE_WORDS = /\b(BACHELORS?|OF|SCIENCE|IN|BSC|B\s*SC|AND|THE|ARTS?|B\s*A|BA)\b/g;
/** 'BACHELOR OF SCIENCE IN NURSING', 'BSc Nursing' -> 'NURSING': how a class is matched to a programme. */
export const programmeKey = (name: string): string => compact(name.toUpperCase().replace(/[.&]/g, ' ').replace(DEGREE_WORDS, ' '));

function matchProgramme(name: string, programmes: Programme[]): string | null {
  const key = programmeKey(name);
  if (!key) return null;
  const byName = programmes.filter((p) => programmeKey(p.name) === key);
  const codes = [...new Set(byName.map((p) => p.code))];
  if (codes.length === 1) return codes[0]!;
  const byCode = programmes.filter((p) => compact(p.code) === compact(name));
  return byCode.length === 1 ? byCode[0]!.code : null;
}

/**
 * Teaching hours are the same for every unit, whatever its credit factor (user's rule, 2026-12-19):
 * 3 hours a week. The Generator uses its term's class length for every imported unit anyway; this
 * keeps the department's own page and downloads saying the same. L, P and CF stay on each group.
 */
export const TEACHING_HOURS = 3;

export function weeklyHoursOf(_rows: Array<Pick<DocRow, 'lecture' | 'practical' | 'cf'>>): number {
  return TEACHING_HOURS;
}

/** One sitting for up to 3 hours; 4 hours as two of 2; 5-6 in 3-hour classes. */
export const classLengthOf = (weekly: number): number => (weekly <= 3 ? weekly : weekly === 4 ? 2 : 3);

const words = (title: string) => new Set(title.toLowerCase().replace(/isation/g, 'ization').split(/[^a-z]+/).map((w) => w.replace(/s$/, '')).filter((w) => w.length > 2 && w !== 'and' && w !== 'the'));
/**
 * One word spelt two ways: "development" / "developmental", "geometric" / "geometrical", "hadith" /
 * "hadithi" (one the other's start, 5 letters at least), or a letter apart ("principle" / "principal").
 */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length >= 5 && long.startsWith(short) && long.length - short.length <= 3) return true;
  if (short.length < 6 || long.length - short.length > 1) return false;
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  const rest = (n: number) => short.slice(i + n) === long.slice(i + 1);
  return short.length === long.length ? short.slice(i + 1) === long.slice(i + 1) : rest(0);
}
/**
 * "System analysis and design" and "Systems Analysis and Design" are one title, as are spellings of
 * one ("Development Psychology", "Developmental Psychology"; "Macro-economics", "Macroeconomics");
 * "Computer Graphics" and "E-Commerce" aren't, nor "Life Skills" and "Communication Skills": the
 * university gives one code to two units.
 */
function sameTitle(a: string, b: string): boolean {
  if (a.toLowerCase().replace(/[^a-z]/g, '') === b.toLowerCase().replace(/[^a-z]/g, '')) return true;
  const x = [...words(a)];
  const y = [...words(b)];
  const both = x.filter((w) => y.some((v) => sameWord(w, v))).length;
  return both / Math.max(1, Math.min(x.length, y.length)) >= 0.6;
}

interface Candidate {
  unit: string;
  cohortId: string;
  label: string;
  lecturerKey: string | null;
  lecturerNote: string;
  lectureHours: number | null;
  practicalHours: number | null;
  cfHours: number | null;
  members: PlanMember[];
  lines: number[];
  cohorts: Set<string>;
  shared: boolean;
}

/**
 * A programme name the save takes (64 letters at most). A longer one keeps its closing words in
 * brackets ("… MANAGEMENT (UPGRADING)"), which tell two classes apart, and loses letters before them.
 */
export function fitProgramme(name: string): string {
  if (name.length <= 64) return name;
  const tail = /\s*\([^()]{1,30}\)\s*$/.exec(name);
  if (!tail) return name.slice(0, 64).trim();
  const suffix = tail[0].trim();
  const room = 63 - suffix.length;
  const head = name.slice(0, tail.index);
  // At a word, unless that loses most of the name.
  const cut = head.length > room ? head.slice(0, room + 1).replace(/\s+\S*$/, '').replace(/(?:\s+(?:AND|OF|IN|FOR|THE|&))+$/i, '') : head;
  return `${(cut.length >= room / 2 ? cut : head.slice(0, room)).trim()} ${suffix}`;
}

/** How SMARTTT's programme codes spell a subject (BED.GEOG/HIST, BED.ENG/LIT). */
const SMARTTT_SUBJECT: Record<string, string> = { GEO: 'GEOG', ENGL: 'ENG', LITT: 'LIT' };

/** A group's combinations of two or more subjects ("GEO/HIST"), each once, as their subjects. */
function pairsOf(g: DocGroup): string[][] {
  const seen = new Set<string>();
  const pairs: string[][] = [];
  for (const combo of g.combos) {
    const subjects = [...new Set(subjectsOf(combo))];
    const key = [...subjects].sort().join('/');
    if (subjects.length < 2 || seen.has(key)) continue;
    seen.add(key);
    pairs.push(subjects);
  }
  return pairs;
}

/**
 * The programme of one subject combination of a class: SMARTTT's own (BED.BUST/ RELI) when it has
 * one with these subjects, else the code SMARTTT would give it (BED.GEOG/HIST for a Bachelor of
 * Education; the class's programme, a dot and the subjects for another programme).
 */
function comboProgramme(c: DocCohort, subjects: string[], programmes: Programme[], matched: string | null): { code: string; matched: boolean } {
  const family = /\bBACHELOR\s+OF\s+EDUCATION\b/i.test(c.programmeName) ? 'BED' : (matched ?? c.programmeName);
  const want = [...subjects].sort().join('/');
  const known = programmes.find((p) => {
    const [fam, rest] = [p.code.slice(0, p.code.indexOf('.')), p.code.slice(p.code.indexOf('.') + 1)];
    if (!p.code.includes('.') || !rest.includes('/') || compact(fam) !== compact(family)) return false;
    return [...new Set(subjectsOf(rest))].sort().join('/') === want;
  });
  if (known) return { code: known.code, matched: true };
  const tail = subjects.map((x) => SMARTTT_SUBJECT[x] ?? x).join('/');
  return { code: `${family.slice(0, 63 - tail.length).trim()}.${tail}`, matched: false };
}

/** A sub-class of up to 10 letters, as SMARTTT and the Generator keep it: "G STAT", "ODEL ENGL". */
const subClassOf = (parts: string[]): string => {
  const kept = parts.filter(Boolean);
  const spaced = kept.join(' ');
  return spaced.length <= 10 ? spaced : kept.join('').slice(0, 10);
};

/** n shared over `parts`, adding up: 10 over 3 is 4, 3, 3. */
const shares = (n: number | null, parts: number): Array<number | null> =>
  Array.from({ length: parts }, (_, i) => (n === null ? null : Math.max(1, Math.floor(n / parts) + (i < n % parts ? 1 : 0))));

/**
 * A class without groups whose document lists electives ("ELECTIVE COURSES B (ANY ONE)": 13 units, of
 * which a student takes one): each elective is taken like an option, by its own class. Its subject is the
 * unit's code ("EDSS853"), its students the class's share of those taking it: the class times how many
 * of the list a student takes, over the list's units. A class with groups keeps its electives as before.
 */
function electivesAsOptions(doc: AllocationDocument): { doc: AllocationDocument; electiveStudents: Map<string, number> } {
  const grouped = new Set(doc.cohorts.filter((c) => c.groups.length > 0).map((c) => c.id));
  const isElective = (r: DocRow) => r.elective !== null && r.part === 'common' && !grouped.has(r.cohortId);
  const lists = new Map<string, Set<string>>();
  for (const r of doc.rows) {
    if (!isElective(r)) continue;
    const k = `${r.cohortId}|${r.elective!.block}`;
    lists.set(k, (lists.get(k) ?? new Set()).add(compact(r.code)));
  }
  const electiveStudents = new Map<string, number>();
  const students = new Map(doc.cohorts.map((c) => [c.id, c.students]));
  const rows = doc.rows.map((r): DocRow => {
    if (!isElective(r)) return r;
    const subject = compact(r.code);
    const n = students.get(r.cohortId) ?? null;
    const list = lists.get(`${r.cohortId}|${r.elective!.block}`)!;
    if (n !== null) electiveStudents.set(`${r.cohortId}|${subject}`, Math.max(1, Math.ceil((n * Math.min(r.elective!.choose, list.size)) / list.size)));
    return { ...r, part: 'option', subject, track: null };
  });
  return { doc: { ...doc, rows }, electiveStudents };
}

/**
 * A class one document lists without its groups, while another document of the upload lists them
 * (Social Sciences' "GEOG 120 / E" under "B.Ed (Science) Y1S2 N=1800"; Education's document gives
 * that class's groups and combinations): its rows are read as that class's, so a letter is its
 * group, and a unit of a subject some of its combinations take (GEOG, HOSC) goes to those only,
 * not to the whole year. The same holds for a class a document gives only a few groups of, without
 * numbers. Same programme, year, semester and mode (an ODEL class stays apart).
 */
function sharedGroups(doc: AllocationDocument): AllocationDocument {
  const classKey = (c: DocCohort) => (c.year === null || c.semester === null ? null : `${programmeKey(c.programmeName)}|${c.year}|${c.semester}|${c.mode}`);
  // The class's groups as the document that gives the most of them lists them.
  const hosts = new Map<string, DocCohort>();
  for (const c of doc.cohorts) {
    const k = classKey(c);
    if (k && c.groups.length > 0 && c.groups.length > (hosts.get(k)?.groups.length ?? 0)) hosts.set(k, c);
  }
  // A class without groups, or with a few of its own and no numbers (Agriculture's "Group A: KISW/HMSC",
  // "Group B: HMSC/RELI": the Home Science groups of a year Education lists whole).
  const partial = (c: DocCohort, host: DocCohort) =>
    c.groups.length === 0 || (c.groups.length < host.groups.length && c.groups.every((g) => g.students === null));
  const hostOf = new Map<string, DocCohort>();
  for (const c of doc.cohorts) {
    const k = classKey(c);
    const host = k ? hosts.get(k) : undefined;
    if (host && host !== c && partial(c, host)) hostOf.set(c.id, host);
  }
  if (hostOf.size === 0) return doc;
  const rows = doc.rows.map((r): DocRow => {
    const host = hostOf.get(r.cohortId);
    if (!host) return r;
    let { part, subject } = r;
    if (part === 'common' && !r.groupOf) {
      const s = codeSubject(r.code);
      const taking = s ? host.groups.filter((g) => g.subjects.includes(s)).length : 0;
      if (s && taking > 0 && taking < host.groups.length) {
        part = 'option';
        subject = s;
      }
    }
    return { ...r, cohortId: host.id, part, subject, track: part === 'option' ? r.track : null };
  });
  return { ...doc, cohorts: doc.cohorts.filter((c) => !hostOf.has(c.id)), rows };
}

/**
 * A row that only says another department teaches a unit ("BOTA 121 | DDNR": a department's code
 * for its lecturer, no group) while the same unit (same code and title) is listed group by group
 * for that class: the groups are the classes, the row is left out.
 */
function withoutPointers(doc: AllocationDocument): AllocationDocument {
  const classOf = new Map(doc.cohorts.map((c) => [c.id, `${programmeKey(c.programmeName)}|${c.year}|${c.semester}|${c.mode}`]));
  const grouped = doc.rows.filter((r) => r.group || r.groupOf);
  const isPointer = (r: DocRow) => !r.lecturer && r.lecturerNote.trim() !== '' && !r.group && !r.groupOf
    && grouped.some((o) => compact(o.code) === compact(r.code) && sameTitle(o.title, r.title) && classOf.get(o.cohortId) === classOf.get(r.cohortId));
  const pointers = doc.rows.filter(isPointer);
  if (pointers.length === 0) return doc;
  return {
    ...doc,
    rows: doc.rows.filter((r) => !pointers.includes(r)),
    skipped: [...doc.skipped, ...pointers.map((r) => ({
      line: r.line, code: r.code, title: r.title,
      why: `It only names who teaches it (${r.lecturerNote.trim()}); the unit is listed group by group for the class.`,
    }))],
  };
}

/**
 * The groups of an option or a split unit ("HIST 131 Group A" ... "Group G" for the 1,800 students of
 * B.Ed Y1S2 taking History) divide the classes taking it: a student sits in one of them. Each class goes
 * to one group, the largest first to the group with the fewest students so far, so a class isn't kept
 * for all seven. With more groups than classes, a big class is shared over several groups, each a part
 * of its students, so no group is left empty (user's rule, 2026-12-24: R1 of the January-April 2027
 * requirements). Classes kept free with 0 students (an option's link to its class) are left as they are.
 */
function divideShared(groups: Candidate[], studentsOf: (key: string) => number | null): void {
  if (groups.length < 2) return;
  const counted = (g: Candidate) => g.members.filter((m) => m.students !== 0);
  const classes = [...new Set(groups.flatMap((g) => counted(g).map((m) => m.courseKey)))];
  // Only classes the groups share; a class one group alone has stays there.
  const sharedKeys = classes.filter((k) => groups.filter((g) => counted(g).some((m) => m.courseKey === k)).length > 1);
  if (sharedKeys.length === 0) return;
  const size = (k: string) => studentsOf(k) ?? 1;
  const order = [...sharedKeys].sort((a, b) => size(b) - size(a) || a.localeCompare(b));
  const own = (g: Candidate) => counted(g).filter((m) => !sharedKeys.includes(m.courseKey));
  const takes = new Map(groups.map((g) => [g, new Set(counted(g).map((m) => m.courseKey))]));
  const groupsOf = new Map<string, Candidate[]>(order.map((k) => [k, []]));
  const load = new Map(groups.map((g) => [g, own(g).reduce((n, m) => n + (m.students ?? size(m.courseKey)), 0)]));
  const give = (g: Candidate, k: string) => {
    groupsOf.get(k)!.push(g);
    load.set(g, load.get(g)! + size(k));
  };
  // First every group gets a class: one of its own, else the biggest it shares not yet placed,
  // else the one with the most students per group so far (a big class split over several groups).
  for (const g of groups) {
    if (own(g).length) continue;
    const mine = order.filter((k) => takes.get(g)!.has(k));
    if (mine.length === 0) continue;
    const unplaced = mine.find((k) => groupsOf.get(k)!.length === 0);
    give(g, unplaced ?? [...mine].sort((a, b) => size(b) / groupsOf.get(b)!.length - size(a) / groupsOf.get(a)!.length)[0]!);
  }
  // Then each class not yet placed goes to the group taking it with the fewest students.
  for (const k of order) {
    if (groupsOf.get(k)!.length) continue;
    const pool = groups.filter((g) => takes.get(g)!.has(k));
    give([...pool].sort((a, b) => load.get(a)! - load.get(b)! || groups.indexOf(a) - groups.indexOf(b))[0]!, k);
  }
  const placed = new Map<Candidate, PlanMember[]>(groups.map((g) => [g, []]));
  const before = new Map(groups.flatMap((g) => g.members.map((m) => [m.courseKey, m] as const)));
  for (const k of order) {
    const gs = groupsOf.get(k)!;
    const share = shares(studentsOf(k), gs.length);
    gs.forEach((g, i) => placed.get(g)!.push(withElective(before.get(k), { courseKey: k, students: gs.length === 1 ? null : share[i]! })));
  }
  // An option class kept free (0 students) by every group: its students sit in one of them, so it is
  // kept free for one, the groups taking turns, not for all of them.
  const freeFor = new Map<string, Candidate>();
  const turns = new Map(groups.map((g) => [g, 0]));
  for (const k of [...new Set(groups.flatMap((g) => g.members.filter((m) => m.students === 0).map((m) => m.courseKey)))].sort()) {
    const pool = groups.filter((g) => g.members.some((m) => m.courseKey === k && m.students === 0));
    if (pool.length < 2) continue;
    const g = [...pool].sort((a, b) => turns.get(a)! - turns.get(b)! || groups.indexOf(a) - groups.indexOf(b))[0]!;
    freeFor.set(k, g);
    turns.set(g, turns.get(g)! + 1);
  }
  for (const g of groups) {
    const kept = g.members.filter((m) => (m.students === 0 ? (freeFor.get(m.courseKey) ?? g) === g : !sharedKeys.includes(m.courseKey)));
    g.members = [...kept, ...placed.get(g)!];
  }
}

/** A class in several groups of one unit, each with a part of its students, as streams: see planAllocation. */
function splitIntoStreams(kept: Candidate[], courses: PlanCourse[], byKey: Map<string, PlanCourse>): void {
  // Per class, the groups of each unit holding a part of it, in the document's order.
  const parts = new Map<string, Map<string, Candidate[]>>();
  for (const g of kept) {
    for (const m of g.members) {
      if (m.students === null || m.students === 0) continue;
      const units = parts.get(m.courseKey) ?? new Map<string, Candidate[]>();
      units.set(g.unit, [...(units.get(g.unit) ?? []), g]);
      parts.set(m.courseKey, units);
    }
  }
  for (const [key, units] of parts) {
    const course = byKey.get(key);
    const streams = Math.max(...[...units.values()].map((gs) => gs.length));
    if (!course || streams < 2) continue;
    const each = shares(course.students, streams);
    const subs = each.map((n, i) => {
      const sub: PlanCourse = { ...course, key: `${key}#${i + 1}`, subClass: subClassOf([course.subClass, `${i + 1}`]), students: n, studentsFrom: course.studentsFrom === 'missing' ? 'missing' : 'shared' };
      byKey.set(sub.key, sub);
      return sub;
    });
    courses.splice(courses.indexOf(course), 1, ...subs);
    byKey.delete(key);
    for (const g of kept) {
      const m = g.members.find((x) => x.courseKey === key);
      if (!m) continue;
      const split = units.get(g.unit);
      let taken: PlanMember[];
      if (split && split.length > 1 && m.students !== 0) {
        // Stream i to the group at its place among the unit's groups holding the class.
        const at = split.indexOf(g);
        taken = subs.filter((_, i) => Math.floor((i * split.length) / streams) === at).map((s) => withElective(m, { courseKey: s.key, students: null }));
      } else {
        taken = subs.map((s) => withElective(m, { courseKey: s.key, students: m.students === 0 ? 0 : m.students === null ? null : Math.max(1, Math.round((m.students * (s.students ?? 1)) / Math.max(1, course.students ?? streams))) }));
      }
      g.members = g.members.flatMap((x) => (x === m ? taken : [x]));
    }
  }
}

/** Groups that share a class, as sets: two documents' own splits of one unit stay apart. */
function linked(groups: Candidate[]): Candidate[][] {
  const counted = (g: Candidate) => g.members.filter((m) => m.students !== 0).map((m) => m.courseKey);
  const sets: Candidate[][] = [];
  for (const g of groups) {
    const mine = new Set(counted(g));
    const touching = sets.filter((set) => set.some((o) => counted(o).some((k) => mine.has(k))));
    const merged = [g, ...touching.flat()];
    for (const t of touching) sets.splice(sets.indexOf(t), 1);
    sets.push(merged);
  }
  return sets.map((set) => groups.filter((g) => set.includes(g)));
}

export function planAllocation(read: AllocationDocument, programmes: Programme[], ownLecturers: Array<{ id: string; fullName: string }>): AllocationPlan {
  const { doc, electiveStudents } = electivesAsOptions(withoutPointers(sharedGroups(read)));
  const warnings: PlanWarning[] = [];
  const cohorts = new Map(doc.cohorts.map((c) => [c.id, c]));

  // -- courses: one per class, or one per group of a class that defines groups --
  const courses: PlanCourse[] = [];
  const byKey = new Map<string, PlanCourse>();
  const courseKeysOf = new Map<string, string[]>();
  const groupCourse = new Map<string, Map<string, string[]>>();
  /** The subjects a course's students take, for options: a combination's own, or its group's. */
  const subjectsOfCourse = new Map<string, string[]>();
  /** The Mathematics track a course's students take ('APP'), when they're a track's class. */
  const trackOfCourse = new Map<string, string>();
  /** A class's options and their tracks, in the document's order: BED (ARTS) Y3S2 -> GERM: [], MATH: [APP, PURE, STAT]. */
  const optionsOf = new Map<string, Map<string, string[]>>();
  for (const r of doc.rows) {
    if (r.part !== 'option' || !r.subject) continue;
    const options = optionsOf.get(r.cohortId) ?? new Map<string, string[]>();
    const tracks = options.get(r.subject) ?? [];
    if (r.track && !tracks.includes(r.track)) tracks.push(r.track);
    options.set(r.subject, tracks);
    optionsOf.set(r.cohortId, options);
  }
  /** An option no combination of the class takes, or of a class without groups: its own classes, by subject. */
  const optionCourses = new Map<string, Map<string, string[]>>();
  const sameRegular = (c: DocCohort, programme: string) =>
    doc.cohorts.some((o) => o !== c && o.mode !== c.mode && o.year === c.year && o.semester === c.semester && (matchProgramme(o.programmeName, programmes) ?? o.programmeName) === programme);

  const addCourse = (c: DocCohort, subClass: string, students: number | null, from: PlanCourse['studentsFrom'], combo?: { code: string; matched: boolean }): string => {
    const matched = combo ? (combo.matched ? combo.code : null) : matchProgramme(c.programmeName, programmes);
    const programme = combo ? combo.code : fitProgramme(matched ?? c.programmeName);
    const key = `${compact(programme)}|${c.year ?? '?'}|${c.semester ?? '?'}|${subClass}|${c.year === null ? c.id : ''}`;
    const known = byKey.get(key);
    if (known) {
      if (students !== null && (known.students === null || students > known.students)) {
        known.students = students;
        known.studentsFrom = from;
      }
      return key;
    }
    const course: PlanCourse = {
      key, cohortId: c.id, heading: c.heading, programmeName: c.programmeName, programme, programmeMatched: matched !== null,
      year: c.year, semester: c.semester, subClass, students, studentsFrom: students === null ? 'missing' : from, mode: c.mode, servicing: c.servicing,
    };
    byKey.set(key, course);
    courses.push(course);
    return key;
  };

  const addOptionCourses = (c: DocCohort, sub: string, subjects: string[]) => {
    const options = optionsOf.get(c.id)!;
    // Electives are shared out on their own: the class's options are the rest.
    const all = Math.max(1, [...options.keys()].filter((o) => !electiveStudents.has(`${c.id}|${o}`)).length);
    const own = new Map<string, string[]>();
    for (const subject of subjects) {
      const tracks = options.get(subject) ?? [];
      // The option's number as its heading gives it, else an even share of the class.
      const given = c.optionStudents[subject] ?? null;
      const total = given ?? electiveStudents.get(`${c.id}|${subject}`) ?? (c.students !== null ? Math.max(1, Math.floor(c.students / all)) : null);
      const each = shares(total, Math.max(1, tracks.length));
      const keys = (tracks.length ? tracks : ['']).map((track, i) => {
        const key = addCourse(c, subClassOf([sub, subject, track]), each[i]!, given !== null && !tracks.length ? 'document' : 'shared');
        subjectsOfCourse.set(key, [subject]);
        if (track) trackOfCourse.set(key, track);
        return key;
      });
      own.set(subject, keys);
    }
    if (own.size) optionCourses.set(c.id, own);
  };

  for (const c of doc.cohorts) {
    const programme = fitProgramme(matchProgramme(c.programmeName, programmes) ?? c.programmeName);
    if (c.groups.length === 0) {
      // An ODEL class beside a regular one of the same programme, year and semester is a class of its own.
      const sub = c.mode === 'odel' && sameRegular(c, programme) ? 'ODEL' : '';
      courseKeysOf.set(c.id, [addCourse(c, sub, c.students, 'document')]);
      // Its options (B.A.: English, History, ...): each a class of its own.
      if (optionsOf.has(c.id)) addOptionCourses(c, sub, [...optionsOf.get(c.id)!.keys()]);
      continue;
    }
    const mathTracks = optionsOf.get(c.id)?.get('MATH') ?? [];
    const known = c.groups.reduce((n, g) => n + (g.students ?? 0), 0);
    const unknown = c.groups.filter((g) => g.students === null).length;
    const share = c.students !== null && unknown > 0 && c.students > known ? Math.max(1, Math.floor((c.students - known) / unknown)) : null;
    const matched = matchProgramme(c.programmeName, programmes);
    const map = new Map<string, string[]>();
    for (const g of c.groups) {
      const total = g.students ?? share;
      const pairs = pairsOf(g);
      if (pairs.length === 0) {
        const key = addCourse(c, g.label, total, g.students !== null ? 'document' : 'shared');
        subjectsOfCourse.set(key, g.subjects);
        map.set(g.label, [key]);
        continue;
      }
      // Each combination a class of its own; what isn't a combination ("ECDE", "AGED") stays as the group.
      const others = g.combos.filter((x) => new Set(subjectsOf(x)).size < 2);
      const parts = pairs.length + (others.length ? 1 : 0);
      const each = shares(total, parts);
      const keys = pairs.flatMap((subjects, i) => {
        const combo = comboProgramme(c, subjects, programmes, matched);
        // A combination with Mathematics, whose option has tracks: a class per track ("G APP", "G STAT").
        const tracks = subjects.includes('MATH') ? mathTracks : [];
        const parts = shares(each[i]!, Math.max(1, tracks.length));
        return (tracks.length ? tracks : ['']).map((track, j) => {
          const key = addCourse(c, subClassOf([g.label, track]), parts[j]!, 'shared', combo);
          subjectsOfCourse.set(key, subjects);
          if (track) trackOfCourse.set(key, track);
          return key;
        });
      });
      if (others.length) {
        const key = addCourse(c, g.label, each[parts - 1]!, 'shared');
        subjectsOfCourse.set(key, [...new Set(others.flatMap(subjectsOf))]);
        keys.push(key);
      }
      map.set(g.label, keys);
    }
    groupCourse.set(c.id, map);
    courseKeysOf.set(c.id, [...new Set([...map.values()].flat())]);
    // An option no group's combinations take (German, when no group lists it): a class of its own.
    const untaken = [...(optionsOf.get(c.id)?.keys() ?? [])].filter((s) => !c.groups.some((g) => g.subjects.includes(s)));
    if (untaken.length) addOptionCourses(c, '', untaken);
  }
  for (const course of courses) {
    if (course.students === null) {
      warnings.push({ line: null, code: 'needs_students', message: `${course.programme} ${course.year ? `Y${course.year}S${course.semester}` : ''}${course.subClass ? ` (${course.subClass})` : ''} has no number of students in the document: add it now or later, before publishing.` });
    }
    if (course.year === null || course.semester === null) {
      warnings.push({ line: null, code: 'needs_year', message: `Give the year and semester of ${course.programme}: its heading doesn't say ("${course.heading.slice(0, 80)}").` });
    }
    if (!course.programmeMatched) {
      warnings.push({ line: null, code: 'no_programme_match', message: `${course.programmeName} isn't a programme the timetable system knows by that name: choose it, or keep the name.` });
    }
  }
  const studentsOf = (key: string) => byKey.get(key)?.students ?? null;

  // -- lecturers --
  const lecturers = new Map<string, PlanLecturer>();
  const own = new Map(ownLecturers.map((l) => [lecturerKey(l.fullName), l.id]));
  for (const r of doc.rows) {
    if (!r.lecturer) continue;
    const known = lecturers.get(r.lecturer.key);
    if (known) {
      if (!known.title && r.lecturer.title) known.title = r.lecturer.title;
      if (!known.phone && r.lecturer.phone) known.phone = r.lecturer.phone;
      if (r.lecturer.employmentType === 'part_time') known.employmentType = 'part_time';
      continue;
    }
    lecturers.set(r.lecturer.key, {
      key: r.lecturer.key, title: r.lecturer.title, fullName: r.lecturer.fullName, employmentType: r.lecturer.employmentType,
      phone: r.lecturer.phone, existingId: own.get(r.lecturer.key) ?? null,
    });
  }

  // -- units: one code may stand for two units ("DIIT 0275": Desktop Applications Development, and
  // Computerized Accounting). Each title is its own unit, timetabled apart; every rule applies to each. --
  const variantOf = new Map<DocRow, string>();
  const titlesOfCode = new Map<string, Array<{ title: string; variant: string }>>();
  for (const r of doc.rows) {
    const list = titlesOfCode.get(compact(r.code)) ?? [];
    let found = list.find((x) => sameTitle(x.title, r.title));
    if (!found) {
      found = { title: r.title, variant: list.length === 0 ? '' : compact(r.title).slice(0, 24) || `${list.length + 1}` };
      list.push(found);
      titlesOfCode.set(compact(r.code), list);
    }
    variantOf.set(r, found.variant);
  }
  const unitOf = (r: DocRow) => {
    const v = variantOf.get(r) ?? '';
    return v ? `${compact(r.code)}~${v}` : compact(r.code);
  };
  for (const [code, list] of titlesOfCode) {
    if (list.length > 1) {
      const shown = doc.rows.find((r) => compact(r.code) === code)!.code;
      warnings.push({
        line: null,
        code: 'two_titles',
        message: `${shown} is used for ${list.length} units (${list.map((x) => `"${x.title}"`).join(' and ')}): they're kept as separate units and timetabled separately. Correct the code later if it's a typo.`,
      });
    }
  }

  // -- each row as a class of its unit --
  const rowsByUnitCohort = new Map<string, DocRow[]>();
  for (const r of doc.rows) {
    const k = `${unitOf(r)}|${r.cohortId}|${r.part}|${r.subject ?? ''}|${r.track ?? ''}`;
    rowsByUnitCohort.set(k, [...(rowsByUnitCohort.get(k) ?? []), r]);
  }
  const candidates: Candidate[] = [];
  const optionsWarned = new Set<string>();
  for (const r of doc.rows) {
    const c = cohorts.get(r.cohortId)!;
    const subs = groupCourse.get(c.id);
    const whole = (keys: string[]) => keys.map((courseKey) => ({ courseKey, students: null }));
    const siblings = rowsByUnitCohort.get(`${unitOf(r)}|${r.cohortId}|${r.part}|${r.subject ?? ''}|${r.track ?? ''}`)!;
    const partLabels = [...new Set(siblings.map((s) => s.group ?? ''))];
    const groupsInPart = partLabels.length;
    const place = partLabels.indexOf(r.group ?? '');
    // An even share that adds up: 129 over 7 groups is 19, 19, 19, 18, 18, 18, 18.
    const split = (keys: string[]) => keys.map((courseKey) => {
      const n = studentsOf(courseKey);
      if (n === null || groupsInPart <= 1) return { courseKey, students: null };
      const share = Math.floor(n / groupsInPart) + (place < n % groupsInPart ? 1 : 0);
      return { courseKey, students: Math.max(1, share) };
    });
    let members: PlanMember[];
    let shared = false;
    // "Group U" for the heading's "Group U1": the one group whose name starts with it.
    const ownGroup = (label: string | null): string[] | null => {
      if (!label || !subs) return null;
      const exact = subs.get(label);
      if (exact) return exact;
      const starts = [...subs.keys()].filter((l) => l.startsWith(label));
      return starts.length === 1 ? subs.get(starts[0]!)! : null;
    };
    // A group's courses taking a subject: its combinations with it (all of them when none has it),
    // of the row's track when it's under one.
    const taking = (keys: string[], subject: string | null, track: string | null = null): string[] => {
      if (!subject) return keys;
      const some = keys.filter((k) => subjectsOfCourse.get(k)?.includes(subject));
      const onTrack = track ? some.filter((k) => !trackOfCourse.has(k) || trackOfCourse.get(k) === track) : some;
      return onTrack.length ? onTrack : some.length ? some : keys;
    };
    const ownOption = r.part === 'option' && r.subject ? optionCourses.get(c.id)?.get(r.subject) : undefined;
    const optionKeys = [...(optionCourses.get(c.id)?.values() ?? [])].flat();
    if (ownOption && !(r.groupOf && ownGroup(r.groupOf))) {
      // An option that is a class of its own (B.A.'s English; German no group lists).
      const targets = taking(ownOption, r.subject, r.track);
      members = r.group ? split(targets) : whole(targets);
      shared = Boolean(r.group) && groupsInPart > 1;
    } else if (r.groupOf && ownGroup(r.groupOf)) {
      members = whole(taking(ownGroup(r.groupOf)!, r.part === 'option' ? r.subject : null));
    } else if (r.part === 'option' && r.subject && subs) {
      const takes = c.groups.filter((g) => g.subjects.includes(r.subject!));
      const takesNamed = (label: string | null) =>
        label ? (takes.find((g) => g.label === label) ?? (takes.filter((g) => g.label.startsWith(label)).length === 1 ? takes.find((g) => g.label.startsWith(label)) : undefined)) : undefined;
      // An option's letters (GEOG 120 Group A-G) are its own groups, unless every one of them is a
      // group of the class that takes the subject ("MATH 121 / Group P1", "/ Group P2").
      const allNamed = siblings.every((s) => takesNamed(s.group));
      const named = allNamed ? takesNamed(r.group) : undefined;
      if (named) {
        members = whole(taking(subs.get(named.label)!, r.subject, r.track));
      } else {
        const targets = takes.length ? takes.flatMap((g) => taking(subs.get(g.label)!, r.subject, r.track)) : [...subs.values()].flat();
        if (!takes.length && !optionsWarned.has(`${c.id}|${r.subject}`)) {
          optionsWarned.add(`${c.id}|${r.subject}`);
          warnings.push({ line: r.line, code: 'no_option_groups', message: `No group of ${c.programmeName} Y${c.year}S${c.semester} lists ${r.subject}: ${r.code} is given to every group. Check its classes.` });
        }
        members = split(targets);
        shared = groupsInPart > 1;
      }
    } else if (ownGroup(r.group)) {
      members = whole(taking(ownGroup(r.group)!, r.part === 'option' ? r.subject : null));
    } else if (r.group) {
      members = [...split(courseKeysOf.get(c.id)!), ...optionKeys.map((courseKey) => ({ courseKey, students: 0 }))];
      shared = groupsInPart > 1;
    } else if (subs) {
      // A class with groups, and the unit also listed for some of them ("EDCI 322 Group A" ... "Group L",
      // then "EDCI 322"): the row without a group is for the groups not listed.
      const listedFor = new Set(
        doc.rows
          .filter((o) => o !== r && o.cohortId === r.cohortId && unitOf(o) === unitOf(r))
          .flatMap((o) => ownGroup(o.groupOf) ?? ownGroup(o.group) ?? []),
      );
      const all = [...subs.values()].flat();
      const rest = all.filter((k) => !listedFor.has(k));
      members = whole(taking(rest.length ? rest : all, r.part === 'option' ? r.subject : null));
    } else {
      // The whole class; its option classes are kept free then too, their students counted once (0 here).
      members = [...whole(courseKeysOf.get(c.id)!), ...optionKeys.map((courseKey) => ({ courseKey, students: 0 }))];
    }
    // A unit of a "choose one" list: its classes may have the list's units at the same time.
    if (r.elective && r.elective.choose === 1) {
      const list = `${c.id}|${r.part}|${r.subject ?? ''}|${r.elective.block}`;
      members = members.map((m) => (m.students === 0 ? m : { ...m, elective: list }));
    }
    candidates.push({
      unit: unitOf(r), cohortId: c.id, label: r.group ?? '', lecturerKey: r.lecturer?.key ?? null, lecturerNote: r.lecturerNote,
      lectureHours: r.lecture, practicalHours: r.practical, cfHours: r.cf, members, lines: [r.line], cohorts: new Set([c.id]), shared,
    });
  }

  // -- merging --
  const mergeInto = (into: Candidate, from: Candidate) => {
    for (const m of from.members) if (!into.members.some((x) => x.courseKey === m.courseKey)) into.members.push(m);
    into.lines.push(...from.lines);
    for (const id of from.cohorts) into.cohorts.add(id);
    into.lecturerKey ??= from.lecturerKey;
    into.shared ||= from.shared;
  };
  const kept: Candidate[] = [];
  // The same students under another heading (two departments' documents both list Education's
  // "EDFO 112 / Group F1"; one class read from two headings): the class one group, listed once.
  // Each kept group stands for one listing of each other heading, so a class's own groups A and B
  // stay two, matched one for one with the other heading's two.
  // Same students: the same classes, or, under the same group name, classes in common (one
  // document's group N has three combinations, the other's four).
  const sameClass = (k: Candidate, cand: Candidate) => {
    if (k.unit !== cand.unit || k.cohorts.has(cand.cohortId) || k.members.length === 0) return false;
    const has = (m: PlanMember) => k.members.some((x) => x.courseKey === m.courseKey);
    if (k.label && k.label === cand.label) return cand.members.some((m) => m.students !== 0 && has(m));
    // Classes kept free with 0 students (an option's link to the class) don't tell classes apart.
    const counted = (ms: PlanMember[]) => ms.filter((m) => m.students !== 0);
    const mine = counted(k.members), theirs = counted(cand.members);
    return mine.length > 0 && mine.length === theirs.length && theirs.every(has);
  };
  const matchedFrom = new Map<Candidate, Set<string>>();
  for (const cand of candidates) {
    const free = kept.filter((k) => sameClass(k, cand) && !matchedFrom.get(k)?.has(cand.cohortId));
    const again = free.find((k) => k.label === cand.label) ?? free[0];
    if (again) {
      matchedFrom.set(again, new Set([...(matchedFrom.get(again) ?? []), cand.cohortId]));
      for (const m of cand.members) {
        const x = again.members.find((y) => y.courseKey === m.courseKey);
        if (!x) again.members.push(m);
        else if (x.students === null && m.students !== null) x.students = m.students;
      }
      again.lines.push(...cand.lines);
      if (again.lecturerKey && cand.lecturerKey && again.lecturerKey !== cand.lecturerKey) {
        warnings.push({ line: cand.lines[0]!, code: 'listed_twice', message: `${cand.unit} is listed twice for the same class with different lecturers (lines ${again.lines[0]} and ${cand.lines[0]}); the first is kept.` });
      }
      again.lecturerKey ??= cand.lecturerKey;
      continue;
    }
    // The same group of a unit, named alike and with the same lecturer, under another class: the
    // teaching department's listing and the students' department's ("MATH 201 / Group C" in both,
    // one for B.Ed MATH/BUST, the other for the other Mathematics combinations). One group for all
    // of them, not a second "C-2" the lecturer would teach again (R2, user's rule 2026-12-24).
    if (cand.label && cand.lecturerKey) {
      const same = kept.find((k) => k.unit === cand.unit && k.label === cand.label && k.lecturerKey === cand.lecturerKey && !k.cohorts.has(cand.cohortId));
      if (same) {
        mergeInto(same, cand);
        continue;
      }
    }
    // The same row twice under one class.
    const twice = kept.find((k) => k.unit === cand.unit && k.cohorts.has(cand.cohortId) && k.label === cand.label && k.cohorts.size === 1
      && k.members.length === cand.members.length && k.members.every((m, i) => m.courseKey === cand.members[i]!.courseKey));
    if (twice) {
      if (twice.lecturerKey !== cand.lecturerKey) warnings.push({ line: cand.lines[0]!, code: 'listed_twice', message: `${cand.unit} is listed twice for the same class with different lecturers (lines ${twice.lines[0]} and ${cand.lines[0]}); the first is kept.` });
      continue;
    }
    // "(GROUP A1)": taught with that group of another class.
    const joins = cohorts.get(cand.cohortId)!.joinsGroup;
    if (joins && cand.label === '') {
      const host = kept.find((k) => k.unit === cand.unit && k.label === joins && !k.cohorts.has(cand.cohortId));
      if (host) {
        mergeInto(host, cand);
        continue;
      }
    }
    // The same unit and the same lecturer under another class: one class of them all.
    if (cand.label === '' && cand.lecturerKey) {
      const same = kept.find((k) => k.unit === cand.unit && k.label === '' && k.lecturerKey === cand.lecturerKey && !k.cohorts.has(cand.cohortId));
      if (same) {
        mergeInto(same, cand);
        continue;
      }
    }
    kept.push({ ...cand, members: [...cand.members], lines: [...cand.lines], cohorts: new Set(cand.cohorts) });
  }

  // -- a unit's groups divide the classes they share: each class to one group (an option's groups,
  // or a unit listed in groups A and B each for all of a class's combinations) --
  for (const unitKey of new Set(kept.map((k) => k.unit))) {
    for (const set of linked(kept.filter((k) => k.unit === unitKey))) divideShared(set, studentsOf);
  }

  // -- a class a unit splits over several of its groups (Agricultural Education Y2S2's groups A and
  // B in every unit): that many streams, each a class of its own. Stream 1 takes the first such group
  // of each unit, stream 2 the second; every stream takes the units given to the whole class, so no
  // class is kept for every group of a unit (user's rule, 2026-12-24) --
  splitIntoStreams(kept, courses, byKey);

  // -- units, their groups named --
  const units: PlanUnit[] = [];
  const order = [...new Set(doc.rows.map(unitOf))];
  for (const unitKey of order) {
    const rows = doc.rows.filter((r) => unitOf(r) === unitKey);
    const groups = kept.filter((k) => k.unit === unitKey);
    const used = new Set(groups.map((g) => g.label).filter(Boolean));
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    const seen = new Map<string, number>();
    const named = groups.map((g) => {
      let label = g.label;
      if (groups.length > 1 && label === '') {
        // A class for one group of a class is named after it ("M"); others take the next free letter.
        const only = g.members.length === 1 ? byKey.get(g.members[0]!.courseKey)?.subClass : '';
        label = only && only !== 'ODEL' && !used.has(only) ? only : (letters.find((l) => !used.has(l)) ?? `X${used.size + 1}`);
        used.add(label);
      } else if (label) {
        const n = (seen.get(label) ?? 0) + 1;
        seen.set(label, n);
        if (n > 1) label = `${label}-${n}`;
      }
      return {
        label, lecturerKey: g.lecturerKey, lecturerNote: g.lecturerNote, lectureHours: g.lectureHours, practicalHours: g.practicalHours,
        cfHours: g.cfHours, members: g.members, lines: g.lines, merged: g.cohorts.size > 1, shared: g.shared,
      } satisfies PlanGroup;
    });
    const weekly = weeklyHoursOf(rows);
    units.push({ code: rows[0]!.code, variant: variantOf.get(rows[0]!) ?? '', title: rows[0]!.title, weeklyHours: weekly, classLength: classLengthOf(weekly), roomType: 'lecture_hall', groups: named });
  }

  return { department: doc.department, courses, lecturers: [...lecturers.values()], units, skipped: doc.skipped, warnings };
}
