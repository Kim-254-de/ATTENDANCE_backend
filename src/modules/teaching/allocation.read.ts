import type { CourseMode } from './teaching.repository.js';
import { documentBlocks, type DocumentBlock } from './exam-list.read.js';
import { isPdf, pdfBlocks } from './pdf.read.js';
import { AppError, ErrorCode } from '../../common/errors/index.js';

/**
 * Reads a department's course allocation (the Word document, or its PDF, each department
 * sends for a semester, e.g. "JAN-APR 2027 DCOMP ALLOCATION") into its classes
 * and unit rows. What it means for the timetable (courses, groups, merging) is
 * allocation.plan.ts; nothing is decided here about what the system has.
 *
 *     BACHELOR OF SCIENCE IN COMPUTER SCIENCE                         a programme
 *     YEAR 1 SEMESTER 2- (80 Students) - Samuel 0794238715            a class: year, semester, students
 *     Course code | Course Title | L | P | CF | LECTURER | PHONE.NO   the columns
 *     COSC 102 | Discrete Structures | 45 | 0 | 3.0 | Muriithi Njoroge (FT) | 0720694935
 *
 *     BACHELOR OF EDUCATION(ARTS): Y1S2 N= 4000 INTAKE: SEP 2025      a class with its programme
 *     Group A1: ENGL/LITT(165), ECDE(30)                              its groups: combinations and students
 *     COMMON UNITS                                                    units every group takes, per group:
 *     EDFO 112 / Group A1 | Sociology of Education | 30 | 15 | 3.0 | Dr. Joyline Njeru (FT) | 0705470735
 *     GEOGRAPHY OPTION                                                units of one subject's students:
 *     GEOG 120 / Group A | Introduction to Human Geography | … | Joy Mworia (PT)
 *
 * A lecturer cell naming a department ("DECIA", "SOCIAL SCIENCES") is no
 * lecturer: that department names one. Industrial attachment, teaching practice
 * and "Co-ordination" rows aren't taught on campus and are left out.
 */

export interface DocLecturer {
  title: string;
  fullName: string;
  employmentType: 'full_time' | 'part_time';
  phone: string;
  /** How one lecturer is recognised across rows and on the department's list: the name's letters. */
  key: string;
}

export interface DocGroup {
  /** "A1", "B", "Q2". */
  label: string;
  /** The subject combinations in it, as written: "ENGL/LITT", "ECDE". */
  combos: string[];
  /** The subjects those combinations take: ENGL, LITT, ECDE. */
  subjects: string[];
  students: number | null;
}

export interface DocCohort {
  id: string;
  heading: string;
  programmeName: string;
  /** Null when the heading names no year and semester: the department gives them on the review. */
  year: number | null;
  semester: number | null;
  students: number | null;
  mode: CourseMode;
  /** Under "SERVICING FOR OTHER DEPARTMENTS": the department heading the class sits under. */
  servicing: string | null;
  /** The groups a heading defines ("Group A1: ENGL/LITT (165)"); none for a class taught whole. */
  groups: DocGroup[];
  /** "(GROUP A1)" in the heading: this class is taught with that group of another class. */
  joinsGroup: string | null;
  /** The students an option heading gives ("ENGLISH OPTION 40", "KISWAHILI 58"), by subject. */
  optionStudents: Record<string, number>;
}

export interface DocRow {
  line: number;
  cohortId: string;
  code: string;
  title: string;
  lecture: number | null;
  practical: number | null;
  cf: number | null;
  lecturer: DocLecturer | null;
  /** The lecturer cell when it names no person ("DECIA"), else ''. */
  lecturerNote: string;
  /** The group the row is for ("A1", "C"), or null for the whole class. */
  group: string | null;
  /** A group of the class named in brackets after the code ("ENGL 103A (A1)"): the students this group takes. */
  groupOf: string | null;
  /** Under COMMON UNITS (or before any section), or under a subject's OPTION heading. */
  part: 'common' | 'option';
  /** The option's subject ("GEO", "RELI"), when the row is under one. */
  subject: string | null;
  /** A track of the subject the row is under ("APPLIED OPTION" of Mathematics: 'APP'), else null. */
  track: string | null;
  /**
   * Under a heading of the class's electives ("ELECTIVE COURSES B (ANY ONE)", "Students to select any
   * two"): which list of the class it is (1, 2, ...) and how many of it a student takes. Null otherwise,
   * and for an option's electives.
   */
  elective: { block: number; choose: number } | null;
}

export interface AllocationDocument {
  department: string;
  cohorts: DocCohort[];
  rows: DocRow[];
  skipped: Array<{ line: number; code: string; title: string; why: string }>;
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

const ELECTIVE_HEADING = /\bELECTIVES?\b|\bSELECT\b|\bCHOOSE\b|\bCHOSE\b/i;
const COUNT_WORDS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4 };

/** How many units of a list a student takes, as its heading says ("ANY TWO", "Choose 1", "at least two"); 1 when it doesn't. */
export function electiveChoice(text: string): number {
  const m = /\b(?:ANY|CHOOSE|CHOSE|SELECT|LEAST)\b(?:\s+ANY)?\s+(ONE|TWO|THREE|FOUR|[1-4])\b/i.exec(text);
  if (!m) return 1;
  return COUNT_WORDS[m[1]!.toUpperCase()] ?? Number(m[1]);
}
/** A phone number (7+ digits, maybe split by spaces), which must never be read as a count. */
const PHONES = /\+?\d[\d ]{6,}\d/g;

// -- headings --------------------------------------------------------------------------------------

const YEAR_SEMESTER = [
  /\bY(?:EAR)?\s*([1-7])\s*[,.]?\s*S(?:EM(?:ESTER)?)?\s*([1-3])\b/i,
  /\bYEAR\s*([1-7])\s*[,.\s-]*SEM(?:ESTER)?\s*([1-3])\b/i,
  /\bL\s*([1-7])\s*B\s*([1-3])/i,
];
const PROGRAMME = /\b(BACHELORS?|DIPLOMA|CERTIFICATE|MASTERS?|PHD|DOCTOR(?:ATE)?|POST\s*GRADUATE|MED|MSC|BSC|BED|B\.?\s?A\.?|M\.?\s?A\.?)(?=[\s.(:,]|$)/i;
const NOT_PROGRAMME = /\b(PROGRAMMES|ALLOCATION|SERVICING|DEPARTMENT\s+OF)\b/i;
const GROUP_LINE = /^\W*GROUP\s+([A-Z]\d{0,2})\s*:\s*(.*)$/i;
const JOINS_GROUP = /\(\s*GROUP\s+([A-Z]\d{0,2})\s*\)/i;
const DEPARTMENT_HEADING = /^\W*(?:\d+\s*\.|[A-Z]\s*\)\s*\.?)?\s*DEPARTMENT\s+OF\b/i;

function yearSemester(text: string): { year: number; semester: number; index: number } | null {
  for (const re of YEAR_SEMESTER) {
    const m = re.exec(text);
    if (m) return { year: Number(m[1]), semester: Number(m[2]), index: m.index };
  }
  return null;
}

/**
 * "(80 Students)", "N= 4000", "N=(5)", "C: (30)", "(50 GSS)", "17- STUDENTS", "(23 GSS STUDENTS)",
 * "200 GSS", "(3) SSP", "2 SSP", "SSP I STUDENT", "Y1S2 10", "Y1S1(5)", "L1B3N=2"; null for "(XX STUDENTS)" or none.
 */
export function studentsIn(text: string): number | null {
  // A count right after a phone ("0719522027 30 Students") would be read as part of the phone,
  // so the counts that name their students are looked for before the phones are taken out.
  const named = [
    /(?<![\d/])(\d{1,4})\s*[-–]?\s*STUDENTS?\b/i,
    /(?<![\w/.])(\d{1,3})\s*(?:GSS|SSP)\b/i,
    /\(\s*(\d{1,3})\s*\)\s*(?:GSS|SSP)\b/i,
  ];
  for (const re of named) {
    const m = re.exec(text);
    if (m && Number(m[1]) > 0) return Number(m[1]);
  }
  if (/\b(?:GSS|SSP)\s+(?:I|ONE)\s+STUDENT\b/i.test(text)) return 1;
  const t = text.replace(PHONES, ' ');
  const patterns = [
    /(?:\b|(?<=\d))N\s*=\s*\(?\s*(\d{1,4})\b/i,
    /\bC\s*:\s*\(?\s*(\d{1,4})\s*\)?/i,
    // A number straight after the year and semester: "Y1S2 10", "Y2S1 1 WYCLIFF"; not "Y4S2 4/2".
    /\bY\d\s*S\d\s+(\d{1,3})(?![\d/])(?=\s|$)/i,
    // In brackets only for postgraduate classes ("MASTER OF ARTS IN HISTORY Y1S1 (1)"): a degree
    // class's "Y1S2 (2) 0719522027 30 Students" brackets something else.
    ...(/\b(?:MASTERS?|PHD|DOCTOR|POST\s*GRADUATE)\b/i.test(t) ? [/\bY\d\s*S\d\s*\(\s*(\d{1,3})\s*\)/i] : []),
  ];
  for (const re of patterns) {
    const m = re.exec(t.trim());
    if (m && Number(m[1]) > 0) return Number(m[1]);
  }
  return null;
}

function modeIn(text: string): CourseMode | null {
  // "REGULAR/ODEL", "GSS/ODEL": regular and ODEL students together, taught as a regular class.
  if (/(?:REGULAR|GSS|SSP)\s*\/\s*ODE?L/i.test(text)) return 'regular';
  if (/\bODE?L\b/i.test(text)) return 'odel';
  if (/\bEVENING\b/i.test(text)) return 'evening';
  if (/\bWEEKEND\b/i.test(text)) return 'weekend';
  if (/\bSCHOOL[\s-]*BASED\b/i.test(text)) return 'school_based';
  if (/\bPART[\s-]*TIME\b/i.test(text)) return 'part_time';
  return null;
}

/** 'BACHELOR OF EDUCATION(ARTS):' -> 'BACHELOR OF EDUCATION (ARTS)'; numbering, notes and counts dropped. */
export function programmeNameOf(text: string): string {
  let t = text
    .replace(/^\W*(?:\d+\s*\.|[A-Z]\s*\)\s*\.?)\s*/, '')
    .replace(/\s*[(–—-]*\s*\(?\s*(?:\d+|X+)?\s*STUDENTS?\s*\)?.*$/i, '')
    .replace(/\b(?:N\s*=|INTAKE\b|CLASS\s+REP\b|C\s*:).*$/i, '')
    .replace(/\b(?:JAN(?:UARY)?|MAY|SEPT?(?:EMBER)?|AUG(?:UST)?)\.?\s*\d{4}\b.*$/i, '')
    .replace(/\b(?:REGULAR|ODE?L|GSS|SSP|EVENING CLASS)\b.*$/i, '')
    .replace(/(\S)\(/g, '$1 (')
    .replace(/\(\s*\)/g, '');
  t = clean(t).replace(/[\s:,;(–—\-/]+$/, '');
  return t.toUpperCase();
}

// -- subjects --------------------------------------------------------------------------------------

/** The subjects of a combination ("GEO/HIST", "ENGL-LIT", "FRENCH/GEO") in one spelling. */
const SUBJECT_SPELLING: Record<string, string> = {
  GEO: 'GEO', GEOG: 'GEO', GEOGRAPHY: 'GEO',
  HIST: 'HIST', HISTORY: 'HIST',
  RELI: 'RELI', CRE: 'RELI', RELIGION: 'RELI',
  IRE: 'IRE',
  ENGL: 'ENGL', ENG: 'ENGL', ENGLISH: 'ENGL',
  LITT: 'LITT', LIT: 'LITT', LITERATURE: 'LITT',
  KISW: 'KISW', KISWAHILI: 'KISW',
  PE: 'PE', PHED: 'PE',
  BUST: 'BUST', BUS: 'BUST', BUSINESS: 'BUST',
  HMSC: 'HMSC', HOSC: 'HMSC',
  COMP: 'COMP', COMPUTER: 'COMP',
  GERM: 'GERM', GERMAN: 'GERM', GERMANY: 'GERM',
  FREN: 'FREN', FRENCH: 'FREN',
  MUSC: 'MUSC', MUSIC: 'MUSC',
  MATH: 'MATH', MATHS: 'MATH', MATHEMATICS: 'MATH',
  ECDE: 'ECDE',
  AGRI: 'AGRI', AGR: 'AGRI', AGRIC: 'AGRI', AGRICULTURE: 'AGRI',
  PHYS: 'PHYS', PHY: 'PHYS', PHYC: 'PHYS', PHYSICS: 'PHYS',
  CHEM: 'CHEM', CHEMISTRY: 'CHEM',
  BIO: 'BIO', BIOL: 'BIO', BIOLOGY: 'BIO',
};

/** A unit code's letters as a subject, when an option row's heading doesn't say ("PESP 131" is PE). */
const CODE_SUBJECT: Record<string, string> = {
  GEOG: 'GEO', HIST: 'HIST', RELI: 'RELI', ISLA: 'IRE', ENGL: 'ENGL', LITT: 'LITT', KISW: 'KISW', PESP: 'PE',
  BCOM: 'BUST', HOSC: 'HMSC', BCHM: 'HMSC', COSC: 'COMP', GERM: 'GERM', FREN: 'FREN', MUSC: 'MUSC', MATH: 'MATH', STAT: 'MATH',
  BOTA: 'BIO', ZOOL: 'BIO', BIOL: 'BIO', CHEM: 'CHEM', PHYS: 'PHYS',
};

/** The subject a unit's code stands for ("GEOG 120" -> GEO, "HOSC 222" -> HMSC), or null. */
export function codeSubject(code: string): string | null {
  return CODE_SUBJECT[(/^[A-Za-z]+/.exec(code.trim())?.[0] ?? '').toUpperCase()] ?? null;
}

export function subjectsOf(combo: string): string[] {
  return combo
    .toUpperCase()
    .split(/[/\-&]/)
    .map((s) => s.replace(/[^A-Z]/g, ''))
    .map((s) => SUBJECT_SPELLING[s] ?? '')
    .filter(Boolean);
}

const SUBJECT_NAMES: Array<[RegExp, string]> = [
  [/MATH|STATISTICS/, 'MATH'], [/GEOGRAPHY/, 'GEO'], [/RELIGIO/, 'RELI'], [/HISTORY/, 'HIST'], [/ENGLISH/, 'ENGL'],
  [/LITERATURE/, 'LITT'], [/BUSINESS/, 'BUST'], [/HOME\W*SCIENCE/, 'HMSC'], [/COMPUTER/, 'COMP'], [/KISWAHILI/, 'KISW'],
  [/GERMAN/, 'GERM'], [/PHYSICAL\s+EDUCATION/, 'PE'], [/FRENCH/, 'FREN'], [/MUSIC/, 'MUSC'], [/\bIRE\b/, 'IRE'],
  [/BIOLOGY/, 'BIO'], [/CHEMISTRY/, 'CHEM'], [/PHYSICS/, 'PHYS'], [/AGRICULTURE/, 'AGRI'],
  [/ECONOMICS/, 'ECON'], [/SOCIOLOGY/, 'SOCI'],
];

/** A track of Mathematics: "APPLIED OPTION", "PURE OPTION", "STATISTICS". */
const TRACKS: Array<[RegExp, string]> = [[/\bAPPLIED\b/, 'APP'], [/\bPURE\b/, 'PURE'], [/\bSTAT(?:ISTICS|S)?\b/, 'STAT']];

export interface OptionHeading {
  /** The subject, or null when the heading names none the reader knows. */
  subject: string | null;
  /** A track of the subject under way ("APPLIED OPTION" under MATHEMATICS OPTION), or of the one it names. */
  track: string | null;
  students: number | null;
}

/**
 * An option heading: "GEOGRAPHY OPTION", "(PURE MATHEMATICS OPTION)", "HOMESCIENCE", "ENGLISH OPTION 40",
 * "MATHEMATICS OPTION/APPLIED", and, under an option already (`within`) or before a class's first unit,
 * a subject's name alone: "KISWAHILI 58", "HISTORY Y4S2 40", "STATISTICS". `current` is the
 * subject of the option under way, for its tracks ("APPLIED OPTION" under Mathematics).
 */
export function optionHeading(text: string, current: string | null, within: boolean): OptionHeading | undefined {
  const t = text.toUpperCase();
  if (/\bSPECIALI[SZ]ATION\b/.test(t)) return { subject: null, track: null, students: null };
  const named = SUBJECT_NAMES.find(([re]) => re.test(t))?.[1] ?? null;
  const counted = t.replace(/\([^)]*\)/g, (m) => (/^\(\s*\d{1,4}\s*\)$/.test(m) ? m : ' ')).replace(PHONES, ' ');
  const n = /\b(\d{1,4})\b(?!.*\b\d)/.exec(counted.replace(/\bY(?:EAR)?\s*\d\s*S(?:EM(?:ESTER)?)?\s*\d\b/g, ' '));
  const students = n && Number(n[1]) > 0 ? Number(n[1]) : null;
  const track = TRACKS.find(([re]) => re.test(t))?.[1] ?? null;
  const isOption = /\bOPTION\b/.test(t) || /^\W*(HOME\s*SCIENCE|PHYSICAL EDUCATION AND SPORTS?|PURE MATHS)\W*$/.test(t);
  // A subject's name and nothing else but a year, a number or a class rep: "KISWAHILI 58", "CHEMISTRY(Lilian 07…)".
  const bare = t.replace(/\([^)]*\)/g, ' ').replace(/\bY(?:EAR)?\s*\d\s*S(?:EM(?:ESTER)?)?\s*\d\b/g, ' ').replace(/[^A-Z]+/g, ' ').trim();
  const alone = within && named !== null && bare.length <= 30 && SUBJECT_NAMES.some(([re]) => re.test(bare))
    && bare.split(' ').every((w) => w === 'AND' || w === 'SPORTS' || w === 'SCIENCE' || w === 'EDUCATION' || SUBJECT_NAMES.some(([re]) => re.test(w)) || TRACKS.some(([re]) => re.test(w)));
  if (!isOption && !alone) return undefined;
  // A track of Mathematics, under Mathematics or naming it: "APPLIED OPTION", "MATHEMATICS OPTION/APPLIED", "STATISTICS".
  if (track && (current === 'MATH' || named === 'MATH')) return { subject: 'MATH', track, students };
  // An option this reader doesn't know by name ("FILM OPTION"): its first word stands for it.
  const own = named ?? (isOption ? (/^\W*([A-Z]{3,})/.exec(t.replace(/\bOPTION\b/, ''))?.[1]?.slice(0, 4) ?? null) : null);
  return { subject: own, track: null, students };
}

/**
 * The subject a teaching-methods unit is for, from its title: "Geography Subject Methods", "Methods
 * of Teaching Biology", "Literature in English Subject Methods". Only that subject's students take it.
 */
export function methodsSubject(title: string): string | null {
  const t = title.toUpperCase();
  if (!/\bSUBJECT\s+METHODS?\b|\bMETHODS\s+OF\s+TEACHING\b/.test(t)) return null;
  const pairs: Array<[RegExp, string]> = [
    [/LITERATURE/, 'LITT'], [/ENGLISH/, 'ENGL'], [/MATH/, 'MATH'], [/GEOGRAPHY/, 'GEO'], [/HISTORY/, 'HIST'],
    [/RELIGIO/, 'RELI'], [/BUSINESS/, 'BUST'], [/HOME\W*SCIENCE/, 'HMSC'], [/COMPUTER/, 'COMP'], [/KISWAHILI/, 'KISW'],
    [/GERMAN/, 'GERM'], [/FRENCH/, 'FREN'], [/MUSIC/, 'MUSC'], [/PHYSICAL\s+EDUCATION|\bP\.?\s*E\b/, 'PE'],
    [/BIOLOGY/, 'BIO'], [/CHEMISTRY/, 'CHEM'], [/PHYSICS/, 'PHYS'], [/AGRICULTURE/, 'AGRI'],
    [/ECONOMICS/, 'ECON'], [/SOCIOLOGY/, 'SOCI'],
  ];
  // A subject this reader doesn't know by name ("Arts and Craft Subject Methods"): its first word stands for it.
  return pairs.find(([re]) => re.test(t))?.[1] ?? /^\W*([A-Z]{3,})/.exec(t)?.[1]?.slice(0, 4) ?? null;
}

// -- unit rows -------------------------------------------------------------------------------------

const CODE = /^([A-Za-z]{2,5})\s*-?\s*(\d{2,5})(.*)$/;

/** "EDFO 112 / Group A1" -> EDFO 112, group A1; "ENGL 103D(A2)" -> group D of A2; "HIST 131C" -> group C. */
export function codeCell(cell: string): { code: string; group: string | null; groupOf: string | null } | null {
  const m = CODE.exec(clean(cell));
  if (!m) return null;
  let rest = m[3]!;
  let groupOf: string | null = null;
  const hint = /\(\s*([A-Z]\d{0,2})\s*\)/i.exec(rest);
  if (hint) {
    groupOf = hint[1]!.toUpperCase();
    rest = rest.replace(hint[0], ' ');
  }
  rest = rest.replace(/\b(?:GROUP|GRP|GR)\b\.?/gi, ' ').replace(/[/\\]/g, ' ').trim();
  if (rest && !/^[\s\d]*[A-Z]\d{0,2}$/i.test(rest)) return null;
  const g = /([A-Z]\d{0,2})$/i.exec(rest);
  return { code: `${m[1]!.toUpperCase()} ${m[2]!}`, group: g ? g[1]!.toUpperCase() : null, groupOf };
}

const TITLES: Array<[RegExp, string]> = [
  [/^(?:dr|doctor)\b\.?\s*/i, 'Dr.'], [/^prof(?:essor)?\b\.?\s*/i, 'Prof.'], [/^mrs\b\.?\s*/i, 'Mrs.'],
  [/^mr\b\.?\s*/i, 'Mr.'], [/^(?:ms|miss|madam)\b\.?\s*/i, 'Ms.'], [/^(?:sister|sr)\b\.?\s*/i, 'Sister'], [/^rev\b\.?\s*/i, 'Rev.'],
];

/** A lecturer cell that names a department or an arrangement, not a person. */
function namesNoPerson(raw: string): boolean {
  return !/[a-z]/.test(raw) || /co-?ordination|\bsection\b|\bdepartment\b|\bdept\b|\bschool of\b/i.test(raw);
}

export const lecturerKey = (name: string): string => name.toLowerCase().replace(/[^a-z]/g, '');

/** "Dr. Misheck Nkanga (PT)", "Dr. Joseph (PT) Kithinji", "Ms Gladys    Karimi Rwaimba (PT)". */
export function lecturerOf(raw: string, phone: string): DocLecturer | null {
  let text = clean(raw);
  if (!text || namesNoPerson(text)) return null;
  const pt = /\(\s*p\s*\/?\s*t\s*\)/i.test(text);
  text = clean(text.replace(/\(\s*[fp]\s*\/?\s*t\s*\)/gi, ' '));
  let title = '';
  for (const [re, t] of TITLES) {
    if (re.test(text)) {
      title = t;
      text = clean(text.replace(re, ''));
      break;
    }
  }
  const fullName = text.replace(/[.,;-]+$/, '');
  if (!/[A-Za-z]{2}/.test(fullName)) return null;
  return {
    title,
    fullName: fullName.slice(0, 255),
    employmentType: pt ? 'part_time' : 'full_time',
    phone: clean(phone).replace(/[^\d+ ]/g, '').slice(0, 40),
    key: lecturerKey(fullName),
  };
}

const number = (cell: string | undefined): number | null => {
  const m = /^\s*(\d+(?:\.\d+)?)\s*$/.exec(cell ?? '');
  return m ? Number(m[1]) : null;
};

interface Columns { code: number; title: number; l: number; p: number; cf: number; lecturer: number; phone: number }
const DEFAULT_COLUMNS: Columns = { code: 0, title: 1, l: 2, p: 3, cf: 4, lecturer: 5, phone: 6 };

/** A heading row ("Course code | Course Title | L | P | CF | LECTURER | PHONE.NO") as column positions. */
function columnsOf(cells: string[]): Columns | null {
  const at = (re: RegExp) => cells.findIndex((c) => re.test(c.trim()));
  const code = at(/^(course\s*|unit\s*)?code$/i);
  const title = at(/title|^(unit|course)\s*name$/i);
  if (code < 0 || title < 0) return null;
  const found = { l: at(/^(i\/)?l$/i), p: at(/^p(\/t)?$/i), cf: at(/^c\.?\s?f\.?$/i), lecturer: at(/lecturer/i), phone: at(/phone|contact/i) };
  return {
    code, title,
    l: found.l >= 0 ? found.l : title + 1,
    p: found.p >= 0 ? found.p : title + 2,
    cf: found.cf >= 0 ? found.cf : title + 3,
    lecturer: found.lecturer >= 0 ? found.lecturer : title + 4,
    phone: found.phone >= 0 ? found.phone : title + 5,
  };
}

const NOT_TAUGHT = /industrial\s+attachment|teaching\s+practice|field\s+attachment/i;

// -- the document ----------------------------------------------------------------------------------

/** The one text of a heading row (other cells empty), or null for a row of several values. */
function headingText(block: DocumentBlock): string | null {
  if (block.kind === 'p') return block.text || null;
  const filled = block.cells.filter((c) => c.trim());
  if (filled.length === 0) return null;
  if (filled.length === 1 || (filled.length === 2 && filled[1]!.trim().length <= 6)) return filled[0]!;
  return null;
}

export function readAllocationBlocks(blocks: DocumentBlock[]): AllocationDocument {
  const doc: AllocationDocument = { department: '', cohorts: [], rows: [], skipped: [] };
  let programme = '';
  let servicing: string | null = null;
  let inServicing = false;
  let sectionMode: CourseMode = 'regular';
  let cohort: DocCohort | null = null;
  let part = 'common' as DocRow['part'];
  let subject: string | null = null;
  let track: string | null = null;
  let elective: DocRow['elective'] = null;
  let electiveBlocks = 0;
  let columns: Columns = DEFAULT_COLUMNS;
  let line = 0;

  // A programme heading giving its students but no year ("BACHELOR OF EDUCATION(ARTS): SEP 2026
  // INTAKE (200 students)") is taken as a class; if a year heading follows before any unit row
  // ("YEAR 1 SEMESTER 2"), it was the programme of that year instead, with its number.
  let yearless: DocCohort | null = null;

  const startCohort = (text: string, ys: { year: number | null; semester: number | null; index: number }) => {
    const heading = yearless;
    yearless = null;
    if (heading && ys.year !== null && doc.cohorts.at(-1) === heading && heading.groups.length === 0
      && !doc.rows.some((r) => r.cohortId === heading.id)) {
      doc.cohorts.pop();
    }
    const before = text.slice(0, ys.index);
    // The heading's own words before the year name the programme ("FILM AND THEATRE Y1S2"), unless
    // it starts at the year ("YEAR 1 SEMESTER 2 – (80 Students)") under a programme heading.
    const named = /[A-Za-z]{3}/.test(before.replace(/\bYEAR\b/i, '')) ? programmeNameOf(before) : '';
    const join = JOINS_GROUP.exec(text);
    cohort = {
      id: `c${doc.cohorts.length + 1}`,
      heading: text.slice(0, 300),
      programmeName: named || programme,
      year: ys.year,
      semester: ys.semester,
      students: studentsIn(text.slice(ys.index)) ?? studentsIn(text) ?? (heading && ys.year !== null ? heading.students : null),
      mode: modeIn(text) ?? sectionMode,
      servicing: inServicing ? servicing : null,
      groups: [],
      joinsGroup: join ? join[1]!.toUpperCase() : null,
      optionStudents: {},
    };
    doc.cohorts.push(cohort);
    part = 'common';
    subject = null;
    track = null;
    elective = null;
    electiveBlocks = 0;
  };

  const setOption = (o: OptionHeading) => {
    // A track keeps its subject; a subject's own heading starts it with no track.
    const sameSubject = o.track !== null && o.subject === subject;
    part = 'option';
    subject = o.subject;
    track = o.track;
    elective = null;
    if (o.subject && o.students && cohort && !sameSubject) (cohort).optionStudents[o.subject] = o.students;
  };

  for (const block of blocks) {
    const text = headingText(block);
    if (block.kind === 'row') {
      const cols = columnsOf(block.cells);
      if (cols) {
        columns = cols;
        continue;
      }
    }
    const codeAt = block.kind === 'row' ? codeCell(block.cells[columns.code] ?? '') : null;
    if (block.kind === 'row' && codeAt && (block.cells[columns.title] ?? '').trim()) {
      const cells = block.cells;
      const title = clean(cells[columns.title] ?? '');
      const lecturerCell = clean(cells[columns.lecturer] ?? '');
      line++;
      if (!cohort) {
        doc.skipped.push({ line, code: codeAt.code, title, why: 'It is not under a class heading (year and semester).' });
        continue;
      }
      if (NOT_TAUGHT.test(title) || /co-?ordination/i.test(lecturerCell)) {
        doc.skipped.push({ line, code: codeAt.code, title, why: 'Not taught on campus (attachment, teaching practice or co-ordination).' });
        continue;
      }
      const lecturer = lecturerOf(lecturerCell, cells[columns.phone] ?? '');
      const prefix = codeAt.code.split(' ')[0]!;
      // A subject's teaching methods, wherever the document lists it, are for that subject's students.
      const methods = methodsSubject(title);
      doc.rows.push({
        line,
        cohortId: (cohort as DocCohort).id,
        code: codeAt.code,
        title: title.slice(0, 255),
        lecture: number(cells[columns.l]),
        practical: number(cells[columns.p]),
        cf: number(cells[columns.cf]),
        lecturer,
        lecturerNote: lecturer ? '' : lecturerCell.slice(0, 80),
        group: codeAt.group,
        groupOf: codeAt.groupOf,
        part: methods ? 'option' : part,
        subject: methods ?? (part === 'option' ? (subject ?? CODE_SUBJECT[prefix] ?? null) : null),
        track: !methods && part === 'option' && (subject ?? CODE_SUBJECT[prefix]) === 'MATH' ? track : null,
        elective: methods ? null : elective,
      });
      continue;
    }
    if (text === null) continue;
    const t = clean(text);
    if (/^\W*TOTALS?\b/i.test(t)) continue;

    const group = GROUP_LINE.exec(t);
    if (group && cohort) {
      const body = group[2]!;
      const combos = body
        .replace(/\([^)]*\)/g, ' ')
        .replace(PHONES, ' ')
        .split(/[,;]/)
        .map((c) => clean(c.replace(/\b[A-Z][a-z]+\b/g, ' ').replace(/[-–]\s*$/, '')))
        .filter((c) => /[A-Z]{2}/.test(c));
      const counted = body.replace(PHONES, ' ');
      const n = /\bN\s*=\s*(\d{1,4})/i.exec(counted) ?? /\(\s*(\d{1,4})\s*(?:-?\s*STUDENTS?)?\s*\)/i.exec(counted) ?? /(?:^|[\s,)])(\d{2,4})\s*$/.exec(counted);
      (cohort as DocCohort).groups.push({
        label: group[1]!.toUpperCase(),
        combos,
        subjects: [...new Set(combos.flatMap(subjectsOf))],
        students: n && Number(n[1]) > 0 ? Number(n[1]) : null,
      });
      continue;
    }

    // "ELECTIVE COURSES B (ANY ONE) Y1S2", "Students to select any two": the class's own electives, kept as its units.
    // Of the class's common units, or of an option's ("PHYSICS OPTION" ... "ELECTIVES: CHOOSE ONE"), a list of
    // its own: each student takes only some of it. A second heading before the list's first unit
    // ("GROUP II ELECTIVES", then "Students to select any two") says how many.
    if (ELECTIVE_HEADING.test(t) && t.length <= 120) {
      if (cohort && (part === 'common' || part === 'option')) {
        const listed = elective !== null && doc.rows.some((r) => r.cohortId === (cohort as DocCohort).id && r.elective?.block === elective!.block);
        if (elective && !listed) elective = { block: elective.block, choose: Math.max(elective.choose, electiveChoice(t)) };
        else elective = { block: ++electiveBlocks, choose: electiveChoice(t) };
      }
      continue;
    }
    // A new part of the document ("POSTGRADUATE PROGRAMMES") ends an ODEL part unless it says ODEL itself.
    if (/\bPROGRAMMES\b/i.test(t) && !yearSemester(t)) {
      sectionMode = modeIn(t) ?? 'regular';
      continue;
    }
    // Under an option, or before a class's first unit, a subject's name is the next option ("KISWAHILI 58",
    // "HISTORY Y4S2 40": B.A. Y4S2's History option), not a programme.
    const started = cohort !== null && (part === 'option' || !doc.rows.some((r) => r.cohortId === (cohort as DocCohort).id));
    const bareOption = started && !PROGRAMME.test(t) ? optionHeading(t, subject, true) : undefined;
    if (bareOption && bareOption.subject) {
      setOption(bareOption);
      continue;
    }
    const ys = yearSemester(t);
    if (ys && (PROGRAMME.test(t.slice(0, ys.index)) || /^\W*(YEAR|Y\d|L\d)/i.test(t) || programme)) {
      startCohort(t, ys);
      continue;
    }
    // A programme heading with a number of students but no year ("(MASTER OF ARTS IN RELIGION) 7 STUDENTS") is a class too.
    if (!ys && PROGRAMME.test(t) && !NOT_PROGRAMME.test(t) && studentsIn(t) !== null && t.length <= 200) {
      const plain = t.replace(/^\(\s*/, '').replace(/\)\s*(?=\d)/, ' ');
      const cut = /\(?\s*\d{1,4}\s*[-–]?\s*STUDENTS?\b|\bN\s*=/i.exec(plain)?.index ?? plain.length;
      startCohort(plain, { year: null, semester: null, index: cut });
      yearless = cohort;
      programme = (cohort as DocCohort | null)?.programmeName || programme;
      continue;
    }
    if (/SERVICING/i.test(t)) {
      inServicing = true;
      servicing = null;
      continue;
    }
    if (DEPARTMENT_HEADING.test(t) && !ys) {
      if (inServicing) {
        servicing = clean(t.replace(/^\W*(?:\d+\s*\.|[A-Z]\s*\)\s*\.?)\s*/, '')).slice(0, 120);
        sectionMode = modeIn(t) ?? 'regular';
      }
      else if (!doc.department) doc.department = t.slice(0, 120);
      continue;
    }
    const mode = modeIn(t);
    if (/ALLOCATION/i.test(t) && /\((REGULAR|ODE?L)\)/i.test(t)) {
      sectionMode = mode ?? 'regular';
      continue;
    }
    if (inServicing && mode && t.length < 40 && !PROGRAMME.test(t)) {
      sectionMode = mode;
      continue;
    }
    if (/^\W*(COMMON|CORE)\s+UNITS?\W*$/i.test(t)) {
      part = 'common';
      subject = null;
      elective = null;
      continue;
    }
    // "Sociology of Education (core courses)": the class's core again, after its electives.
    if (/\bCORE\s+(COURSES?|UNITS?)\b/i.test(t) && t.length <= 80 && !yearSemester(t)) {
      elective = null;
      continue;
    }
    const option = optionHeading(t, part === 'option' ? subject : null, false);
    if (option !== undefined) {
      setOption(option);
      continue;
    }
    if (PROGRAMME.test(t) && !NOT_PROGRAMME.test(t) && t.length <= 160) {
      programme = programmeNameOf(t);
      cohort = null;
    }
  }
  return doc;
}

/** A Word allocation (.docx), or its PDF. */
export async function readAllocation(file: Buffer): Promise<AllocationDocument> {
  if (isPdf(file)) return readAllocationBlocks(await pdfBlocks(file));
  // A .docx is a zip; anything else is neither.
  if (file.subarray(0, 4).toString('latin1') !== 'PK\u0003\u0004') {
    throw new AppError(422, ErrorCode.VALIDATION_FAILED, 'That is not a Word document (.docx) or a PDF. Save it as one of those and upload it again.');
  }
  return readAllocationBlocks(await documentBlocks(file));
}

/** One of several documents read together: its file name and the lines (numbered across all of them) that are its own. */
export interface DocPart {
  name: string;
  firstLine: number;
  lastLine: number;
  classes: number;
  rows: number;
}

/**
 * Several allocation documents of one department (regular and ODEL, one per programme, a
 * servicing list…) read as one: their classes and unit rows side by side, so the same unit
 * with the same lecturer in two of them is still one class. Unit rows are numbered on across
 * the documents (the second's first row follows the first's last), and `parts` says which
 * lines are whose. A single document is returned as it was read.
 */
export function combineAllocations(docs: Array<{ name: string; doc: AllocationDocument }>): AllocationDocument & { parts: DocPart[] } {
  const out: AllocationDocument & { parts: DocPart[] } = { department: '', cohorts: [], rows: [], skipped: [], parts: [] };
  const departments: string[] = [];
  let offset = 0;
  docs.forEach(({ name, doc }, i) => {
    const id = (c: string) => (docs.length > 1 ? `d${i + 1}${c}` : c);
    const lines = [...doc.rows.map((r) => r.line), ...doc.skipped.map((s) => s.line)];
    const last = lines.length ? Math.max(...lines) : 0;
    if (doc.department && !departments.includes(doc.department)) departments.push(doc.department);
    out.cohorts.push(...doc.cohorts.map((c) => ({ ...c, id: id(c.id) })));
    out.rows.push(...doc.rows.map((r) => ({ ...r, cohortId: id(r.cohortId), line: r.line + offset })));
    out.skipped.push(...doc.skipped.map((s) => ({ ...s, line: s.line + offset })));
    out.parts.push({ name, firstLine: offset + 1, lastLine: offset + last, classes: doc.cohorts.length, rows: doc.rows.length });
    offset += last;
  });
  out.department = departments.join(' · ');
  return out;
}
