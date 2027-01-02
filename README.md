# TaskTide

Current version: `v2.19.2`. What changed is in [RELEASENOTES.md](RELEASENOTES.md).

TaskTide is a planner for daily tasks, long-term plans and reminders. It runs in the browser, can be installed on a phone, works without a connection, and speaks English and Simplified Chinese.

<p>
  <img src="docs/images/plan.png" alt="The Plan page by day, with a boat on the water, today's tasks and the longer plans beside them" width="49%">
  <img src="docs/images/plan-night.png" alt="The same page at night, with a moon and two of five stars lit" width="49%">
</p>

<p>
  <img src="docs/images/week.png" alt="The Week page with tasks in a time grid" width="70%">
  <img src="docs/images/phone.png" alt="The Plan page on a phone at night" width="26%">
</p>

## Main features

- **Plan:** one page for today, the next months and long-term goals. A task needs only a title, and small steps can support a bigger task. The picture at the top shows how much of today is done. Clean shows the tasks first, Full shows everything at once.
- **Calendar:** Day, Week and Month, with repeating tasks and changes to single days.
- **Change tasks with AI:** describe what should change, check every change, then save. It works with any AI chat by copy and paste, or directly with your own Claude API key.
- **Import:** calendar files, and course outlines as text, PDF, CSV or Word. Export to other calendar apps.
- **Notifications:** before a task starts, and a morning and evening message when there is something to say.
- **Without a connection:** tasks and reminders can be changed offline and are sent later.
- **Undo and restore:** Undo right after deleting, and Recently deleted for an hour.
- **Day and night look:** light from 7:00 to 19:00 and dark at night, like the device, or always one of them. The text size can be changed too.
- **Several accounts and time zones:** switch accounts with one click, and tasks keep the right time when you travel.

The full list, and notes for running TaskTide, are in [docs/FEATURES.md](docs/FEATURES.md).

## How it is built

```mermaid
flowchart LR
  subgraph Device
    A[React app] <--> B[(Browser storage<br>offline changes)]
    C[Service worker<br>keeps the app, shows notifications]
  end
  A <-->|/api| D[Express server]
  D <--> E[(MongoDB)]
  D -->|Web Push| C
  D -->|own key only| F[Claude API]
```

- **Frontend:** React 18, TypeScript, Vite, MUI, FullCalendar, Day.js, React Router
- **Backend:** Node.js, Express, MongoDB with Mongoose, login by cookie, Web Push

Decisions behind it are in [docs/adr](docs/adr), and the words of the project in [CONTEXT-MAP.md](CONTEXT-MAP.md).

## Setup

You need MongoDB and Node.js 22.24 or a later 22.x. Older versions have outdated time zone rules, so notifications can come an hour early or late in some places.

Start the backend first. Create `backend/.env` with the settings below, then:

```bash
cd backend
npm install
node server.js
```

Then the frontend. During development it sends `/api` to the backend by itself:

```bash
cd frontend
npm install
npm run dev
```

### Settings

`backend/.env`:

| Name | Needed | Purpose |
|---|---|---|
| `MONGODB_URI` | yes | Address of the database |
| `JWT_SECRET` | yes | Long random text that signs the logins |
| `PORT` | no | `2676` for the setup above |
| `CORS_ORIGIN` | if the frontend has another address, and for emails | Allowed addresses, separated by commas. The first is used in links |
| `ADMIN_USERNAMES` | no | Admins, separated by commas |
| `AI_KEY_SECRET` | for users' own AI keys | 32 random bytes: `openssl rand -base64 32` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `WEB_PUSH_SUBJECT` | in production, for notifications | Keys for Web Push, and `mailto:` with a contact address |
| `RESEND_API_KEY`, `EMAIL_FROM` | for emails | Key for Resend and the sender |
| `SESSION_COOKIE_SAME_SITE`, `SESSION_COOKIE_SECURE` | no | Override the cookie settings |
| `DATASET_BACKUP_DIR` | no | Folder for backups |

`frontend/.env` is only needed when the backend has another address: `VITE_API_URL` names it. Without it the app uses `/api`.

### Putting it online

Build the frontend with `npm --prefix frontend run build` and serve `frontend/dist` over HTTPS. Update the backend before the frontend. More in [Running TaskTide](docs/FEATURES.md#running-tasktide).

## Commands

| Command | What it does |
|---|---|
| `npm test` | All tests |
| `npm --prefix frontend run lint` | Checks the code style |
| `npm --prefix frontend run build` | Checks the types and builds the app |
| `npm run backup:dataset` | Saves the data into a file, `backup:dataset:auto` does it every day |
| `npm run restore:dataset -- <file>` | **Deletes all current data** and replaces it with a backup. Needs the full path |

## Documents

| File | For |
|---|---|
| [RELEASENOTES.md](RELEASENOTES.md) | What is new, for users |
| [docs/FEATURES.md](docs/FEATURES.md) | Everything the app can do, and notes for running it |
| [DEVLOG.md](DEVLOG.md) | What changed in the code and why |
| [AGENTS.md](AGENTS.md) | Rules for working on the project |
