<div align="center">

# 🧭 Nexora Solvex Workspace

**Project Management · People Operations · Work Review**

📋 Plan projects, assign tasks, and review work in one place.🛡️ Admins can organize projects and milestones, manage team access, and track delivery.<br />
👥 Employees can see their assignments, report progress, and submit work for feedback.

</div>

<p align="center">
  <img src="https://res.cloudinary.com/djaonuvzx/image/upload/v1796500619/Nexora_Solvex_workspace_dashboard_upbsfk.png" alt="Nexora Solvex Workspace dashboard" width="100%" />
</p>

---

<div align="center">
  
**A product by [Nexora Solvex](https://nexora-five-topaz.vercel.app/)**

<img src="https://res.cloudinary.com/djaonuvzx/image/upload/v1790244415/ChatGPT_Image_Sep_24_2026_03_06_36_PM_qgkrhw.png" alt="Nexora Solvex Logo" width="200"/>

<br/>

**We don't just build websites — we build complete digital systems.**

Nexora Solvex is a modern AI-focused startup based in Karachi, Pakistan, dedicated to transforming local businesses through scalable digital infrastructures, intelligent chatbot systems, and AI-assisted automation workflows.


<br/>
**Building digital systems for how businesses work.**

Based in **Karachi, Pakistan**, Nexora Solvex builds web applications, AI-powered chatbots, and workflow automation for local businesses. **Nexora Solvex Workspace** brings that approach to team operations by giving project planning, submissions, attendance, and announcements a shared home.

[![Website](https://img.shields.io/badge/🌐_Website-nexora.vercel.app-7c3aed?style=for-the-badge&logoColor=white)](https://nexora-five-topaz.vercel.app/)
[![Careers](https://img.shields.io/badge/💼_Careers-Join_Us-4f46e5?style=for-the-badge&logoColor=white)](https://nexora-job-portal.vercel.app)
[![Instagram](https://img.shields.io/badge/Instagram-nexora.devx-e1306c?style=for-the-badge&logo=instagram&logoColor=white)](https://www.instagram.com/nexora.devx)
[![WhatsApp](https://img.shields.io/badge/WhatsApp-+92_315_1196495-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://wa.me/923151196495)

</div>

---

## ⚡ Nexora Solvex Workspace Technology Stack

| Layer | Technologies | Role in the workspace |
| --- | --- | --- |
| 🖥️ **Frontend** | ![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB) ![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white) ![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-0F172A?style=flat-square&logo=tailwindcss&logoColor=38BDF8) | Responsive dashboards, work views, and account management. |
| ⚙️ **API** | ![Node.js](https://img.shields.io/badge/Node.js_24-339933?style=flat-square&logo=nodedotjs&logoColor=white) ![Express](https://img.shields.io/badge/Express-222222?style=flat-square&logo=express&logoColor=white) | Workspace endpoints, role checks, and application workflows. |
| 🗄️ **Data and files** | ![Prisma](https://img.shields.io/badge/Prisma-2D3748?style=flat-square&logo=prisma&logoColor=white) ![Supabase](https://img.shields.io/badge/Supabase-1C2430?style=flat-square&logo=supabase&logoColor=3ECF8E) | PostgreSQL records, schema migrations, and private file storage. |
| 🔑 **Identity** | ![Clerk](https://img.shields.io/badge/Clerk-6C47FF?style=flat-square&logo=clerk&logoColor=white) | Sign-in and verified identity for invitation acceptance. |
| ✉️ **Invitation email** | ![Brevo](https://img.shields.io/badge/Brevo-087F5B?style=flat-square) ![Resend](https://img.shields.io/badge/Resend-202020?style=flat-square&logo=resend&logoColor=white) | Configurable delivery for Admin and Employee invitations. |
| ☁️ **Deployment and jobs** | ![Vercel](https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white) ![Supabase Cron](https://img.shields.io/badge/Supabase_Cron-1C2430?style=flat-square&logo=supabase&logoColor=3ECF8E) | Hosts the web app and API, with scheduled reminders and maintenance triggered from Supabase. |

---

## 📝 Request Access

Workspace access is by invitation. Ask your workspace Admin to invite your email address. Open the invitation link and sign in with the same verified email address to accept it. Existing members can go straight to the [workspace sign-in page](https://nexorasolvex-workspace.vercel.app/).

[![Open Workspace](https://img.shields.io/badge/Open_Workspace-Sign_In-F97316?style=for-the-badge&labelColor=172033)](https://nexorasolvex-workspace.vercel.app/)

<!-- Access banner. Replace the placeholder with the Cloudinary URL, then remove the comment markers.
<p align="center">
  <a href="https://nexorasolvex-workspace.vercel.app/"><img src="CLOUDINARY_ACCESS_BANNER_URL" alt="Open Nexora Solvex Workspace" width="100%" /></a>
</p>
-->

| Admin | Employee |
| --- | --- |
| Manage projects, tasks, and team membership. | View assigned work and update task progress. |
| Invite users, manage roles, publish announcements, and review submissions. | Submit work, read feedback, and view relevant announcements. |
| Review reports, workspace activity, and team attendance. | Mark daily attendance and view personal history. |

---

## 🏗️ Architecture at a Glance

- **Browser workspace.** React and Vite power the dashboards, project views, and forms. Users sign in through Clerk.
- **Workspace API.** The Express API checks each user's active account, role, and project access. Vercel serves both the frontend and the API.
- **Data and private files.** Prisma reads and writes records in Supabase PostgreSQL. Announcement images and submission attachments use short-lived links to private Supabase Storage.
- **Invitations and reminders.** Brevo or Resend delivers invitation emails. Supabase Cron triggers scheduled reminder checks and maintenance.

<!-- Architecture diagram. Replace the placeholder with the Cloudinary URL, then remove the comment markers.
<p align="center">
  <img src="CLOUDINARY_ARCHITECTURE_IMAGE_URL" alt="Nexora Solvex Workspace architecture showing the frontend, API, authentication, and Supabase services" width="100%" />
</p>
-->

<p align="center">
  <img src="https://res.cloudinary.com/djaonuvzx/image/upload/v1796505556/Nexora-Solvex-Workspace-Architecture_h4d3ba.png" alt="Nexora Solvex Workspace system architecture" width="100%" />
</p>

---

## ✨ Inside the Workspace

| Area | What you can do |
| --- | --- |
| 📁 **Projects and milestones** | Set project dates and milestones, allocate team members, and track progress from the project overview. |
| ✅ **Task management** | Assign tasks and set priorities. Employees can update status, progress, and blockers for their assigned work. |
| 📎 **Work submissions and review** | Submit work with notes and attachments. Admins can review submissions, approve work, or request changes. |
| 👥 **People Operations** | Invite employees and additional Admins, manage account status and roles, and review account activity. |
| 📅 **Attendance and reminders** | Employees can mark their daily attendance and see their history. Admins can review team attendance and schedule project reminders. |
| 📣 **Announcements and notifications** | Publish updates with images for the entire workspace or a specific project. Employees who join later can still read earlier announcements they have access to. |
| 🔍 **Reports and activity** | Review project and task progress, inspect workspace activity, and recover supported items from Trash. |


## 🌐 Live Demo

<div align="center">

🔒 Workspace access is restricted to authorized members with an active account.

[![Live Demo](https://img.shields.io/badge/🚀_Live_Demo-Nexora_Solvex_Workspace-2563EB?style=for-the-badge&labelColor=172033)](https://nexorasolvex-workspace.vercel.app/)

</div>



<div align="center">

<img src="https://res.cloudinary.com/djaonuvzx/image/upload/v1790244415/ChatGPT_Image_Sep_24_2026_03_06_36_PM_qgkrhw.png" width="200"/>

<br/>

<sub>© 2026 Nexora Solvex · Karachi, Pakistan 🇵🇰</sub>

<sub>Building Practical AI-Powered Digital Systems Through Scalable Engineering & Modern Automation</sub>

</div>


