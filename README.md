<div align="center">

<h1>Data Science Society — Community Platform</h1>

<p>Full-stack community platform with WorkOS authentication, role-based dashboards, event registrations with automated posters, live CMS editor, and PostgreSQL persistence.</p>

<p>![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white) ![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white) ![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black) ![Vercel](https://img.shields.io/badge/Deployed_on-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)</p>

<p><a href="https://data-sceince-society.vercel.app"><strong>Live Demo &rarr; data-sceince-society.vercel.app</strong></a></p>

<p>Built and maintained by <strong>Hamza Rehman</strong> (<a href="https://github.com/HamzaRehman-CS/Data-Sceince-Society">HamzaRehman-CS/Data-Sceince-Society</a>).</p>

<p><a href="#key-highlights">Highlights</a> · <a href="#tech-stack">Tech Stack</a> · <a href="#project-structure">Project Structure</a> · <a href="#getting-started">Getting Started</a></p>

</div>

---

## Overview

The official **Data Science Society** web platform (v2.1) running on **Node.js 22+**. It brings together public society pages, authenticated student/member/ambassador dashboards, separate community team portals, configurable application windows, automated webinar email confirmations, and a hardened `/admin` CMS editor.

## Key Highlights

- **WorkOS Authentication:** Email verification, Google OAuth, and GitHub sign-in with server-side session revocation and replay protection.
- **Role-Based Workspaces:** Separate dashboards for **Students**, **Society Members**, and **Ambassadors**, dynamically customizable from **Admin → Role workspaces**.
- **Community teams (`/team`):** Local development without WorkOS still uses email, password, and a verified email code. On the live WorkOS site, `/team` shows Sign in and Request access, both through WorkOS. Approved people go straight to their portal. Anyone else fills a request form with name, verified email, phone, team, and role. The server takes the email only from the verified WorkOS session. Older WorkOS requests without phone or team are treated as Projects & Platform Member, and admin shows "details not provided" when the phone is missing. The administrator reviews every request. A director may approve or reject Member requests for their own team only. Only an administrator may approve a director, suspend an account, or reactivate it. A local preview of the WorkOS form is available only when `DSS_TEAM_WORKOS_PREVIEW=1`, WorkOS is off, and the server is not on Vercel or in production. Preview sign-in needs an explicit `@example.test` email in the URL. Local password and email-code team routes stay off on Vercel, in production, and when WorkOS is enabled. Projects & Platform keeps the existing project workflow. Other teams get a basic portal after approval. An administrator session and a team session can stay signed in together.
- **Applications & Dynamic Questions:** Open/close membership and ambassador intake windows with custom text, long-answer, and yes/no fields.
- **Automated Webinar Emails:** Sends registration confirmation emails with personalized *"I'm Attending"* posters generated via `@napi-rs/canvas` and dispatched via Gmail SMTP (`nodemailer`).
- **Hardened Admin CMS (`/admin`):** Separate secure session cookie, scrypt password hashing, persistent failed-login rate limits, draft-to-publish previews, and CSP security headers. Administration APIs use a central permission map so learning-team accounts cannot reach other admin data.
- **Durable Storage:** Atomic PostgreSQL schema (`dss_state`, `dss_files`) with row-level security for production deployments on Vercel/Supabase, plus local JSON mode for development.

## Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| Runtime & Server | **Node.js 22+** | HTTP API, SSR/static serving, auth callbacks, and security middleware |
| Identity & Auth | **WorkOS (`@workos-inc/node`)** | OAuth (Google/GitHub) and verified email sessions |
| Database | **PostgreSQL (`pg`) / Local JSON** | Transactional state, applications, CMS drafts, and uploads |
| Media & Email | **`@napi-rs/canvas`, `qrcode`, `nodemailer`** | Dynamic attendee posters, QR codes, and confirmation emails |
| Styling & Testing | **Tailwind CSS, Playwright** | Responsive UI and comprehensive end-to-end test suite |

## Project Structure

```text
Data-Sceince-Society/
├── accounts/      # Member, student & ambassador dashboard portals
├── admin/         # Protected CMS, applications & role workspace editor
├── api/           # Vercel serverless API entry points
├── certificates/  # Certificate assets and workflows
├── lib/           # Database adapter, schema.sql & shared utilities
├── tests/         # Unit and Playwright browser test suites
└── website/       # Public-facing society website
```

## Getting Started

```bash
git clone https://github.com/HamzaRehman-CS/Data-Sceince-Society.git
cd Data-Sceince-Society
npm install
```

Copy `.env.workos.example` to `.env.local` and configure your private variables (`WORKOS_*`, `DATABASE_URL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, and optional `GMAIL_*`), then run:

```bash
npm start
```

## Verification & Testing

```bash
npm test                 # Core test suite
npm run test:workspaces  # Role workspace verification
npm run check:database   # Database protection & state check
```

---

<div align="center">
  <sub>Built by <a href="https://github.com/HamzaRehman-CS">Hamza Rehman</a> · <a href="https://hamza-rehman.vercel.app">Portfolio</a> · <a href="https://data-sceince-society.vercel.app">Live Demo</a></sub>
</div>
