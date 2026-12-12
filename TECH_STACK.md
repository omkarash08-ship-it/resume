# ResumeCraft technology stack

| Approved tool | Responsibility |
|---|---|
| React and TypeScript | Build UI and define typed contracts for routes, forms, and resume data. |
| Vite | Run the local development server and build the static frontend. |
| Tailwind CSS | Implement responsive layouts, design tokens, and component styles. |
| React Router | Handle landing, auth, dashboard, editor, and fallback routes. |
| React Hook Form | Hold auth and editor form values, dirty state, and repeatable entries. |
| Zod | Validate saved JSONB, normalize draft data, and enforce export requirements. |
| Supabase JavaScript SDK | Send auth and data requests through one shared client. |
| Supabase Auth | Manage email/password registration, confirmation, and sessions. |
| PostgreSQL | Store resume records in one custom table with JSONB content and enforce RLS. |
| React PDF (`@react-pdf/renderer`) | Generate selectable-text A4 PDFs in the browser on demand. |
| Lucide React | Provide icons for common actions, paired with accessible names. |
| Vercel | Build and host the Vite SPA with deep-link support. |
| GitHub | Version the project, lockfile, and database migration. Trigger Vercel builds. |

Use the versions pinned by the tested workshop starter and its npm lockfile. Keep one React auth context, React Hook Form, and component state. Reuse Supabase’s Data API and use Zod directly for form and data parsing. Any additional runtime dependency or architectural change requires a concrete need tied to the PRD.
