-- A course may take a unit from a "choose one" list of electives ("PHYSICS OPTION ... ELECTIVES:
-- CHOOSE ONE"): each of its students takes one unit of the list, so the timetable may teach the
-- list's units at the same time for that course. The list, as the allocation document gave it, is
-- kept on the course's place in each group and sent to the Timetable Generator when published.
ALTER TABLE teaching_group_members ADD COLUMN IF NOT EXISTS elective TEXT;
