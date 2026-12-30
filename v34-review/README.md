# V34 — Jadual Waktu: Excel-first review

Isolated, fictional preview. No production database changes, staff account provisioning, timetable publication, or automatic relief assignment. Do not commit or publish real school timetables, teacher identifiers, or student data to this public repository.

## Preview

Serve the repository root over HTTP (for example, `python -m http.server 4216 --bind 127.0.0.1`) and open `/v34-review/jadual-waktu.html`. The Keberadaan Guru navigation in this review branch links to the preview. The page starts with ten fictional teaching periods and has teacher, class, session and day filters. No browser storage or network data upload is used. A malformed or conflicting CSV is rejected; only a valid preview is shown. The "Muat turun templat CSV" button downloads headers.

## Excel-first workflow

1. Obtain the authorized school timetable in Excel (.xlsx or CSV). A workbook may be a grid or long-form export; inspect the actual layout before creating the layout-specific mapping. An anonymized example is sufficient initially. Keep source codes as text and use unique, stable codes; never match staff automatically on names alone.
2. Normalize an agreed workbook layout to one row per teaching period. The optional V34 spreadsheet template uses sheet `Jadual`; matching columns are listed below. Its `Contoh` sheet contains fictional data. The local converter accepts the template format and native Excel time values. It refuses formulas, external workbook links, macros, malformed archives, ambiguous numeric codes, incompatible layouts and oversized inputs.
3. From the repository root, install the pinned requirements in a disposable Python environment, then run `python v34-review/excel_import.py YOUR_WORKBOOK.xlsx --sheet Jadual --output /tmp/review.csv`. Open the fictional preview and select the normalized CSV. Direct browser XLSX upload has not been implemented; an authorized server-side import endpoint is a future integration step. If using an existing workbook, the layout-specific adapter is pending receipt of a sample.
4. Check conflicts and identity mapping. Uploading a new Excel version does not change live records. Later, the authenticated gateway should stage, validate and review the next timetable version, including an effective date, before AAL2 Pentadbir approval. Keep the previously published timetable intact and allow rollback to a reviewed version.

Columns: `teacher_code,teacher_name,class_code,class_name,subject_code,subject_name,session,weekday,period_no,start_time,end_time`. Sessions: Pagi/Petang. Weekdays: Isnin–Jumaat (or ISO numbers 1–5). Time: 24-hour HH:MM. Each row is a single teaching period. The checks cover duplicate/overlapping class and teacher slots (including cross-session teacher conflicts), inconsistent source code labels, period time conflicts and ordered periods. Team teaching, room/resource constraints and combined classes require a separate decision before a real import; they must not be silently represented as duplicates.

## Hosted schema mapping (read-only catalogue checked in the Pilot project)

The existing private `skawad_v30` schema contains `teachers`, `classes`, `subjects`, `academic_years`, `school_sessions`, `school_periods`, `teaching_allocations`, `timetable_versions`, `timetable_slots`, `teacher_absences`, `teacher_session_assignments`, and `replacement_recommendations`. The import needs explicit reviewed source-code → stable database UUID mappings, the academic year, session, time grid, and effective date. Teaching allocation minutes must reconcile against imported durations; do not invent them. A future authenticated versioned publish operation must be atomic, idempotent, authorized server-side, and validated against database constraints; no direct table writes, secret keys or real data on GitHub Pages. V32 confirmed absences join through `teachers.id`, not display names. Relief suggestions require matching actual school date, active timetable version, teacher/session availability, absences, conflicts and prior relief assignments; Pentadbir decides.

## Verification

- `node --test v34-review/tests/timetable-import.test.mjs` — 19 passed.
- `python -m unittest discover -s v34-review/tests -p 'test_excel_import.py'` — 8 passed.
- Excel template exported and reopened; fictional example normalized successfully into four valid lesson rows.
- Browser interaction check prepared in `tests/browser-check.cjs` but execution blocked by unavailable Chromium binary. Responsive/mobile verification outstanding. Use Playwright with a working Chromium and the running review server; no live data.
- No hosted migration, deployment, or writes performed. The existing production main application is unchanged.
