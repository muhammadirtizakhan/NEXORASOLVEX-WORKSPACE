# Deploy Nexora Solvex to Vercel

Vercel hosts the React pages and the Express API under one HTTPS origin. Use a **Vercel Pro team** for this business workspace and the included one-minute calendar schedule. Supabase hosts PostgreSQL and private files. Clerk handles sign-in, and Brevo or Resend sends invitations.

## 1. Prepare the production services

1. Choose the live domain, such as `workspace.example.com`. In Clerk, create a production instance with a domain you control, configure its DNS, and set the app paths for the live origin. See [SETUP.md, section 3](SETUP.md#3-configure-clerk). Copy the live keys. Create and verify the first Admin identity in **Clerk → Users** and record that production user's `user_` ID.
2. Create a fresh production Supabase project, preferably near the selected Vercel Functions region. Create a **private** `work-files` Storage bucket and configure the allowed MIME types and maximum size as described in [SETUP.md](SETUP.md#2-set-up-supabase-and-prisma).
3. In Supabase **Connect**, copy the **Transaction pooler** URI (port `6543`) for app traffic and **Session pooler** URI (port `5432`) for migrations. URL-encode the database password. Use a TLS-enabled URI for both and keep `schema=nexora`. See the [Supabase Prisma guide](https://supabase.com/docs/guides/database/prisma).
4. Use a verified sender address and a transactional key from Brevo or Resend. Generate the secret for the scheduled jobs in a trusted terminal.

   ```powershell
   node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

An existing test database can contain Clerk development identities. Use an empty production workspace unless you have a deliberate data and identity migration plan. The Admin bootstrap command requires an empty app directory on its first run.

## 2. Apply the database schema and create the first Admin

In a separate local copy of this ZIP, copy `.env.example` to `.env` and fill the production values. Add the production Clerk user ID as `BOOTSTRAP_ADMIN_CLERK_ID` only to this local setup. Keep local credentials out of Git.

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
2. In the **Vercel Pro** team, choose **Add New → Project** and import the repository. Leave the root at the folder containing `vercel.json`. Use **Vite** and **Node.js 24.x**. The configuration supplies the install command, build command, output directory, API routes and scheduled jobs.
3. Under **Environment Variables**, add these values for **Production**.

| Variable | Value |
| --- | --- |
| `APP_URL` | Exact live HTTPS origin, without a trailing slash |
| `DATABASE_URL` | Supabase Transaction pooler URI on port `6543` with `pgbouncer=true`, `schema=nexora` and TLS |
| `DIRECT_URL` | Supabase Session pooler URI on port `5432` with `schema=nexora` and TLS |
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk `pk_live_` key for this workspace domain |
| `CLERK_SECRET_KEY` | Matching Clerk `sk_live_` key |
| `SUPABASE_URL` | Production Supabase project URL |
| `SUPABASE_SECRET_KEY` | Production Supabase backend secret key |
| `SUPABASE_BUCKET` | Your private bucket name, typically `work-files` |
| `EMAIL_PROVIDER` | `brevo` or `resend` |
| `BREVO_API_KEY` or `RESEND_API_KEY` | Key for the chosen provider |
| `MAIL_FROM` | Verified sender from your provider |
| `CRON_SECRET` | The random value generated in step 1 |

For example, append options with `?` if the URI has no existing options, or with `&` if it does. Use `sslmode=require` for the pooler examples in SETUP.md. Configure any supplied trust certificates on the machine or host opening the database connection. A local Windows filesystem path will not exist on Vercel. Reserve the Clerk secret, database connection strings, Supabase secret and email key for the server side. For an independent preview, use separate service credentials and a separate allowed origin.

4. Deploy. Add your workspace domain in **Vercel → Project → Settings → Domains**, then apply the DNS records Vercel provides. Use the exact live origin you configured in Clerk and `APP_URL`.

## 4. Verify the deployment

- Open `https://YOUR_DOMAIN/api/healthz` and confirm it returns `{"ok":true}`. Open the website, sign in as Admin and refresh a deep link such as `/attendance`.
- Send one employee invitation and open it in a separate browser session. The link should use the live domain. Verify attendance, notifications and a file upload and download. Include an allowed file larger than 4.5 MB if your bucket settings allow it.
- In Vercel's **Cron Jobs** tab, confirm that Calendar runs every minute and maintenance runs every 15 minutes. The jobs require the `CRON_SECRET` authorization header. Check Vercel Function logs for errors. Create a reminder and verify delivery with a real user before inviting the whole team.

Browser uploads go to private Supabase Storage using short-lived signed upload requests. The API checks the initiating account, verifies the uploaded file and records the submission or announcement. Downloads are authorized by the API before it issues a short-lived Storage URL. This keeps file transfers outside the Vercel Function request and response size limits.
