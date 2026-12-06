# ShelterSync roles and workflow rules

These are the prototype's application rules. A partner shelter must confirm its actual policies and screening standards before operational use.

## Role permissions

| Action or information | Public visitor | Adopter | Shelter staff | Shelter manager | Veterinarian |
| --- | --- | --- | --- | --- | --- |
| Browse approved animal listings | Yes | Yes | Yes | Yes | Yes |
| View public profile and vaccination dates | Yes | Yes | Yes | Yes | Yes |
| View internal animal location and status history | No | No | Yes | Yes | Yes |
| Register intake; edit profile, status, location | No | No | Yes | Yes | No |
| View full clinical findings and treatment history | No | No | No | No | Yes |
| Add or correct clinical entries; complete follow-ups | No | No | No | No | Yes |
| View summary follow-up dates | No | No | Yes | Yes | Yes |
| Submit adoption application | No | Yes, own only | No | No | No |
| Read and mark adoption notifications | No | Own only | No | No | No |
| Review application and schedule/record visit | No | No | Yes | Yes | No |
| Finalize adoption and view release history | No | Own release only | Yes | Yes | No |
| Submit surrender inquiry | Yes | Yes | No | No | No |
| View/review surrender contact details | No | No | Yes | Yes | No |
| Record foster placement | No | No | Yes | Yes | No |
| Request medicine or supplies | No | No | No | No | Yes |
| Fulfill or decline medicine request | No | No | Yes | Yes | No |
| Create, deactivate, or change accounts | No | No | No | Yes | No |
| View activity log | No | No | Yes | Yes | No |

The server repeats these checks for every write. Hiding a control in a page is not treated as authorization. Applicant data is returned only to its owner and authorized shelter staff. Public responses exclude applicant and surrenderer details, internal locations, clinical findings, and animal history.

## Animal status

| Status | Meaning and rule |
| --- | --- |
| `new_intake` | Animal is recorded; assessment or required intake checks may still be open. |
| `in_shelter` | Animal is in shelter care and is not publicly listed. |
| `available` | Staff has cleared the animal for public adoption listings. |
| `on_hold` | Temporarily unavailable under the shelter's process, such as a scheduled visit. |
| `adopted` | Final release has been recorded. The animal leaves the public listing and remains in history. |
| `transferred` | Animal was transferred to another authorized organization or facility. |
| `deceased` | Case is closed and retained for historical reporting. |

Medical monitoring is a separate flag, not an operational status. A veterinarian can change that flag while entering a record. Listing an animal as available while it is still marked for medical care requires an explicit clearance confirmation. The application itself never diagnoses or prescribes.

Every operational status change requires a reason and saves the previous status, new status, actor name, and timestamp. A shelter ID is allocated by the server and is unique within the database. Closed records are retained; routine animal deletion is not part of the user interface.

New intake records cannot be created directly as public listings. Staff first records intake and assessment, then makes an existing animal available. Adopted, transferred, and deceased records are closed and cannot be reopened through the standard interface.

## Adoption application

1. Only `available` animals can receive a new application.
2. An adopter can have one open application per animal. Adopters can read and update only their own applications.
3. Staff or a manager records one of `pending`, `needs_info`, `approved`, or `rejected`.
4. `needs_info` and `rejected` require a reason. The adopter sees the decision reason.
5. `approved` requires every checklist item. Approval is permission to arrange a visit; it is not a reservation or a release.
6. A visit needs a date, time, and active staff assignee. The system rejects a conflict for the same animal or staff member at the same time. Cancelled and no-show visits do not block a time.
7. Staff records attendance as completed, cancelled, or no-show. A completed visit also records whether to proceed, meet again, or close the match.
8. Final release requires an approved case and a completed visit marked ready to continue, plus adopter name/contact, release date, and agreement reference. It creates an adoption record and marks the animal `adopted`.

## Surrender inquiry

- The public form requires a name, contact number, species, reason, and acknowledgement that submission does not guarantee acceptance.
- New public requests enter as `inquiry`. The public cannot read the request queue or change a decision.
- Staff or a manager records `accepted`, `declined`, `waitlisted`, or `referred`; a non-inquiry decision requires a reason.
- An accepted request remains a request until staff explicitly creates an animal intake and links it to the surrender record.
- Contact and address details are visible only to shelter staff and managers.

## Medical records and reminders

- Only an active veterinarian account can add a clinical entry, correct an entry, complete a follow-up, or request medicine.
- An entry needs an animal, visit type, date, and findings. Vaccination, treatment, and deworming entries need treatment details.
- A follow-up date cannot precede its visit date. Open follow-ups appear as upcoming or overdue based on the current date; completion stores a note, actor, and time.
- Corrections retain the previous entry and a reason. They do not silently overwrite clinical history.
- Shelter staff and managers see reminder dates and visit types, but not findings or treatment details.
- Medicine requests are separate supply requests. They do not replace a clinical record or prescription.

## Accounts, sessions, and audit

- Public registration creates adopter accounts only. A shelter manager creates staff, veterinary, or manager accounts and can change roles or deactivate/reactivate accounts.
- There must be at least one active manager. A manager cannot deactivate their own account or remove their own manager role.
- Passwords are hashed on the server. Session tokens are HttpOnly cookies; client code does not store password or session credentials in localStorage.
- Important writes are attributed to an account and timestamp where possible. The server stores audit entries separately from application records.
- Records with personal contact information must be handled under the partner shelter's approved access, retention, and backup practices.
