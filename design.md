# ShelterSync product and interface design

## Purpose and scope

ShelterSync is a shelter operations and adoption coordination prototype for one Cebu shelter or rescue group. It brings animal intake, animal status, veterinary follow-ups, adoption cases, surrender inquiries, foster placements, and operational activity into one local web app.

The interface supports four account roles: shelter manager, shelter staff, veterinarian, and adopter. People submitting a surrender inquiry do not need an account. Public visitors can browse only animal profiles marked available by shelter personnel.

The project guide identifies possible shelter problems and asks the team to validate them with a partner. That validation is still external work: interview the selected shelter, confirm its forms and roles, and agree on its actual intake, screening, medical, and retention policies before real records are used.

## Screens and tasks

### Public adoption page

- Browse available animal cards with name, Shelter ID, species, breed, estimated age, and sex.
- Search by name, breed, species, or Shelter ID; filter by species and age range.
- Open an animal profile and see approved descriptive information plus vaccination dates, when recorded.
- Create an adopter account or sign in to apply.
- Send a surrender inquiry with the animal, contact, and reason details. The form says clearly that an inquiry does not guarantee acceptance.

### Adopter workspace

- Search the same public listings and submit an application.
- Review the application status and shelter decision reason.
- Read shelter notifications about decisions, visit changes, and finalized adoptions; mark them read.
- Send additional information when the shelter requests it.
- View a scheduled meet-and-greet and its applicant-facing note.
- Send private follow-up updates for an adoption linked to the account.

### Shelter workspace

- See current counts for animals, availability, applications, surrender requests, appointments, adoptions, and follow-ups.
- Register an intake; the server allocates the unique Shelter ID.
- Update profile, status, location, and photo while retaining status history.
- Review an adoption application, complete the shelter checklist, record a reason, schedule or reschedule a visit, record its outcome, and finalize release.
- Review surrender inquiries separately. An accepted request can be linked to a new intake record; it is not automatically accepted into care.
- Track foster placements, manage medicine requests, manage accounts (manager only), and review the activity log.

### Veterinary workspace

- Search animal records and read clinical history.
- Add dated consultations, findings, treatment/vaccination details, and follow-up dates.
- Correct a clinical entry while preserving the old text and recording why it changed.
- Mark follow-ups complete with a note and request shelter supplies.

## Main workflows

1. **Intake:** staff enters animal and source details; the server assigns a Shelter ID; staff records location and an initial operational status. The status change and reason are retained.
2. **Health monitoring:** a veterinarian adds a dated entry and optional follow-up. The veterinary desk and staff dashboard show due and overdue dates. Only a veterinarian can change a clinical record.
3. **Adoption:** an adopter submits an application for an available animal; staff applies the screening checklist and gives a reason for requests for information or rejection; an approved case gets an assigned visit; staff records attendance and outcome; release requires an approved application, a completed visit marked ready, adopter/contact details, release date, and agreement reference.
4. **Surrender:** a public inquiry enters a review queue; staff records an outcome and reason; acceptance remains separate from intake; staff explicitly creates and links the intake record.
5. **Foster:** staff records caregiver, contact, start and review dates, and can end the placement. Foster contacts are internal.

## Visual system and interaction choices

- A calm deep teal header and warm off-white surfaces distinguish the public home page from internal tables without turning the system into a generic admin template.
- Fraunces is used for headings and Figtree for controls and body text, with system fallbacks if Google Fonts are unavailable.
- Amber marks primary actions and selected navigation. Status badges use distinct colors and readable text; color is not the only status cue.
- Animal cards prioritize the photo, name, Shelter ID, species, and age. Missing photos get a species mark instead of an empty frame.
- Staff tables remain scrollable on phones. Forms use grouped fields, plain labels, sensible defaults, and inline errors.
- Destructive animal deletion is omitted from the normal workflow. Closed animals remain searchable for historical reporting.
- Modals close with Escape or the close button. Keyboard focus outlines and reduced-motion preferences are respected.

## Data boundaries and limitations

- Public pages do not expose contact details, surrender requests, internal locations, clinical findings, or change history.
- Surrendering party, applicant, adopter, and foster caregiver remain distinct relationships.
- Medical monitoring is separate from adoption availability. A status change to available while marked for medical care requires a recorded clearance confirmation.
- The system records veterinary entries; it does not diagnose, prescribe, or replace professional judgment.
- This local prototype does not include online payment, donation processing, rescue maps, AI matching, AI health diagnosis, government database links, microchip scanning, or multi-shelter coordination.
- The application listens on localhost and is intended for development and demonstration. Partner-shelter requirements, deployment security, retention, consent, and backups need review before production use.
