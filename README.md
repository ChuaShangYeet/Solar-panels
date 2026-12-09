# Solar panels: WhatsApp quotation bot, case study and website

A WhatsApp chatbot for a rooftop solar installer in Peninsular Malaysia. A customer chats in English, Malay or Chinese, gets a system sized under Solar ATAP rules and priced live from SuiteCRM, receives a PDF quotation, replies **ACCEPT**, gets an invoice and an instalment payment link, and the installation project opens in the CRM.

This repository holds the JustSimple AI case study about it, the products built for it, and their documentation.

## What's here

| Folder | What it is |
|---|---|
| [`case-study/`](case-study/) | The case study page (`index.html`), styled after the JustSimple AI case studies. Plain HTML, CSS and JavaScript: open it in a browser, no tools needed. `previous/` keeps the first version. |
| [`n8n/`](n8n/) | The n8n workflows (SQ-01 to SQ-07, plus SQ-00 Setup) as importable JSON, the Code-node sources (`*.js`) and `build.py`, which regenerates the JSON from the sources. |
| [`docs/`](docs/) | Plain-language guide to every workflow (`README.md`, `SQ-0x-*.md`), setup and deployment notes (`SETUP-AND-DEPLOY.md`), the flow diagram, the solar sizing research and two sample quotation PDFs. |
| [`console/`](console/) | **Solar Desk**, the staff console: sizing cases, live chats, quotations, catalogue, and sending engineer proposals to WhatsApp. Plain PHP 8 on Apache, no Composer packages, Docker files included. |
| [`website/`](website/) | The installer's customer website (sample brand "Bumbung Cerah Solar"): calculator, systems, quotation steps, FAQ, PDPA privacy notice. Plain HTML, CSS and JavaScript, no tools needed. |

## The system

| Part | Tool |
|---|---|
| WhatsApp connection | Baileys (`@whiskeysockets/baileys`), message pacing with baileys-antiban, QR code linking with `qrcode` |
| Bot program | Node.js, local database with sql.js |
| Staff console | PHP 8 on Apache, in Docker |
| Workflows | n8n, SQ-01 Sales Chat · SQ-02 Build & Send Quote · SQ-03 Staff Proposal Form · SQ-04 Roof Check · SQ-05 Lead Log · SQ-06 Accepted Quote → Invoice + Project · SQ-07 Payments |
| Understanding messages | DeepSeek (`deepseek-chat`). It labels messages only; prices and replies come from rules and the CRM. |
| CRM | SuiteCRM V8 REST API: products, leads, contacts, accounts, quotes, opportunities, invoices, cases, projects |
| Roof check | Google Geocoding API + Google Solar API |
| PDFs | pdfkit for quotations (in the bot); a small PDF writer inside n8n (`n8n/pdf-lib.js`) for invoices and receipts |
| Hosting | Docker on one VPS |

Built and tested with SSH/scp, the Docker CLI, the n8n CLI (`import:workflow`, `publish:workflow`, `unpublish:workflow`), Python (`build.py`), the PHP CLI (`php -l`, `php -S`), Node.js syntax checks and CRM test scripts, conversation replay scripts with fake numbers, a browser for the forms and pages, and Docker Desktop with a localhost n8n.

## Open the pages

**Case study and website:** no install needed. Open them online (GitHub Pages, updated a minute or two after each push):

- Case study: https://chuashangyeet.github.io/Solar-panels/case-study/
- Website: https://chuashangyeet.github.io/Solar-panels/website/

Or download the repository and double-click `case-study/index.html` or `website/index.html`.

**Solar Desk** needs PHP 8.1 or newer. To run it in demo mode (made-up data, nothing is read from SuiteCRM or sent on WhatsApp; sign in with `demo` / `demo`):

```
cd console
CONSOLE_MOCK=1 php -S 127.0.0.1:8080 router.php      # PowerShell: $env:CONSOLE_MOCK=1; php -S 127.0.0.1:8080 router.php
```

Rebuild and import the workflows: see [`docs/SETUP-AND-DEPLOY.md`](docs/SETUP-AND-DEPLOY.md).

## Not in this repository

- **The bot program** (`windows-bot.mjs`, `ocr-quote.mjs`, `quote-pdf.mjs`) belongs to the chatbot repository `alvinlee7730/chatbot-bot` (branch `feat/c1-ocr-quote`). The changes made for this project are described in `docs/SETUP-AND-DEPLOY.md` under "Files".
- **Secrets.** Since v2 (2026-12-08) the workflows keep their keys in 4 n8n Credentials (SQ WhatsApp Bot, SQ SuiteCRM, SQ DeepSeek, SQ Google Maps), which are never in the workflow files; see [`docs/README.md`](docs/README.md#v2-keys-settings-and-sub-workflows). The console still reads environment variables; its `.env.example` lists what it needs.
- **Live details.** In this public copy the n8n host is shown as `n8n.example.com` and the staff alert number is empty. Set your own in the n8n data table **SQ Settings** (made by the SQ-00 Setup workflow): `public_url`, `bot_url`, `crm_url`, `staff_wa` and the rest.

## Demo status

Running on a demo WhatsApp number with a demo catalogue. Product prices are placeholders, the card checkout charges nothing, and the automatic roof check needs a Google Cloud key before it measures roofs; without one, every address goes to an engineer. The sizing rules in `n8n/sq01-decide.js` (`CFG`) should be confirmed by an installer before real use.

Photographs on the case study and website are from Wikimedia Commons; titles, creators and licences are in `website/assets/credits.json` and the case study footer.
