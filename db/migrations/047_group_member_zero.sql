-- A class may be in a group with 0 students: its students are counted with another class of the
-- group, but it is kept free while the group meets. A class without groups whose options are
-- classes of their own (B.A. Y3S2 and its English, History ... options) has its common units with
-- the class's number on the class and 0 on each option class (allocation.plan.ts).
ALTER TABLE teaching_group_members DROP CONSTRAINT IF EXISTS teaching_group_members_students_check;
ALTER TABLE teaching_group_members ADD CONSTRAINT teaching_group_members_students_check CHECK (students BETWEEN 0 AND 5000);
