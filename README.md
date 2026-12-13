# Nasaq (نسق)

From alignment to accountability.

A governance and operating model design platform. Each entity records its position on the activities it owns, the tool shows where positions align or clash, and the result becomes a traced RACI, an operating model and a collaboration model. Arabic and English, right-to-left supported.

Status: Phases 0 to 4 are built (setup, private claim round, reveal, resolution, RACI with checks and sign-off, operating model with forums, decision rights, escalation, interactions and a one-page canvas, export to Excel, Word and PowerPoint).

Also included:

- A project overview with progress per stage and the next action.
- Light and dark themes. The toggle is in the top bar and the first visit follows the system setting.
- Full-screen presentation mode for a room screen.
- Answers from other devices without a server. The facilitator saves an invitation file per entity, the participant opens it in Nasaq, places the cards and saves an answers file, and the facilitator imports it on the Positions screen under "Collect in the room", "Use files instead". An invitation never contains another entity's answers.
- The project lead chooses at Scope how far the project goes: positions only, accountability (RACI), or the full operating model. Steps past that level are hidden, not deleted, and the level can be changed at any time. A project that stops at positions exports a positions record to Excel.
- Two ways to capture positions, chosen per project at Scope. The live board is for a senior room: one activity at a time on the shared screen, and the project lead assigns R, A, C and I as the entities speak. Private positions are for a mixed room: people answer on their phones without names, the lead reads first, then reveals.
- Collection in the room by QR code, with no server. The room screen shows a code, a participant scans it, answers on their phone and shows an answers code to the lead's camera. Several people can answer for one entity, and the lead sees the spread and the written comments before the reveal.
- A room display: a second window for the big screen that follows the lead's window and shows no position before the reveal. It needs the laptop in "extend" display mode.
- A phone collector for rooms that only mirror the laptop: the lead's phone scans the answers, the lead reads there, and one code moves everything to the laptop.
- Activity lists can be pasted from Excel or loaded from an .xlsx or CSV file. Columns are phase, process (optional), activity, decision. A phase or process name that is not in the project yet is created.
- Processes are an optional level between phase and activity. They group the activity list, the live board, the matrix (with a filter) and the exports.
- An activity can be added in the middle of a session from the live board or the Decisions screen. It lands right after the one being discussed. The same dialog can create a new phase or a new process on the spot.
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

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/KhalidElbadrawy/nasaq)
