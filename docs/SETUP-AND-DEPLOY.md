# WhatsApp → n8n solar quotation flow

Built 2026-11-27. The customer chats in plain English, Malay or Chinese → gets live CRM prices → asks for a quotation → gives name, phone, email and address in any order → receives the PDF on WhatsApp. The quote, the contact and the PDF are saved in SuiteCRM.

## What runs where

> **v2 (2026-12-08)** is in `n8n/`: keys in n8n Credentials, client settings in the SQ Settings data table (made by SQ-00 Setup), workflows calling each other with Execute Workflow ([README.md](README.md#v2-keys-settings-and-sub-workflows)). The live server runs v2 since 2026-12-08 (full flow tested with a fake number). v1 is in this repository's git history.

| Piece | Where | Notes |
|---|---|---|
| WhatsApp number | **601158585878**: tenant `solar-quote` (user id 6), container `chatbot-bot-solar-quote-1` | Env `N8N_CHAT_URL` sends every 1:1 text and voice message to n8n. The demo number 60102564155 (`quote-demo-bot`) was switched back to normal replies. |
| SQ-01 Sales Chat | n8n `SALESQ01CHAT0001`, webhook `/webhook/sales-chat` | CRM catalogue → DeepSeek understands the message → state machine → reply |
| SQ-02 Build & Send Quote | n8n `SALESQ02QUOTE001`, called by SQ-01 (v1 used webhook `/webhook/sales-quote-build`) | Find/create CRM Contact → bot `/quote/build` → attach PDF as a CRM Note → send PDF |
| SQ-03 Staff Solar Proposal Form | n8n `SALESQ03STAFF001`, form `https://n8n.example.com/form/solar-proposal` | Staff enter the case no. and `PART-NUMBER x QTY` lines → SQ-01 prices them and sends them to the customer |
| SQ-04 Roof Check & Staff Hand-off | n8n `SALESQ04ROOF0001`, called by SQ-01 (v1 used webhook `/webhook/sales-roof-check`) | Address → Google Geocoding + Solar API (v2: `roof_check` = `on` + credential SQ Google Maps; **off for now**) → else a SuiteCRM Case `[SOLAR-SIZING] SZ-xxxxxx` for staff (+ optional staff WhatsApp: `staff_wa` in SQ Settings) |
| Chat state | SQ-01 workflow static data | Casual chats reset after 30 min of silence; contact details kept 24 h; solar proposals and staff cases kept 14 days |
| Products | SuiteCRM `AOS_Products` | Scenario 1 demo: 450W RM480, 550W RM620, 5kW inverter RM4,800. Scenario 2 demo catalogue: 14 `SOLAR-*` items with a `SPEC {...}` line in the description (panel, inverters, hybrid, battery, mounting per roof type, protection kits, installation per kWp). **All prices are placeholders.** |

## Scenario 2: solar project (demo)

> **Assignment (2026-11-30):** every new `[SOLAR-SIZING]` Case (SQ-04) and `[WA]` Quote (SQ-02 "Assign Quote" step) is assigned to SuiteCRM user **Yeet** (login `ChuaYeet`, id `585e65e5-…`). Change or switch it off with `ASSIGNEE_ID` in `n8n/build.py`, then re-import SQ-02 and SQ-04. Contacts are not assigned. Records from before this date stay unassigned.

- **Conversation:** "I want solar for my house" → the bot asks project type, monthly bill/kWh, roof area **or** address, roof type, phase and battery. It accepts them in any order and asks only for what's missing.
- **Sizing:** fixed rules in `sq01-decide.js` (`CFG`), from `solar-project-research.md` §4:
  - 105 kWh per kWp per month
  - Solar ATAP caps: 12 panels single-phase, 32 three-phase
  - roof cap = area ÷ (2.69 m² × 1.25)
  - inverter kWac ≥ kWp ÷ 1.5
  - battery forces a hybrid inverter
  - mounting kits follow the panel count
  - installation per kWp

  **These rules need an installer's approval.**
- **Customisation:** "make it 10 panels", "add a battery", "use Huawei" → the AI turns these into list changes, the rules are re-checked, and the bot sends the new list and asks "OK? quotation?".
- **Address path:** the bot runs the automatic roof check (SQ-04). With no Google key, or an untrustworthy result (not a precise address, implausible area, shared terrace roof), it creates a CRM Case and tells the customer the engineer will reply in 1–2 working days. Staff answer through the SQ-03 form.
- **Quotation:** the whole list goes to `/quote/build` as multiple lines. The PDF shows every line, and decimal quantities (e.g. 6.2 kWp of installation) are supported.
- **To enable the automatic roof check:**
  1. Create a Google Cloud API key with the Geocoding API and Solar API enabled.
  2. Add it as `GOOGLE_SOLAR_API_KEY` to the `hermes-n8n-vps` container environment.
  3. Recreate the container.

## Deploying n8n changes: wait before testing

After `publish:workflow` and `docker restart hermes-n8n-vps`, wait **about 45 s** before sending test messages. Earlier runs right after the restart still used the previous workflow version. Check `execution_entity.workflowVersionId` if in doubt.

## Files

- `console/`: **Solar Desk**, the staff web console (2026-11-30). It shows CRM cases, quotes, products and live chats, sends engineer proposals and WhatsApp messages, and checks sizing rules. See `console/README.md`.
- `bot/`: the 3 changed bot files, as deployed to `/docker/chatbot-code/`. `windows-bot.mjs` also forwards photos and PDFs (the electricity bill) to n8n with the text read by Google Vision / pdf-extract (2026-12-07; backup on vps1: `windows-bot.mjs.bak-20261207-bill`). `vps-original/` holds the previous versions.
  - `windows-bot.mjs`: `N8N_CHAT_URL` / `N8N_CHAT_NUMBERS` routing with a per-customer queue (after the guard, rate limit and breaker checks). `/send` accepts an optional `jid`. `/quote/build` accepts `customer`, `items[].product_id` and `title_prefix`.
  - `ocr-quote.mjs`: `buildQuote` links the CRM Quote to the contact and address and pins an exact product id. If every product on the quote has the same CRM currency (e.g. Ringgit Malaysia), the quote, its line group and its lines get that `currency_id`. Products with no currency keep the CRM default, as before.
  - `quote-pdf.mjs`: adds a "Bill To" block.
- `n8n/`: Code-node sources (`*.js`) plus `build.py`, which generates the two importable workflow JSON files.

**These changes are only on the VPS and in this folder.** Commit `bot/*.mjs` to `alvinlee7730/chatbot-bot` (branch `feat/c1-ocr-quote`), or the next `sync-vps.sh --apply` will overwrite them.

## Change and redeploy the n8n flows

```
python n8n/build.py
scp n8n/sq0*.json vps1:/tmp/
ssh vps1 "for f in sq01-sales-chat sq02-build-send-quote; do docker cp /tmp/$f.json hermes-n8n-vps:/tmp/; docker exec hermes-n8n-vps n8n import:workflow --input=/tmp/$f.json; done; docker exec hermes-n8n-vps n8n publish:workflow --id=SALESQ01CHAT0001; docker exec hermes-n8n-vps n8n publish:workflow --id=SALESQ02QUOTE001; docker restart hermes-n8n-vps"
```
Small text edits can also be made directly in the n8n editor (n8n.example.com).

## Bot service setup (solar-quote)

When the admin panel created `solar-quote` (2026-11-27), it added the service **without** the per-file `/docker/chatbot-code/*.mjs` mounts, so the bot ran the old code baked into the image. I copied the 28 mount lines from `quote-demo` by hand and added `N8N_CHAT_URL`. New tenants will hit the same gap until provisioning is fixed (the RUNBOOK expects the admin container to mount `/docker/chatbot-code`). The n8n target is `BOT_URL` in `n8n/sq01-check.js`.

## Limit to test numbers

In `/docker/chatbot-bot/docker-compose.yml`, service `solar-quote`, set `N8N_CHAT_NUMBERS: '60123456789,60198765432'`, then run `docker compose up -d --no-deps solar-quote` followed by `docker restart chatbot-bot-solar-quote-1`. The restart is needed because a fresh container needs a second start for the guard to initialise. An empty value means every customer.

## Rollback

1. In the `solar-quote` service, delete the `N8N_CHAT_URL` and `N8N_CHAT_NUMBERS` lines, then run `docker compose up -d --no-deps solar-quote`. A backup is in `docker-compose.yml.bak-solar-quote-*`.
2. Optionally restore the code: `tar xzf /root/pre-n8n-sales-20261127-020026.tgz -C /` and restart the bots.
3. `n8n unpublish:workflow --id=SALESQ01CHAT0001` (and SQ02), then restart n8n.

## Test data left in SuiteCRM (safe to delete)

- Contact **TEST n8n Demo** (`86b04874-0c38-4a13-963b-e6b9c0d57856`)
- Quote **[WA] Q-20261127-0211-OGP2** (#42, RM7,440), with its PDF note `80ff07f2-…`

## Known limits

- The catalogue is read with `page[size]=100`, both here and in the bot's `buildQuote`. Past 100 products, add paging or a name filter.
- One product per quotation, matching the scenario. Multi-item quotes would need `product_ids` + `qty` per line.
- Quantity discounts (`OCR_TIERS`, default 5% at ≥100 and 10% at ≥500) apply in the PDF but are not mentioned in the chat price.
- "agent" only replies that sales will answer in business hours. Nobody is notified, but the chat is visible in the admin panel's message log.
- `/app/data` (guard database, rate-limit state) is not on a volume for provisioned tenants, so it resets when the container is recreated. This was already the case before this change.
