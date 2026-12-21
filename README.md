# First Offer

![First Offer](assets/banner.svg)

**Your self-hosted career workspace.** Find relevant fresher roles, tailor résumés and track applications from one dashboard.

![React](https://img.shields.io/badge/React-202044?style=flat-square&logo=react&logoColor=61DAFB) ![Node.js](https://img.shields.io/badge/Node.js-276749?style=flat-square&logo=nodedotjs&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-336791?style=flat-square&logo=postgresql&logoColor=white) ![Docker](https://img.shields.io/badge/Docker-1677C8?style=flat-square&logo=docker&logoColor=white)

## Highlights

- 🟣 **Discovery** — Scheduled employer feeds and job-alert imports.
- 🟢 **Matching** — Custom profiles and evidence-based résumé tailoring.
- 🔵 **Applications** — Rehearsals, approval controls and supported form delivery.
- 🟠 **Outreach** — Gmail integration, recruiter checks and shared duplicate prevention.
- 🔒 **Privacy** — Local storage, encrypted backups and locked-by-default delivery.

## Start

Install Docker Desktop and Node.js 24, then run

~~~powershell
./setup.ps1
~~~

Open [localhost:4317](http://127.0.0.1:4317) and use the key in `vault/login`.

## Project map

~~~text
src/core/       Backend services and workflows
src/ui/         React dashboard
public/         Browser assets
database/       PostgreSQL schema
tests/          Unit tests
scripts/checks/ Integration and browser checks
docs/           Operations guide
~~~

Run `./test.ps1` after setup. See [operations](docs/operations.md) and [hiring plan](PLAN.md) for details.

Live delivery starts locked. Job alerts require Gmail authorization and existing subscriptions. Unsupported application forms require manual review.
