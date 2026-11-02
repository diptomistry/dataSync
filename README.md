# DataSync

DataSync is a browser-based spreadsheet reconciliation application. Authorized users upload a legacy file and a target file, confirm column mappings, compare records, and export a formatted Excel report. Administrators invite users, share mappings, and review audit logs.

The application runs entirely in the browser and on hosted services. Users do not install desktop software.

## 1. Project setup

Requirements:

- Node.js 22 or newer
- A Supabase project
- A Cloudflare R2 bucket
- A Google OAuth client configured in Supabase
- Optional: an OpenAI API key

```bash
npm install
cp .env.example .env.local
npm run generate:samples
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## 2. Local development

```bash
npm run dev
npm run test
npm run lint
npm run typecheck
npm run build
```

Sample workbooks are served from `/samples`. The expected outcomes are documented in [samples/SAMPLE_DATASET_GUIDE.md](samples/SAMPLE_DATASET_GUIDE.md).

## 3. Dependencies

The application uses Next.js, React, TypeScript, Tailwind CSS, shadcn-style Radix components, Supabase, the AWS SDK for Cloudflare R2, TanStack Table, TanStack Query, React Hook Form, Zod, ExcelJS, Papa Parse, the OpenAI SDK, Lucide, Sonner, and Vitest. Shared wizard state stays in the comparison screen because it does not need a separate client store.

Business logic for comparison, mapping, parsing, and retention lives outside React components so it can be tested without a browser.

## 4. Environment variables

Copy `.env.example`. Private keys stay on the server. `NEXT_PUBLIC_` values are the only ones available in the browser.

`OPENAI_API_KEY` may be left empty. Mapping then uses the rule-based provider.

`NEXT_PUBLIC_SUPABASE_ANON_KEY` is the Supabase publishable/anon key.

## 5. Supabase project setup

1. Create a Supabase project.
2. Copy the project URL and anon key into `.env.local`.
3. Copy the service-role key into `SUPABASE_SERVICE_ROLE_KEY`. Never expose that key to the browser.

## 6. Database migrations

Apply the versioned migration:

`supabase/migrations/20261102120000_initial_schema.sql`

With the Supabase CLI:

```bash
supabase link --project-ref <project-ref>
supabase db push
```

You can also paste the same SQL from `schema.sql` into the Supabase SQL editor. Do not maintain the schema only in the dashboard.

New profiles are created by the auth trigger with status `inactive`. Access is granted by the initial-administrator bootstrap or by an invitation.

## 7. Google OAuth through Supabase

1. In Google Cloud, create an OAuth client.
2. In Supabase, enable the Google provider and paste the client id and secret.
3. Disable public email sign-up if you want Google to be the only interactive sign-in method. Invitations still use Supabase's invite email.

The application calls `signInWithOAuth({ provider: "google" })`. It does not implement Google OAuth itself.

## 8. Redirect URL configuration

Add these URLs in Supabase Authentication settings:

- `http://localhost:3000/auth/callback`
- `https://<your-domain>/auth/callback`

The Google client must allow the Supabase callback URL shown in the Supabase provider settings.

## 9. Initial administrator setup

Set `INITIAL_ADMIN_EMAILS` to a comma-separated list, for example `owner@company.com`.

The first time one of those addresses signs in with Google, the server promotes that inactive profile to an active administrator and records a one-time grant. Later deactivation is not reversed automatically. After that, invite everyone else from User Management.

## 10. RLS configuration

Row level security is enabled on profiles, mappings, comparisons, files, results, audit logs, invitations, and auth grants. The policies are in the migration.

- Active users read and create their own comparisons.
- Administrators read organization-wide comparisons.
- Users read shared mappings and their own personal mappings.
- Users cannot mark a mapping as shared. Administrators can.
- Profile role and status changes are rejected unless the request uses the service role. The app performs those updates in server routes after checking the caller is an administrator.
- Audit logs and one-time admin grants are not writable by the browser.

## 11. R2 bucket setup

Create a private R2 bucket. Do not enable public access. DataSync stores uploaded workbooks and generated exports there. Supabase stores only object keys and metadata.

## 12. R2 API credentials

Create an R2 API token with object read and write access to the bucket. Set:

- `CLOUDFLARE_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET_NAME`
- `R2_ENDPOINT` as `https://<account-id>.r2.cloudflarestorage.com`

## 13. R2 CORS configuration

Browser uploads use presigned PUT URLs. Allow the application origins:

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000", "https://<your-domain>"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

## 14. OpenAI API configuration

Set `OPENAI_API_KEY` and `OPENAI_MODEL`. The default model in `.env.example` is `gpt-4o-mini`. Change `OPENAI_MODEL` to switch models. The key is read only on the server.

The mapping request sends column headers, not spreadsheet rows.

## 15. Rule-based fallback

Header normalization, synonym groups, token overlap, and text similarity run whether or not OpenAI is configured. If the API is missing, rate-limited, or returns a payload that fails Zod validation, the user sees the rule-based suggestions and a notice that AI suggestions are unavailable. Comparison never calls a model.

## 16. Vercel deployment

1. Import the repository in Vercel.
2. Set every variable from `.env.example`.
3. Set the production Supabase redirect URL.
4. Deploy. `npm run build` is the production build.

Vercel hosts the Next.js application. Supabase hosts Postgres and Auth. Cloudflare R2 hosts files.

## 17. Vercel Cron configuration

`vercel.json` schedules `GET /api/cron/cleanup` daily at 03:00 UTC. Set `CRON_SECRET`. Vercel sends `Authorization: Bearer <CRON_SECRET>`. The route returns an error if any object deletion fails, and it is safe to run again.

## 18. Testing

```bash
npm test
```

Vitest covers parsing, mapping suggestions, AI response validation, fallback behavior, composite keys, comparison statuses, normalization, summary statistics, Excel formatting, object-key authorization, retention planning, and the presence of RLS policies in the migration.

## 19. Maintenance

Change the visual theme in `src/app/globals.css`. Semantic classes such as `bg-background`, `bg-primary`, and `text-muted-foreground` read those variables. Light mode is the default. Dark mode is activated with the `.dark` class.

Retention defaults are 7 days for uploads and exports and 30 days for detailed results. Override them with `UPLOAD_RETENTION_DAYS`, `EXPORT_RETENTION_DAYS`, and `RESULTS_RETENTION_DAYS`. Summaries, accounts, and saved mappings are kept.

Upload and row limits default to 20 MB and 20,000 data rows. Override `NEXT_PUBLIC_MAX_UPLOAD_BYTES` and `NEXT_PUBLIC_MAX_COMPARISON_ROWS`.

## 20. Supabase and R2 usage

Supabase stores profiles, comparison metadata, summaries, mapping configurations, detailed results, file metadata, and audit logs. It does not store spreadsheet bodies.

R2 stores legacy files, target files, mapping files, and generated exports under keys shaped like `uploads/{userId}/{comparisonId}/{fileId}.xlsx`. The browser uploads directly with a short-lived presigned URL. Download URLs are also short-lived and are issued only after the database row is visible to the caller.

## Theme

Edit `src/app/globals.css`.

- Brand and surface colors are the CSS variables in `:root` and `.dark`.
- Sidebar width, top bar height, page width, radius, and chart colors are in the same file.
- Feature components should keep using semantic Tailwind classes.

## Application map

- Sign in: `/login`
- Dashboard: `/dashboard`
- New comparison: `/comparisons/new`
- History: `/comparisons`
- Mapping library: `/mappings`
- Account: `/settings`
- Users and audit logs: administrators only

The comparison workflow is Upload, Configure mapping, Compare results. Moving back to upload keeps the in-memory configuration for the current session.

## Security notes

- Roles are read from Postgres on the server. The browser cannot promote itself.
- Inactive profiles are sent to `/account-inactive` even if a session cookie remains.
- Service-role, R2, OpenAI, and cron secrets are server-only.
- Object keys are generated on the server and checked against the owner before a download URL is signed.
