For production hosting on Vercel, follow [VERCEL.md](VERCEL.md).

# Upgrade an existing Nexora Solvex workspace

1. Stop the running terminal process with **Ctrl+C**.
2. Extract this ZIP into the existing Nexora project folder. The ZIP root and the project root both contain `package.json`. Choose **Replace** for matching files. Keep your existing `.env` and, if configured, `supabase-ca.crt` next to `package.json`.
3. In PowerShell, open the project root and run:

   ```powershell
   npm.cmd run db:deploy
   npm.cmd run db:generate
   npm.cmd run dev
   ```

   This release adds the `20261205000000_upload_drafts` migration. `db:deploy` applies pending migrations to your existing Supabase database. If dependencies are missing, run `npm.cmd ci`. See [SETUP.md](./SETUP.md) for a new installation.
4. Open the localhost URL that Vite prints. The theme button in the top bar switches between blue and white light mode and orange and black dark mode. Your browser remembers the selection. Sign-in offers the same choice.

## Quick checks

- **Trash** — Admins can move projects and tasks to Trash, restore them, or permanently remove them by typing the item name. Project deletion includes its work and related files. Milestone deletion leaves linked tasks in the project. Employees may withdraw their own submissions while awaiting review.
- **Invitations** — New invitations use the workspace name, an HTML accept button, and plain-text fallback. Invite links use `APP_URL`. Set it to the deployed app origin for teammates outside your local machine.

- **Attendance** — Employees open **Attendance** and click **Mark present** to record the current day once. Check-in and reporting use Pakistan time. The employee calendar and the admin date picker show days recorded after installing the update. The admin sheet shows each employee’s selected-date status and check-in time, plus monthly and all-time totals.

- **Milestones** — Go to **Projects → Project name → Milestones**. Choose **Add milestone**, enter a title and deadline, and save. Use **Edit milestone** to change details. **Mark complete** and **Reopen** update its status.
- **Employee profile** — Sign in as an Employee and open **My Profile**. Save a display name, phone, city or region, and short bio. Refresh to verify the saved details. The phone, location, and bio are private to that account.
- **Announcement images** — As an Admin, open **Announcements → New announcement** or the project's **Updates** tab. Choose the audience, enter a title and message, and select images to preview before publishing. Employees in the audience can open the images full-size. The default is up to three images of 5 MB each. The app supports JPEG, PNG and WebP through the existing private Supabase bucket. If you customized the bucket allowlist or `UPLOAD_MIME_TYPES`, include `image/jpeg`, `image/png` and `image/webp` for all three formats.
- **Admin calendar reminders** — Go to **Projects → Project name → Calendar → Add reminder**. Enter a title and a future date and time in your local timezone. The running API checks about every 30 seconds and creates a private in-app notification. Open **Notifications** or watch its unread count. If the API is stopped, it processes due reminders after restart. Archived projects pause their reminders until restored.
- **Submissions and onboarding** — Check the status filters, task titles, links, and feedback on **My Submissions** or **Work Submissions**. In **People Operations** or **Admin Management**, check the invitation table for delivery status, expiry, and actions.
- **Notifications** — Switch between **All** and **Unread**. Opening an unread notification marks it read and takes you to the linked item. Use **Mark all as read** to clear the count.

The update uses your existing Clerk, Supabase, and email-provider configuration. [SETUP.md](./SETUP.md) covers installation and credentials for a fresh environment.
