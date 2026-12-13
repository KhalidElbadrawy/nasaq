# Nasaq (نسق)

From alignment to accountability.

A governance and operating model design platform. Each entity records its position on the activities it owns, the tool shows where positions align or clash, and the result becomes a traced RACI, an operating model and a collaboration model. Arabic and English, right-to-left supported.

Status: Phases 0 to 4 are built (setup, private claim round, reveal, resolution, RACI with checks and sign-off, operating model with forums, decision rights, escalation, interactions and a one-page canvas, export to Excel, Word and PowerPoint).

Also included:

- A project overview with progress per stage and the next action.
- Light and dark themes. The toggle is in the top bar and the first visit follows the system setting.
- Full-screen presentation mode for a room screen.
- Answers from other devices without a server. The facilitator saves an invitation file per entity, the participant opens it in Nasaq, places the cards and saves an answers file, and the facilitator imports it on the Positions screen under "Collect in the room", "Use files instead". An invitation never contains another entity's answers.
- Two ways to capture positions, chosen per project at Scope. The live board is for a senior room: one activity at a time on the shared screen, and the project lead assigns R, A, C and I as the entities speak. Private positions are for a mixed room: people answer on their phones without names, the lead reads first, then reveals.
- Collection in the room by QR code, with no server. The room screen shows a code, a participant scans it, answers on their phone and shows an answers code to the lead's camera. Several people can answer for one entity, and the lead sees the spread and the written comments before the reveal.
- A room display: a second window for the big screen that follows the lead's window and shows no position before the reveal. It needs the laptop in "extend" display mode.
- A phone collector for rooms that only mirror the laptop: the lead's phone scans the answers, the lead reads there, and one code moves everything to the laptop.
- Automatic translation of short labels between Arabic and English, in the formal wording of government documents. It is on by default and can be switched off per project at Scope. While it is on, each name is typed once in the interface language and the other language is filled in. It sends only those labels (project, entity, unit and role names, phases, activity titles, forum names and purposes, escalation levels) and never the client name, positions, comments, decisions or notes. A filled name is marked Suggested until a person edits or accepts it. Switched off, both language fields are shown and nothing is sent.
- Activity lists can be pasted from Excel or loaded from an .xlsx or CSV file.
- An existing RACI matrix in Excel can be opened from the landing page as a new project, or merged into a project from Setup.
- Joint accountability: when two or more entities are Accountable on purpose, the room records it in Resolve and the row counts as agreed.

Not built: live multi-device sessions over a network (Phase 5). That needs a hosting and data residency decision first.

## Run

    npm install
    npm run dev

## Build

    npm run build

The build is one self-contained file, `dist/index.html`, that runs offline.

## Deploy

Render: `render.yaml` defines a static site that rebuilds on every push to `main`, and the translation service.

### Translation service

`server/` is a small Node service with one endpoint, `POST /translate` with `{ text, to, kind }`. It keeps the API key on the server, answers only the app's own address, limits requests per address and per day, caps a label at 300 characters, stores nothing and never logs the text. Settings are environment variables: `ANTHROPIC_API_KEY` (required, entered in the Render dashboard, never committed), `ALLOWED_ORIGINS`, `PER_MINUTE`, `PER_DAY`, `DAILY_CAP` and `TRANSLATE_MODEL`. On the free plan the service sleeps after a quiet spell and the first label then waits for it to start.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/KhalidElbadrawy/nasaq)
