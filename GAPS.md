# Gaps between frontend and backend

A two-way list between the frontend lead and the backend team. Each side adds what it finds;
neither side deletes the other's entries. How to use it is in `CLAUDE.md`.

Entry format:

```
### B-<n> · <High|Medium|Low> · <one-line title>
- **Raised:** <YYYY-MM-DD>, <who>   **Status:** open | in progress | done (<commit>) | won't do (<why>)
- **Seen:** what is missing or different, with file paths, endpoints, commits.
- **Why it matters:** which screen or user is affected.
- **Done when:** the check that closes it.
```

Use `B-` for items the backend should act on, and `F-` for items the frontend should act on.

---

## For the backend team (raised by the frontend)

### B-1 · Medium · Exam sessions for invigilators
- **Raised:** 2026-10-25, frontend (Wayler)   **Status:** done (04bf02d, 6a832da)
- **Seen:** `src/modules/teaching` now holds exam papers and invigilators, but
  `src/modules/session` has no exam session type. The plan (Timetable-Allocator `README.md` →
  "Exams: needs from SMARTTT and Smart Attendance") needs: one exam session per paper per
  room, opened by its invigilator; students check in only to their own paper and room; a
  sat/absent report per paper; and teaching classes refused while the term is in exam mode.
- **Why it matters:** the invigilator's screen (open the room, see who sat) and the student's
  exam check-in can't be built without it.
- **Done when:** the routes exist and their request/response shapes are added below under
  "For the frontend", including the error codes for "not your paper" and "not your room".
- **Reply (2026-10-25, backend):** Built in `src/modules/exam`; routes and shapes are in F-1.
  SMARTTT pushes the rooms and the term's mode, so nothing here is entered by hand.

### B-2 · Low · The XSRF cookie the frontend expects is never set
- **Raised:** 2026-10-25, frontend (Wayler)   **Status:** open
- **Seen:** `ATTENDANCE_fronted/src/lib/api.ts` is set up to echo an `XSRF-TOKEN` cookie as
  `X-XSRF-TOKEN`, but the API never sets that cookie or checks the header. CSRF protection
  rests on `SameSite=Lax` cookies and the same-origin `/api` proxy.
- **Why it matters:** half-done security config. A reviewer will assume CSRF tokens are in
  place when they aren't.
- **Done when:** either the API issues and checks the token, or this entry says Lax-only is
  the intended design, and the frontend removes the unused options (we'll do that part).

### B-3 · High · Pass SMARTTT's venue groups through the admin console
- **Raised:** 2026-11-03, frontend (Wayler)   **Status:** open
- **Seen:** the Venues page (`ATTENDANCE_fronted/src/portals/admin/smarttt/VenuesPage.tsx:60`)
  can only switch "In the health unit" on or off, because a room has only `health_unit`. The
  proxy table in `src/modules/admin/admin.smarttt.ts:71-78` passes `/rooms` through and has
  no route for groups. SMARTTT is asked to add venue groups (SMARTTT_BACKEND `GAPS.md` B-3),
  and the Generator to use them (Timetable-Generator `GAPS.md` B-4).
  **Example to test against:** the university starts a new Bachelor of Engineering. Its papers
  (codes starting `BENG`) must be sat only in the engineering workshops, W1 and W2, and no
  other course's paper may be put in W1 or W2.
- **What we ask for:** once SMARTTT has the group endpoints, add them to the proxy table:
  `GET /admin/smarttt/rooms/groups` and `POST /admin/smarttt/rooms/groups`, with `group` passed
  through unchanged in the room list, `POST /admin/smarttt/rooms` and `PATCH /admin/smarttt/rooms/:id`.
  An unknown group is refused like any other SMARTTT validation error: 400, naming the field.
- **Why it matters:** the admin sets the groups on the Venues page; without these routes the
  page can't list or create them.
- **Done when:** the two routes answer through the console and an F- entry below gives their
  responses. We'll replace the "In the health unit" switch with a group picker and a "New
  group" action (that part is ours).

### Checked and fine (2026-10-25)
- Every route the frontend calls exists, including all of `/departments/teaching/*` and
  `/admin/smarttt/*`.
- The Generator ↔ Attendance link matches in both directions: `/integrations/generator/*` here
  and `/api/integrations/attendance/terms[/:id/times|/exam-draft]` on Generator `origin/main`.

---

## For the frontend team (raised by the backend)

<!-- Add F-<n> entries here: endpoints or fields added, renamed or removed; changed error codes,
     enums, auth or limits; anything a screen now shows wrongly; anything you noticed in the UI. -->

### F-1 · Medium · Exam rooms: invigilator routes, exam check-in, exam mode
- **Raised:** 2026-10-25, backend   **Status:** done (ATTENDANCE_fronted df634d2, d9eac25)
- **Seen:** new in `src/modules/exam` (commits 04bf02d, 6a832da). SMARTTT pushes one exam
  session per paper per room (who is seated there, its main or extra invigilator) and the
  term's mode. All under `/api/v1`, lecturer routes need a staff number:
  - `GET /exams/sessions/mine` (lecturer): the invigilator's rooms from today on, earliest first.
    ```json
    [{ "id": "uuid", "paperKey": "COSC 130|2026-11-23", "codes": "COSC 130", "title": "Programming",
       "startsAt": "2026-11-23T05:30:00.000Z", "endsAt": "2026-11-23T07:30:00.000Z", "room": "LH1",
       "role": "main", "candidates": 120, "status": "NOT_OPENED", "geofence": null }]
    ```
    `status`: `NOT_OPENED | OPEN | CLOSED`; `role`: `main | extra`.
  - `POST /exams/sessions/:id/open` (its invigilator) `{ "geofence": "ON", "location"?: {latitude, longitude, accuracy} }`
    or `{ "geofence": "OFF" }` → the session. Only from 30 min before the start until the end
    (403 otherwise). `422 GEOFENCE_ANCHOR_UNAVAILABLE` when the room isn't surveyed and the
    fix is too vague: offer to open with the fence off.
  - `GET /exams/sessions/:id/code` → `{ session, payload, expiresInSeconds, rotatesAt }`, as a class's QR. 409 if not open.
  - `POST /exams/sessions/:id/close` → the session with `status: "CLOSED"`.
  - `GET /exams/sessions/:id/report` → `{ paperKey, codes, title, rooms: [{ room, role, sat: [reg], absent: [reg] }] }`.
    The room's invigilator gets their room; the main invigilator gets every room of the paper.
  - Students scan exam codes with the usual `POST /attendance/check-in` (also `POST /exams/check-in`).
    201 → `{ recordId, sessionId, unitCode, recordedAt, examSessionId, codes, room, checkedIn: true }`.
    New error codes: `403 EXAM_WRONG_ROOM` ("You sit COSC 130 in LH1, not here.", `details.room`),
    `403 EXAM_NOT_CANDIDATE` (not listed for the paper); `409` "already been recorded" as for a class.
  - `POST /sessions` (open a class) now fails `403 EXAM_MODE` while the term is in exam mode.
- **Why it matters:** the invigilator's screen and student exam check-in.
- **Done when:** the lecturer portal has the exam rooms and the scanner handles exam codes.
  Already built on ATTENDANCE_fronted branch `exam-sessions` (df634d2): `/exams`,
  `/exam-room/:id`, and the scan page; review it rather than starting over.
- **Reply (2026-10-31, Wayler):** reviewed and kept df634d2. d9eac25 fixes what the review found: Open room
  now appears by itself when the slot starts, Close room asks in the app's dialog, the exam room uses the palette,
  and `GEOFENCE_ANCHOR_UNAVAILABLE` → "Open without the location check" has a test. `EXAM_MODE` on opening a class
  shows your message as it is.

### F-2 · High · The department uploads its exam list; numbers come from SMARTTT
- **Raised:** 2026-10-27, backend   **Status:** done (ATTENDANCE_fronted 0d92647)
- **What changed:** a department can upload the Word letter it sends for moderation instead of
  building papers from its units. Each paper's students are those who synced its units in SMARTTT,
  by class row; the department corrects any number. All under `/api/v1/departments/teaching`, DEPARTMENT role, `?term=`:
  - `POST /exam-list/read` `{ file: "<.docx as base64>" }` (body up to ~5 MB) → nothing stored, a review:
    `{ entries: [{ line, codes: ["COSC 0170","COSC 172"], title, section, sitting: "regular"|"odel", students: 110 | null,
    classRows: [{ label: "BSC.CS Y1S1", students: 100 }], unknownCodes: ["COSC 0170"], duplicateOf: 1 | null,
    otherDepartments: ["DCOMP"], existingPaperId: "<uuid>" | null,
    examiner: { lecturerId: "<uuid>" | null, staffNumber, name } | null }],
    smarttt: { available, reason }, summary: { papers, newPapers, duplicates, unknown, noStudents } }`.
    `students` null = SMARTTT couldn't be read (`smarttt.reason` says why). 422 for a file that isn't a .docx
    or has no unit codes.
  - `POST /exam-list` `{ papers: [{ codes: ["MATH 241"], title, sitting, examinerId?: uuid | null }] }` (max 1500)
    → `{ created, updated, smarttt, board }`. Same codes + sitting updates the existing paper (title), never duplicates.
    Omit `examinerId` to take SMARTTT's lecturer when they're on the department's list. 409 `TEACHING_TAKEN` when a
    code is already on one of the department's unit-built papers.
  - `PUT /exam-papers/:id/rows` `{ rows: [{ programme, year, semester, stream, students }] }` → the exam board.
    A number changed from SMARTTT's (or a row added) is kept when SMARTTT is read again; a SMARTTT row left out stays at 0.
  - `POST /exam-papers/recount` → the board, numbers re-read from SMARTTT (503 `SMARTTT_UNAVAILABLE` when it can't be).
  - Exam board papers have two new fields: `listed: boolean` and `rows: [{ id, programme, year, semester, stream,
    students, smartttStudents: number | null, edited }]` (empty for unit-built papers).
  - Publishing: a listed paper needs no examiner; it needs students (`no_students`: "Nobody has synced MATH 100 in
    SMARTTT yet; enter how many students sit it."). `no_units` now only when the department has neither units nor papers.
- **Why it matters:** departments stop entering units and courses for exams; this is the main exams flow now.
- **Done when:** the Exams tab has an "Upload exam list" button with the review (flags for duplicates, unknown codes,
  other departments, no students, SMARTTT unavailable), and a listed paper's rows are editable with SMARTTT's count shown.

### F-3 · High · Invigilators before the draft, one per extra room; papers with no students don't block
- **Raised:** 2026-10-27, backend   **Status:** done (ATTENDANCE_fronted 680f1d0)
- **What changed** (`/api/v1/departments/teaching`):
  - `GET /invigilators`: `canEdit` is now true before the Director shares a draft (the main invigilator can be
    named any time). Each paper has new fields `placed` (in the shared draft), `mainRoom` (string | null) and
    `extras: [{ room, invigilatorId, invigilator, invigilatorDepartment }]`; the paper's own `invigilator*` fields are
    the main invigilator. New problem codes `invigilator_clash` ("Jane Otieno is named for MATH 241 and COSC 130 at the
    same time (2026-12-01 08:30-10:30).") and `over_limit`; `no_invigilator` now says "Name the main invigilator for
    MATH 241." or "Name an invigilator for MATH 241 in LH2.".
  - `PUT /invigilators/:paperId` takes `{ lecturerId, room?: "" | "LH2" }`: `""` (default) is the main invigilator;
    an extra room only once it is in the shared draft (else 409). 409 when the person is already named for another
    room of the paper. Publishing still needs the shared draft.
  - `GET /exams` (exam board) has `warnings: [{ code: "no_students", message }]`: a listed paper nobody synced no
    longer blocks publishing (`problems` no longer has `no_students`); show it as a warning.
- **Why it matters:** departments name invigilators early; papers split over rooms could not be published before.
- **Done when:** the Invigilators tab works before the draft (main only) and shows extra rooms after; the Exams tab
  shows warnings without disabling Publish.

### F-4 · Medium · Remove the uploaded exam list as a whole; student numbers in the paper's Edit dialog
- **Raised:** 2026-10-28, backend   **Status:** done (backend 06f4194, ATTENDANCE_fronted ab79943)
- **What changed** (`/api/v1/departments/teaching`):
  - New `DELETE /exam-list?term=<id>`: removes every listed (uploaded) paper of the officer's department this term,
    with its class rows and invigilators; papers built from units stay. 409 while the papers are published (reopen
    first). Response: `{ "deleted": 104, "board": <exam board> }`. Audit `exam_list.delete`.
  - No new field for numbers: a listed paper's students are still its class rows (`PUT /exam-papers/:id/rows`),
    because the Generator sizes rooms and clashes by class row.
- **Frontend:** Exams tab has "Remove uploaded list" (confirm) beside the upload button; the paper Edit dialog has a
  "Number of students" section (the class-row editor, seeded with a guessed class for a paper nobody synced, e.g.
  MATH 241 → MATH Y2S1, so only the number is typed). Papers built from units show their total read-only.

### F-5 · Medium · Student numbers for many papers in one save
- **Raised:** 2026-10-29, backend   **Status:** done (backend ebe3c4d, ATTENDANCE_fronted b8f1298)
- **What changed** (`/api/v1/departments/teaching`):
  - New `PUT /exam-papers/rows?term=<id>`: `{ "papers": [{ "paperId": "<uuid>", "rows": [{ "programme": "MATH",
    "year": 2, "semester": 1, "stream": "", "students": 40 }] }] }` (1–1500 papers). Same rules per paper as
    `PUT /exam-papers/:id/rows`; all or none (one unknown or unit-built paper → 404/400, nothing saved). 409 when
    published. Response: the exam board.
- **Frontend:** Exams tab "Enter student numbers": every uploaded paper with one box (papers sat by one class, or
  nobody yet with a guessed class); a pasted column of numbers fills the boxes downward; papers with several
  classes stay under Numbers.

### F-6 · High · Uploaded papers' classes come from the master timetable
- **Raised:** 2026-11-04, backend   **Status:** done (frontend on the same branch name)
- **What changed:** a listed paper's `rows` now include every class taking its units on SMARTTT's master
  timetable, `smartttStudents: 0, students: 0, edited: false` until someone syncs. They reach the Generator and
  hold to its hard rules. A row with `edited: true, students: 0` is removed: it doesn't sit the paper.
  The review has `classRows` for those classes with `students: 0`, and `summary.noClasses` (no class and no synced
  student). A guessed class gives way to the real classes, passing them its number if they have none.
- **Why it matters:** clashes are avoided by course, even when nobody has synced.
- **Done when:** the upload review tells "classes on the timetable, no numbers" from "no class at all", and any
  class can be removed from a paper.

### F-7 · High · Venues edited in the admin console
- **Raised:** 2026-11-04, backend   **Status:** done (frontend on the same branch name)
- **What changed:** `GET /admin/smarttt/rooms` -> `{ rooms: [{ id, code, name, building, capacity, capacity_confirmed, room_type, status, for_exams, health_unit }] }`,
  `POST /admin/smarttt/rooms` and `PATCH /admin/smarttt/rooms/:id` (only the fields sent). SMARTTT validates; a code already used answers 400.
- **Why it matters:** venues and their exam use change without a file; the health unit's rooms are marked here.
- **Done when:** the Venues page has the table, an add form and the two switches.

### F-8 · High · One room under two codes
- **Raised:** 2026-11-04, backend   **Status:** done (frontend on the same branch name)
- **What changed:** `GET /admin/smarttt/rooms/duplicates` -> `{ groups: [{ keep, merge: [..], result: { capacity, capacity_confirmed, for_exams, health_unit } }] }`
  (each room `{ id, code, capacity, capacity_confirmed, for_exams, health_unit, slots }`; changes nothing),
  `POST /admin/smarttt/rooms/merge-duplicates`, and `POST /admin/smarttt/rooms/merge` `{ keep, merge: [ids] }` for rooms whose codes don't say they are one.
- **Why it matters:** a mark on one twin didn't reach the other, and two exams could be put in one physical room.
- **Done when:** the Venues page shows the groups with what merging does, and can merge chosen venues.

### F-9 · High · Only papers on a moderation letter reach the exam timetable
- **Raised:** 2026-11-04, backend   **Status:** done (frontend on the same branch name)
- **What changed:** removed `POST /departments/teaching/exam-papers`, `POST .../exam-papers/from-units`,
  `POST .../exam-papers/bulk` and `PUT .../units/:id/no-written-exam`; `PATCH` of an exam paper no longer takes `unitIds`
  (400). The exams board and the Generator's read return only letter papers; `problems` is only `no_exam_list`
  when a department has none. The health unit is revoked too: `health_unit` is still sent on venues but means nothing,
  and the Venues page no longer shows it.
- **Why it matters:** a department has to upload and publish its letter; a paper built from units no longer counts.
- **Done when:** the Exams tab has no way to add a paper by hand or from units, and asks for the letter instead.
- **Reply (2026-11-05, backend):** the user then asked for units to be typed in one by one as well. The Exams tab's "Add a unit" saves a paper through `POST /departments/teaching/exam-list` like a line of the letter, so it counts the same. Papers from Teaching units still don't.

### F-10 · High · A letter's headings give classes their numbers; uploading again overwrites
- **Raised:** 2026-11-05, backend   **Status:** done (frontend on the same branch name)
- **What changed:** `POST /departments/teaching/exam-list/read` also answers `classes` (`{ id, heading, name, year, semester, students, programme }`, year and semester null when nobody says, programme '' when no single SMARTTT programme has that name) and `programmes` (`{ code, name }`), and each entry has `letterClasses` (ids). `POST /departments/teaching/exam-list` takes `classes` on each paper: `[{ programme, year, semester, students }]`. Those numbers overwrite what the class had on the paper, a typed number too, and the class's other rows go to `students: 0, edited: true`. A class with no number in the letter is unchanged.
- **Why it matters:** the nursing letter gives each class's size in its heading; a second upload has to correct a first that read none.
- **Done when:** the upload review lists the letter's classes, lets a programme be chosen, and sends them on save.

### F-11 · High · A unit listed twice is its ODEL paper; a letter now listing a unit only as ODEL switches your regular paper
- **Raised:** 2026-11-06, backend   **Status:** done (frontend on the same branch name)
- **What changed:** `POST /departments/teaching/exam-list/read`: a unit listed a second time with nothing saying ODEL comes back as `sitting: 'odel'` with `secondListingOf: <line it repeats>` (null otherwise); a third listing is still `duplicateOf`. Not under a class heading ("BSc Nursing Y1S1 (107 students)"): there it is another class sitting the same paper. A title saying ODEL ("Gross Anatomy ODEL") also gives `sitting: 'odel'`. Each entry has `switchesPaperId`: your regular paper of the same codes that this ODEL line takes over, when the letter has no regular line for them and you have no ODEL paper of them. `summary` adds `secondListings` and `toOdel`.
  `POST /departments/teaching/exam-list` takes `replacesPaperId` on an ODEL paper: that regular paper becomes the ODEL paper (same id, examiner, invigilators and numbers; the letter's numbers still win). 422 if it isn't your listed regular paper of the same codes, or the same save also lists the codes as regular. The answer adds `switched` (not counted in `created` or `updated`).
  Example: `{ papers: [{ codes: ['BOTA 473'], title: 'Plant Biochemistry', sitting: 'odel', replacesPaperId: '<uuid>' }] }` -> `{ created: 0, updated: 0, switched: 1, ... }`.
- **Why it matters:** letters list a unit twice for its regular and ODEL papers, and the second was dropped as a duplicate; a letter re-issued as all ODEL added ODEL papers beside the old regular ones.
- **Done when:** the review shows "ODEL: second listing of line N" (and when its title differs), the switch with a tick to keep it, and sends `replacesPaperId`.

### F-12 · Low · The timetabling office renames itself and changes its password from the Generator
- **Raised:** 2026-11-12, backend   **Status:** open (nothing to build in this frontend; for information)
- **What changed:** two calls for the Timetable Generator (X-API-Key = GENERATOR_API_KEY), behind its new My profile page:
  `PATCH /integrations/generator/identity` `{ "account_id": "<uuid>", "full_name": "Dr. Dee Director" }` -> the same `{ account, timetabling_office }` as `GET .../identity`; 404 once the account is not the active timetabling office's. Audited as `OFFICER_NAME_CHANGED` (new audit action, metadata `{ via, before, after }`).
  `POST /integrations/generator/password` `{ "account_id": "<uuid>", "current_password": "…", "new_password": "…" }` -> `{ "changed": true }` or `{ "changed": false, "reason": "wrong_password" | "same_password" }`; 400 when the new one breaks the password rules. Audited as `PASSWORD_CHANGED` with `via: GENERATOR`, and the usual "password changed" email is sent.
- **Why it matters:** the admin console's Officers list now shows the name the Director chose, and the audit log can show `OFFICER_NAME_CHANGED`.
- **Done when:** the audit log screen names the new action (if it lists actions by name).

### F-13 · Medium · The Director can upload a department's moderation letter, which publishes its exam list
- **Raised:** 2026-11-13, backend   **Status:** open
- **What changed:** two calls for the Timetable Generator (X-API-Key = GENERATOR_API_KEY), the department named by its code:
  `POST /integrations/generator/terms/:termId/exam-list/read` `{ "account_id": "<director uuid>", "department_code": "DHRM", "file": "<.docx base64>" }` -> the same review as `POST /departments/teaching/exam-list/read`.
  `POST /integrations/generator/terms/:termId/exam-list` `{ "account_id", "department_code", "papers": [ …as POST /departments/teaching/exam-list… ] }` -> `{ created, updated, switched, smarttt, published }`.
  The save works even while the department's exam list is published (a department must reopen first), and then **publishes the department's list in the Director's name** (audit `TEACHING_CHANGED` / `TEACHING_PUBLISHED` with `via: GENERATOR`). Same reader and rules as the department's own upload.
- **Why it matters:** a department's Exams tab can now show papers it didn't upload, and a publication by the Director (publication `name` is the Director's). If the department had reopened its list, what it had changed is published too.
- **Done when:** the Exams tab's publication line reads naturally when the Director published (e.g. "Published by Dr. … (Director)").

### F-14 · Medium · Remove several lecturers at once from a department's list
- **Raised:** 2026-12-19, backend   **Status:** done (ATTENDANCE_fronted, branch feature/remove-many-lecturers)
- **What changed:** new `POST /departments/teaching/lecturers/remove?term=<id>` `{ "ids": ["<lecturer uuid>", …] }` (1-1000 ids, duplicates ignored) -> `{ "removed": 2 }`.
  All or none: if any ticked lecturer still teaches a group, sets an exam paper (examiner) or has an invigilation duty, in any term, nothing is removed and the answer is
  `409 TEACHING_IN_USE` with `details.inUse: [{ "id", "fullName", "groups", "papers", "duties", "text" }]`, e.g. message "Nothing was removed: 1 lecturer is still in use: Peter Kamami (teaches 2 groups). Untick them, or change those first."
  A lecturer not on the officer's own list is 404. Works while the teaching list is published, like the single delete. Each removed lecturer is audited as `lecturer.delete`.
  Also: `DELETE /lecturers/:id` for a lecturer who is an examiner or invigilator (but teaches no group) used to fail with a misleading 409 `CONFLICT` ("references a record that does not exist"); it is now `TEACHING_IN_USE` naming the papers or duties.
- **Why it matters:** after a paste or an allocation-document import, officers can clear many wrong lecturers in one go. The Lecturers tab now has a tick box per row, a select-all box and "Remove selected".
- **Done when:** nothing further; listed so the frontend knows the endpoint and the error shape.

### F-15 · High · Departments upload their course allocation (Word); one unit or class may be on several departments' lists
- **Raised:** 2026-12-19, backend   **Status:** done (ATTENDANCE_fronted 44995a8: the upload replaces the Word/PDF reading in the Paste dialogs)
- **What changed:**
  `POST /departments/teaching/allocation/read?term=<id>` `{ "file": "<.docx base64>" }` -> the document read and planned, nothing stored:
  `{ department, courses: [{ key, cohortId, heading, programmeName, programme, programmeMatched, year|null, semester|null, subClass, students|null, studentsFrom: 'document'|'shared'|'missing', mode, servicing }], lecturers: [{ key, title, fullName, employmentType, phone, existingId }], units: [{ code, title, weeklyHours, classLength, roomType, groups: [{ label, lecturerKey|null, lecturerNote, lectureHours, practicalHours, cfHours, members: [{ courseKey, students|null }], lines, merged, shared }] }], skipped: [{ line, code, title, why }], warnings: [{ line, code, message }], programmes: [{ code, name }], removes: [code], keeps: [code], summary: { courses, lecturers, newLecturers, units, groups, mergedGroups, mustFix } }`.
  Warning codes `needs_students` and `needs_year` must be put right before saving (the save requires every course's year, semester and students); `no_programme_match`, `two_titles`, `no_option_groups`, `listed_twice` are for the department to check.
  `POST /departments/teaching/allocation?term=<id>` with the review's `courses` (programme, year, semester, subClass, students, mode corrected), `lecturers` and `units` (groups as given; member `students` may be typed) -> `{ courses: { created, updated, removed }, lecturers: { created, reused }, units: { created, updated, removed, kept: [code] }, groups }`. All or nothing; refused while the teaching list is published (409 TEACHING_PUBLISHED). Uploading again updates in place and removes the department's units the document no longer lists (`kept`: those an exam paper or practical still uses).
  The rules (the Directorate's): a class heading is a course; a heading's groups ("Group A1: ENGL/LITT (165)") are one course each (sub-class A1); the same unit with the same lecturer under several classes is one group of all of them (`merged`); an option's groups take the groups whose combinations have the subject, students split evenly (`shared`); "(GROUP A1)" in a heading joins group A1's classes; a lecturer cell naming a department (DECIA) leaves no lecturer and sets `lecturerNote`; attachment, teaching practice and co-ordination rows are `skipped`.
  Also: board groups now carry `lecturerNote`; a group with a note and no lecturer is not a `no_lecturer` problem. Courses and units are now unique per department, not per term: another department may list the same cohort or unit (`TEACHING_TAKEN` now only for your own list: "… is already on your list."). Migration 045.
- **Why it matters:** the Teaching page gets one "Upload allocation document" button with a review screen; Wayler's Word/PDF reading in the Paste dialogs is replaced by it (user's decision). Lecturers from a document have no staff number: they can be added later on the Lecturers tab (F-16: it no longer holds up publishing).
- **Done when:** the Teaching page uploads both January-April 2027 documents, shows the review, and saves.

### F-16 · Medium · A missing lecturer or staff number no longer holds up publishing
- **Raised:** 2026-12-19, backend   **Status:** done (ATTENDANCE_fronted, branch feature/allocation-document-upload)
- **What changed:** `GET /departments/teaching` now splits what's missing: `problems` (must be fixed before publishing, as before) and a new `notices` array with `no_lecturer` and `no_staff_number` (user's decision: lecturers and staff numbers may be added after publishing; publish again then). `summary.problems` counts only `problems`; new `summary.notices`. `POST /publish` refuses (409 TEACHING_NOT_READY) only for `problems`.
- **Why it matters:** the Publish button must be enabled when only notices are left, and the notices shown as "to add later", not as blockers.
- **Done when:** a list with groups without lecturers publishes from the Teaching page.

### F-17 · High · Nothing in an allocation document's review stops a save
- **Raised:** 2026-12-19, backend   **Status:** done (ATTENDANCE_fronted, branch fix/allocation-save-incomplete)
- **What changed:** `POST /departments/teaching/allocation` takes `students: 0` for a class the document gives no number for (migration 046: a course's students may be 0, meaning "not given yet"; `PATCH /courses/:id` accepts 0 too). Such a class is a new blocking problem `no_students` ("Give the number of students in … on the Courses tab.") until it has a number. The review fills a heading with no year as year 1 of the term's semester with `yearGuessed: true`. `needs_students` now reads as "add it now or later, before publishing".
- **Why it matters:** the review's Save is always enabled (user's decision); the Courses tab shows 0 for a class still to be numbered.
- **Done when:** both January-April 2027 documents save straight after upload.

### F-18 · Medium · One code can be two units in an allocation document
- **Raised:** 2026-12-19, backend   **Status:** done (ATTENDANCE_fronted, branch feature/same-code-two-units)
- **What changed:** when a document uses one code for units with different titles (DIIT 0275 "Desktop Applications Development" and "Computerized Accounting"), the review gives two `units` with the same `code` and a new `variant` ('' for the first, a short form of the title for another); send `variant` back with each unit on `POST /allocation`. They are saved as two units (the second's code key is `CODE~TITLE`), timetabled separately by the Generator; every other rule applies to each. The `two_titles` warning now says they're kept separate (it no longer asks to check the code). User's decision.
- **Why it matters:** the review lists both, marked "same code as another unit: kept separate"; React keys must include the variant.
- **Done when:** both DIIT 0275 units save and show on the Units tab with their own titles.

### F-19 · Medium · Remove the allocation (the department's teaching list for the term)
- **Raised:** 2026-12-19, backend   **Status:** done (ATTENDANCE_fronted, branch feature/remove-allocation)
- **What changed:** `DELETE /departments/teaching/allocation?term=<id>[&lecturers=1]` -> `{ units, kept: [code], courses, lecturers }`: removes the department's units (with their groups) for the term, and its classes no unit takes any more; with `lecturers=1` also the lecturers on its list who no longer teach, set a paper or invigilate (in any term). Units an exam paper or practical uses stay (`kept`). 409 TEACHING_PUBLISHED while the list is published.
- **Why it matters:** a "Remove allocation" button on the Teaching page, next to "Upload allocation document", with a confirm.
- **Done when:** nothing further.

### F-20 · High · Missing numbers of students and shares that don't add up no longer hold up publishing
- **Raised:** 2026-12-19, backend   **Status:** done (ATTENDANCE_fronted, branch fix/publish-with-gaps)
- **What changed:** `no_students` and `split_total` moved from `problems` to `notices` (with `no_lecturer`, `no_staff_number`): listed, but `POST /publish` no longer refuses them. User's decision: after an allocation upload the department must be able to publish to the Director.
- **Why it matters:** the notices heading should say "things to add later", not only lecturers and staff numbers.
- **Done when:** both January-April 2027 documents publish straight after upload (checked: 200 for both).

### F-21 · Medium · A group's lecturer can be named while the list is published; the Generator takes it in
- **Raised:** 2026-12-19, backend   **Status:** done (ATTENDANCE_fronted, branch feature/lecturers-later)
- **What changed:** `PATCH /departments/teaching/groups/:id` with only `{ "lecturerId": … }` is allowed while the teaching list is published (any hours in the body still need it reopened: 409 TEACHING_PUBLISHED). After a publish, and after a group's lecturer changes, Smart Attendance calls the Generator's new `POST /api/integrations/attendance/terms/{id}/lecturers` (best effort, not awaited): the Generator puts the lecturers on its groups and, if the timetable is published, sends SMARTTT a new version with the same days, times and rooms (Generator GAPS F-2).
- **Why it matters:** the Units tab offers Choose/Change lecturer on a published list, sending only the lecturer.
- **Done when:** nothing further.

### F-22 · Low · Teaching hours don't come from the credit factor
- **Raised:** 2026-12-19, backend   **Status:** done (no frontend change needed)
- **What changed:** an uploaded allocation's units are all 3 hours a week in one class (`weeklyHours` 3, `classLength` 3), whatever their CF (user's rule: teaching hours are the same for every unit). L, P and CF stay on each group as before. The Generator also uses its term's class length for every imported unit (Generator GAPS F-4).
- **Why it matters:** nothing to build; the Units tab shows 3 h for uploaded units.
- **Done when:** nothing further.

### F-23 · Medium · A department can upload several allocation documents at once
- **Raised:** 2026-12-19, backend   **Status:** done (ATTENDANCE_fronted, branch feature/multiple-allocation-documents)
- **What changed:** `POST /departments/teaching/allocation/read` takes `{ "files": [{ "name", "file" }] }` (up to 10 .docx, base64, 15 MB together; body limit 21 MB) and still takes `{ "file" }`. The documents are read as one allocation (`combineAllocations`): classes and rows side by side, so the same unit with the same lecturer in two documents is one class; unit rows are numbered on across the documents and the review's new `parts` gives each document's lines. An error about one document names it; the same document twice is refused (422). The save is unchanged (body limit raised to 5 MB): the documents together are the department's list, so uploading one of them alone later removes the other's units, as before.
- **Why it matters:** the upload dialog sends all chosen documents and lets the department add or drop one in the review.
- **Done when:** nothing further.

### F-24 · High · Saving an allocation failed with "The submitted details are not valid." when a class had no programme
- **Raised:** 2026-12-19, backend   **Status:** done (backend fix/programme-heading-with-students, frontend fix/class-without-programme)
- **What changed:** the reader took a programme heading that gives its students but no year ("BACHELOR OF SCIENCE (PHYSICS, MATHEMATICS, CHEMISTRY) GSS (4 STUDENTS)") as a class of its own, so the year heading under it ("YEAR 4 SEMESTER 2 CORE COURSES") became a class with an empty `programmeName`. The save's `courses[].programme` must be 1–64 letters, so the whole save was refused (400 VALIDATION_FAILED): 17 classes in DBSC's JAN-APR 2027 document. Now such a heading names the year heading after it, with its number of students, and is only a class of its own when unit rows follow it directly. No API change.
- **Frontend:** the upload dialog no longer sends a class with no programme (or one over 64 letters): it marks the Programme cell red, says which classes need one, and names a nameless row by its document heading.
- **Done when:** nothing further.

### F-25 · High · Saving a whole faculty's allocation (all documents) was refused or too slow
- **Raised:** 2026-12-19, backend   **Status:** done (backend + frontend branch fix/allocation-save-limits)
- **What changed:**
  - `POST /departments/teaching/allocation` takes up to 5,000 units, courses and lecturers (was 1,500 units, 2,000 courses and lecturers). The 11 JAN-APR 2027 documents together are 1,666 units, 452 classes and 496 lecturers: the save was refused with 400 "The submitted details are not valid." (`units`: at most 1500).
  - `POST /departments/teaching/allocation/read` takes up to 20 documents (was 10). The frontend's `MAX_ALLOCATION_FILES` is 20 too.
  - The save no longer loads the whole term again for each class, unit and group: 1,666 units went from 170 s to 12 s on a local database.
  - Two classes of one upload that would be one class (same programme, year, semester and group) are refused up front with 400 "<PROGRAMME> Y1S1 is in the upload twice: give one of them another group or year." (was 409 TEACHING_TAKEN "… is already on your list.").
  - Programme names over 64 letters keep their closing words in brackets ("… HEALTH RECORDS (UPGRADING)"), which told two classes apart and were cut off.
- **Frontend:** the upload dialog marks such twin classes in the Group column and doesn't send the save. nginx waits 300 s for the API (was 60 s) for a large save over KENET.
- **Done when:** nothing further.

### F-26 · High · A group with no number of students no longer takes the whole class when the class is split over several groups
- **Raised:** 2026-12-19, backend   **Status:** done (backend branch fix/group-share-of-class)
- **What was wrong:** a group's course with no number (`members[].students: null`) counted as the whole course. When a unit split a course over several groups and left the numbers blank (an allocation document without the class's number, or a share left empty in the Units tab's groups dialog), every group got the whole class: B.Ed (Science) of 1,000 in 10 groups of MATH 242 went to the Generator as ten classes of 1,000, and no venue held them. The real DBSC, Education, DSS and Agriculture documents all had such units.
- **What changed:** no endpoint or field changes. A blank number is still the whole course when the course is in one group of the unit. When the unit has the course in several groups, the groups without a number share what the numbers given leave, evenly (1,000 over 10 groups: 100 each; 129 over 7: 19, 19, 19, 18, 18, 18, 18), or the whole course evenly when the numbers given already cover it. It is worked out from the course's number at the time, so a number typed on the Courses tab after uploading reaches the groups. This applies to the board's `units[].groups[].students`, the `split_total` notice, and what the Generator gets (`groups[].members[].students`, `groups[].students`).
- **Frontend:** nothing needed. `members[].givenStudents` is still `null` for such a group, so the groups dialog still shows the share as blank; the group's `students` shows the share.
- **Done when:** departments publish again and the Director imports published departments, so the Generator gets the new numbers.

### F-27 · Medium · Science OPTION headings in allocation documents are read
- **Raised:** 2026-12-19, backend   **Status:** done (backend branch fix/science-options)
- **What was wrong:** the allocation reader didn't know BIOLOGY, CHEMISTRY, PHYSICS or AGRICULTURE OPTION headings, nor "PHY"/"AGR" in group combinations ("Group G: MATH/PHY"). Units under those headings went to every group of the class, so B.Ed (Science) groups got every science option and the Generator stopped with "… needs 114 teaching hours; it has 55 free hours".
- **What changed:** no endpoint or field changes. Those headings and spellings are read (BOTA/ZOOL/BIOL, CHEM and PHYS codes count as BIO, CHEM and PHYS when no heading says), so such a unit goes only to the groups whose combinations take the subject.
- **Frontend:** nothing needed.
- **Done when:** the departments concerned upload their documents again and publish; the Director imports published departments.

### F-28 · High · Each subject combination of a B.Ed group is its own class; methods units go to their subject
- **Raised:** 2026-12-19, backend   **Status:** done (backend branch feature/combination-classes)
- **What changed (allocation upload, `POST /departments/teaching/allocation/read`):** no fields change.
  - A group line with subject combinations ("Group C: GEO/HIST, GEO/RELI (170)") gives one course per combination, programme `BED.GEOG/HIST`, `BED.GEOG/RELI` (SMARTTT's own code when SMARTTT has one with those subjects, e.g. `BED.BUST/ RELI`), sub-class the group's letter, the group's number shared evenly (`studentsFrom: 'shared'`). What isn't a combination ("ECDE", "AGED") stays as a course of the class's programme with the letter. A group with no combinations is one course, as before.
  - The group's common units take all its combinations together; an option, or a row naming a group, takes only the combinations with the subject.
  - A teaching-methods unit ("Geography Subject Methods", "Methods of Teaching Biology") is taken only by the combinations of its subject, wherever the document lists it.
  - Why: a group of ten combinations was one class, so the Generator kept it free for every option of every combination (132 hours a week).
- **Frontend:** the review and Courses tab show more courses (one per combination). Nothing else needed.
- **Done when:** Education (and departments listing B.Ed groups with combinations) upload again and publish; the Director imports published departments.

### F-29 · High · Options are classes of their own; Mathematics tracks; a group member may have 0 students
- **Raised:** 2026-12-19, backend   **Status:** done (backend branch feature/option-classes)
- **What changed (allocation upload):** an option is taken only by its own students, never by every group (user's rule, 2026-12-19: only common units go to every group).
  - A class without groups (B.A. Y3S2, PGDE, an ODEL class) gets a course per option: sub-class the subject (`ENGL`, `HIST`, `ODEL ENGL`), students from its heading ("ENGLISH OPTION 40") or an even share of the class.
  - In a class with combination groups, an option no combination takes (German, when no group line lists it) is a course of its own the same way.
  - Mathematics tracks ("APPLIED OPTION", "PURE OPTION", "STATISTICS", "MATHEMATICS OPTION/APPLIED") are courses of their own: `MATH APP`, `MATH STAT` for a class without groups; `G APP`, `G PURE` for each combination with Mathematics.
  - A subject's name alone under an option ("KISWAHILI 58", "HISTORY Y4S2 40") is the next option, not a new programme. Economics and Sociology options are known; a methods unit of a subject the reader doesn't know ("Arts and Craft Subject Methods") goes to its own option.
  - A class's common units take the class with its number and each option course with **0 students**: kept free, not counted twice.
- **API:** `members[].students` may now be **0** in `PUT /departments/teaching/units/:id/groups` and `POST /departments/teaching/allocation` (was 1 to 5000; migration 047). 0 means "kept free while this group meets, students counted elsewhere". `split_total` is not raised for a course whose members are all 0.
- **Frontend:** the Units tab's groups dialog turns an empty or 0 share into `null` (`Number(...) || null`, UnitsTab.tsx), so editing such a unit's groups makes the option course a whole member again: please keep 0 as 0. The review's share inputs have `min={1}`.
- **Done when:** the frontend keeps 0; departments upload again and publish; the Director imports.
- **Reply (2026-12-19, backend):** frontend fixed in ATTENDANCE_fronted af97e1c (groups dialog keeps 0 as 0; share inputs accept 0).

### F-30 · Medium · Electives of a class without groups are classes of their own
- **Raised:** 2026-12-19, backend   **Status:** done (backend branch feature/elective-classes)
- **Why:** the Director's run stopped on 22 postgraduate classes (evening copy, 32 free hours): every elective of a list ("ELECTIVE COURSES B (ANY ONE)": 13 units) was counted as every student's.
- **What changed (allocation upload):** in a class without groups, each unit under an elective heading ("ELECTIVES", "select any two", "choose at least two") is a course of its own, like an option (F-29): sub-class the unit's code (`EDSS853`, `PGDE724`), students the class's share (class × how many a student takes ÷ the list's units, rounded up), and the class's core units keep it free with 0 students. A "(core courses)" heading ends the list. Electives may then share a time with each other but never with the core. Classes with groups, and electives under an option, keep their electives as before.
- **Frontend:** the review and the Courses tab show more classes for such programmes (one per elective). Nothing in the API changed.
- **Done when:** departments upload again and publish; the Director imports.

### F-31 · High · The same class listed in two documents is one group
- **Raised:** 2026-12-20, backend   **Status:** done (backend branch fix/same-class-two-documents)
- **Why:** the Director's run of 20 Dec stopped on "Classes of 0+ students need 9762 lecture hall-hours; rooms that size offer 8282". Read with every January-April document together, two Education departments both list Sociology of Education (and other common units) for the B.Ed (Science) groups F1-T4, and two documents list Agricultural Education Y2S2's two groups. Each listing became a group of its own ("F1" and "F1-2", the class's students halved between them), so the class was timetabled twice: EDFO 112 alone had 71 groups.
- **What changed (allocation upload):** a unit's row under another heading (another document, or a second heading for the same class) whose classes are those of a group already planned is that group: same classes, or the same group name with classes in common (one document's group N has three combinations, the other's four, and the group takes all four). Its lines are added to the group, a missing lecturer or number is filled from it, and different lecturers keep the first with a `listed_twice` warning. A class's own groups (A and B) are matched one for one with the other heading's (X and Y), so they stay two. With all ten documents: 3343 groups -> 3051, 10029 class-hours -> 9153; EDFO 112 71 -> 51.
- **Frontend:** the review shows fewer groups and some groups with lines from two documents; the `listed_twice` warning may now name lines in two documents. Nothing in the API changed.
- **Done when:** departments upload again and publish; the Director imports.

### F-32 · Medium · A title spelt two ways is one unit; two units may still share a code
- **Raised:** 2026-12-20, backend   **Status:** done (backend branch fix/same-class-two-documents)
- **Why:** the university gives one code to two different units (LISK 101 Life Skills / Communication Skills, HRIM 113, COSC 371…), so one code with two titles is two units (F-18). But a title spelt two ways was taken for two units too: EPSC 121 "Development Psychology" / "Developmental Psychology" put every B.Ed (Science) group in Developmental Psychology twice.
- **What changed (allocation upload):** two titles of one code are one unit when, letters only, they are the same ("Macro-economics" / "Macroeconomics"), or 60% of their words match as before, a word now matching its other spelling: one the start of the other ("Geometric" / "Geometrical", "Hadith" / "Hadithi"), a letter apart, or -isation / -ization. Units with different titles under one code stay apart, with the `two_titles` warning as before. In the January-April documents EPSC 121, ECON 121, PHYS 151, ISLA 171, CHEM 325, HIST 355 and BCOM 351 are now one unit each; 21 codes stay two units.
- **Frontend:** fewer `two_titles` warnings in the review. Nothing in the API changed.
- **Done when:** departments upload again and publish; the Director imports.

### F-33 · High · A class takes the groups another document gives it; "who teaches it" rows are left out
- **Raised:** 2026-12-20, backend   **Status:** done (backend branch fix/groups-across-documents)
- **Why:** the Director's run of 20 Dec stopped on groups bigger than any hall: "GEOG 120 GR E-2 has 1800 students", "GEOG 110 GR C 2000", "HOSC 222 / 232 GR A 1836", "BOTA 111 1656". Departments that teach Education's classes (Social Sciences, Agriculture) list their units under the year's heading ("B.Ed (Science) Y1S2 N=1800") without its groups, or with a few of their own and no numbers, so the whole year went into one group; and a row like "BOTA 121 | DDNR" (a department's code for the lecturer, no group) became a group of every Biology student beside the unit's real groups.
- **What changed (allocation upload):** (1) a class a document lists without groups, or with fewer groups than another document of the upload gives it and no numbers, is read with that document's groups (same programme, year, semester and mode; ODEL stays apart): a group letter is its group, and a unit of a subject some of its combinations take (by code: GEOG, HOSC, BOTA…) goes to those combinations only, split between the letters listed. The year is no longer a class of its own. (2) A row naming only a department for its lecturer, with no group, is left out (listed under `skipped` with the reason) when the same unit, same code and title, is listed group by group for the class; another unit of the code (BOTA 111 "General Botany" beside "General Genetics") stays. All eleven January-April documents: 3066 groups -> 3021, no group over 1500 students but BOTA 111 General Botany (one listing for every Biology student, as the document gives it); 47 rows left out.
- **Frontend:** the review's skipped list shows the left-out rows; fewer classes (no whole-year class beside its groups). Nothing in the API changed.
- **Done when:** departments upload again and publish; the Director imports.
