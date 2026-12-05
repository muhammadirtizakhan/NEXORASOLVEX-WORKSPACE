# NEXORA SOLVEX setup

Extract the ZIP, then open a terminal in the folder containing `package.json`. Use Node.js 24 LTS and npm. For an existing installation, see [UPDATE.md](./UPDATE.md). Run the development setup against a test database and Clerk development instance. Use separate service credentials and a separate Supabase project for production.

## 1. Get the credentials

Copy the template to `.env` in the project root.

**Windows PowerShell**

```powershell
Copy-Item .env.example .env
```

**macOS or Linux**

```bash
cp .env.example .env
```

| Variable | What to put in it |
| --- | --- |
| `APP_URL` | `http://localhost:5173` in development. In production, use the canonical HTTPS origin, such as `https://workspace.example.com`. Omit the trailing slash. |
| `PORT` | `3001` in development. On a managed host, use its assigned port. |
| `DATABASE_URL` | Supabase PostgreSQL session pooler URI from **Connect**, with your database password and the options in section 2. |
| `DIRECT_URL` | The same session pooler URI for migrations. A direct database connection also works if the machine can reach it. |
| `SUPABASE_URL` | Supabase **Connect** or **Project Settings → Data API**, then the project URL, such as `https://PROJECT_REF.supabase.co`. |
| `SUPABASE_SECRET_KEY` | Supabase **Project Settings → API Keys → Secret keys**. Create or copy an `sb_secret_` key for this backend. |
| `SUPABASE_BUCKET` | `work-files`, or the exact name of the private bucket you create. |
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk **Configure → API Keys → Publishable key**, from the selected instance. |
| `CLERK_SECRET_KEY` | Clerk **Configure → API Keys → Secret key**, from the same instance. |
| `EMAIL_PROVIDER` | `brevo` for Brevo or `resend` for Resend. Defaults to `resend` for existing setups. |
| `BREVO_API_KEY` | Brevo API key with transactional email access. Required when using Brevo. |
| `RESEND_API_KEY` | Resend **API Keys → Create API Key**. Pick **Sending access** and restrict it to your verified sender domain. Save the `re_` value when displayed. Required when using Resend. |
| `MAIL_FROM` | A verified sender allowed by your selected email provider, such as `"NEXORA SOLVEX <workspace@notify.example.com>"`. |
| `BOOTSTRAP_ADMIN_CLERK_ID` | The exact `user_` ID of the verified Clerk user who will receive the first Admin account. Required only for bootstrap. |
| `INVITE_HOURS` | Optional. Defaults to 72 hours. Range 1–168. |
| `UPLOAD_MAX_MB` | Optional. Defaults to 10 MiB per file. Range 1–20. |
| `UPLOAD_MAX_FILES` | Optional. Defaults to 3 files per submission. Range 1–5. |
| `UPLOAD_MIME_TYPES` | Optional. Comma-separated MIME types. The defaults are PDF, PNG, JPEG, WebP, plain text, and ZIP. |

Keep `.env` private and out of Git. The Clerk publishable key is the only credential with a `VITE_` prefix. Vite includes that key in the frontend build. Enter production settings in the deployment host's environment, including the publishable key at build time.

## 2. Set up Supabase and Prisma

1. In the [Supabase dashboard](https://supabase.com/dashboard), select **New project** in the organization you control. Choose a region near the app host and save the database password.
2. In the project, select **Connect → Session pooler** and copy the URI that uses port **5432**. Substitute the database password for the password placeholder. URL-encode reserved characters in the password. For example, use `%40` for `@`. Keep the exact user and host from the dashboard. Enter the result into both `DATABASE_URL` and `DIRECT_URL`.

   ```dotenv
   DATABASE_URL="postgresql://postgres.PROJECT_REF:URL_ENCODED_PASSWORD@POOLER_HOST:5432/postgres?sslmode=require&schema=nexora"
   DIRECT_URL="postgresql://postgres.PROJECT_REF:URL_ENCODED_PASSWORD@POOLER_HOST:5432/postgres?sslmode=require&schema=nexora"
   ```

   If the copied URI already includes a query string, append new options with `&`. Use the `nexora` schema on both connections. The session pooler supports Prisma migrations and app traffic from typical IPv4 hosts. [Supabase Prisma connection guide](https://supabase.com/docs/guides/database/prisma)

3. Copy the project URL and a backend Secret key into `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
4. Open **Storage → New bucket**. Enter `work-files`. Leave **Public bucket** off. Set its file size limit and MIME allowlist to match the app settings. Keep the bucket private and leave public Storage policies unset. The backend checks workspace permissions and downloads files using the secret key. [Supabase private buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals)
5. Install from the lockfile and generate the Prisma client.

   ```bash
   npm ci
   npm run db:generate
   npx prisma validate
   ```

   `npm ci` installs the pinned Prisma CLI, generated-client runtime, and PostgreSQL adapter. Run `npm run db:generate` to generate the client and compile it to the JavaScript used by the server.

6. Choose **one** migration path for a new database.

   **Recommended. Apply the supplied SQL with Prisma**

   ```bash
   npx prisma migrate deploy
   npx prisma migrate status
   ```

   Prisma executes every pending migration file in order and records it in the migration ledger. The initial SQL creates the app schema, tables, indexes, relational constraints, database access restrictions, and singleton company row. The workspace update migration adds profile phone numbers, announcement images and authors, notification categories, and calendar reminders. The profile details migration adds the optional location and bio fields.

   **Alternate. Apply the same SQL in the Supabase dashboard**

   1. Confirm the project has no existing NEXORA schema from an earlier setup.
   2. Open **SQL Editor → New query** in that project.
   3. Open `prisma/migrations/20261203000000_initial/migration.sql` from the extracted ZIP. Copy the **entire** file into the editor and click **Run**. Confirm it succeeds.
   4. In the terminal with the matching Supabase URLs in `.env`, register the application of that migration.

      ```bash
      npx prisma migrate resolve --applied 20261203000000_initial
      npx prisma migrate deploy
      npx prisma migrate status
      ```

   For future updates, run `npx prisma migrate deploy` with the new release. Keep applied migration files intact. Prisma connects from `server/core.js` via `DATABASE_URL`, and Prisma CLI uses `DIRECT_URL` via `prisma.config.js`. [Prisma deployment command](https://www.prisma.io/docs/cli/v7/migrate/deploy)

## 3. Configure Clerk

1. In the [Clerk dashboard](https://dashboard.clerk.com/), create an app for NEXORA SOLVEX. Select the **Development** instance during local setup.
2. Under **Configure → User & authentication → Email, phone, username**, enable **Email address**, require it at sign-up, and require email verification. Enable verification by **email code**. Under the authentication strategy settings, enable **Password** for sign-up and sign-in. Clerk handles password storage, verification, and recovery. Disable unused methods and **Social connections** for the initial setup. In **User model → User permissions**, turn off changes to email addresses if the company wants identifiers managed centrally. The app disables Clerk self-service account deletion as it provisions workspace accounts. [Clerk sign-up and sign-in settings](https://clerk.com/docs/guides/configure/auth-strategies/sign-up-sign-in-options)
3. Under **Access mode**, choose **Open**. This permits users to create Clerk identities through the embedded invitation screen. An identity alone has zero workspace access. The app requires a valid single-use invitation, a matching verified primary email, and an active PostgreSQL account. A login entry label cannot set a role. [Clerk access modes](https://clerk.com/docs/guides/secure/restricting-access)
4. Under **Configure → Paths**, use your own app routes if entering application paths. Set **Home** to `/`, **Sign-in** to `/login`, and **Sign-up** to `/accept-invitation`, using full URLs with the origin where the dashboard asks for one. The embedded Clerk components use hash routing, and the app sends invitation recipients back to `/accept-invitation` after email verification. No Clerk Organization, custom token template, or webhook is required.
5. Open **API Keys**, select the correct instance, then copy its publishable and secret keys into `.env`. They should start with `pk_test_` and `sk_test_` for development. For local testing, visit the exact origin in `APP_URL` so the Clerk authorized-party check matches.
6. For production, use the instance selector to **Create production instance** and add the company domain. Verify the DNS entries Clerk gives you for its frontend API, Account Portal, and email. Follow the Clerk dashboard's certificate prompts. Reapply **Paths** for the production origin after cloning settings. Use the production `pk_live_` and `sk_live_` keys in the host. If you configure a redirect allowlist in Clerk, use the exact HTTPS URLs for your app routes. [Clerk production deployment](https://clerk.com/docs/guides/development/deployment/production)

## 4. Configure invitation email

### Brevo

1. In [Brevo](https://www.brevo.com/), create a free account. Open **Settings → Senders, domains, IPs → Senders → Add a sender**. Enter `NEXORA SOLVEX` as the name and an email address you own. Complete the code verification Brevo sends if prompted.
2. Create an API key with transactional email access in **Settings → API Keys & MCP**. Save the key in `BREVO_API_KEY` and set `EMAIL_PROVIDER=brevo`.
3. Set `MAIL_FROM="NEXORA SOLVEX <your-verified-email@gmail.com>"` using the sender you added. Brevo can replace a free webmail sender with a Brevo-managed address. Verify actual delivery in **Transactional → Logs**. [Brevo sender setup](https://help.brevo.com/hc/en-us/articles/208836149-Create-a-new-sender-From-name-and-From-email) · [Brevo API keys](https://help.brevo.com/hc/en-us/articles/40159485019794-Create-and-manage-your-API-keys)

### Resend

1. In [Resend](https://resend.com/), open **Domains → Add Domain**. Enter a domain or subdomain you control, such as `notify.example.com`.
2. Create the DNS records Resend shows at your DNS host. Return to Resend and verify the domain. Keep click tracking disabled for invitation links.
3. Open **API Keys → Create API Key**, choose **Sending access** for the verified domain, and copy the secret into `RESEND_API_KEY`.
4. Set `MAIL_FROM` to a sender on that domain. Invitation email is sent by Resend. Clerk sends its own verification codes and password reset emails. The app shows whether Resend accepted the send request or returned an error. Use Resend **Emails** for the actual delivery, bounce, or suppression status. [Resend domains](https://resend.com/docs/dashboard/domains/introduction) · [Resend API keys](https://resend.com/docs/dashboard/api-keys/introduction)

## 5. Create the first Admin and start locally

1. In Clerk's **Users**, create the first administrator with the intended email and password. Verify the email in Clerk, then open that user and copy their `user_` ID. You can also register the identity through the identity creation flow and then copy its ID from the dashboard.
2. Put that ID in `BOOTSTRAP_ADMIN_CLERK_ID` for the same database and Clerk instance. Apply migrations before running the command.

   ```bash
   npm run admin:bootstrap
   npm run dev
   ```

3. Open [http://localhost:5173](http://localhost:5173), choose **Login as Admin**, and use the Clerk credentials you configured. Remove `BOOTSTRAP_ADMIN_CLERK_ID` after provisioning. The script provisions a verified identity only on an empty workspace directory. Use **Admin Management** for further Admin accounts.
4. Go to **People Operations → Invite Employee**, send a test invitation, and open it in a separate private browser session. Verify the invited email in Clerk, accept the invitation, and confirm the Employee dashboard opens.

For a local API connection check, open [http://localhost:5173/healthz](http://localhost:5173/healthz) while the dev command is running. Once the backend is ready and can read the workspace row, this returns `{"ok":true}`. A temporary unavailable response during startup can clear on retry. If the API stays unavailable, check the `[dev:api]` output for its startup error. Restart `npm run dev` after editing environment values or backend code.

## 6. Deploy the full application

For Vercel, follow [VERCEL.md](VERCEL.md). This section also describes the persistent Node deployment option.

Run the Vite frontend and Express API on the same origin. Use a persistent Node 24 process and HTTPS. The API serves the built SPA in production, including direct route refreshes. There is no separate frontend deployment.

### Example using Render

1. Put the extracted source in a private Git repository you control. Push the source, lockfile, Prisma schema and migrations. Exclude `.env`, `node_modules/`, generated Prisma client files, and `dist/`.
2. In Render select **New → Web Service**, link the repository and branch, choose **Node**, and select an always-on paid instance. If the repository contains the extracted project as a subfolder, set that subfolder as **Root Directory**.
3. Add your custom domain and its DNS records under **Settings → Custom Domains**. Use that exact HTTPS URL for `APP_URL`. Set the values from section 1 under **Environment** with production service credentials, plus `NODE_ENV=production` and `NODE_VERSION=24`. Render supplies `PORT`; leave its default unless you have a reason to change it.
4. Configure these commands under **Settings → Build & Deploy**.

   | Setting | Value |
   | --- | --- |
   | Build command | `npm ci --include=dev && npm run db:generate && npm run build` |
   | Pre-deploy command | `npm run db:deploy` |
   | Start command | `npm start` |
   | Health check path | `/healthz` |

5. Deploy and confirm `/healthz` returns `{"ok":true}`. After deployment, use the production Clerk dashboard to prepare the first Admin. Run `npm run admin:bootstrap` once from the service shell with the production Clerk user ID set, or from a trusted machine with the production configuration. Remove the bootstrap variable afterwards. [Render web services](https://render.com/docs/web-services) · [Render deployment commands](https://render.com/docs/deploys)
6. If you self-host, run the same build and migration commands, set `NODE_ENV=production`, and run `npm start` under your process manager behind an HTTPS reverse proxy. Pass the original host and scheme, allow multipart request bodies up to the configured combined attachment size plus overhead, and allow enough request time for uploads. Keep one service running continuously for deadline and onboarding checks. Deadline and onboarding checks run at startup and every 15 minutes. Personal calendar reminders run at startup and approximately every 30 seconds. The workers deduplicate alerts in PostgreSQL. Task and milestone deadlines use calendar dates, and the recurring deadline check uses UTC cutoffs.

## 7. Live acceptance checks

Use two separate browser sessions and a third test identity for the private-access checks.

1. Sign in as the first Admin. Create a project, assign a project Admin, add an employee, and create a milestone and assigned task.
2. Sign in as that Employee. Confirm the project and only their assigned task appear. Try `/admins` directly and confirm access is denied.
3. Save 40% progress with an optional blocker, refresh, and check that the Admin sees the saved value. Set Done and check 100%.
4. Submit a text note, URL, and small allowed file. Open the file as the submitter and as an Admin. Confirm a different employee cannot open the submission or download its file. Try an oversized file and a file type outside the allowlist.
5. Request a revision as Admin. Check the Employee's notification and reply as the Employee. Submit a new revision, then approve that entry.
6. Invite a second Admin. Confirm activation and audit history, then revoke the second Admin's role. Check the account has the Employee experience when it signs in again. Test revoked and reused invitations.
7. Schedule an upcoming and an overdue task. Wait for a reminder scan and confirm an alert appears once per recipient, task, due date, and reminder stage. Publish company and project announcements and confirm access from the appropriate accounts.
8. Check the app at mobile width and test a direct task link from an in-app notification.

## Verification included with the project

`npm run lint`, `npm run build` with a Clerk publishable key, and `npm test` verify source and local logic. The PostgreSQL integration suite verifies Clerk session-token handling with a local RSA key, supplies fixture identity records, and captures Storage and email-provider calls locally. To run it, point both DB variables at a **disposable empty** PostgreSQL database, apply migrations, and run `RUN_WORKSPACE_INTEGRATION=1 npm test` (PowerShell: `$env:RUN_WORKSPACE_INTEGRATION='1'; npm test`). The suite populates that database. Complete the live acceptance checks above with your actual services before rollout.
