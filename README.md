# First Offer

![First Offer career workspace](assets/banner.svg)

A self-hosted career workspace for freshers and students. Discover relevant vacancies, prepare evidence-based résumés, rehearse applications and manage recruiter outreach from one dashboard.

## Quick start

Requirements are Windows, Docker Desktop with Linux containers and Node.js 24.

~~~powershell
./setup.ps1
~~~

Open [the local dashboard](http://127.0.0.1:4317). Sign in with the key in `vault/login`. Setup generates local secrets and starts PostgreSQL and the app.

## Features

| Area | Capabilities |
| --- | --- |
| Discovery | Scheduled employer feeds, configurable profiles, and Gmail job alerts for Indeed, Naukri, LinkedIn and Internshala |
| Matching | Fresher eligibility, location, work mode, skills, compensation and configurable scoring |
| Résumés | Import multiple PDF/DOCX files, approve evidence and generate role-specific DOCX drafts |
| Applications | Offline rehearsals, approval queues, supported public form adapters and receipt tracking |
| Outreach | Recruiter source checks, personalized messages, two selectable Gmail accounts and shared suppression |
| Dashboard | Responsive interface, animated visuals, application tracking, analytics and activity logs |
| Storage | PostgreSQL persistence and encrypted daily backups |

## Workflow

~~~mermaid
flowchart LR
  A[Selected sources] --> B[Filter and deduplicate]
  B --> C[Match verified evidence]
  C --> D[Prepare documents]
  D --> E[Rehearse and preview]
  E --> F[Controlled delivery]
  F --> G[Track outcomes]
~~~

1. Verify your candidate profile and résumé evidence.
2. Configure search profiles and sources. Connect Gmail for job-alert discovery and subscribe to alerts on each board.
3. Review matches and prepare drafts.
4. Use Queue to inspect rehearsals and live previews.
5. Connect Gmail through Google OAuth for outreach. The redirect URI is `http://127.0.0.1:4317/oauth/google`.
6. Unlock live delivery only when ready. Live channels start locked.

## Operations

~~~powershell
docker compose up -d --build
./test.ps1
./backup.ps1
docker compose stop
~~~

The test suite uses synthetic records, local forms and mocked mail services. Recovery instructions and operational details are in [the deployment guide](docs/operations.md). See [the hiring plan](PLAN.md) for priorities.

## Privacy and limitations

Keep `vault/` private. It contains credentials, candidate records and encrypted backups. These files are excluded from Git. The dashboard binds to localhost. Job alerts require a connected inbox and existing subscriptions. Complex portals, assessments, legal declarations and unsupported forms require manual handling. Recruiter verification cannot guarantee mailbox deliverability. No paid AI service is required.

## Technology

React · Node.js · PostgreSQL · Playwright · Docker Compose
