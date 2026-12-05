# Architecture and baseline audit

## Supplied baseline

I reviewed the 21-page requirements PDF, including Amendment 01, and the supplied frontend archive. The archive contained no API server, provider integration, deployment configuration, or existing application migration history. Redux was initialized from demo workspaces. Project, task, membership and invitation dialogs had empty submit handlers. Task-table status and deletion were simulated in Redux, and task comments existed only in component state. The original Prisma file was a model reference and is retained under `src/assets`.

| Area | Implementation |
| --- | --- |
| Application shell and navigation | Retained the React Router shell, Tailwind styling, light/dark theme, Lucide icons, project shortcut sidebar, and responsive layout. Added role-aware navigation and Clerk account controls. |
| Projects | Reused project list filtering, cards, dashboard overview, creation form, detail tabs, settings form, calendar, and Recharts analytics. Connected forms and membership controls to the API. |
| Tasks | Reused the task dialog, table, filters, mobile cards, and task summary. Added persisted progress, blockers, milestone links, edit and archive controls, and a task detail submission feed. |
| Accounts and login | Added Clerk sign-in and invitation acceptance. Adapted the invitation form and replaced the demo team listing with account, invitation, team allocation, and audit workflows. |
| Operational data | Added employee dashboard, announcement, notification, reporting, and feedback views. Removed demo data and the multi-workspace selector to reflect the one-company scope. |
| Infrastructure | Added Express, Prisma, PostgreSQL migrations, Supabase Storage, Brevo and Resend support, and a reminder scan. Preserved the original GreatStackDev MIT notice. |

## Deployment topology

```mermaid
flowchart TD
    Browser["React browser app"]
    Clerk["Clerk identity"]
    API["Express API and reminder worker"]
    DB["Supabase PostgreSQL"]
    Storage["Private Supabase Storage"]
    Email["Brevo or Resend invitations"]
    Browser -->|"Sign in and verify email"| Clerk
    Browser -->|"Same-origin requests with session token"| API
    API -->|"Verify session token"| Clerk
    API -->|"Prisma"| DB
    API -->|"Server-side file operations"| Storage
    API -->|"Send invitation email"| Email
```

Vite proxies the API on localhost. Express serves the built client and API from the same origin in production. Redux holds a per-session projection of persisted data. The API verifies a Clerk session token, then loads role and active status from PostgreSQL. Express authorization applies to every protected record and route. The Clerk account's metadata, an email address by itself, and the login page choice confer no permission. Authorization is checked again inside mutations.

## Data and workflow decisions

```mermaid
erDiagram
    USER ||--o{ PROJECT_MEMBER : joins
    PROJECT ||--o{ PROJECT_MEMBER : includes
    PROJECT ||--o{ TASK : contains
    PROJECT ||--o{ MILESTONE : schedules
    USER o|--o{ TASK : assigned
    MILESTONE o|--o{ TASK : groups
    TASK ||--o{ SUBMISSION : receives
    USER ||--o{ SUBMISSION : authors
    SUBMISSION ||--o{ ATTACHMENT : contains
    SUBMISSION ||--o{ COMMENT : receives
```

- The `nexora` PostgreSQL schema contains a singleton organization, accounts, project memberships, work history, announcements, invitations, notification receipts, and activity. RLS is enabled and Supabase client roles have no table grants. Prisma uses the database connection on the server. Dedicated schema ownership keeps the migration ledger out of the Data API.
- Clerk identifies the actor by immutable user ID. The first Admin is provisioned offline with the chosen verified Clerk identity. Thereafter an Admin can invite employees and other Admins, or explicitly confirm role changes. Invitation tokens are cryptographically random and stored as digests. Acceptance matches a verified primary email and atomically consumes the invitation. Reissue revokes earlier pending links.
- A company row lock serializes changes that affect permissions, assignment integrity, and the Admin count. Project member removal unassigns their tasks and keeps authorship, submissions, files, and activity. Employees keep access to their own submission history even if a project is archived or they leave it. Deactivation blocks app access while keeping records.
- Tasks retain To Do, In Progress, and Done. To Do saves 0%, Done saves 100%, and saving 100% while in progress marks it Done. An Admin sees project progress as the mean percentage of current tasks. Employees see progress for their assigned tasks. Project status is independently managed. Approval is a separate submission decision and does not automatically close a task or project.
- Archiving a project or task retains its history. Archived project and task views are read-only for work updates. Reviews remain available from submission history.
- Submission entries are append-only. Feedback creates a thread. Review decisions mark an entry approved or requesting revision. The employee can reply and submit a new entry. Audit events preserve the actor and action at the time it happened.
- The API validates attachments and assigns opaque identifiers. It stores file metadata in PostgreSQL and bytes in a private Storage bucket. Every download goes through the API's access check and is served as an attachment. External submission URLs are limited to HTTP and HTTPS. Uploads use a persisted staging record. A successful submission commits metadata and removes the staging record in the same transaction. A failed request attempts immediate cleanup. The scheduled worker cleans up abandoned staging records after one hour.
- Announcements use the submission upload staging and cleanup workflow. The API serves JPEG, PNG, and WebP images inline only after checking the requesting user’s current announcement audience. An account can edit its own workspace display name, phone number, location, and short bio through the profile API. The directory and project data projections omit phone, location, and bio.
- Personal project calendar reminders belong to the creating Admin. A 30-second scan uses an advisory lock and writes the notification and sent timestamp in one transaction. Pending reminders persist across restarts. Only an active Admin with an unarchived project receives their due notification.
- Workflow alerts are in-app. An Admin can configure categories and deadline lead time. The worker uses UTC calendar days and deduplicates reminders by recipient, date, entity, and stage. Brevo or Resend delivers invitations, and Clerk delivers identity verification emails. The app records the email provider's acceptance or failure. Delivery outcomes are available in the selected provider dashboard.

## API map

All application endpoints below are under `/api` and require a verified session token. The acceptance endpoint works for verified Clerk identities before a workspace account exists. Other endpoints also require an active app account.

| Area | API routes | Access |
| --- | --- | --- |
| Workspace and profile | `GET /workspace`, `PATCH /profile` | Current user and their visible workspace |
| Onboarding | `POST /accept-invitation` | Verified Clerk identity with a matching, unused invitation |
| People and invitations | `GET/POST /invitations`, `PATCH /invitations/:id/revoke`, `PATCH /people/:id` | Admin |
| Projects | `POST /projects`, `PATCH /projects/:id`, `PATCH /projects/:id/archive`, `PUT /projects/:id/members/:userId` | Admin |
| Milestones and tasks | `POST /projects/:id/milestones`, `PATCH /milestones/:id`, `POST /projects/:id/tasks`, `PATCH /tasks/:id`, `PATCH /tasks/archive`, `PATCH /tasks/:id/archive`, `GET /archived-tasks` | Admin |
| Task detail and progress | `GET /tasks/:id`, `PATCH /tasks/:id/progress` | Admin or assigned Employee with project membership |
| Submissions | `POST /tasks/:id/submissions`, `GET /submissions`, `GET /submissions/:id`, `POST /submissions/:id/feedback`, `GET /files/:id`, `GET /upload-rules` | Admin or scoped Employee. Review decisions require Admin. |
| Reports and settings | `GET /activity`, `GET /review-count`, `GET/PATCH /settings` | Admin |
| Announcements | `GET/POST /announcements`, `GET /announcements/:id`, `GET /announcements/:id/images/:imageId`, `GET /announcement-image-rules` | Audience-scoped access. Publishing and upload rules require Admin. |
| Notifications | `GET /notifications`, `GET /notifications/unread-count`, `PATCH /notifications/read` | Current user |
| Calendar reminders | `GET/POST /projects/:id/reminders`, `PATCH/DELETE /projects/:id/reminders/:reminderId` | Admin who owns the reminder |

Successful deployment requires configuring the owner's external accounts and verifying live onboarding, email delivery, and file uploads using the setup guide.
