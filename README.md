# Nasaq (نسق)

From alignment to accountability.

A governance and operating model design platform. Each entity records its position on the activities it owns, the tool shows where positions align or clash, and the result becomes a traced RACI, an operating model and a collaboration model. Arabic and English, right-to-left supported.

Status: Phases 0 to 4 are built (setup, private claim round, reveal, resolution, RACI with checks and sign-off, operating model with forums, decision rights, escalation, interactions and a one-page canvas, export to Excel, Word and PowerPoint).

Also included:

- A project overview with progress per stage and the next action.
- Light and dark themes. The toggle is in the top bar and the first visit follows the system setting.
- Full-screen presentation mode for a room screen.
- Answers from other devices without a server. The facilitator saves an invitation file per entity, the participant opens it in Nasaq, places the cards and saves an answers file, and the facilitator imports it on the Private claim screen under "Other devices". An invitation never contains another entity's answers.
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

Render: `render.yaml` defines a static site that rebuilds on every push to `main`.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/KhalidElbadrawy/madar)
