# ResumeCraft development rules

## Before coding

1. Read [README.md](README.md), [PRD.md](PRD.md), [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md), [TECH_STACK.md](TECH_STACK.md), [ARCHITECTURE.md](ARCHITECTURE.md), [TASKS.md](TASKS.md), [TESTING.md](TESTING.md), and [DEPLOYMENT.md](DEPLOYMENT.md). Read any scoped repository instructions that apply to the files you will change.
2. Identify the active phase, its prerequisites, and the acceptance criteria it serves. Use the PRD for required behavior, the design system for UI, and the architecture for boundaries and data contracts. Surface a conflict before making a change that would alter one of those contracts.
3. Finish each P0 phase and its verification before moving on. Start P1 after the complete P0 hosted smoke test passes.

## While coding

- Keep one React SPA, one Supabase client, and one custom PostgreSQL table. Reuse React Hook Form, Zod, existing components, and the shared preview/export data model.
- Keep changes within the active phase. Add a dependency, schema change, or feature only when the approved requirements call for it.
- Use the approved design tokens, accessible labels, focus behavior, mobile layouts, and shared feedback components. Treat explicit Save draft as the only save action. Export reads the current draft and performs no write.
- Keep secrets out of source, commits, frontend bundles, screenshots, examples, and logs. Client configuration contains only the Supabase project URL and publishable key. Use fictional resume data.
- Keep Row Level Security enabled with owner checks for every data operation. Keep ownership and timestamps database-controlled. Preserve private data isolation and server-side authorization when changing UI or queries.
- Keep error states recoverable. Preserve typed fields on save failure and require confirmation before deletion.

## Before marking a phase complete

Run the checks listed in [TASKS.md](TASKS.md) and [TESTING.md](TESTING.md). Verify the normal UI path and the specified failure path. Include actual two-account Data API checks for ownership changes. Record the environment, result, and any failed or pending checks. Mark a phase complete only when its gate passes. Keep documentation current when an approved decision changes a contract.
