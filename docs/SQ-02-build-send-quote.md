# SQ-02 Build & Send Quote

**n8n ID:** `SALESQ02QUOTE001` · **Trigger:** *Called by SQ-01* (Execute Workflow) · **Started by:** SQ-01, once all customer details are collected

New to n8n? Read [README.md](README.md) first.

## What it does

It's the paperwork department. SQ-01 says "this customer wants a quotation for these items". SQ-02 then:

1. finds the customer in SuiteCRM, or creates them,
2. creates the quotation in SuiteCRM and makes the PDF,
3. saves the PDF in the CRM, attached to the quotation,
4. sends the PDF to the customer on WhatsApp.

It doesn't chat. It does one job and finishes.

## What it receives

SQ-01 sends one package like this:

```json
{
  "phone": "60123456789",
  "lang": "en",
  "bot_url": "http://chatbot-bot-solar-quote-1:3200",
  "customer": { "name": "Ali Bin Ahmad", "phone": "0123456789", "email": "ali@…", "address": "12 Jalan…" },
  "items": [ { "product_id": "…", "name": "Solar Panel 620W", "qty": 12 } ]
}
```

Scenario 1 (one product) sends `product` + `qty` instead of `items`. Scenario 2 (a solar list) sends `items`, up to 50 lines.

## The journey, node by node

Example: Ali confirmed his details for **12 × Solar Panel 620W**.

### Part 1: check and find the customer

| # | Node | Type | What it does |
|---|---|---|---|
| 1 | **Called by SQ-01** | When Executed by Another Workflow | The front door. SQ-01 doesn't wait for it, so the customer isn't kept waiting while the PDF is made. Then *Settings → Config* read the SQ Settings table. |
| 2 | **Check & Prepare** | Code | Checks that a name, phone and at least one item exist, and that the bot address looks right. If anything fails, it returns nothing and **the workflow just stops**. It also splits "Ali Bin Ahmad" into first name "Ali" and last name "Bin Ahmad" for the CRM. |
| 3 | **CRM Token** | HTTP Request | Logs in to SuiteCRM (the same visitor badge as in SQ-01). |
| 4 | **Find Contact** | HTTP Request | Searches CRM Contacts for this **mobile number**. Is Ali already a customer? |
| 5 | **Contact Found?** | IF | **True:** use the existing contact. **False:** go to Create Contact. |
| 6 | **Create Contact** | HTTP Request | Creates a new CRM Contact with name, mobile, email and address, and the note "Created by the WhatsApp quotation bot". |

Both paths join again at the next node. This is a common n8n pattern: an IF splits the road, then both branches lead to the same node.

### Part 2: build the quotation

| # | Node | Type | What it does |
|---|---|---|---|
| 7 | **Quote Payload** | Code | Picks the contact ID, from Find Contact or Create Contact depending on which ran, and packs the order for the bot. Quotes made here get the title prefix `[WA]`. |
| 8 | **Build Quote** | HTTP Request | Calls the WhatsApp bot's `/quote/build`. **The bot does the heavy lifting:** it creates the CRM Quote with line items, links it to Ali's contact and address, and draws the PDF with a "Bill To" block. It returns the reference number (e.g. `Q-20261127-0211-OGP2`), the total and the PDF. It may take up to 2 minutes. |
| 9 | **Captions** | Code | Writes the WhatsApp text in the customer's language, e.g. "Here is your quotation (Ref Q-…, total RM8,400.00). If you are happy with it, reply ACCEPT to confirm and receive your invoice…", plus a sorry message in case it failed, and the file name `Quotation-Q-….pdf`. |
| 9a | **Sales Records** | Code | Builds the sales pipeline around the new quote: finds or creates the **Account** (the company, or the person for a home), links the Contact to it, creates an **Opportunity** for the quote total at **65% "Proposal/Price Quote"** with **Weighted Amount (RM)** = total × 65%, closing in 30 days, links the Quote to both, and marks this WhatsApp number's **Lead as Converted**. If anything fails here the PDF is still sent; the reason shows in this node's output. Change the % and days at the top of `sq02-sales.js`. |

### Part 3: save and send

| # | Node | Type | What it does |
|---|---|---|---|
| 10 | **Quote OK?** | IF | Did the bot return a PDF? |
| 11 | **Attach PDF to CRM** | HTTP Request | *(true)* Creates a CRM **Note** holding the PDF, attached to the Quote and the Contact, so sales staff can open it inside SuiteCRM. |
| 12 | **Send PDF** | HTTP Request | Sends the PDF with the caption to the customer on WhatsApp. |
| 13 | **Send Apology** | HTTP Request | *(false)* Sends "Sorry, I could not generate your quotation right now… reply 'agent'". |

## Where to find the result in SuiteCRM

Each new quote is assigned to SuiteCRM user **Yeet** by the **Assign Quote** step, which runs after Captions. If it fails, the PDF is still sent. Change the user with `assignee_id` in the SQ Settings table.

- **Quotes** module: a quote named `[WA] Q-2026…`, with its line items and the Bill To details.
- On that quote, under **History / Notes**: the PDF file.
- **Contacts** module: the customer, created on their first quote.
- **Accounts** module: the company (or the home customer's name).
- **Opportunities** module: one per quotation, with amount and probability. This is the forecast.
- **Leads** module: the customer's Lead, now **Converted**, pointing at the Account, Contact and Opportunity.

## Good to know

- The customer is matched by **mobile number only**. If someone quotes again with the same number but a different name, the **existing** contact is reused.
- **Prices come from the CRM** at the moment the quote is built, not from what the chat showed earlier.
- Quantity discounts (`OCR_TIERS`: 5% from 100 units, 10% from 500) appear in the PDF but are not mentioned in the chat.

## What you can safely change

| To change… | Go to |
|---|---|
| The caption or the apology text | **Captions** node (`en` / `ms` / `zh`) |
| The `[WA]` prefix on quote titles | **Quote Payload**, `title_prefix` (format `[ABC]`, capital letters/digits only) |
| PDF layout | Not in n8n. It's in the bot's `quote-pdf.mjs` on the VPS. |

Source files: `../n8n/sq02-check.js`, `sq02-payload.js`, `sq02-captions.js`.
