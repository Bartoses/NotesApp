# SB · Sean Brain

A personal notes app that organizes itself. Type or dictate anything; SB files it into
projects, pulls out to-dos, follow-ups (by person), ideas, decisions and dates, and
suggests calendar events and emails that you approve.

## Features (v1)
- **Capture**: typing or dictation (browser speech-to-text). Notes save on the device first.
- **Offline**: installable web app (PWA). Notes save offline and are organized when you reconnect.
- **AI organizing**: Claude reads each note, matches it to existing projects or creates new
  ones (flagged *New* for review), and extracts action items, follow-ups, ideas, decisions,
  questions and events with priorities and due dates.
- **Views**: Today, Projects (rename / merge / delete), People, Review queue, Ask your brain (chat).
- **Approval first**: calendar events open pre-filled in Google Calendar or as an .ics file for
  Apple Calendar; emails open as drafts. Nothing is sent automatically.
- **Secret scrubbing**: API keys, tokens and passwords are removed before a note is saved or sent anywhere.
- **Apple Notes import**: Markdown/HTML/TXT files (Exporter app on Mac) or pasted notes separated by `---`.
- **Sync**: enter the same passcode on each device. Data is encrypted on the SB server with a key
  derived from `SB_SECRET` before it reaches the database. The passcode can be changed at any time;
  changing `SB_SECRET` makes the cloud copy unreadable.
- **Sign-in**: wrong guesses from unknown devices share a budget of 20, then new devices are locked
  out until a signed-in device allows them (Settings) or `APP_PASSCODE` is changed.
- **Live themes**: projects, people and work/personal are matched on the device while a note is written
  (`lib/live.ts`); tap to keep or remove. The AI finalizes after saving and never drops what was picked by hand.
- **Siri notes**: an iPhone shortcut posts dictated text to `/api/capture` with a key that can only add notes
- **Copy for AI / Cursor**: copy filtered notes as text, or let Cursor read work notes through `/api/mcp` (MCP) with its own key, and add or change work to-dos if that is switched on; personal notes and anything from email are never included in the connection
  (Settings creates it). The note is stored first, then organized on the server.
- **My pages**: one-line cards from other pages, read by the server from a mailbox (`HOME_CARDS_URL`, `HOME_CARDS_ANON_KEY`).
  A row each on Today and larger on their own screen, marked *New* when they changed since the last look.
  Cards are validated in `lib/cards.ts`, cached per device, and never synced, backed up or sent to the AI.
- **Days off**: an out-of-office event in the main calendar, or one titled with the user's name and OOO, keeps work out of Today, the morning brief and Heads up (`offWork` in `lib/google.ts`)
- **Today**: the day's calendar in a small box, the top three things to do now with the full list by reason behind them, then a short checklist; on weekdays family and home things are listed under *This evening*
- **My week / Someday**: the next 7 days (events, dated to-dos, and times SB suggests keeping, `lib/server-week.ts`), and to-dos set aside plus ideas (`components/Later.tsx`)
- **Side menu**: every place, and the busiest projects under Work and Personal with a circle for how much is done; beside the page on a laptop (folds to icons), a drawer on a phone (`components/Menu.tsx`)
- **About me**: ten short questions, answered by typing or talking, plus facts SB notices and the owner approves; stored encrypted and never part of Copy for AI or the Cursor connection
- **Heads up**: once a day the server looks across notes, to-dos, calendar, email previews, snow and About me, and points out at most three things (`/api/heads`, `lib/server-heads.ts`); page cards are never sent to the AI
- **Morning brief**: web push at 7am local time (hourly Vercel cron, needs `CRON_SECRET`).
- **Whole emails**: Ask searches and opens Gmail conversations, per account, with codes and links taken out (`lib/server-mail.ts`)
- **Google Drive**: Ask searches and reads any file in the connected Drives (`lib/server-drive.ts`), and drafts documents that are saved only on approval
- **Google**: read-only Calendar (14 days) and Gmail (primary inbox, 7 days) for several accounts.
  Refresh tokens are stored encrypted.
- **Database**: uses `DATABASE_URL` (a Vercel/Neon Postgres) when set; tables are created on first use.
- **Backup / restore**: JSON export.

## Setup (Vercel environment variables)
| Name | Value |
|---|---|
| `ANTHROPIC_API_KEY` | From console.anthropic.com → API keys |
| `APP_PASSCODE` | Passphrase; enter it in the app's Settings on each device |
| `CRON_SECRET` | Long random value; Vercel sends it when starting the morning brief |
| `SB_SECRET` | Long random value (`openssl rand -hex 32`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | OAuth web client; redirect `https://<app>/api/google/callback` |

Then redeploy, open the app, go to Settings → enter the passcode → "Save & test".

## Local development
```
npm install
ANTHROPIC_API_KEY=... APP_PASSCODE=... npm run dev
```

## Tests
```
npm run build && npm test          # everything
tests/run.sh sync home             # only these suites
```
They drive a real browser against a local copy of SB, with stand-ins for the AI, Google, push, weather and page cards.
They need Playwright with Chromium, and PostgreSQL installed. Everything in them is made up; keep it that way, this repository may be public.

## Roadmap
1. Create calendar events and email drafts directly, on approval
2. Work integrations (Google Workspace, Slack, etc.)
