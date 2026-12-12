# ResumeCraft system architecture

Implement ResumeCraft as a React single-page application on Vercel. Supabase handles email authentication and provides the data API for a single PostgreSQL table, `public.resumes`. The browser renders the editor preview and generates the downloaded PDF.

## 1. System architecture

```mermaid
flowchart LR
    V["Vercel static hosting"] -->|"Serves React app"| B["Browser"]
    B -->|"Email and session over HTTPS"| A["Supabase Auth"]
    B -->|"Resume requests over HTTPS"| D["Supabase Data API"]
    D -->|"User-scoped access"| P["PostgreSQL resumes table"]
    B -->|"Generates file locally"| F["PDF download"]
```

Vercel serves the frontend. Supabase is the managed backend. Browser requests use one instance of the Supabase JavaScript SDK. PostgreSQL is the authority for data access and persistence.

## 2. Frontend architecture

Use Vite and TypeScript for the React application, React Router for navigation, Tailwind CSS for layout and styling, and Lucide React for a small, consistent icon set. Pair icon-only controls with accessible labels.

| Route | Access | Screen or responsibility |
|---|---|---|
| `/` | Public | Aubergine-and-coral landing page. Show the static sample resume and a preview anyone can open. Create a resume leads to registration or a new draft depending on session state. |
| `/register`, `/login` | Public | Shared email/password layout. Show confirmation and validation states. |
| `/resumes` | Signed in | Dashboard with private resume cards, New resume, Edit, Delete, and Sign out. |
| `/resumes/new`, `/resumes/:resumeId` | Signed in | Same editor with blank defaults or a loaded resume. Show a split view on desktop and Edit/Preview tabs on mobile. |
| Unmatched route | Public | Not-found message and link back to the appropriate home screen. |

Use React Hook Form for auth forms and the editor. Define Zod validation for draft data and stricter export rules. Drafts allow incomplete content. Export requires a nonblank name and valid contact email. Normalize optional empty values consistently and hide blank sections in preview and PDF. Reuse the same repeatable-entry controls across sections.

## 3. Backend architecture

Enable the Supabase Data API for `public.resumes`. Supabase Auth manages accounts and sessions in its built-in schema. The Data API handles individual read and write operations. PostgreSQL enforces ownership and basic data integrity independently of frontend validation. Use one migration for the table, constraints, timestamp behavior, grants, and policies. Keep it in version control so every workshop environment uses the same setup.

## 4. Database schema

One row represents one resume. Users can own multiple rows.

| Field | Type | Rule |
|---|---|---|
| `id` | UUID | Primary key. Generate one ID when a new draft opens and retain it through save retries. |
| `owner_id` | UUID | Required foreign key to Supabase Auth’s `auth.users.id`. Default to the authenticated user ID. Cascade on account deletion. |
| `title` | Text | Required and nonblank after trimming. Default to “Untitled resume.” Used on the dashboard only. |
| `template` | Text | Required, defaults to `classic`. Allow `classic` and `modern`. |
| `content` | JSONB | Required, defaults to an empty object. Database checks that the root is an object. |
| `created_at` | Timestamp with time zone | Database-generated on insert. |
| `updated_at` | Timestamp with time zone | Database-generated on insert and refreshed by a database trigger on update. |

Use an index on `owner_id` and `updated_at` for owner-scoped dashboard reads ordered newest first. Keep JSONB keys stable and use empty strings, empty lists, or omitted optional fields as defined by the draft schema.

| JSONB section | Shape |
|---|---|
| Personal information | Object containing name, contact email, phone, location, and portfolio URL |
| Professional summary | Plain-text string |
| Education and projects | Lists of structured entries using the fields in the PRD |
| Skills | List of strings. Convert the editor’s comma-separated input before persistence. |
| Work experience and certifications | Optional lists of structured entries. These sections render when their P1 editors are available. |

## 5. Authentication flow

1. Register with email and password through Supabase Auth. If confirmation is enabled, display **Check your email**. After confirmation, route to the dashboard if the SDK establishes an active session, or to **Log in** if sign-in is still needed.
2. On log in, let the SDK manage the session. On app startup, wait for session restoration before rendering private routes. Subscribe to auth changes at the app level.
3. On sign-out, session expiry without recovery, or account change, clear private screen state and route to login if there is no session. Ignore any in-flight results belonging to the old account. The email on a resume is independent of the account email.

Use the SDK’s normal browser session management, with a configured confirmation redirect back to the SPA. Prepare two confirmed workshop accounts and test the registration flow before the session. [Supabase password authentication](https://supabase.com/docs/guides/auth/passwords)

## 6. API communication

Keep typed Supabase calls in one resume data module. The SDK uses the project URL and publishable key, and authenticated requests use the current user's access token. Read only the fields each view needs. Parse fetched resume content with Zod before filling the editor. Give pages a small set of outcomes they can display, such as **unavailable**, **validation failed**, and **retryable error**. [Supabase Data API security](https://supabase.com/docs/guides/database/secure-data)

## 7. Resume CRUD operations

| Operation | Behavior |
|---|---|
| Create | Start with a local draft and stable UUID. On the first explicit save, insert with that ID. If a retry hits a duplicate ID after a lost response, read the owned row by that ID. If it exists, continue through the normal update path with the latest draft. Confirm a returned row before switching to the saved resume route. |
| Read | List only dashboard metadata, ordered by latest update. Fetch the full row by ID when the user opens it. Treat absent and inaccessible IDs the same in the UI. |
| Update | Save title, template, and content together against the saved row ID. Verify a row was returned before showing **Saved**. An update that affects zero rows is treated as unavailable. |
| Delete | Confirm the named resume, delete by ID, and verify the returned ID before removing the card. If a response was lost and the result is unclear, refresh the dashboard before reporting the outcome. |

Disable duplicate submissions while a write is pending. Track the snapshot sent to the database so edits made during a save still show as unsaved. Concurrent edits in two tabs use the last successful save for the workshop.

## 8. State management

| State | Owner |
|---|---|
| Session and initialization status | One React auth context |
| Active screen and resume ID | React Router |
| Draft, selected template, and validation | React Hook Form in the editor |
| Resume list, loading, and request outcomes | Local dashboard or editor state |
| Edit/Preview tab, dialog, and export status | Local component state |

The preview subscribes to the current form values. Keep the editor mounted when the first save changes the URL, so edits made during that save are preserved. Reset form state only when opening another resume or deliberately discarding changes. Warn before in-app navigation or browser exit when unsaved changes exist. Refetch the dashboard on entry.

## 9. PDF generation workflow

1. On **Download PDF**, validate the current draft with the export schema and focus the first invalid field.
2. Take a snapshot of the current content and selected template. Share section order and empty-section filtering with the HTML preview.
3. Generate a selectable-text A4 document in the browser using React PDF’s `@react-pdf/renderer`. Classic is single-column. Modern adds a skills sidebar. Let long content flow onto additional pages.
4. Download with a safe filename based on the resume title. Show **Preparing PDF…** during generation and offer retry on failure. Export can include unsaved edits and performs no database write. [React PDF browser rendering](https://react-pdf.org/docs/v4/advanced/on-the-fly-rendering)

## 10. Folder structure

| Path | Responsibility |
|---|---|
| `src/app/` | Router, app layout, auth provider, and private route guard |
| `src/pages/` | Landing, login, registration, dashboard, editor, and not-found screens |
| `src/components/` | Shared UI primitives, status messages, and confirmation dialog |
| `src/features/resumes/` | Data module, types, Zod schemas, editor sections, preview, and PDF templates |
| `src/lib/` | Shared Supabase client |
| `supabase/migrations/` | Versioned database setup |
| `vercel.json` | SPA routing configuration |

## 11. Security policies

Enable RLS on the resume table and restrict data privileges to the authenticated role. Limit inserts and updates to the fields the app writes. Generate ownership and timestamps in PostgreSQL, and exclude ownership from client updates. Use the signed-in user ID from Supabase Auth as the ownership predicate. [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)

| Operation | RLS rule |
|---|---|
| Select | Existing row’s owner must match the signed-in user. |
| Insert | New row’s owner must match the signed-in user. |
| Update | Both the existing row and the proposed row must belong to the signed-in user. |
| Delete | Existing row’s owner must match the signed-in user. |
| Anonymous | No resume table access. |

Keep service-role keys, secret keys, and database credentials out of browser configuration. Render resume input as text, allow safe HTTPS links, and keep private resume content and session tokens out of logs. Test with a known resume ID across two accounts directly through the data API, including attempts to insert or transfer ownership to the other account. [Supabase data access guidance](https://supabase.com/docs/guides/database/secure-data)

## 12. Error handling

| Situation | User experience |
|---|---|
| Dashboard fetch fails | Show a retry action. Display the empty state only after a successful empty response. |
| Resume is missing or inaccessible | Show “This resume is unavailable” and link to My resumes. |
| Save fails or times out | Preserve the draft, show a retry action, and retain its ID. Confirm the write before displaying Saved. |
| Delete fails | Keep the record visible and offer retry. |
| Validation fails | Show a specific message by the affected field. Keep draft saving available when export requirements are unmet. |
| Session is lost | Return to login and clear private state. |
| PDF generation fails | Keep the draft and allow another download attempt. |

## 13. Deployment architecture

Vercel builds and serves the Vite static output. Configure the SPA fallback so direct editor URLs and auth redirects reach React Router. Set the Supabase URL and publishable key through Vite-prefixed environment variables. Configure Supabase’s production Site URL and allowlist the specific production and local auth redirect URLs. Apply the migration before running the hosted smoke test. Use sample data for workshop and preview deployments. [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite) · [Vite environment variables](https://vite.dev/guide/env-and-mode) · [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

### Two-hour implementation order

Have the starter UI, Supabase project and migration, confirmed accounts, and Vercel project ready before the workshop.

| Time | Deliverable |
|---|---|
| 0–20 min | Connect Auth, restore sessions, and guard private routes. |
| 20–50 min | Finish dashboard and CRUD. Verify row isolation early with two accounts. |
| 50–80 min | Connect the five core editor sections, Classic preview, and Save draft. |
| 80–100 min | Add A4 PDF download and check the mobile Edit/Preview flow. |
| 100–120 min | Deploy and test direct-link refresh, save/reopen, deletion, isolation, and export. |

Work experience, certifications, and Modern reuse the same schema and flow after the workshop build passes its checks.
