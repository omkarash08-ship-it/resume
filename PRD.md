# ResumeCraft — Product Requirements Document

| Item | Detail |
|---|---|
| Audience for this document | First-semester engineering students and workshop facilitators |
| Delivery target | A two-hour AI-assisted full-stack development workshop |
| Workshop completion gate | A user can sign in, create and manage private resumes, preview edits, and download a PDF from the hosted app. |
| Product MVP | The workshop completion gate plus all seven editor sections and two professional templates. |

## 1. Product overview

ResumeCraft is a web application that helps students and freshers create professional resumes without design or coding experience. Users sign up with email, manage multiple resumes from a private dashboard, and complete a guided editor with a real-time preview. They can choose a template, save their work, and download a PDF for an internship or job application.

## 2. Problem statement

Students applying for their first internships or jobs often start with limited experience and a blank document. They spend time deciding what belongs on a resume, correcting inconsistent formatting, and maintaining separate copies for different roles. They need a straightforward way to present their education, skills, and projects and produce a resume they can confidently submit.

## 3. Product objectives

- Help a first-time user complete a basic resume in one session.
- Give users a place to manage different versions for different applications.
- Turn structured information into a readable, downloadable PDF with minimal formatting effort.
- Give workshop participants a working example of how a frontend, managed backend, database, authentication, and file generation fit together.

## 4. Target audience

| Audience | Main need |
|---|---|
| College students applying for internships | Present education, skills, coursework, and projects even when they have no formal work experience. |
| Recent graduates applying for entry-level roles | Maintain several tailored resumes and include relevant internships, work experience, and certifications. |

## 5. User stories

| ID | As a user, I want to… | So I can… |
|---|---|---|
| US-01 | Register, log in, and sign out with an email-based account | Keep my resumes private and reopen them later. |
| US-02 | Create and see multiple resumes in a dashboard | Keep a version for each role I’m applying for. |
| US-03 | Edit or delete a resume | Update my information and remove old versions. |
| US-04 | Fill out guided resume sections and leave irrelevant ones blank | Build a credible resume with the experience I have. |
| US-05 | See edits immediately and switch between two templates | Check how my resume reads and choose a layout. |
| US-06 | Save my changes and download a PDF | Reuse my resume and submit it with an application. |
| US-07 | Complete the same workflow on phone and desktop | Edit and export a resume from the device I have. |

## 6. Functional requirements

**P0** is required for the workshop demo. **P1** completes the requested product MVP and can carry over if the session ends before the P0 workflow is verified.

| ID | Priority | Requirement |
|---|---|---|
| FR-01 | P0 | Register and log in with email and password through Supabase Auth. If email confirmation is required, show a check-your-email state. Restore an active session on reload, protect dashboard and editor routes, and return to login on sign-out or session expiry. |
| FR-02 | P0 | Show the signed-in user’s resumes on a dashboard, most recently updated first. Each item displays its title and actions to edit or delete it. An empty dashboard offers **New resume**. |
| FR-03 | P0 | Create multiple independent resumes. Use an internal title, defaulting to **Untitled resume**, to distinguish versions. Open an existing resume by its ID and show a clear message if it is missing or inaccessible. |
| FR-04 | P0 | Edit personal information, professional summary, education, skills, and projects. Support adding and removing education and project entries through reusable controls. |
| FR-05 | P1 | Add work experience and certifications using the same entry controls. Omit empty optional sections from preview and PDF. |
| FR-06 | P0 | Update the resume preview as the user types. Show editor and preview side by side on wider screens and provide a Preview tab on narrow screens. |
| FR-07 | P0 / P1 | Ship **Classic**, a single-column layout, as P0. Add **Modern**, a layout with distinct section styling and a skills sidebar, as P1. Both use the same content. Persist the selected template and apply it to preview and PDF. |
| FR-08 | P0 | Save explicitly to PostgreSQL. Create a record on the first successful save and update that same record on later saves. Show saving, saved, and failure states. Preserve typed input on a failed save and warn before leaving an editor with unsaved changes. |
| FR-09 | P0 | Ask for confirmation before deleting a resume. After success, return to the dashboard or remove the item from its list. If deletion fails, keep the record visible and show an error. |
| FR-10 | P0 | Generate and download a text-based A4 PDF from the current editor content and selected template through React PDF. Show progress and a retryable error. Export leaves the saved record untouched. |
| FR-11 | P0 | Require a nonblank full name and valid contact email to export. Allow incomplete drafts to be saved. Treat the displayed contact email as a resume field independent of the login email. |

### Editor fields

| Section | Workshop fields |
|---|---|
| Personal information | Full name, contact email, optional phone, location, and portfolio or LinkedIn URL |
| Professional summary | Short plain-text paragraph |
| Education | Institution, degree or course, and graduation year or expected year |
| Skills | Comma-separated skill names |
| Projects | Project name, short description, and optional URL |
| Work experience | Organization, role, dates, and short description |
| Certifications | Certification name, issuer, year, and optional URL |

Education, projects, work experience, and certifications are repeatable. Blank entries are omitted from preview and export.

## 7. Non-functional requirements

| Area | Requirement |
|---|---|
| Privacy and authorization | Allow authenticated users to read, create, update, and delete only resumes they own. Enforce ownership in PostgreSQL with Row Level Security on every operation. Keep privileged keys out of the frontend. |
| Accessibility | Use visible form labels, keyboard-operable controls, visible focus indicators, readable contrast, and status text for errors and saves. |
| Responsiveness | Check the full workflow at 360 px and 1280 px. Keep the main actions accessible with no horizontal page scrolling. |
| Performance | Keep preview updates responsive by rendering from local form state. Generate the PDF on demand. Target a PDF download ready within five seconds for the workshop sample on the demo laptop. |
| Reliability | Display actionable errors for network and export failures. Block repeated submissions while save or delete is pending. A failed update keeps the last successful database save intact. |
| PDF quality | Make text selectable and readable. A typical sample fits one A4 page. Longer resumes may continue across pages without clipping or overlapping. Preview and export show the same section order, content, and template. |

## 8. Application screens

| Screen | Main elements and states |
|---|---|
| Register | Email, password, create account, link to login, validation errors, and confirmation instructions when enabled |
| Log in | Email, password, submit, link to registration, and visible login error |
| Dashboard | New resume, list with title and updated date, edit and delete actions, sign-out, and loading, empty, or error states |
| Resume editor | Title, section form, template picker, live preview, save status, and PDF download. On small screens, switch between **Edit** and **Preview** in the same editor. |
| Delete confirmation | Resume title, cancel and confirm actions, and feedback while the request is pending or if it fails |

## 9. User flows

1. **Register and sign in.** Open registration, submit an email and password, complete email confirmation if required, and reach the dashboard with an active session.
2. **Create and save.** Select **New resume**, edit a blank draft, fill in the applicable sections, review the preview, and select **Save**. The saved title appears on the dashboard. Repeat the flow to create another resume.
3. **Reopen and edit.** Open a resume from the dashboard, change its content or template, and save. Refresh to verify the changes persist.
4. **Download.** Open a resume, enter a valid name and contact email, review the preview, and select **Download PDF**. Open the file to check the content and template.
5. **Delete.** Select **Delete** on the dashboard, check the resume title, and confirm. The item disappears after a successful request. Cancel returns to the dashboard with the resume intact.

## 10. Acceptance criteria

| ID | Priority | Pass condition |
|---|---|---|
| AC-01 | P0 | A new user can register and log in. Signing out clears access to the dashboard and direct editor URLs. If confirmation is required, the registration screen explains the next step. |
| AC-02 | P0 | One account can save two resumes with different titles and content. Both appear after refresh. Editing one leaves the other intact. |
| AC-03 | P0 | Changing a skill or project updates the preview before saving. Saving and reopening restores the latest saved values. |
| AC-04 | P0 | Canceling deletion keeps the resume. Confirming removes it from the dashboard, and its direct editor URL no longer loads the record. |
| AC-05 | P0 | A second account cannot list, open, update, or delete the first account’s resume, even using its known ID through the data API. It also cannot create a record with the first account as owner. |
| AC-06 | P0 | A valid sample downloads as a readable A4 PDF containing the current editor content. A missing name or invalid contact email displays validation feedback. Save failure retains typed values and allows retry. |
| AC-07 | P0 | The user can navigate by keyboard and complete create, save, and export at desktop and mobile viewport sizes. Refreshing a saved resume’s direct URL on the deployed app loads the editor for its owner. |
| AC-08 | P1 | The same sample exports correctly in Classic and Modern. Switching templates preserves content, and reopening restores the saved template. |
| AC-09 | P1 | Work experience and certifications can each be added, edited, removed, saved, reopened, previewed, and exported. Clearing a section hides its heading in preview and PDF. |

## 11. MVP scope and implementation architecture

- **P0 workshop demo:** Registration and login, private dashboard, multiple resumes, create/edit/delete, five essential editor sections, live preview, explicit saves, Classic template, PDF download, responsive layout, and a Vercel deployment.
- **P1 product MVP completion:** Work experience, certifications, and Modern. Schedule these after the P0 workflow is working end to end. Both templates and all seven sections are required before calling the product MVP complete.

| Layer | Technology and responsibility |
|---|---|
| Frontend | React, Vite, TypeScript, and Tailwind CSS for the sign-in screens, dashboard, editor, and live preview. Use the editor’s current form state as the source for preview and export. |
| Backend and authentication | Supabase Auth handles email registration, login, and sessions. The Supabase Data API serves dashboard and editor operations. Database policies enforce ownership. [Supabase password authentication](https://supabase.com/docs/guides/auth/passwords) · [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) |
| Database | PostgreSQL with a single resumes table. Each record stores an ID, owner ID, title, template, structured resume content as JSONB, and creation and update timestamps. Require a nonblank title and a supported template in the database. |
| PDF export | React PDF, using the browser renderer from `@react-pdf/renderer`, generates a downloadable PDF on demand. Use the same section ordering and template selection for the HTML preview and PDF. [React PDF browser rendering](https://react-pdf.org/docs/v4/advanced/on-the-fly-rendering) |
| Hosting | Deploy the Vite frontend to Vercel. Prepare frontend environment variables and single-page routing before the session so refreshes on editor URLs work. [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite) |

## 12. Out-of-scope features

- AI writing, resume scoring, and job-description matching.
- Social sign-in, password reset screens, and an account settings dashboard.
- Resume imports, profile photos, file uploads, and public resume links.
- Custom template design, drag-and-drop editing, Word export, autosave, and version history.
- Collaboration, payments, admin tooling, and analytics instrumentation.

## 13. Success metrics

These are workshop targets, measured with a stopwatch and a shared checklist.

| Metric | Target and measurement |
|---|---|
| First resume completion | At least 4 of 5 pilot users can sign in, fill a sample resume, save, and download a PDF within five minutes without facilitator help. |
| Persistence | Both test resumes reopen with their own saved data after a reload. |
| Privacy | Every cross-account check in AC-05 passes against the deployed app’s database. |
| Export reliability | Three consecutive downloads of the sample PDF succeed on the demo laptop, each ready within five seconds. |
| Demo readiness | All P0 acceptance criteria pass by the end of the workshop, including the hosted desktop and mobile checks. |

## 14. Development constraints and workshop plan

The two-hour estimate assumes a starter project with dependencies, basic screen scaffolding, a prepared Supabase project with database policies, two test accounts, and a Vercel project. The facilitator should test new registration and email confirmation separately before the workshop. Prepared accounts keep the live build moving if confirmation mail is delayed. Use sample contact details during workshop testing.

| Time | Build and verify |
|---|---|
| 0–20 min | Run the starter, verify Supabase connectivity, and connect registration, login, and route protection. |
| 20–50 min | Build the dashboard and connect create, list, edit, and delete operations. Verify independent resumes and account access. |
| 50–80 min | Build the five essential editor sections and the Classic live preview. Save, reload, and verify the stored content. |
| 80–100 min | Connect React PDF download and verify the A4 result. Check the mobile editor and preview. |
| 100–120 min | Deploy to Vercel, run the P0 checks, and fix blockers. Use any remaining time for the extra sections or Modern template. |

**Cut line:** If time runs short, carry P1 into the next build session. Keep database ownership checks, save and reload, and working PDF export in the workshop demo.
