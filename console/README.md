# Solar Desk: sales console for the WhatsApp solar bot

A staff web interface over **SuiteCRM** and the **WhatsApp quotation bot** (601158585878, n8n SQ-01 to SQ-04).
It reads everything live from the CRM and talks to the customer through the same bot and n8n flow, so nothing is copied or out of sync.

Built 2026-11-30 in Node; rewritten 2026-12-04 in **plain PHP 8** (no Composer packages; uses curl, json and mbstring). The browser side is unchanged.

## What staff can do

| Page | Reads from | Can do |
|---|---|---|
| **Overview** | CRM Cases + Quotes, SQ-01 chat memory, bot `/health` | See open engineer cases, WhatsApp quotes and RM quoted (30 days), active chats, system status |
| **Sizing cases** | CRM Cases `[SOLAR-SIZING] SZ-…` (made by SQ-04) | Open a case: customer, site, usage, why the bot couldn't size it, the WhatsApp conversation |
| **Case → Proposal** | CRM Products (live prices + `SPEC`) | Build the product list with dropdowns, start from the bot's own sizing, see kWp / generation / % of usage / total, and live **sizing rule checks**. **Send to customer on WhatsApp** sends the same `staff_proposal` event as the SQ-03 form, adds a Note to the CRM Case and sets it to *Pending Input*. **Close case** closes it in the CRM. |
| **WhatsApp chats** | SQ-01 static data (via the n8n API) + CRM Contacts + Quotes | Where each customer is in the flow, their details, project, the list on their screen, past quotations; **send a WhatsApp message** |
| **Quotations** | CRM `AOS_Quotes` | All `[WA]` quotes with totals, links to the chat and to SuiteCRM |
| **Catalogue** | CRM `AOS_Products` | Exactly what the bot quotes from, grouped by category, with the SPEC values |
| **Activity** | Console audit log | Who sent which proposal or message, and who closed which case |

This replaces the SQ-03 form for engineers: it adds sign-in, picks products from the CRM instead of typed part numbers, and checks the sizing rules before sending. The SQ-03 form still works.

## How it connects

```
Staff browser ──► Solar Desk (this) ──► SuiteCRM V8 API        products, cases, quotes, contacts, notes
                         │
                         ├──► n8n  /webhook/sales-chat       staff_proposal event (SQ-01 prices it and sends it)
                         ├──► n8n  /api/v1/workflows/SQ-01   live chat memory (read only, optional)
                         └──► bot  :3200/send, /health       staff WhatsApp messages, bot status
```

Both n8n and the bot check the `x-webhook-secret` header (`N8N_FORWARD_SECRET`), exactly as SQ-03 and SQ-04 do.

## Try it with demo data

```
cd console
CONSOLE_MOCK=1 php -S 127.0.0.1:8080 router.php      # PowerShell: $env:CONSOLE_MOCK=1; php -S 127.0.0.1:8080 router.php
```
Open http://localhost:8080 and sign in as **demo / demo**. All data is made up; nothing reaches the CRM or WhatsApp. Demo changes (sent proposals, closed cases) are kept in `data/mock-state.json`; delete it to start over.

## Live on vps1 (deployed 2026-11-30)

> The server still runs the **Node** version deployed on 2026-11-30. The PHP version in this folder answers every API call the same way (checked side by side in demo mode), but it has not been deployed or run against the live CRM yet. Deploying it is the same `docker compose up -d --build`; the `.env` and the audit volume carry over.

- Folder `/docker/solar-console`, container `solar-console` (healthy, restart unless-stopped), on network `admin-backend_default`.
- It listens on **127.0.0.1:8095** only (8080 was taken). Open it through a tunnel: `ssh -N -L 8095:127.0.0.1:8095 vps1`, then http://localhost:8095.
- One account, **admin**. Its password was generated on the server: `ssh vps1 "grep ^CONSOLE_USERS= /docker/solar-console/.env"`. To add staff, edit `CONSOLE_USERS` there and run `docker compose up -d`.
- The SuiteCRM values and secret were copied from `hermes-n8n-vps`. `env_file` uses `format: raw` because the CRM password contains `$`. Without it, Compose would change the password and the CRM login would fail with a 500.
- `N8N_API_KEY` is set (n8n key labelled "Solar Desk"), so the Chats page reads SQ-01's live memory. n8n 2.43 returns it as `staticData.global.sessions`. To change the key, run `set-n8n-key.ps1` from Windows. It pipes the key to `/docker/solar-console/set-n8n-key.sh`, which tests it with n8n first and changes nothing if n8n rejects it.
- To update: copy the changed files to `/docker/solar-console`, then run `docker compose up -d --build`. To remove: `docker compose down` (add `-v` to delete the audit log too).

## Deploy on vps1 (from scratch)

1. Copy this folder to the server, e.g. `scp -r console vps1:/docker/solar-console`.
2. `cp .env.example .env` and fill it in. The SuiteCRM values and `N8N_FORWARD_SECRET` are the same as in the `hermes-n8n-vps` container.
3. Optional: create an n8n API key (n8n → Settings → n8n API) and set `N8N_API_KEY`, so the Chats page works.
4. `docker compose up -d --build`
5. Open it through an SSH tunnel (`ssh -L 8080:127.0.0.1:8080 vps1`, then http://localhost:8080), or add a traefik router with HTTPS and set `COOKIE_SECURE=1`.

## Safety built in

- Staff sign in (`CONSOLE_USERS`). If `SESSION_SECRET` is empty, a random key is kept in `data/secret.key`, so sign-ins survive restarts. Wrong passwords are limited to 10 tries per 15 min per IP. Cookies are HttpOnly, SameSite=Strict and signed.
- Every write needs the `x-console` header, which blocks cross-site form posts.
- A proposal is refused if a part number isn't in the CRM. If it breaks a sizing rule, staff must confirm "Send anyway". Both are logged.
- WhatsApp sends from the console are capped at **30 an hour**, to protect the number from a WhatsApp ban.
- Every proposal, message and case closure goes to `data/audit.jsonl` (Docker volume `solar-console-data`).

## Good to know

- **Sizing rules** live in three places: `CFG` in `../n8n/sq01-decide.js` (the bot), `public/rules.js` (live checks in the browser) and `src/rules.php` (the check before sending). Change all three together. Like the bot's rules, they need an installer's approval.
- **Chat memory** keeps the last 10 messages per customer: casual chats for 30 min, contact details for 24 h, solar cases for 14 days (SQ-01's rules). The console can't show more than that.
- **Console messages bypass the bot.** SQ-01 doesn't know about them. If the customer replies, the bot answers from where the conversation was.
- **Closing a case** in the console or in SuiteCRM doesn't clear the case from SQ-01's memory, so the bot may still say the engineer is working on it. The customer typing "cancel" clears both, as before.
- **Re-sending a quote PDF** isn't supported. The PDF lives as a Note in SuiteCRM, and SuiteCRM's V8 API doesn't reliably return the file. Open it from the Quotations page link.
- **Catalogue and lists** read at most 100 records (same limit as the bot). Add paging past that.
- **Live read check (2026-11-30, read only, from inside `hermes-n8n-vps`):** SuiteCRM login, 64 products (14 with SPEC), 3 sizing cases, 13 quotes (7 `[WA]`), contacts and bot health all read correctly. SuiteCRM V8 returns dates as ISO with an offset (`2026-11-30T01:43:00+00:00`); both that and the older `YYYY-MM-DD HH:MM:SS` are handled. Quotes don't return the contact's name, so it's looked up from Contacts. The write paths (send a proposal or message, close a case) are tested only in demo mode.

## Files

- `src/app.php`: sign-in, API routes, rate limits, audit log · `public/api.php`: the front controller that loads it
- `src/live.php`: SuiteCRM, n8n and bot connectors (curl) · `src/mock.php`: demo data · `src/shape.php`: record parsing · `src/rules.php`: sizing rules
- `public/`: the web interface (`index.html`, `app.js`, `style.css`, `rules.js`)
- `router.php`: routing for PHP's built-in server during development
- `Dockerfile` (php:8.3-apache), `docker/apache.conf`, `docker-compose.yml`, `.env.example`
- Files the console writes in `data/`: `audit.jsonl`, `secret.key`, `ratelimit.json`, `products-cache.json`, and in live mode `crm-token.json` and `crm-users.json` (caches)
