import { describe, expect, it } from 'vitest';
import type { CourseRow, GroupRow, MemberRow } from '../../src/modules/teaching/teaching.repository.js';
import { unitMemberStudents } from '../../src/modules/teaching/teaching.service.js';

const course = (id: string, students: number): CourseRow => ({
  id, departmentId: 'd', departmentCode: 'DEDU', programme: 'BED.SCI', year: 2, semester: 2, subClass: '', students, mode: 'regular',
});
const group = (label: string, members: MemberRow[]): GroupRow => ({
  id: label, label, lecturerId: null, lecturerNote: '', lectureHours: null, practicalHours: null, cfHours: null, members,
});
const counts = (groups: GroupRow[], courses: CourseRow[]) => {
  const of = unitMemberStudents({ groups }, new Map(courses.map((c) => [c.id, c])));
  return groups.map((g) => g.members.map(of));
};

describe('students each group has from a course', () => {
  it('is the whole course for a course in one group only', () => {
    expect(counts([group('', [{ courseId: 'a', students: null }])], [course('a', 1000)])).toEqual([[1000]]);
  });

  it('shares a course split over groups with no numbers evenly, not the whole course to each', () => {
    const groups = 'ABCDEFGHIJ'.split('').map((l) => group(l, [{ courseId: 'a', students: null }]));
    expect(counts(groups, [course('a', 1000)]).flat()).toEqual(Array(10).fill(100));
    // A share that adds up: 129 over 7 groups.
    expect(counts(groups.slice(0, 7), [course('a', 129)]).flat()).toEqual([19, 19, 19, 18, 18, 18, 18]);
  });

  it('keeps the numbers given and shares what they leave', () => {
    const groups = [
      group('A', [{ courseId: 'a', students: 400 }]),
      group('B', [{ courseId: 'a', students: null }]),
      group('C', [{ courseId: 'a', students: null }]),
    ];
    expect(counts(groups, [course('a', 1000)])).toEqual([[400], [300], [300]]);
  });

  it('shares the whole course evenly when the numbers given already cover it', () => {
    const groups = [
      group('A', [{ courseId: 'a', students: 72 }]),
      group('B', [{ courseId: 'a', students: 72 }]),
      group('C', [{ courseId: 'a', students: null }]),
    ];
    expect(counts(groups, [course('a', 144)])).toEqual([[72], [72], [48]]);
  });

  it('works per course: a group may hold a whole course and a share of another', () => {
    const groups = [
      group('A', [{ courseId: 'a', students: null }]),
      group('B', [{ courseId: 'a', students: null }, { courseId: 'b', students: null }]),
    ];
    expect(counts(groups, [course('a', 100), course('b', 30)])).toEqual([[50], [50, 30]]);
  });

  it('is 0 for a course with no number yet', () => {
    const groups = [group('A', [{ courseId: 'a', students: null }]), group('B', [{ courseId: 'a', students: null }])];
    expect(counts(groups, [course('a', 0)])).toEqual([[0], [0]]);
  });
});
