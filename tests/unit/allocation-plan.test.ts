import { describe, expect, it } from 'vitest';
import type { DocumentBlock } from '../../src/modules/teaching/exam-list.read.js';
import { codeCell, combineAllocations, electiveChoice, lecturerOf, methodsSubject, readAllocationBlocks, studentsIn } from '../../src/modules/teaching/allocation.read.js';
import { fitProgramme, planAllocation, weeklyHoursOf } from '../../src/modules/teaching/allocation.plan.js';

/**
 * A department's course allocation read and planned, in the shapes of the
 * Directorate's January-April 2027 documents (Computer Science and Education),
 * with made-up people.
 */

const p = (text: string): DocumentBlock => ({ kind: 'p', text });
const row = (...cells: string[]): DocumentBlock => ({ kind: 'row', cells });
const HEAD = row('Course code', 'Course Title', 'L', 'P', 'CF', 'LECTURER', 'PHONE.NO');

/** Computer Science: its own classes, then servicing other departments. */
const computing: DocumentBlock[] = [
  p('DEPARTMENT OF COMPUTER SCIENCE AND ICT'),
  p('JAN-APR 2027 COURSE ALLOCATION'),
  p('BACHELOR OF SCIENCE IN COMPUTER SCIENCE'),
  row('YEAR 1 SEMESTER 2- (80 Students) - Sam 0700000001'),
  HEAD,
  row('ETHI 101', 'Ethical Principles and Practices', '15', '30', '3.0', 'Dr. Amos Test (PT)', '0700000002'),
  row('COSC 102', 'Discrete Structures', '45', '0', '3.0', 'Bea Example (FT)', '0700000003'),
  row('TOTAL', '60', '30', '6.0', ''),
  row('COSC 281', 'Industrial Attachment I (INTERNAL)', '0', '120', '3.0', 'Co-ordination'),
  row('YEAR 4 SEMESTER 1- (2 students) Rep 0700000004 ODEL'),
  HEAD,
  row('COSC 482', 'Computer System Project 1', '30', '30', '3.0', 'Bea Example (FT)', '0700000003'),
  p('SERVICING FOR OTHER DEPARTMENTS'),
  p('1.DEPARTMENT OF BASIC SCIENCE'),
  row('BACHELOR OF SCIENCE IN ACTUARIAL SCIENCE YEAR 1 SEMESTER 2 GSS SEP 2026 INTAKE (20 STUDENTS) class rep no. 0700000005'),
  HEAD,
  row('COSC 103', 'Introduction to ICT skills', '30', '30', '3.0', 'Cy Sample (FT)', '0700000006'),
  row('BACHELOR OF SCIENCE IN MATHEMATICS YEAR 1 SEMESTER 2 GSS SEP 2026 INTAKE (7 STUDENTS)'),
  HEAD,
  row('COSC 103', 'Introduction to ICT Skills', '30', '30', '3.0', 'Cy Sample (FT)', '0700000006'),
  p('2.DEPARTMENT OF BUSINESS'),
  row('BACHELOR OF COMMERCE Y1S2 (75 STUDENTS) SEPT 2026 INTAKE 0700000007-Rep'),
  HEAD,
  row('COSC 103', 'Introduction to ICT skills', '30', '15', '3.0', 'Dee Placeholder (FT)', '0700000008'),
  p('3.DEPARTMENT OF DRYLAND AGRICULTURE AND NATURAL'),
  row('BACHELOR OF SCIENCE IN AGRICULTURAL EDUCATION AND EXTENSION Y1S2 SEPTEMBER 2026 INTAKE (820 STUDENTS)'),
  row('Group A: Rep 0700000009 (164-STUDENTS)'),
  row('Group B: Rep 0700000010 (164-STUDENTS)'),
  row('COMMON UNITS'),
  HEAD,
  row('COSC 103 Group A', 'Introduction to ICT Skills', '30', '30', '3.0', 'Bea Example (FT)', '0700000003'),
  row('COSC 103 Group B', 'Introduction to ICT Skills', '30', '30', '3.0', 'Cy Sample (FT)', '0700000006'),
];

/** Education: groups by subject combination, common units per group, options, a class joining a group, and ODEL. */
const education: DocumentBlock[] = [
  p('DEPARTMENT OF EDUCATIONAL FOUNDATIONS, PSYCHOLOGY AND ECDE'),
  p('COURSE ALLOCATION JAN-APRIL 2027 (REGULAR)'),
  row('BACHELOR OF EDUCATION(ARTS): Y1S2 N= 600 INTAKE: SEP 2025 C:'),
  row('Group A1: ENGL/LITT(0700000011-Rep)(165), ECDE(30)'),
  row('Group B: KISW/RELI(Rep-0700000012), PE/RELI (176)'),
  row('Group C1: GEO/HIST,'),
  row('Group U1: KISW/RELI(Rep-0700000013), RELI/COMP'),
  row('COMMON UNITS'),
  row('CODE', 'TITLE', 'I/L', 'P/T', 'CF', 'LECTURER', 'CONTACT'),
  row('EDFO 112 / Group A1', 'Sociology of Education', '30', '15', '3.0', 'Dr. Eve Teacher (FT)', '0700000014'),
  row('EDCI 101 / GROUP A1', 'Family Life Education', '30', '15', '3.0', 'DECIA', ''),
  row('EDFO 112 / Group B', 'Sociology of Education', '30', '15', '3.0', 'Mr. Fred Tutor (PT)', '0700000015'),
  row('EDFO 112 / Group C1', 'Sociology of Education', '30', '15', '3.0', 'Ms Gina   Lecturer (PT)', '0700000016'),
  row('EDFO 112 / Group U', 'Sociology of Education', '30', '15', '3.0', 'Dr. Eve Teacher (FT)', '0700000014'),
  row('SPECIALIZATION UNITS'),
  row('RELIGION OPTION'),
  row('RELI 103 Group A', 'Foundations of Religion', '30', '15', '3.0', 'Hal Pastor', '0700000017'),
  row('RELI 103 Group B', 'Foundations of Religion', '30', '15', '3.0', 'Ida Scholar', '0700000018'),
  row('ENGLISH OPTION'),
  row('ENGL 103A (A1)', 'Origins and Development of the English Language', '30', '15', '3.0', 'Dr. Jo Linguist', '0700000019'),
  row('BACHELOR OF EDUCATION IN EARLY CHILDHOOD DEVELOPMENT EDUCATION INTAKE: SEP 2026 Y1S2 C: (30) (GROUP A1)'),
  row('EDFO 112', 'Sociology of Education', '30', '15', '3.0', 'Dr. Eve Teacher (FT)', '0700000014'),
  row('EDCI 352 Group A', 'Teaching Practice II', '30', '30', '6.0', ''),
  p('COURSE ALLOCATION JAN-APRIL 2027 (ODEL)'),
  row('BACHELOR OF EDUCATION (ARTS) Y1S2, N= 5    MAY 2026 ODEL'),
  row('COMMON UNITS'),
  row('EDFO 112', 'Sociology of Education', '30', '15', '3.0', 'Mr. Kim Distance (PT)', '0700000020'),
  p('POSTGRADUATE PROGRAMMES'),
  row('(MASTER OF ARTS IN RELIGION) 7 STUDENTS'),
  HEAD,
  row('COSC 801', 'Computer Use and Application in Research', '30', '30', '3.0', 'Dr. Joseph (PT) Researcher', '0700000021'),
];

const label = (plan: ReturnType<typeof planAllocation>, key: string) => {
  const c = plan.courses.find((x) => x.key === key)!;
  return `${c.programme} Y${c.year}S${c.semester}${c.subClass ? ` (${c.subClass})` : ''}`;
};
const groupsOf = (plan: ReturnType<typeof planAllocation>, code: string) =>
  plan.units.find((u) => u.code === code)!.groups.map((g) => ({
    label: g.label,
    lecturer: g.lecturerKey,
    note: g.lecturerNote,
    members: g.members.map((m) => (m.students ? `${label(plan, m.courseKey)}=${m.students}` : label(plan, m.courseKey))),
  }));

describe('reading the cells', () => {
  it('reads group names in every way the documents write them', () => {
    expect(codeCell('EDFO 112 / Group A1')).toEqual({ code: 'EDFO 112', group: 'A1', groupOf: null });
    expect(codeCell('COSC 103 Group A')).toEqual({ code: 'COSC 103', group: 'A', groupOf: null });
    expect(codeCell('HIST 131C')).toEqual({ code: 'HIST 131', group: 'C', groupOf: null });
    expect(codeCell('HIST 152 D')).toEqual({ code: 'HIST 152', group: 'D', groupOf: null });
    expect(codeCell('ENGL 103D(A2)')).toEqual({ code: 'ENGL 103', group: 'D', groupOf: 'A2' });
    expect(codeCell('HIST 131 / /120A')).toEqual({ code: 'HIST 131', group: 'A', groupOf: null });
    expect(codeCell('DIIT 0241')).toEqual({ code: 'DIIT 0241', group: null, groupOf: null });
    expect(codeCell('Course code')).toBeNull();
  });

  it('reads a lecturer, and no lecturer from a department code', () => {
    expect(lecturerOf('Dr. Joseph (PT) Kithinji', '0725 000 000')).toMatchObject({ title: 'Dr.', fullName: 'Joseph Kithinji', employmentType: 'part_time', phone: '0725 000 000' });
    expect(lecturerOf('Ms Gladys    Karimi Rwaimba (PT)', '')).toMatchObject({ title: 'Ms.', fullName: 'Gladys Karimi Rwaimba' });
    expect(lecturerOf('Sister Dionisia Weveti (FT)', '')).toMatchObject({ title: 'Sister', employmentType: 'full_time' });
    for (const note of ['DECIA', 'SOCIAL SCIENCES', 'DBUST', 'Hospitality section', 'Co-ordination', '']) expect(lecturerOf(note, '')).toBeNull();
  });

  it('reads the number of students, never a phone number', () => {
    expect(studentsIn('YEAR 2 SEMESTER 2- (38 Students)- Daniel 0110991124')).toBe(38);
    expect(studentsIn('BACHELOR OF EDUCATION(ARTS): Y1S2 N= 4000 INTAKE: SEP 2025 C:')).toBe(4000);
    expect(studentsIn('POSTGRADUATE DIPLOMA IN EDUCATION Y2S1 N=(21) Intake Jan 2026')).toBe(21);
    expect(studentsIn('… Y1S2 C: (30) (GROUP A1)')).toBe(30);
    expect(studentsIn('… Y1S2 2026 -SEPTEMBER INTAKE (50 GSS) Naftaly – 0762672304')).toBe(50);
    expect(studentsIn('… Y1S2 APPLIED PHYSICS GSS (XX STUDENTS) Class Rep Andrew 0707946924')).toBeNull();
    expect(studentsIn('YEAR 3 SEMESTER 1 –Kyalo 0795327617 Students')).toBeNull();
  });

  it('reads the number of students however a heading writes it, even right after a phone', () => {
    expect(studentsIn('BACHELOR OF ARTS IN GOVERNMENT AND INTERNATIONAL RELATIONS Y1S2 (2) 0719522027 30 Students')).toBe(30);
    expect(studentsIn('… Y2S2 SEP 2026 INTAKE – (23 GSS STUDENTS) DOREEN 0790391264')).toBe(23);
    expect(studentsIn('… Y3S2 2024 -SEP INTAKE (3 GSS STUDENT) 0113742647 MUSYIMI')).toBe(3);
    expect(studentsIn('BACHELOR OF ARTS (GENERAL) Y1S2 200 GSS')).toBe(200);
    expect(studentsIn('… Y3S1 SEPTEMBER 2023 INTAKE - 2 SSP PETER 0116784175')).toBe(2);
    expect(studentsIn('MASTER OF SCIENCE IN ANIMAL NUTRITION Y1S1 MAY 2024 INTAKE (3) SSP -')).toBe(3);
    expect(studentsIn('… PUBLIC POLICY AND ADMINISTRATION Y2S2 Faith SSP I STUDENT')).toBe(1);
    expect(studentsIn('MASTER OF ARTS IN LITERATURE Y1S2 10')).toBe(10);
    expect(studentsIn('… AGRICULTURAL EXTENSION MAY 2026 INTAKE Y2S1 1 WYCLIFF 0794908743')).toBe(1);
    expect(studentsIn('MASTER OF ARTS IN HISTORY Y1S1 (1) 0717073000')).toBe(1);
    expect(studentsIn('MASTER OF EDUCATION IN EDUCATION TECHNOLOGY Y1S1(5)')).toBe(5);
    expect(studentsIn('POST GRADUATE DIPLOMA IN TECHNICAL TRAINER EDUCATION L1B3N=2 MAY 2026')).toBe(2);
    // Not the students: a degree class's bracket, the year and semester, a "4/2", a blank N=.
    expect(studentsIn('BACHELOR OF ARTS IN GOVERNMENT AND INTERNATIONAL RELATIONS Y1S2 (2) 0719522027')).toBeNull();
    expect(studentsIn('BACHELOR OF ARTS (GENERAL) Y1S2 GSS/ODEL 0799510801 Geoffrey')).toBeNull();
    expect(studentsIn('… RELATIONS Y4S2 4/2 Odel')).toBeNull();
    expect(studentsIn('BACHELOR OF EDUCATION(ARTS): Y4S2 N= INTAKE: SEP 2023 C:')).toBeNull();
  });

  it('gives every unit the same teaching hours, whatever its credit factor', () => {
    expect(weeklyHoursOf([{ lecture: 30, practical: 30, cf: 3 }])).toBe(3);
    expect(weeklyHoursOf([{ lecture: 30, practical: 15, cf: 2 }])).toBe(3);
    expect(weeklyHoursOf([{ lecture: 45, practical: 15, cf: 3.5 }])).toBe(3);
    expect(weeklyHoursOf([{ lecture: null, practical: null, cf: null }])).toBe(3);
  });
});

describe('a Computer Science allocation', () => {
  const doc = readAllocationBlocks(computing);
  const plan = planAllocation(doc, [{ code: 'BSC.COMP SCI', name: 'Bachelor of Science in Computer Science' }], []);

  it('reads each class with its students and mode, and leaves out what isn\'t taught on campus', () => {
    expect(doc.department).toBe('DEPARTMENT OF COMPUTER SCIENCE AND ICT');
    expect(doc.cohorts.map((c) => [c.programmeName, c.year, c.semester, c.students, c.mode])).toEqual([
      ['BACHELOR OF SCIENCE IN COMPUTER SCIENCE', 1, 2, 80, 'regular'],
      ['BACHELOR OF SCIENCE IN COMPUTER SCIENCE', 4, 1, 2, 'odel'],
      ['BACHELOR OF SCIENCE IN ACTUARIAL SCIENCE', 1, 2, 20, 'regular'],
      ['BACHELOR OF SCIENCE IN MATHEMATICS', 1, 2, 7, 'regular'],
      ['BACHELOR OF COMMERCE', 1, 2, 75, 'regular'],
      ['BACHELOR OF SCIENCE IN AGRICULTURAL EDUCATION AND EXTENSION', 1, 2, 820, 'regular'],
    ]);
    expect(doc.cohorts[2]!.servicing).toBe('DEPARTMENT OF BASIC SCIENCE');
    expect(doc.skipped.map((s) => s.code)).toEqual(['COSC 281']);
  });

  it('matches programmes to the timetable system\'s codes', () => {
    expect(plan.courses[0]).toMatchObject({ programme: 'BSC.COMP SCI', programmeMatched: true, students: 80 });
    expect(plan.courses.find((c) => c.programmeName === 'BACHELOR OF COMMERCE')).toMatchObject({ programme: 'BACHELOR OF COMMERCE', programmeMatched: false });
  });

  it('puts the same unit with the same lecturer under several classes in one class, and keeps the groups a class defines', () => {
    expect(groupsOf(plan, 'COSC 103')).toEqual([
      { label: 'C', lecturer: 'cysample', note: '', members: ['BACHELOR OF SCIENCE IN ACTUARIAL SCIENCE Y1S2', 'BACHELOR OF SCIENCE IN MATHEMATICS Y1S2'] },
      { label: 'D', lecturer: 'deeplaceholder', note: '', members: ['BACHELOR OF COMMERCE Y1S2'] },
      { label: 'A', lecturer: 'beaexample', note: '', members: ['BACHELOR OF SCIENCE IN AGRICULTURAL EDUCATION AND EXTENSION Y1S2 (A)'] },
      { label: 'B', lecturer: 'cysample', note: '', members: ['BACHELOR OF SCIENCE IN AGRICULTURAL EDUCATION AND EXTENSION Y1S2 (B)'] },
    ]);
    expect(plan.units.find((u) => u.code === 'COSC 103')!.groups[0]!.merged).toBe(true);
    expect(plan.lecturers.map((l) => l.fullName)).toEqual(['Amos Test', 'Bea Example', 'Cy Sample', 'Dee Placeholder']);
  });
});

describe('an Education allocation', () => {
  const doc = readAllocationBlocks(education);
  const plan = planAllocation(doc, [], [{ id: 'existing-eve', fullName: 'Eve Teacher' }]);

  it('reads the groups a class heading defines', () => {
    expect(doc.cohorts[0]!.groups.map((g) => [g.label, g.subjects, g.students])).toEqual([
      ['A1', ['ENGL', 'LITT', 'ECDE'], 165],
      ['B', ['KISW', 'RELI', 'PE'], 176],
      ['C1', ['GEO', 'HIST'], null],
      ['U1', ['KISW', 'RELI', 'COMP'], null],
    ]);
    expect(doc.cohorts[1]).toMatchObject({ students: 30, joinsGroup: 'A1' });
    expect(doc.cohorts[2]).toMatchObject({ mode: 'odel', students: 5 });
    expect(doc.cohorts[3]).toMatchObject({ programmeName: 'MASTER OF ARTS IN RELIGION', year: null, students: 7, mode: 'regular' });
    expect(doc.skipped.map((s) => s.code)).toEqual(['EDCI 352']);
  });

  it('makes each subject combination of a group a class, sharing the group\'s students evenly', () => {
    const groups = plan.courses.filter((c) => c.cohortId === 'c1').map((c) => [c.programme, c.subClass, c.students, c.studentsFrom]);
    // 600 - 165 - 176 = 259 over C1 and U1; each group's number over its combinations. What isn't a
    // combination (A1's ECDE) stays as the group, with its share.
    expect(groups).toEqual([
      ['BED.ENG/LIT', 'A1', 83, 'shared'], ['BACHELOR OF EDUCATION (ARTS)', 'A1', 82, 'shared'],
      ['BED.KISW/RELI', 'B', 88, 'shared'], ['BED.PE/RELI', 'B', 88, 'shared'],
      ['BED.GEOG/HIST', 'C1', 129, 'shared'],
      ['BED.KISW/RELI', 'U1', 65, 'shared'], ['BED.RELI/COMP', 'U1', 64, 'shared'],
    ]);
    expect(plan.warnings.filter((w) => w.code === 'needs_year')).toHaveLength(1);
  });

  it('gives a common unit to each group, all its combinations together, with the class taught with group A1 joining it', () => {
    expect(groupsOf(plan, 'EDFO 112')).toEqual([
      { label: 'A1', lecturer: 'eveteacher', note: '', members: ['BED.ENG/LIT Y1S2 (A1)', 'BACHELOR OF EDUCATION (ARTS) Y1S2 (A1)', 'BACHELOR OF EDUCATION IN EARLY CHILDHOOD DEVELOPMENT EDUCATION Y1S2'] },
      { label: 'B', lecturer: 'fredtutor', note: '', members: ['BED.KISW/RELI Y1S2 (B)', 'BED.PE/RELI Y1S2 (B)'] },
      { label: 'C1', lecturer: 'ginalecturer', note: '', members: ['BED.GEOG/HIST Y1S2 (C1)'] },
      // "Group U" is the heading's U1.
      { label: 'U', lecturer: 'eveteacher', note: '', members: ['BED.KISW/RELI Y1S2 (U1)', 'BED.RELI/COMP Y1S2 (U1)'] },
      // The ODEL class is a class of its own, beside the regular one.
      { label: 'A', lecturer: 'kimdistance', note: '', members: ['BACHELOR OF EDUCATION (ARTS) Y1S2 (ODEL)'] },
    ]);
    expect(groupsOf(plan, 'EDCI 101')).toEqual([{ label: 'A1', lecturer: null, note: 'DECIA', members: ['BED.ENG/LIT Y1S2 (A1)', 'BACHELOR OF EDUCATION (ARTS) Y1S2 (A1)'] }]);
  });

  it('divides the combinations taking the subject over the option\'s groups', () => {
    // RELI is in all four combinations of B and U1: each combination sits in one of the option's two
    // groups, the biggest first to the group with fewest students, so no class is kept for both (R1).
    expect(groupsOf(plan, 'RELI 103')).toEqual([
      { label: 'A', lecturer: 'halpastor', note: '', members: ['BED.KISW/RELI Y1S2 (B)', 'BED.KISW/RELI Y1S2 (U1)'] },
      { label: 'B', lecturer: 'idascholar', note: '', members: ['BED.PE/RELI Y1S2 (B)', 'BED.RELI/COMP Y1S2 (U1)'] },
    ]);
    expect(plan.units.find((u) => u.code === 'RELI 103')!.groups.every((g) => g.shared)).toBe(true);
    // A group named in brackets takes that group only, its combinations taking the subject.
    expect(groupsOf(plan, 'ENGL 103')).toEqual([{ label: 'A', lecturer: 'jolinguist', note: '', members: ['BED.ENG/LIT Y1S2 (A1)'] }]);
  });

  it('knows a lecturer already on the list by name', () => {
    expect(plan.lecturers.find((l) => l.key === 'eveteacher')!.existingId).toBe('existing-eve');
    expect(plan.lecturers.find((l) => l.key === 'josephresearcher')).toMatchObject({ title: 'Dr.', employmentType: 'part_time' });
  });
});

describe('one code for two units', () => {
  const doc = readAllocationBlocks([
    p('DEPARTMENT OF COMPUTER SCIENCE'),
    p('DIPLOMA IN INFORMATION TECHNOLOGY'),
    row('YEAR 2 SEMESTER 1 – (3 Students)'),
    HEAD,
    row('DIIT 0275', 'Desktop Applications Development', '30', '30', '3.0', 'Pat Coder (FT)', '0700000040'),
    row('YEAR 2 SEMESTER 2 (5 Students)'),
    HEAD,
    // The same code for another unit, by the same lecturer: still two units, two classes.
    row('DIIT 0275', 'Computerized Accounting', '30', '30', '3.0', 'Pat Coder (FT)', '0700000040'),
    row('BACHELOR OF COMMERCE Y1S2 (75 STUDENTS)'),
    HEAD,
    row('DIIT 0275', 'Desktop Applications  Development', '30', '30', '3.0', 'Pat Coder (FT)', '0700000040'),
  ]);
  const plan = planAllocation(doc, [], []);

  it('keeps each title a unit of its own, timetabled apart, with every rule applying to each', () => {
    expect(plan.units.map((u) => [u.code, u.variant, u.title, u.groups.length])).toEqual([
      ['DIIT 0275', '', 'Desktop Applications Development', 1],
      ['DIIT 0275', 'COMPUTERIZEDACCOUNTING', 'Computerized Accounting', 1],
    ]);
    // The same unit and lecturer under two classes is still one class of both.
    expect(groupsOf(plan, 'DIIT 0275')[0]!.members).toEqual(['DIPLOMA IN INFORMATION TECHNOLOGY Y2S1', 'BACHELOR OF COMMERCE Y1S2']);
    expect(plan.warnings.find((w) => w.code === 'two_titles')!.message).toBe(
      'DIIT 0275 is used for 2 units ("Desktop Applications Development" and "Computerized Accounting"): they\'re kept as separate units and timetabled separately. Correct the code later if it\'s a typo.',
    );
  });
});

describe('a programme heading with its students but no year', () => {
  const doc = readAllocationBlocks([
    p('DEPARTMENT OF BIOLOGICAL SCIENCES'),
    row('BACHELOR OF SCIENCE (PHYSICS, MATHEMATICS, CHEMISTRY) GSS (4 STUDENTS)'),
    row('YEAR 4 SEMESTER 2 CORE COURSES'),
    HEAD,
    row('PHYS 417', 'Physics Project II', '0', '60', '2.0', 'Ruth Sample (FT)', '0700000001'),
    row('(MASTER OF ARTS IN RELIGION) 7 STUDENTS'),
    HEAD,
    row('RELI 811', 'Theories of Religion', '45', '0', '3.0', 'Sam Example (FT)', '0700000002'),
    row('MASTERS IN INFORMATION TECHNOLOGY Y1S1 (2 STUDENTS)'),
    HEAD,
    row('INFT 811', 'Systems Design', '45', '0', '3.0', 'Amy Test (FT)', '0700000003'),
    p('PHD IN COMPUTER SCIENCE – (1 Student)'),
    row('YEAR 1 SEMESTER 1- 1 Student'),
    HEAD,
    row('COSC 901', 'Advanced Research Methods', '60', '0', '3.0', 'Lin Kip (PT)', '0700000004'),
  ]);
  const classes = doc.cohorts.map((c) => [c.programmeName, c.year, c.semester, c.students, doc.rows.filter((r) => r.cohortId === c.id).map((r) => r.code)]);

  it('names the programme of the year heading under it, with its number of students', () => {
    expect(classes).toContainEqual(['BACHELOR OF SCIENCE (PHYSICS, MATHEMATICS, CHEMISTRY)', 4, 2, 4, ['PHYS 417']]);
    expect(classes).toContainEqual(['PHD IN COMPUTER SCIENCE', 1, 1, 1, ['COSC 901']]);
    expect(doc.cohorts.every((c) => c.programmeName.trim())).toBe(true);
  });

  it('is still a class of its own when units follow it directly', () => {
    expect(classes).toContainEqual(['MASTER OF ARTS IN RELIGION', null, null, 7, ['RELI 811']]);
    expect(classes).toContainEqual(['MASTERS IN INFORMATION TECHNOLOGY', 1, 1, 2, ['INFT 811']]);
    expect(classes).toHaveLength(4);
  });
});

describe('a programme name longer than the save takes', () => {
  it('keeps the words in brackets at its end, which tell two classes apart', () => {
    const upgrading = fitProgramme('BACHELOR OF SCIENCE IN HEALTH RECORDS AND INFORMATION MANAGEMENT (UPGRADING)');
    expect(upgrading).toBe('BACHELOR OF SCIENCE IN HEALTH RECORDS (UPGRADING)');
    expect(upgrading.length).toBeLessThanOrEqual(64);
    expect(fitProgramme('BACHELOR OF SCIENCE IN HEALTH RECORDS AND INFORMATION MANAGEMENT')).toBe('BACHELOR OF SCIENCE IN HEALTH RECORDS AND INFORMATION MANAGEMENT');
    expect(fitProgramme('X'.repeat(80))).toHaveLength(64);
  });
});

describe('science options', () => {
  it('gives a BIOLOGY, CHEMISTRY or PHYSICS OPTION unit only to the groups whose combinations take it', () => {
    const doc = readAllocationBlocks([
      p('COURSE ALLOCATION JAN-APRIL 2027 (REGULAR)'),
      row('BACHELOR OF EDUCATION(SCIENCE): Y3S2 N=300 INTAKE: SEP 2024 C:'),
      row('Group F: BIO/CHEM, BIO/PHY (120)'),
      row('Group G: MATH/PHY (130)'),
      row('Group J: MATH/CHEM (140)'),
      row('COMMON UNITS'),
      row('EDCI 321', 'Curriculum Studies', '30', '15', '3.0', 'Dr. Eve Teacher (FT)', '0700000014'),
      row('SPECIALIZATION UNITS'),
      row('BIOLOGY OPTION'),
      row('BOTA 322', 'Plant Physiology', '30', '15', '3.0', 'Dr. Liz Botanist', '0700000030'),
      row('CHEMISTRY OPTION'),
      row('CHEM 313', 'Organic Chemistry', '30', '15', '3.0', 'Dr. Max Chemist', '0700000031'),
      row('PHYSICS OPTION'),
      row('PHYS 326', 'Electronics', '30', '15', '3.0', 'Dr. Ned Physicist', '0700000032'),
    ]);
    expect(doc.cohorts[0]!.groups.map((g) => [g.label, g.subjects])).toEqual([
      ['F', ['BIO', 'CHEM', 'PHYS']], ['G', ['MATH', 'PHYS']], ['J', ['MATH', 'CHEM']],
    ]);
    const plan = planAllocation(doc, [], []);
    const classesOf = (code: string) => {
      const sub = new Map(plan.courses.map((c) => [c.key, `${c.programme} (${c.subClass})`]));
      return plan.units.find((u) => u.code === code)!.groups.flatMap((g) => g.members.map((m) => sub.get(m.courseKey))).sort();
    };
    expect(classesOf('EDCI 321')).toEqual(['BED.BIO/CHEM (F)', 'BED.BIO/PHYS (F)', 'BED.MATH/CHEM (J)', 'BED.MATH/PHYS (G)']);
    expect(classesOf('BOTA 322')).toEqual(['BED.BIO/CHEM (F)', 'BED.BIO/PHYS (F)']);
    expect(classesOf('CHEM 313')).toEqual(['BED.BIO/CHEM (F)', 'BED.MATH/CHEM (J)']);
    expect(classesOf('PHYS 326')).toEqual(['BED.BIO/PHYS (F)', 'BED.MATH/PHYS (G)']);
  });
});

describe('subject combinations as classes', () => {
  const doc = readAllocationBlocks([
    p('COURSE ALLOCATION JAN-APRIL 2027 (REGULAR)'),
    row('BACHELOR OF EDUCATION(ARTS): Y3S2 N=200 INTAKE: SEP 2024 C:'),
    row('Group C: GEO/BUST, GEO/HIST, BUST/RELI (90)'),
    row('Group D: KISW/RELI (110)'),
    row('COMMON UNITS'),
    row('EDCI 322 Group C', 'General Methods and Principles of Teaching', '30', '15', '3.0', 'Dr. Eve Teacher (FT)', '0700000014'),
    row('EDCI 337 Group C', 'Geography Subject Methods', '30', '15', '3.0', 'Dr. Eve Teacher (FT)', '0700000014'),
    row('EDCI 333', 'Religious Education Subject Methods', '30', '15', '3.0', 'Ida Scholar', '0700000018'),
  ]);
  // SMARTTT spells one combination its own way: its code is kept.
  const plan = planAllocation(doc, [{ code: 'BED.BUST/ RELI', name: 'BED.BUST/ RELI' }], []);
  const classesOf = (code: string) => {
    const name = new Map(plan.courses.map((c) => [c.key, `${c.programme} (${c.subClass})=${c.students}`]));
    return plan.units.find((u) => u.code === code)!.groups.flatMap((g) => g.members.map((m) => name.get(m.courseKey))).sort();
  };

  it('makes each combination a class, under SMARTTT\'s code when it has one', () => {
    expect(plan.courses.map((c) => [c.programme, c.subClass, c.students, c.programmeMatched])).toEqual([
      ['BED.GEOG/BUST', 'C', 30, false], ['BED.GEOG/HIST', 'C', 30, false], ['BED.BUST/ RELI', 'C', 30, true],
      ['BED.KISW/RELI', 'D', 110, false],
    ]);
  });

  it('gives a teaching-methods unit only to the combinations of its subject', () => {
    expect(classesOf('EDCI 322')).toEqual(['BED.BUST/ RELI (C)=30', 'BED.GEOG/BUST (C)=30', 'BED.GEOG/HIST (C)=30']);
    expect(classesOf('EDCI 337')).toEqual(['BED.GEOG/BUST (C)=30', 'BED.GEOG/HIST (C)=30']);
    expect(classesOf('EDCI 333')).toEqual(['BED.BUST/ RELI (C)=30', 'BED.KISW/RELI (D)=110']);
  });

  it('reads the subject of a methods unit from its title', () => {
    expect(methodsSubject('Literature in English Subject Methods')).toBe('LITT');
    expect(methodsSubject('English Language Subject Methods')).toBe('ENGL');
    expect(methodsSubject('Methods of Teaching Biology')).toBe('BIO');
    expect(methodsSubject('Home-science Subject Methods')).toBe('HMSC');
    expect(methodsSubject('P.E and Sports subject methods')).toBe('PE');
    expect(methodsSubject('General Methods and Principles of Teaching')).toBeNull();
  });
});


describe('options as their own classes', () => {
  const ba = readAllocationBlocks([
    p('COURSE ALLOCATION JAN-APRIL 2027 (REGULAR)'),
    row('BACHELOR OF ARTS Y4S2 125 STUDENTS'),
    row('COSL 423', 'Community Service Learning', '45', '0', '3', 'Dr. Eve Teacher (FT)', '0700000014'),
    row('ENGLISH OPTION 40'),
    row('ENGL 417', 'Functional Grammar', '45', '0', '3', 'Dr. Jo Linguist', '0700000019'),
    // A subject's name alone, even with the class's year, is the next option, not a programme.
    row('HISTORY Y4S2 40'),
    row('HIST 421', 'The International Working-Class Movement II', '45', '0', '3', 'Dr. Ann Historian', '0700000050'),
    row('KISWAHILI  58'),
    row('KISW 411', 'Comparative Literature in Kiswahili', '45', '0', '3', 'Dr. Ben Mwalimu', '0700000051'),
    row('ECONOMICS OPTION'),
    row('ECON 442', 'Public Finance', '45', '0', '3', 'Dr. Cy Economist', '0700000052'),
    row('MATHEMATICS OPTION/APPLIED'),
    row('MATH 304', 'Complex Analysis I', '30', '30', '3', 'Dr. Dee Maths', '0700000053'),
    row('MATH 326', 'Methods of Applied Mathematics I', '30', '30', '3', 'Dr. Dee Maths', '0700000053'),
    row('STATISTICS'),
    row('MATH 304', 'Complex Analysis I', '30', '30', '3', 'Dr. Dee Maths', '0700000053'),
    row('MATH 342', 'Quality Control Methods', '45', '0', '3', 'Dr. Eli Stats', '0700000054'),
  ]);
  const plan = planAllocation(ba, [], []);
  const name = new Map(plan.courses.map((c) => [c.key, `${c.programme} Y${c.year}S${c.semester}${c.subClass ? ` (${c.subClass})` : ''}`]));
  const membersOf = (code: string) =>
    plan.units.find((u) => u.code === code)!.groups.flatMap((g) => g.members.map((m) => `${name.get(m.courseKey)}=${m.students ?? 'all'}`)).sort();

  it('reads a subject\'s name with a number as an option, not a programme', () => {
    expect(ba.cohorts).toHaveLength(1);
    expect(ba.cohorts[0]!.optionStudents).toEqual({ ENGL: 40, HIST: 40, KISW: 58 });
    expect(ba.rows.filter((r) => r.code.startsWith('MATH')).map((r) => [r.code, r.subject, r.track])).toEqual([
      ['MATH 304', 'MATH', 'APP'], ['MATH 326', 'MATH', 'APP'], ['MATH 304', 'MATH', 'STAT'], ['MATH 342', 'MATH', 'STAT'],
    ]);
  });

  it('makes each option of a class without groups a class of its own, a track of Mathematics too', () => {
    expect(plan.courses.map((c) => [c.subClass, c.students])).toEqual([
      ['', 125], ['ENGL', 40], ['HIST', 40], ['KISW', 58], ['ECON', 25], ['MATH APP', 13], ['MATH STAT', 12],
    ]);
    expect(membersOf('ENGL 417')).toEqual(['BACHELOR OF ARTS Y4S2 (ENGL)=all']);
    expect(membersOf('HIST 421')).toEqual(['BACHELOR OF ARTS Y4S2 (HIST)=all']);
    expect(membersOf('MATH 326')).toEqual(['BACHELOR OF ARTS Y4S2 (MATH APP)=all']);
    expect(membersOf('MATH 342')).toEqual(['BACHELOR OF ARTS Y4S2 (MATH STAT)=all']);
    // Listed under two tracks: both tracks' students.
    expect(membersOf('MATH 304')).toEqual(['BACHELOR OF ARTS Y4S2 (MATH APP)=all', 'BACHELOR OF ARTS Y4S2 (MATH STAT)=all']);
  });

  it('keeps the option classes free for a common unit, counting the class once', () => {
    expect(membersOf('COSL 423')).toEqual([
      'BACHELOR OF ARTS Y4S2 (ECON)=0', 'BACHELOR OF ARTS Y4S2 (ENGL)=0', 'BACHELOR OF ARTS Y4S2 (HIST)=0',
      'BACHELOR OF ARTS Y4S2 (KISW)=0', 'BACHELOR OF ARTS Y4S2 (MATH APP)=0', 'BACHELOR OF ARTS Y4S2 (MATH STAT)=0',
      'BACHELOR OF ARTS Y4S2=all',
    ]);
  });

  it('never gives an option to every group: one no combination takes is a class of its own; Mathematics tracks split its combinations', () => {
    const bed = planAllocation(readAllocationBlocks([
      p('COURSE ALLOCATION JAN-APRIL 2027 (REGULAR)'),
      row('BACHELOR OF EDUCATION(SCIENCE): Y3S2 N=200 INTAKE: SEP 2024 C:'),
      row('Group G: MATH/PHY (60)'),
      row('Group J: BIO/CHEM (40)'),
      row('COMMON UNITS'),
      row('EDCI 322', 'General Methods and Principles of Teaching', '30', '15', '3.0', 'Dr. Eve Teacher (FT)', '0700000014'),
      row('MATHEMATICS OPTION'),
      row('APPLIED OPTION'),
      row('MATH 326', 'Methods of Applied Mathematics I', '30', '30', '3', 'Dr. Dee Maths', '0700000053'),
      row('PURE OPTION'),
      row('MATH 305', 'Algebra I', '30', '30', '3', 'Dr. Dee Maths', '0700000053'),
      row('GERMANY OPTION'),
      row('GERM 332', 'Intercultural Communication', '30', '15', '3.0', 'Ms. Wi German', '0700000055'),
    ]), [], []);
    const label = new Map(bed.courses.map((c) => [c.key, `${c.programme} (${c.subClass})`]));
    const of = (code: string) => bed.units.find((u) => u.code === code)!.groups.flatMap((g) => g.members.map((m) => label.get(m.courseKey))).sort();
    expect(bed.courses.map((c) => [c.programme, c.subClass, c.students])).toEqual([
      ['BED.MATH/PHYS', 'G APP', 30], ['BED.MATH/PHYS', 'G PURE', 30], ['BED.BIO/CHEM', 'J', 40],
      ['BACHELOR OF EDUCATION (SCIENCE)', 'GERM', 100],
    ]);
    expect(of('MATH 326')).toEqual(['BED.MATH/PHYS (G APP)']);
    expect(of('MATH 305')).toEqual(['BED.MATH/PHYS (G PURE)']);
    expect(of('GERM 332')).toEqual(['BACHELOR OF EDUCATION (SCIENCE) (GERM)']);
    expect(of('EDCI 322')).toEqual(['BED.BIO/CHEM (J)', 'BED.MATH/PHYS (G APP)', 'BED.MATH/PHYS (G PURE)']);
  });
});

describe('electives as classes of their own', () => {
  it('reads how many of a list a student takes', () => {
    expect(electiveChoice('ELECTIVE COURSES B (ANY ONE) Y1S2')).toBe(1);
    expect(electiveChoice('Students to select any two from the following')).toBe(2);
    expect(electiveChoice('Elective courses: Candidate to choose at least two courses')).toBe(2);
    expect(electiveChoice('ELECTIVES (Choose 1)')).toBe(1);
    expect(electiveChoice('ELECTIVES')).toBe(1);
  });

  // PGDE Y1S2 as Education lists it: core units, then the electives a student picks two of.
  const doc = readAllocationBlocks([
    p('COURSE ALLOCATION JAN-APRIL 2027 (REGULAR)'),
    row('POSTGRADUATE DIPLOMA IN EDUCATION Y1S2 N=(5) Intake MAY 2026'),
    row('PGDE 732', 'Legal and Policy Issues in Education', '45', '0', '3', 'Dr. Eve Teacher (FT)', '0700000014'),
    row('PGDE 743', 'Research Methods in Education', '45', '0', '3', 'Dr. Eve Teacher (FT)', '0700000014'),
    row('GROUP II ELECTIVES'),
    row('Students to select any two from the following'),
    row('PGDE 724', 'Teacher Education', '45', '0', '3', '', ''),
    row('PGDE 714', 'Adult Education', '45', '0', '3', '', ''),
    row('PGDE 745', 'Early Childhood Development Education', '45', '0', '3', '', ''),
    row('PGDE 746', 'Special Education', '45', '0', '3', '', ''),
    row('History, Comparative and International Education (core courses)'),
    row('PGDE 744', 'Measurement and Evaluation', '45', '0', '3', 'Dr. Eve Teacher (FT)', '0700000014'),
  ]);
  const plan = planAllocation(doc, [], []);
  const name = new Map(plan.courses.map((c) => [c.key, c.subClass]));
  const membersOf = (code: string) =>
    plan.units.find((u) => u.code === code)!.groups.flatMap((g) => g.members.map((m) => `${name.get(m.courseKey) || 'class'}=${m.students ?? 'all'}`)).sort();

  it('marks the list, with how many a student takes, and ends it at the core again', () => {
    expect(doc.rows.map((r) => [r.code, r.elective])).toEqual([
      ['PGDE 732', null], ['PGDE 743', null],
      ['PGDE 724', { block: 1, choose: 2 }], ['PGDE 714', { block: 1, choose: 2 }],
      ['PGDE 745', { block: 1, choose: 2 }], ['PGDE 746', { block: 1, choose: 2 }],
      ['PGDE 744', null],
    ]);
  });

  it('makes each elective a class: its share of the class, kept free for the core', () => {
    // 5 students taking 2 of 4: about 3 in each.
    expect(plan.courses.map((c) => [c.subClass, c.students])).toEqual([
      ['', 5], ['PGDE724', 3], ['PGDE714', 3], ['PGDE745', 3], ['PGDE746', 3],
    ]);
    expect(membersOf('PGDE 724')).toEqual(['PGDE724=all']);
    expect(membersOf('PGDE 744')).toEqual(['PGDE714=0', 'PGDE724=0', 'PGDE745=0', 'PGDE746=0', 'class=all']);
  });
});

describe("an option's \"choose one\" electives", () => {
  // B.Ed Science Y3S2 as Education lists it: Physics' own units, then the electives a Physics student
  // picks one of, then the Computer option.
  const doc = readAllocationBlocks([
    p('COURSE ALLOCATION JAN-APRIL 2027 (REGULAR)'),
    row('BACHELOR OF EDUCATION (SCIENCE): Y3S2 N=60 INTAKE: SEP 2024'),
    row('Group F: BIO/PHYS (20)'),
    row('Group G: MATH/PHYS (40)'),
    row('PHYSICS OPTION'),
    HEAD,
    row('PHYS 326', 'Physics Practical VI', '30', '30', '3', 'Dr. Ann Physicist (FT)', '0700000041'),
    row('ELECTIVES: CHOOSE ONE'),
    row('PHYS 372', 'Digital Electronics', '30', '30', '3', 'Dr. Ann Physicist (FT)', '0700000041'),
    row('PHYS 362', 'Thermal and statistical physics', '45', '0', '3', 'DBSC', ''),
    row('COMPUTER OPTION'),
    row('COSC 360', 'Computer Networks Design and Management', '30', '30', '3', 'Mr. Ben Coder (FT)', '0700000042'),
  ]);
  const plan = planAllocation(doc, [], []);
  const listsOf = (code: string) => [...new Set(plan.units.find((u) => u.code === code)!.groups.flatMap((g) => g.members.map((m) => m.elective ?? 'none')))];

  it('marks the list under the option, and ends it at the next option', () => {
    expect(doc.rows.map((r) => [r.code, r.elective])).toEqual([
      ['PHYS 326', null], ['PHYS 372', { block: 1, choose: 1 }], ['PHYS 362', { block: 1, choose: 1 }], ['COSC 360', null],
    ]);
  });

  it("gives the list's units one list for the classes taking them, so they may meet at one time", () => {
    const list = listsOf('PHYS 372');
    expect(list).toHaveLength(1);
    expect(list[0]).not.toBe('none');
    expect(listsOf('PHYS 362')).toEqual(list);
    expect(listsOf('PHYS 326')).toEqual(['none']);
    expect(listsOf('COSC 360')).toEqual(['none']);
  });
});

describe('the same class in two documents', () => {
  // Two Education departments both list Sociology of Education for the science groups, and
  // Agriculture's two groups of one class, one document with lecturers and one without.
  const foundations = readAllocationBlocks([
    p('DEPARTMENT OF EDUCATIONAL FOUNDATIONS, PSYCHOLOGY AND ECDE'),
    row('BACHELOR OF EDUCATION(SCIENCE): Y1S2 N=300 INTAKE: SEP 2026 C:'),
    row('Group F1: BIO/CHEM (100)'),
    row('Group N: PHYS/COMP, PHYS/CHEM, BIO/COMP, BIO/CHEM (200)'),
    row('COMMON UNITS'),
    HEAD,
    row('EDFO 112 / Group F1', 'Sociology of Education', '30', '15', '3.0', 'Ms. Ann Teacher (PT)', '0700000031'),
    row('EDFO 112 / Group N', 'Sociology of Education', '30', '15', '3.0', 'Mr. Ben Tutor (PT)', '0700000032'),
    row('BACHELOR OF SCIENCE IN AGRICULTURAL EDUCATION AND EXTENSION Y2S2 (250 STUDENTS)'),
    HEAD,
    row('EDFO 112 Group X', 'Sociology of Education', '30', '15', '3.0', ''),
    row('EDFO 112 Group Y', 'Sociology of Education', '30', '15', '3.0', ''),
  ]);
  const curriculum = readAllocationBlocks([
    p('DEPARTMENT OF EDUCATIONAL CURRICULUM, INSTRUCTION AND ADMINISTRATION'),
    row('BACHELOR OF EDUCATION(SCIENCE): Y1S2 N=300 INTAKE: SEP 2026 C:'),
    row('Group F1: BIO/CHEM (100)'),
    row('Group N: PHYS/COMP, PHYS/CHEM, BIO/COMP (200)'),
    row('COMMON UNITS'),
    HEAD,
    row('EDFO 112 / Group F1', 'Sociology of Education', '30', '15', '3.0', 'Ms. Ann Teacher (PT)', '0700000031'),
    row('EDFO 112 / Group N', 'Sociology of Education', '30', '15', '3.0', 'Mr. Ben Tutor (PT)', '0700000032'),
    row('BACHELOR OF SCIENCE IN AGRICULTURAL EDUCATION AND EXTENSION Y2S2 (250 STUDENTS)'),
    HEAD,
    row('EDFO 112 Group A', 'Sociology of Education', '30', '15', '3.0', 'Dr. Cal Lecturer (FT)', '0700000033'),
    row('EDFO 112 Group B', 'Sociology of Education', '30', '15', '3.0', 'Dr. Dee Lecturer (FT)', '0700000034'),
  ]);
  const plan = planAllocation(combineAllocations([{ name: 'curriculum', doc: curriculum }, { name: 'foundations', doc: foundations }]), [], []);
  const groups = groupsOf(plan, 'EDFO 112');

  it('keeps one group for a group both list, with the classes either gives it', () => {
    expect(groups.map((g) => [g.label, g.lecturer])).toEqual([
      ['F1', 'annteacher'], ['N', 'bentutor'], ['A', 'callecturer'], ['B', 'deelecturer'],
    ]);
    expect(groups[1]!.members).toHaveLength(4);
  });

  it('matches a class\'s two groups one for one, so they stay two, the class in two streams', () => {
    // One class in groups A and B is two streams of it, one in each group, not one class kept for both.
    expect(groups.slice(2).map((g) => g.members)).toEqual([
      ['BACHELOR OF SCIENCE IN AGRICULTURAL EDUCATION AND EXTENSION Y2S2 (1)'],
      ['BACHELOR OF SCIENCE IN AGRICULTURAL EDUCATION AND EXTENSION Y2S2 (2)'],
    ]);
    expect(plan.courses.filter((c) => c.programme.startsWith('BACHELOR OF SCIENCE IN AGRICULTURAL')).map((c) => [c.subClass, c.students])).toEqual([['1', 125], ['2', 125]]);
  });

  it('keeps a single document\'s groups of one class apart', () => {
    const one = planAllocation(curriculum, [], []);
    expect(groupsOf(one, 'EDFO 112').map((g) => g.label)).toEqual(['F1', 'N', 'A', 'B']);
  });
});

describe('a group the teaching department and the students\' department both list', () => {
  // Mathematics lists group C of MATH 201 for its class, Actuarial Science lists group C for its own,
  // with the same lecturer; MATH 202's group D has a different lecturer in each (R2 of the
  // January-April 2027 requirements).
  const maths = readAllocationBlocks([
    p('DEPARTMENT OF MATHEMATICS'),
    row('BACHELOR OF SCIENCE IN MATHEMATICS Y2S2 (30 STUDENTS)'),
    HEAD,
    row('MATH 201 Group C', 'Linear Algebra I', '45', '0', '3.0', 'Dr. Okello Ndege (FT)', '0700000051'),
    row('MATH 202 Group D', 'Calculus III', '45', '0', '3.0', 'Dr. Okello Ndege (FT)', '0700000051'),
  ]);
  const actuarial = readAllocationBlocks([
    p('DEPARTMENT OF ACTUARIAL SCIENCE'),
    row('BACHELOR OF SCIENCE IN ACTUARIAL SCIENCE Y2S2 (40 STUDENTS)'),
    HEAD,
    row('MATH 201 Group C', 'Linear Algebra I', '45', '0', '3.0', 'Dr. Okello Ndege (FT)', '0700000051'),
    row('MATH 202 Group D', 'Calculus III', '45', '0', '3.0', 'Ms. Wanja Kibet (PT)', '0700000052'),
  ]);
  const plan = planAllocation(combineAllocations([{ name: 'maths', doc: maths }, { name: 'actuarial', doc: actuarial }]), [], []);

  it('is one group of both classes when the lecturer is the same', () => {
    expect(groupsOf(plan, 'MATH 201')).toEqual([
      { label: 'C', lecturer: 'okellondege', note: '', members: ['BACHELOR OF SCIENCE IN MATHEMATICS Y2S2', 'BACHELOR OF SCIENCE IN ACTUARIAL SCIENCE Y2S2'] },
    ]);
  });

  it('stays two groups when the lecturers differ', () => {
    expect(groupsOf(plan, 'MATH 202').map((g) => [g.label, g.lecturer, g.members])).toEqual([
      ['D', 'okellondege', ['BACHELOR OF SCIENCE IN MATHEMATICS Y2S2']],
      ['D-2', 'wanjakibet', ['BACHELOR OF SCIENCE IN ACTUARIAL SCIENCE Y2S2']],
    ]);
  });
});

describe('one code, its titles spelt two ways', () => {
  const plan = planAllocation(readAllocationBlocks([
    p('DEPARTMENT OF EDUCATIONAL FOUNDATIONS, PSYCHOLOGY AND ECDE'),
    row('BACHELOR OF EDUCATION (ARTS) Y1S2 (100 STUDENTS)'),
    HEAD,
    row('EPSC 121', 'Development Psychology', '30', '15', '3.0', 'Ms. Ann Teacher (PT)', '0700000031'),
    row('ECON 121', 'Principles of Macro-economics', '30', '15', '3.0', 'Mr. Lewis Tutor (PT)', '0700000035'),
    row('PHYS 151', 'Geometric Optics', '30', '15', '3.0', 'Dr. Gabe Lecturer (FT)', '0700000036'),
    row('ISLA 171', 'Introduction to Hadithi', '30', '15', '3.0', 'Dr. Ali Scholar (FT)', '0700000037'),
    row('LISK 101', 'Life Skills', '30', '15', '3.0', 'Mr. Ben Tutor (PT)', '0700000032'),
    row('COSC 371', 'E-Commerce', '30', '15', '3.0', 'Bea Example (FT)', '0700000003'),
    row('BACHELOR OF COMMERCE Y1S2 (80 STUDENTS)'),
    HEAD,
    row('EPSC 121', 'Developmental Psychology', '30', '15', '3.0', 'Ms. Ann Teacher (PT)', '0700000031'),
    row('ECON 121', 'Principles of Macroeconomics', '30', '15', '3.0', 'Mr. Lewis Tutor (PT)', '0700000035'),
    row('PHYS 151', 'Geometrical Optics', '30', '15', '3.0', 'Dr. Gabe Lecturer (FT)', '0700000036'),
    row('ISLA 171', 'Introduction To Hadith', '30', '15', '3.0', 'Dr. Ali Scholar (FT)', '0700000037'),
    row('LISK 101', 'Communication Skills', '30', '15', '3.0', 'Mr. Ben Tutor (PT)', '0700000032'),
    row('COSC 371', 'Computer Graphics', '30', '15', '3.0', 'Bea Example (FT)', '0700000003'),
  ]), [], []);
  const unitsOf = (code: string) => plan.units.filter((u) => u.code === code).length;

  it('takes a title spelt two ways as one unit', () => {
    expect(['EPSC 121', 'ECON 121', 'PHYS 151', 'ISLA 171'].map(unitsOf)).toEqual([1, 1, 1, 1]);
  });

  it('keeps two units that share a code apart', () => {
    expect(['LISK 101', 'COSC 371'].map(unitsOf)).toEqual([2, 2]);
  });
});

describe('a class read with the groups another document gives it', () => {
  // Education lists the year's groups; Social Sciences and Agriculture list their units for the year
  // without them (or with a few of their own, no numbers), and one row only says who teaches a unit.
  const education = readAllocationBlocks([
    p('DEPARTMENT OF EDUCATIONAL FOUNDATIONS, PSYCHOLOGY AND ECDE'),
    row('BACHELOR OF EDUCATION(ARTS): Y1S2 N=600 INTAKE: SEP 2025 C:'),
    row('Group C1: GEO/HIST (200)'),
    row('Group D1: KISW/HMSC (150)'),
    row('Group M: KISW/RELI (250)'),
    row('COMMON UNITS'),
    HEAD,
    row('EDFO 112 / Group C1', 'Sociology of Education', '30', '15', '3.0', 'Ms. Ann Teacher (PT)', '0700000031'),
    row('BOTA 121', 'Plant Anatomy', '30', '15', '3.0', 'DDNR', ''),
    row('BOTA 121 / Group C1', 'Plant Anatomy', '30', '15', '3.0', 'Dr. Mel Botanist (FT)', '0700000040'),
    row('BOTA 111', 'General Botany', '30', '15', '3.0', 'DDNR', ''),
    row('BOTA 111 / Group C1', 'General Genetics', '30', '15', '3.0', 'Dr. Mel Botanist (FT)', '0700000040'),
  ]);
  const social = readAllocationBlocks([
    p('DEPARTMENT OF SOCIAL SCIENCES'),
    row('BACHELOR OF EDUCATION(ARTS): Y1S2 N=2000 INTAKE: SEP 2025 C:'),
    HEAD,
    row('GEOG 120 / E', 'Introduction to Human Geography', '30', '15', '3.0', 'Mr. Steve Mapper (PT)', '0700000041'),
  ]);
  const agriculture = readAllocationBlocks([
    p('DEPARTMENT OF DRYLAND AGRICULTURE AND NATURAL RESOURCES'),
    row('BACHELOR OF EDUCATION(ARTS): Y1S2 N=2000 INTAKE: SEP 2025 C:'),
    row('Group A: KISW/HMSC'),
    row('HOME SCIENCE OPTION'),
    HEAD,
    row('HOSC 142 / A', 'Introduction to Fibre and Textiles', '30', '15', '3.0', 'Ms. Cherry Tailor (PT)', '0700000042'),
  ]);
  const plan = planAllocation(combineAllocations([
    { name: 'education', doc: education }, { name: 'social', doc: social }, { name: 'agriculture', doc: agriculture },
  ]), [], []);
  const classes = (code: string, title?: string) => plan.units.filter((u) => u.code === code && (!title || u.title === title))
    .flatMap((u) => u.groups.map((g) => g.members.map((m) => label(plan, m.courseKey)).sort()));

  it('gives a subject\'s unit to the combinations taking the subject, not the whole year', () => {
    expect(classes('GEOG 120')).toEqual([['BED.GEOG/HIST Y1S2 (C1)']]);
    expect(classes('HOSC 142')).toEqual([['BED.KISW/HMSC Y1S2 (D1)']]);
  });

  it('makes no class of the year as a whole', () => {
    expect(plan.courses.map((c) => c.subClass).sort()).toEqual(['C1', 'D1', 'M']);
  });

  it('leaves out a row that only names the department teaching a unit listed group by group', () => {
    expect(classes('BOTA 121')).toEqual([['BED.GEOG/HIST Y1S2 (C1)']]);
    expect(plan.skipped.map((s) => s.code)).toContain('BOTA 121');
  });

  it('keeps such a row when its title is another unit of the code', () => {
    expect(classes('BOTA 111', 'General Botany')).toHaveLength(1);
    expect(classes('BOTA 111', 'General Genetics')).toEqual([['BED.GEOG/HIST Y1S2 (C1)']]);
  });
});
