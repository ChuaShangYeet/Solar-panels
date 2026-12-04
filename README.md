# Solar panels: WhatsApp quotation bot, case study and website

A WhatsApp chatbot for a rooftop solar installer in Peninsular Malaysia. A customer chats in English, Malay or Chinese, gets a system sized under Solar ATAP rules and priced live from SuiteCRM, receives a PDF quotation, replies **ACCEPT**, gets an invoice and an instalment payment link, and the installation project opens in the CRM.

This repository holds the JustSimple AI case study about it, the products built for it, and their documentation.

## What's here

| Folder | What it is |
|---|---|
| [`case-study/`](case-study/) | The case study page (`index.html`), styled after the JustSimple AI case studies. Open it in a browser; it needs no build. `previous/` keeps the first version. |
| [`n8n/`](n8n/) | The seven n8n workflows (SQ-01 to SQ-07) as importable JSON, the Code-node sources (`*.js`) and `build.py`, which regenerates the JSON from the sources. |
| [`docs/`](docs/) | Plain-language guide to every workflow (`README.md`, `SQ-0x-*.md`), setup and deployment notes (`SETUP-AND-DEPLOY.md`), the flow diagram, the solar sizing research and two sample quotation PDFs. |
| [`console/`](console/) | **Solar Desk**, the staff console: sizing cases, live chats, quotations, catalogue, and sending engineer proposals to WhatsApp. Node, no dependencies, Docker files included. |
| [`website/`](website/) | The installer's customer website (sample brand "Bumbung Cerah Solar"): calculator, systems, quotation steps, FAQ, PDPA privacy notice. Static HTML. |

## The system

| Part | Tool |
|---|---|
| WhatsApp connection | Baileys (`@whiskeysockets/baileys`), message pacing with baileys-antiban, QR code linking with `qrcode` |
| Bot program | Node.js, local database with sql.js |
| Workflows | n8n, SQ-01 Sales Chat · SQ-02 Build & Send Quote · SQ-03 Staff Proposal Form · SQ-04 Roof Check · SQ-05 Lead Log · SQ-06 Accepted Quote → Invoice + Project · SQ-07 Payments |
| Understanding messages | DeepSeek (`deepseek-chat`). It labels messages only; prices and replies come from rules and the CRM. |
| CRM | SuiteCRM V8 REST API: products, leads, contacts, accounts, quotes, opportunities, invoices, cases, projects |
| Roof check | Google Geocoding API + Google Solar API |
| PDFs | pdfkit for quotations (in the bot); a small PDF writer inside n8n (`n8n/pdf-lib.js`) for invoices and receipts |
| Hosting | Docker on one VPS |

Built and tested with SSH/scp, the Docker CLI, the n8n CLI (`import:workflow`, `publish:workflow`, `unpublish:workflow`), Python (`build.py`), Node.js syntax checks and CRM test scripts, conversation replay scripts with fake numbers, a browser for the forms and pages, and Docker Desktop with a localhost n8n.

## Run things locally

Case study and website: open `case-study/index.html` or `website/index.html` in a browser, or serve the folder:

```
npx serve case-study
```

Solar Desk in demo mode (made-up data, nothing is read from SuiteCRM or sent on WhatsApp; sign in with `demo` / `demo`):

```
cd console
CONSOLE_MOCK=1 node server.mjs        # PowerShell: $env:CONSOLE_MOCK=1; node server.mjs
```

Rebuild and import the workflows: see [`docs/SETUP-AND-DEPLOY.md`](docs/SETUP-AND-DEPLOY.md).

## Not in this repository

- **The bot program** (`windows-bot.mjs`, `ocr-quote.mjs`, `quote-pdf.mjs`) belongs to the chatbot repository `alvinlee7730/chatbot-bot` (branch `feat/c1-ocr-quote`). The changes made for this project are described in `docs/SETUP-AND-DEPLOY.md` under "Files".
- **Secrets.** Every credential is read from environment variables (`SUITECRM_*`, `N8N_FORWARD_SECRET`, `DEEPSEEK_*`, `GOOGLE_SOLAR_API_KEY`). The console's `.env.example` lists what it needs.
- **Live details.** In this public copy the n8n host is shown as `n8n.example.com` and the staff alert number is empty. Set your own in `n8n/pay-lib.js`, `n8n/sq01-check.js`, `n8n/sq04-case.js` (`CONFIG`) and rebuild.

## Demo status

Running on a demo WhatsApp number with a demo catalogue. Product prices are placeholders, the card checkout charges nothing, and the automatic roof check needs a Google Cloud key before it measures roofs; without one, every address goes to an engineer. The sizing rules in `n8n/sq01-decide.js` (`CFG`) should be confirmed by an installer before real use.

Photographs on the case study and website are from Wikimedia Commons; titles, creators and licences are in `website/assets/credits.json` and the case study footer.
