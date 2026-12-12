# ResumeCraft deployment

The facilitator prepares the GitHub repository, Supabase project, and Vercel project before the workshop. Apply the database migration and validate authentication before any demo traffic.

## 1. GitHub

1. Push the workshop starter, documentation, npm lockfile, and versioned migration to the team’s GitHub repository. Choose the intended production branch, typically `main`.
2. Keep local environment files and credentials out of Git. A committed setup example may list variable names with placeholders.
3. Verify the starter builds locally and version-control the Vercel SPA routing configuration with the app. Connect the repository in Vercel and check that the expected branch triggers the production deployment.

## 2. Supabase

1. Create or select the intended project. Copy its project URL and browser publishable key.
2. Apply the migration from `supabase/migrations/`. With an authenticated Supabase CLI already configured, link to the intended project using `supabase link --project-ref <project-ref>` and apply it with `supabase db push`.
3. Verify that the only custom app table is `public.resumes`, RLS is enabled, and the authenticated role has the intended grants and four owner policies. Test with two accounts before proceeding.
4. Enable the email/password provider. Set the production Site URL and allowlist the exact production and local confirmation redirect URLs used by the app. If a preview needs email confirmation, add its specific stable URL. Create two confirmed test accounts and check the new-user flow separately.

[Supabase migrations](https://supabase.com/docs/guides/deployment/database-migrations) · [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Supabase Auth redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

## 3. Environment variables

| Name | Value | Where |
|---|---|---|
| `VITE_SUPABASE_URL` | HTTPS project URL for the target environment | Local `.env.local` and the appropriate Vercel environment |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Browser publishable key from the same project | Local `.env.local` and the appropriate Vercel environment |

Vite exposes these values in the browser bundle. Set service-role keys, secret keys, and database credentials only in tooling that requires them. The Vite app requires only the two values above. Use workshop sample data for previews, and confirm the target environment before applying the migration. [Vite environment variables](https://vite.dev/guide/env-and-mode)

## 4. Vercel

1. Import the GitHub repository and select the project root and Vite preset. Use the same Node.js major version as the starter. Set `npm run build` as the build command and `dist` as the output directory.
2. Add the two environment variables to the intended deployment environment. Redeploy when build-time variables change.
3. Configure the SPA fallback in `vercel.json` so React Router handles direct routes like `/resumes/:resumeId` and the auth return path. Check that static assets still load.
4. Test the resulting URL using [TESTING.md](TESTING.md). Verify register/login, direct-link refresh, multiple resumes, save/reopen, deletion, cross-account isolation, and classic PDF download on desktop and mobile before the demo.

[Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite)
