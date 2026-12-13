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


## Assistant

An optional assistant sits in a side panel. It is off by default and is switched on per project, after a notice that says what is sent. It reads the project through tools that run in the browser and it changes nothing itself: every suggestion is a card that the project lead applies or dismisses. The client name and the comments people wrote are never sent.

Its skills are defined in `server/skills.js`, which is also where the system prompt is assembled:

| Skill | What it does |
|---|---|
| Draft the scope | Phases, processes and activities from a description or a pasted mandate. |
| Clean up the activity list | Duplicates, vague wording, activities that hide two accountabilities, wrong decision flags. |
| Explain a clash | What each entity holds on an activity and why the positions cannot stand together. |
| Propose ways to settle it | Two or three options with roles, a trade-off and a decision note each. |
| Write the decision note | The facilitator's rough reasons as one or two formal sentences. |
| Review the accountability matrix | Patterns the rule checks do not catch, with a question for the room on each. |
| Draft the operating model | Forums, decision placements and an escalation path from the agreed matrix. |
| Write the executive summary | The text that opens the Word and PowerPoint exports. |
| Translate the names | Names missing in Arabic or English, in the register of government documents. |
| Answer questions about the project | What is open, who holds what, how far the work is. |
| Explain the method | RACI, forums and escalation. Sends no project content. |

The service in `server/` relays each step of the conversation to the Claude API with the skill set and the API key. It answers only the app's address, rate limits by address, stores nothing and never logs message content. Set `ANTHROPIC_API_KEY` in the host's dashboard. The browser side is in `src/assistant/`.

Using the assistant sends project content to an AI service. Check the firm's policy on AI and client data before using it with real engagement data.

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
