# ShelterSync SQLite design

## Database file and runtime

The local server uses SQLite through Node's built-in `node:sqlite` module. The database is created at `data/sheltersync.sqlite`; there is no browser database, cloud service, ORM, or package install. `PRAGMA foreign_keys = ON` enforces references. WAL mode supports safe local reads while a write is in progress.

The first run inserts demonstration accounts and animal records from `seed-state.json`. The seed file contains no passwords. The server hashes demo passwords with Node `scrypt` when it creates user rows. Account sessions are random tokens; SQLite stores only each token's SHA-256 digest and expiry.

## Entity relationships

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : opens
  ANIMALS ||--o{ ANIMAL_STATUS_HISTORY : tracks
  ANIMALS ||--o{ ANIMAL_LOCATION_HISTORY : tracks
  ANIMALS ||--o{ MEDICAL_RECORDS : has
  USERS o|--o{ MEDICAL_RECORDS : records
  ANIMALS ||--o{ ADOPTION_APPLICATIONS : receives
  USERS o|--o{ ADOPTION_APPLICATIONS : submits
  ADOPTION_APPLICATIONS ||--o| ADOPTION_APPOINTMENTS : schedules
  ANIMALS ||--o{ SURRENDER_REQUESTS : may_link
  ANIMALS ||--o| ADOPTION_RECORDS : released_as
  ADOPTION_APPLICATIONS o|--o| ADOPTION_RECORDS : may_finalize
  ANIMALS ||--o{ FOSTER_PLACEMENTS : placed_in
  ANIMALS ||--o{ MEDICINE_REQUESTS : requests_for
  USERS o|--o{ AUDIT_LOGS : performs
```

## Tables

| Table | Purpose and key fields |
| --- | --- |
| `users` | Login identity, unique case-insensitive email, name, role, phone, active flag, scrypt password hash, creation time. Passwords never appear in API state. |
| `sessions` | SHA-256 token digest, user foreign key, expiry. The browser receives the raw token only in an HttpOnly, SameSite cookie. |
| `animals` | Internal animal ID, unique Shelter ID, name, species, breed, operational status, intake date, and profile JSON. Search and status fields are separate columns. |
| `animal_status_history` | Animal foreign key, old/new status, reason, staff name, timestamp. Rows are retained as history. |
| `animal_location_history` | Animal foreign key, location, staff name, timestamp. The current location is on the animal profile. |
| `medical_records` | Animal and recorder foreign keys, visit type/date, follow-up date/status, and structured clinical record JSON. Follow-up fields are columns for queries and reminders. |
| `adoption_applications` | Animal and optional applicant foreign keys, submission date, status, and application JSON for screening answers and decision details. |
| `adoption_appointments` | One appointment per application, date/time, status, assigned staff foreign key, and appointment JSON for outcome and reschedule history. |
| `surrender_requests` | Surrender contact and animal details, submission date, outcome, and optional link to an intake animal. An inquiry does not create an animal. |
| `adoption_records` | One finalized release per animal, optional source application and adopter account foreign keys, release date, agreement reference, and adoption JSON. |
| `foster_placements` | Animal foreign key, active/ended status, caregiver and placement details. |
| `medicine_requests` | Animal and optional veterinary requester foreign keys, status, and request details. |
| `audit_logs` | Optional user foreign key, timestamp, action, entity, summary, and full event JSON. The interface shows recent entries to shelter managers and staff. |
| `notifications` | Recipient user foreign key, message, related application/adoption ID, creation time, and optional read time. The server creates applicant updates; each adopter can mark only their own messages as read. |
| `app_state` | Small application values such as the next Shelter ID sequence and data version. |

Profile JSON holds less frequently queried attributes such as estimated age, sex, description, markings, approved photo, current location, intake source, and medical monitoring flag. Status and location history are stored in their own tables and reassembled for the interface. Structured columns remain the source for status filters, follow-up reminders, and relationships.

The database intentionally separates operational status from medical monitoring. It also keeps surrender inquiries separate from animal intake, applications separate from finalized adoption records, and adopter/applicant contacts separate from animal profiles.

## Integrity and privacy

- IDs are primary keys. Shelter IDs and user email addresses are unique.
- Foreign keys reject records that refer to missing animals, users, or applications.
- A finalized adoption is unique per animal.
- The server checks roles before any record write. It applies extra ownership rules to adopter applications and updates.
- SQLite writes from one interface action are sent together and committed in one transaction.
- Clinical record edits must include the previous entry and a correction reason. Animal status changes retain the old and new status, reason, staff member, and time.
- Public API responses contain only approved available profiles and minimal vaccination dates. They do not contain adopter/surrenderer contact details, internal locations, clinical notes, or status history.
- Follow-up dates are stored on the medical record; the dashboard derives due and overdue reminders from those rows.

## Backup and reset

Stop the server before copying the `data` folder. Protect backup copies as they may contain contact details. To restore, stop the server and place the database file back in `data`. To reset the local demo, remove `sheltersync.sqlite` and its SQLite `-wal` / `-shm` companions; the next start re-seeds the demonstration data.
