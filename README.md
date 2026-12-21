<div align="center">

# First Offer

![First Offer](assets/banner.svg)

**A private, self-hosted career workspace for your first role.**

![React](https://img.shields.io/badge/React-202044?style=for-the-badge&logo=react&logoColor=61DAFB) ![Node.js](https://img.shields.io/badge/Node.js-276749?style=for-the-badge&logo=nodedotjs&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-336791?style=for-the-badge&logo=postgresql&logoColor=white) ![Docker](https://img.shields.io/badge/Docker-1677C0?style=for-the-badge&logo=docker&logoColor=white)

</div>

## ✨ What makes it different

| | Feature | Why it matters |
| :---: | --- | --- |
| 🟣 | **Multi-résumé tailoring** | Selects relevant, verified project evidence for each role. |
| 🔵 | **Fresher-first matching** | Filters experience, location and role requirements using saved profiles. |
| 🟢 | **Four-board alert discovery** | Imports matching Gmail alerts from Indeed, Naukri, LinkedIn and Internshala. |
| 🟠 | **Recruiter verification** | Checks public attribution and mail domains before outreach. |
| 🟡 | **Shared suppression** | Prevents repeat cold outreach across both Gmail senders. |
| 🔒 | **Controlled delivery** | Rehearses forms locally, previews submissions and keeps live channels locked on startup. |

## Workflow

![Discover, match, prepare and track](assets/workflow.svg)

## 🏗️ Architecture

![First Offer system architecture](assets/architecture.svg)

| Layer | Responsibility |
| --- | --- |
| 🟣 Dashboard | Configure searches, review evidence and approve actions |
| 🔵 API | Schedule scans, score eligibility and manage persistent queues |
| 🟢 Workers | Rehearse forms, prepare documents and handle controlled delivery |
| 🟠 Storage | Persist job history, versions, receipts and suppression records |

<details>
<summary>How the components communicate</summary>

~~~mermaid
flowchart LR
  UI[React dashboard] --> API[Node.js API]
  API <--> DB[(PostgreSQL)]
  API --> Scheduler[Scheduler]
  Scheduler --> Sources[Employer feeds and Gmail alerts]
  Sources --> API
  API --> Queue[Application and outreach queue]
  Queue --> Worker[Playwright and Gmail workers]
  Worker --> DB
  Worker --> External[Permitted forms and Gmail API]
~~~

</details>

## 🚀 Get started

Install Docker Desktop and Node.js 24, then run

~~~powershell
./setup.ps1
~~~

Open [**localhost:4317**](http://127.0.0.1:4317) and sign in with the key in `vault/login`.

## 📁 Explore

| Folder | Purpose |
| --- | --- |
| [src/core](src/core) | Discovery, matching, mail and application services |
| [src/ui](src/ui) | React dashboard |
| [database](database) | PostgreSQL schema |
| [tests](tests) | Unit tests |
| [docs](docs/operations.md) | Setup, backups and recovery |

Run `./test.ps1` for the local test suite. See the [hiring plan](PLAN.md) for priorities.

> **Privacy** — Keep `vault/` private. Job alerts require Gmail authorization and subscriptions. Unsupported forms require manual review.

