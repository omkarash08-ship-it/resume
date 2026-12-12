# ResumeCraft

ResumeCraft helps college students and fresh graduates turn coursework, skills, and projects into a professional resume. Users can create several versions, see edits in a live preview, save private drafts, and download a selectable-text A4 PDF.

## Workshop scope

- **P0 workshop demo:** Public landing page with a sample resume, email registration and login, private dashboard, create/edit/delete, five core editor sections, Classic template, responsive preview, explicit Save draft, and PDF download.
- **P1 product MVP completion:** Work experience, certifications, and Modern template. Start these after the P0 hosted walkthrough passes.

## Local setup

This project currently contains planning documents. The following commands apply once the workshop starter exists and has a package manifest and lockfile.

1. Install the Node.js version selected and tested by the facilitator. Use the same major version locally and in Vercel. Clone the workshop GitHub repository and open its root.
2. Copy the project URL and browser publishable key from the intended Supabase project into a local, untracked `.env.local` as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Apply the database migration and configure Auth as described in [DEPLOYMENT.md](DEPLOYMENT.md).
3. Run `npm ci`, then `npm run dev`. Open the URL printed by Vite. Use the two individually assigned test accounts when verifying access isolation.

| Command | Purpose |
|---|---|
| `npm ci` | Install the dependencies pinned in the starter lockfile. |
| `npm run dev` | Run the Vite development server. |
| `npm run build` | Run the starter's production build, including its TypeScript check. |
| `npm run preview` | Serve the built bundle locally for a production-build smoke test. |

## Project documents

| Document | Purpose |
|---|---|
| [PRD.md](PRD.md) | Scope and acceptance criteria |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | Visual tokens, screen patterns, and accessibility |
| [TECH_STACK.md](TECH_STACK.md) | Approved tools and responsibilities |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Routes, data, authentication, and PDF flow |
| [AGENTS.md](AGENTS.md) | Development rules for contributors and coding agents |
| [TASKS.md](TASKS.md) | Implementation order and phase gates |
| [TESTING.md](TESTING.md) | Workshop test cases and release checks |
| [DEPLOYMENT.md](DEPLOYMENT.md) | GitHub, Supabase, Vercel, and environment setup |
