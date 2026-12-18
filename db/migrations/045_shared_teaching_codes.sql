-- Departments may list the same unit and the same cohort for their own students
-- (COSC 103 by Computer Science and by Business; BCOM Y1S2 on both their lists).
-- Each department still lists a unit or a cohort once; the Timetable Generator
-- takes one cohort as one class row and puts groups of one unit with the same
-- lecturer in one class.

ALTER TABLE teaching_units DROP CONSTRAINT IF EXISTS teaching_units_code_uq;
DROP INDEX IF EXISTS teaching_units_department_code_uq;
CREATE UNIQUE INDEX teaching_units_department_code_uq ON teaching_units (generator_term_id, department_id, code_key);

ALTER TABLE teaching_courses DROP CONSTRAINT IF EXISTS teaching_courses_cohort_uq;
DROP INDEX IF EXISTS teaching_courses_department_cohort_uq;
CREATE UNIQUE INDEX teaching_courses_department_cohort_uq
  ON teaching_courses (generator_term_id, department_id, programme, year, semester, sub_class);

-- A class whose lecturer another department names ("DECIA" in the allocation's lecturer
-- column): it says so instead of a lecturer, and doesn't hold up publishing.
ALTER TABLE teaching_groups ADD COLUMN IF NOT EXISTS lecturer_note VARCHAR(80) NOT NULL DEFAULT '';
