# Autonomous AI Team — Virtual Software Dev Office

A full-stack **Virtual AI Engineering Office** web application built for learning and experimenting with multi-agent software workflows. Manage a team of specialized AI engineers from a live office floor, assign individual or chained tasks, run multiple tasks concurrently in parallel, schedule recurring cron jobs, and review deliverables at a CEO Approval Desk.

## Features

- **Live Virtual Office Floor:** Organized by engineering department (*Leadership*, *Architecture*, *Engineering*, *Quality & Security*) with real-time agent desk statuses, progress meters, and live SSE telemetry.
- **Parallel Task Runner (`server/engine/taskRunner.js`):** Bounded concurrent worker pool (configurable 1–8 parallel workers) with priority ordering, live stage logs, downloadable Markdown/code deliverables, and automatic downstream dependency handoffs.
- **Automated Cron & Timed Scheduler (`server/engine/scheduler.js`):** Supports immediate execution, one-time scheduled runs, and recurring 5-field cron schedules (`*/1 * * * *`, `*/15 * * * *`, `0 9 * * *`, etc.) with pause/resume and manual trigger controls.
- **Multi-Agent Playbooks & CEO Directive Decomposition:** Drop a high-level feature goal and let the Engineering Manager automatically break it into Architect → Backend + Frontend (parallel) → Security Code Review tasks.
- **CEO Approval Desk:** Tasks flagged with human-in-the-loop review pause until you approve (unlocking downstream tasks) or request revisions with feedback.
- **Team Roster & Office Knowledge Base:** Hire custom AI agents with custom role prompts/skills and maintain shared engineering SOPs loaded automatically into runs.
- **Zero-Cost Study Mode + Optional Live Gemini API:** Works out of the box at **$0 cost** using the built-in realistic Study/Simulation engine, or optionally switch to **Live Gemini API** in Settings with a free Google AI Studio key.

## Quick Start (Local)

### Prerequisites
- Node.js 20+ (tested on Node 22)

### 1. Install dependencies
```bash
npm install
```

### 2. Run in development mode (API + Vite live reload)
```bash
npm run dev
```
- Frontend UI: `http://localhost:5173`
- Backend API: `http://localhost:3001`

### 3. Or run as a single production build
```bash
npm run build
npm start
```
Then open `http://localhost:3001`.

## Optional: Enable Live Gemini API Mode

1. Get a free API key from [Google AI Studio](https://aistudio.google.com/apikey).
2. Either open **Settings & AI Engine** inside the web app and switch to **Live Gemini API**, **or** copy `.env.example` to `.env` and set `GEMINI_API_KEY`.
3. Runtime data and API keys are stored locally inside the git-ignored `data/` folder.

## Project Structure

```text
├── server/
│   ├── index.js               # Express REST API + Server-Sent Events (SSE) stream
│   ├── store.js               # Durable atomic JSON database (data/office-db.json)
│   ├── seedData.js            # Starter Software Dev team, tasks, SOPs & playbooks
│   └── engine/
│       ├── taskRunner.js      # Concurrent parallel worker pool, dependencies & approvals
│       ├── scheduler.js       # 5-field cron parser & background scheduler tick loop
│       └── aiProvider.js      # Pluggable Study Simulation & Live Gemini API provider
└── src/
    ├── App.tsx                # Main shell, SSE subscription & theme persistence
    ├── api.ts                 # Typed REST client
    ├── types.ts               # Shared TypeScript interfaces
    ├── styles/index.css       # Architectural studio Vanilla CSS (light-dark() tokens)
    └── components/
        ├── OfficeFloor.tsx        # Visual department rooms, agent desks & live queue
        ├── TaskBoard.tsx          # 5-column Kanban Command Board
        ├── PlaybooksScheduler.tsx # Cron schedules & 1-click multi-agent pipelines
        ├── ApprovalDesk.tsx       # Human-in-the-loop CEO review & revisions
        ├── MeetingRoom.tsx        # Live team feed & sprint directive composer
        ├── TeamKnowledge.tsx      # Custom agent hiring & Engineering Knowledge Base
        └── Modals.tsx             # Native <dialog> modals (Assign, Inspector, Settings)
```
