# Deploy Nexora Solvex to Vercel

Vercel hosts the React pages and the Express API under one HTTPS origin. Supabase Cron runs the scheduled jobs. This configuration can be deployed on Vercel Hobby for a personal, non-commercial demo with sample data. For company use, choose a Vercel plan that permits commercial use. Supabase hosts PostgreSQL and private files. Clerk handles sign-in, and Brevo or Resend sends invitations.

## Choose the environment

- **Hobby demo**. Use only sample data and a separate Supabase project, private bucket and Clerk Development application. Pick the Vercel project name first and use its actual stable HTTPS URL, such as `https://nexorasolvex-workspace.vercel.app`. Set `NEXORA_DEMO_MODE=1` and supply the matching `pk_test_` and `sk_test_` keys in Vercel's **Production** deployment environment. This environment label selects the stable deployment of the demo. Clerk remains in Development. In the Clerk Development dashboard, create and verify the demo Admin account and copy its user ID.
- **Live workspace**. Use a domain you own, Clerk Production keys and a Vercel plan for company use. Leave `NEXORA_DEMO_MODE` unset.

## 1. Prepare the services

1. For the live workspace, choose the live domain, such as `workspace.example.com`. In Clerk, create a production instance with a domain you control, configure its DNS, and set the app paths for the live origin. See [SETUP.md, section 3](SETUP.md#3-configure-clerk). Copy the live keys. Create and verify the first Admin identity in **Clerk → Users** and record that production user's `user_` ID.
2. For either environment, create a fresh Supabase project, preferably near the selected Vercel Functions region. Create a **private** `work-files` Storage bucket and configure the allowed MIME types and maximum size as described in [SETUP.md](SETUP.md#2-set-up-supabase-and-prisma).
3. In Supabase **Connect**, copy the **Transaction pooler** URI (port `6543`) for app traffic and **Session pooler** URI (port `5432`) for migrations. URL-encode the database password. Use a TLS-enabled URI for both and keep `schema=nexora`. See the [Supabase Prisma guide](https://supabase.com/docs/guides/database/prisma).
4. Use a verified sender address and a transactional key from Brevo or Resend. Generate the secret for the scheduled jobs in a trusted terminal.

   ```powershell
   node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

An existing test database can contain Clerk development identities. Use an empty production workspace unless you have a deliberate data and identity migration plan. The Admin bootstrap command requires an empty app directory on its first run.

## 2. Apply the database schema and create the first Admin

In a separate local copy of this ZIP, copy `.env.example` to `.env` and fill the values for the deployment you are preparing. Add the matching Clerk user ID as `BOOTSTRAP_ADMIN_CLERK_ID` only to this local setup. Keep local credentials out of Git.

Run with Node.js 24 and PowerShell from the directory containing `package.json`.

```powershell
npm.cmd ci
npm.cmd run db:generate
npm.cmd run db:deploy
npm.cmd run db:status
npm.cmd run admin:bootstrap
```

Run `db:deploy` before future releases that include a migration. Vercel's application build generates Prisma Client and builds the website. The build does not write to production PostgreSQL.

## 3. Import the clean source and deploy

1. Put this ZIP's extracted source into a private GitHub repository. Put `package.json` and `vercel.json` at the repository root. The ZIP excludes the original local environment file, certificates, generated files and dependencies.
2. In the selected Vercel team, choose **Add New → Project** and import the repository. Leave the root at the folder containing `vercel.json`. Use **Vite** and **Node.js 24.x**. Keep Fluid Compute enabled for the API function. For demo mode, keep automatic exposure of Vercel system environment variables enabled so the server can identify the Vercel runtime. The configuration supplies the install command, build command, output directory and API routes.
3. Under **Environment Variables**, add these values for **Production**.

| Variable | Value |
| --- | --- |
| `APP_URL` | Exact stable HTTPS origin for this deployment, without a trailing slash |
| `DATABASE_URL` | Supabase Transaction pooler URI on port `6543` with `pgbouncer=true`, `schema=nexora` and TLS |
| `DIRECT_URL` | Supabase Session pooler URI on port `5432` with `schema=nexora` and TLS |
| `SUPABASE_DB_CA_CERT_BASE64` | Supabase database root certificate in base64 if the runtime reports Prisma `P1011` |
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk `pk_test_` for the demo or `pk_live_` for the live workspace |
| `CLERK_SECRET_KEY` | Matching Clerk `sk_test_` or `sk_live_` key |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SECRET_KEY` | Supabase backend secret key |
| `SUPABASE_BUCKET` | Your private bucket name, typically `work-files` |
| `EMAIL_PROVIDER` | `brevo` or `resend` |
| `BREVO_API_KEY` or `RESEND_API_KEY` | Key for the chosen provider |
| `MAIL_FROM` | Verified sender from your provider |
| `CRON_SECRET` | The random value generated in step 1 |
| `NEXORA_DEMO_MODE` | `1` for the demo on a stable `*.vercel.app` URL. Leave unset for the live workspace. |

For example, append options with `?` if the URI has no existing options, or with `&` if it does. Use `sslmode=require` for the pooler examples in SETUP.md. Configure any supplied trust certificates on the machine or host opening the database connection. A local Windows filesystem path will not exist on Vercel. Reserve the Clerk secret, database connection strings, Supabase secret and email key for the server side. For an independent preview, use separate service credentials and a separate allowed origin.

If the Vercel runtime reports Prisma `P1011`, download the server root certificate from **Supabase → Database → Settings**. In PowerShell, run this from the folder containing the certificate, changing the filename to match the download:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path '.\supabase-ca.crt').Path))
```

Save the single output line as `SUPABASE_DB_CA_CERT_BASE64` in Vercel. Keep the same URL and retain `sslmode` for migrations. The app configures certificate and hostname verification explicitly when using the environment certificate. If you use the GitHub Actions Admin bootstrap workflow, add the same name and value under **GitHub → Settings → Secrets and variables → Actions**. Using the certificate in the cloud does not require the local certificate path in the database URLs.

4. Deploy. For the live workspace, add your workspace domain in **Vercel → Project → Settings → Domains**, then apply the DNS records Vercel provides. Use the exact live origin you configured in Clerk and `APP_URL`.

## 4. Set up Supabase Cron

1. Once `/api/healthz` returns `{"ok":true}`, open the same Supabase project's **Vault** dashboard. Add two secrets. Name the first `nexora_app_url` and set it to the exact `APP_URL`. Name the second `nexora_cron_secret` and set it to the exact `CRON_SECRET`. Save these values in Vault.
2. Open **Supabase → SQL Editor → New query**. Paste the entire `supabase-cron.sql` file and click **Run**. This sets up the two named jobs. Run this script using the same database role if you need to reapply the configuration. This is scheduler setup and is separate from Prisma migrations.
3. In Supabase, open **Integrations → Cron**. Check `nexora-calendar` and `nexora-maintenance`. The jobs enqueue HTTP requests asynchronously, so a successful SQL run alone does not confirm that Vercel accepted the request. Check the matching Vercel Function requests for HTTP 200 or run this read-only query in Supabase SQL Editor to see recent responses:

   ```sql
   select id, status_code, timed_out, error_msg, created
   from net._http_response
   order by created desc
   limit 20;
   ```

   A 401 from the app means the bearer secret must match in both dashboards. If Vercel Deployment Protection blocks the request, use the stable URL that permits requests to these authenticated endpoints. Redeploy after changing Vercel variables.

## 5. Verify the deployment

- Open `https://YOUR_DOMAIN/api/healthz` and confirm it returns `{"ok":true}`. Open the website, sign in as Admin and refresh a deep link such as `/attendance`.
- Send one employee invitation and open it in a separate browser session. The link should use the live domain. Verify attendance, notifications and a file upload and download. Include an allowed file larger than 4.5 MB if your bucket settings allow it.
- Create a calendar reminder and verify delivery with a test account. Supabase schedules the calendar check every minute and maintenance every 15 minutes. Check both Supabase Cron history and the Vercel Function logs if the reminder does not appear.

Browser uploads go to private Supabase Storage using short-lived signed upload requests. The API checks the initiating account, verifies the uploaded file and records the submission or announcement. Downloads are authorized by the API before it issues a short-lived Storage URL. This keeps file transfers outside the Vercel Function request and response size limits.
