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
  derived from `APP_PASSCODE` before it reaches the database. Changing the passcode locks out the
  old cloud copy (devices keep theirs): clear `sb.owner` and `sb.records`, then use "Re-sync everything".
- **Database**: uses `DATABASE_URL` (a Vercel/Neon Postgres) when set; tables are created on first use.
  Without it, falls back to the Supabase project in `lib/server-sync.ts`.
- **Backup / restore**: JSON export.

## Setup (Vercel environment variables)
| Name | Value |
|---|---|
| `ANTHROPIC_API_KEY` | From console.anthropic.com → API keys |
| `APP_PASSCODE` | A long passphrase (12+ characters); enter it in the app's Settings on each device |

Then redeploy, open the app, go to Settings → enter the passcode → "Save & test".

## Local development
```
npm install
ANTHROPIC_API_KEY=... APP_PASSCODE=... npm run dev
```

## Roadmap
1. Google Calendar & Gmail connection (multiple accounts), read schedule, create on approval
2. Work integrations (Google Workspace, Slack, etc.)
