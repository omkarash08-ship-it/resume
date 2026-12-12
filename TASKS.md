# ResumeCraft implementation checklist

P0 is the two-hour workshop demo. P1 completes the product MVP. Use the test IDs in [TESTING.md](TESTING.md) as phase gates.

| Phase | Time | Depends on | Completion gate |
|---|---|---|---|
| 0. Prepare | Before workshop | Approved documents | Starter installs and builds. Supabase migration and test accounts are ready. Vercel is connected to the intended repository. |
| 1. Landing and auth | 0–20 min | Phase 0 | Public sample is visible. Auth restoration, registration, and private routes pass T01–T03. |
| 2. Dashboard and CRUD | 20–50 min | Phase 1 | Two saved records survive refresh. Edit and delete affect the selected record. Ownership checks pass T04, T06, T07, and T09. |
| 3. Editor and live preview | 50–80 min | Phase 2 | All five core sections are editable, Classic preview updates immediately, and the current draft survives save failure. T05 and T08 pass. |
| 4. PDF and mobile | 80–100 min | Phase 3 | Classic PDF exports from the current draft and the mobile workflow is usable. T10–T12 pass. |
| 5. Hosted smoke test | 100–120 min | Phases 1–4 | Production-style build and direct URL refresh work. All P0 checks pass on the deployed URL. |
| 6. Complete product MVP | After P0 | Phase 5 | Modern, work experience, and certifications pass T13–T14. |

## Phase checklist

- [ ] **Prepare:** Pin dependencies and Node.js, scaffold screens and shared styles, prepare the single-table migration and RLS, set redirect URLs, and provision two confirmed test accounts.
- [ ] **Landing and auth:** Connect landing actions, login, registration, confirmation, and sign-out. Wait for session restoration before showing private content.
- [ ] **Dashboard and CRUD:** Connect list/open/save/delete. Use a stable draft ID and inspect returned rows. Verify ownership with both accounts before building further.
- [ ] **Editor:** Wire Personal information, Professional summary, Education, Skills, and Projects. Add live Classic preview, inline errors, save status, and unsaved navigation confirmation.
- [ ] **PDF and mobile:** Render selectable-text A4 PDF, test optional and long content, and check Edit/Preview tabs and keyboard controls.
- [ ] **Deploy:** Apply the migration if needed, deploy the Vite build, run the hosted smoke tests, and record results.
- [ ] **P1:** Add work experience, certifications, and Modern using existing form and render patterns. Save, reopen, and export both templates.
