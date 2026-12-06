ShelterSync
===========

Run locally
-----------
Requirements: Node.js 22.13 or newer (Node 24 is recommended).

1. Open a terminal in the ShelterSync folder.
2. Run: node server.mjs or npm.cmd start
3. Open: http://127.0.0.1:4173
4. Stop the server with Ctrl+C.

In Windows PowerShell, `npm.cmd start` also works. Do not open index.html directly. The app needs the local server for SQLite,
account sessions, and role checks. It has no third-party runtime dependencies.

Demo accounts
-------------
Shelter manager: admin@sheltersync.ph / admin123
Veterinarian:    vet@sheltersync.ph   / vet123
Shelter staff:   staff@sheltersync.ph / staff123
Adopter:         adopter@sheltersync.ph / adopt123

These accounts and sample records are for local demonstration only. Change or
remove the sample accounts before entering real shelter information.

Storage and backup
------------------
SQLite database: data/sheltersync.sqlite
The first start creates the database and inserts demonstration data. Later
starts reuse the same file. Browser localStorage is not used for application
records or passwords.

To back up the database, stop the server first, then copy the whole data folder
to a private backup location. Keep backups protected because the database can
contain applicant and surrenderer contact details.

To reset the demonstration database, stop the server and remove
data/sheltersync.sqlite plus its -wal and -shm files. The next start creates a
fresh database. The data folder is ignored by Git.

Project notes
-------------
db.md      SQLite tables, relationships, indexes, and backup notes.
design.md  Scope, screens, workflows, and interface choices.
rules.md   Role permissions, statuses, and workflow rules.

The server listens on 127.0.0.1 only. This is a development prototype, not a
public deployment. Confirm the actual shelter's policies, roles, privacy
requirements, and retention rules before using real records.
