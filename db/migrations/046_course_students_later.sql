-- A department may save a class before it knows the number of students (an allocation
-- document that doesn't give it): 0 means "not given yet". The class can't be published to
-- the Director until it has a number (teaching.service.ts problems: no_students).
ALTER TABLE teaching_courses DROP CONSTRAINT IF EXISTS teaching_courses_students_check;
ALTER TABLE teaching_courses ADD CONSTRAINT teaching_courses_students_check CHECK (students BETWEEN 0 AND 5000);
