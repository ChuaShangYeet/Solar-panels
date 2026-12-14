# SQ-01 Sales Chat

**n8n ID:** `SALESQ01CHAT0001` · **Triggers:** webhook `/webhook/sales-chat` (the WhatsApp bot, every customer message) and *Called by Other Workflows* (events from SQ-03, SQ-04, SQ-06 and SQ-07)

> **v2 (2026-12-08):** keys are in n8n **Credentials** and the client settings in the **SQ Settings** data table; the workflows call each other with **Execute Workflow**. See [README.md](README.md#v2-keys-settings-and-sub-workflows). vps1 runs v2 since 2026-12-08.

New to n8n? Read [README.md](README.md) first.

## What it does

It's the brain of the sales chat. For every message it:

1. loads the live product list and prices from SuiteCRM,
2. asks the AI (DeepSeek) **what the customer means**,
3. decides the reply from fixed rules and the CRM prices,
4. sends the reply on WhatsApp,
5. starts SQ-02 (quotation), SQ-06 (customer accepted the quotation) or SQ-04 (roof check) when needed.

**The AI never writes the reply and never decides prices.** It only labels the message, for example "price question about the 550 W panel". The reply wording and numbers come from templates, the CRM and the sizing rules.

## The story of one message

A customer types **"How much for a solar panel?"**

### Part 1: receive and check

| # | Node | Type | What it does |
|---|---|---|---|
| 1 | **WhatsApp In** | Webhook | The front door. The bot forwards every customer message here and waits for the workflow to finish, so one customer's messages are handled in order. n8n itself rejects calls without the bot's secret (credential **SQ WhatsApp Bot**). |
| 1b | **Called by Other Workflows** | When Executed by Another Workflow | The side door for events from SQ-03, SQ-04, SQ-06 and SQ-07. |
| 1c | **Settings → Config** | Data table + Code | Reads the SQ Settings table (bot address, CRM address, payment link address, DeepSeek model). |
| 2 | **Check & Normalize** | Code | Tidies the phone number and text and drops duplicates. Events are only accepted from the side door, so nobody can fake one through the webhook. |
| 2b | **CRM Cache → Refresh CRM?** | Code + IF | The CRM login and the product list are kept in the workflow's memory for **10 minutes**. Only when they're older (or `crm_url` changed) does the run go through the next two nodes; otherwise it skips them (saves about 0.6 s). |
| 3 | **CRM Token** | HTTP Request | Logs in to SuiteCRM (credential **SQ SuiteCRM**) and gets a temporary key, like a visitor badge. At most every 10 minutes. |
| 4 | **CRM Products** | HTTP Request | Downloads the live product list with prices. A price changed in the CRM is used **within 10 minutes**. |
| 5 | **Build AI Prompt** | Code | Saves the fresh login and product list in the cache, opens this customer's **conversation memory** (which step they're at), and writes the AI instructions with the product list and recent messages. Its **quick reader** answers short, clear replies itself, so they skip the AI (see below). |

### Part 2: understand and decide

| # | Node | Type | What it does |
|---|---|---|---|
| 6 | **Customer Message?** | IF | Customer typing → **true** → the AI. Internal event from SQ-03/SQ-04, or a reply the quick reader already understood → **false** → skip the AI. |
| 7 | **AI Understand** | HTTP Request | Sends the message to DeepSeek (credential **SQ DeepSeek**), which returns structured data such as `{ intent: "price_inquiry", products: [...], lang: "en" }`. |
| 8 | **Decide Reply** | Code | **The main brain.** It combines the AI's label, the conversation memory and the CRM prices, picks the next step, and writes the reply in English, Malay or Chinese. The solar sizing calculator is here too. It saves the updated memory. |

**Quick reader (skips the AI, about 2 s faster).** Only exact answers to the question the bot just asked:

| Chat step | Replies read without the AI |
|---|---|
| any | `cancel`, `batal`, `取消`, `start over` |
| asked "Would you like a quotation?" / "Are you OK with this list?" | yes, ok, sure, boleh, setuju, 好, 可以 … → yes; no, no thanks, tak, tidak, 不用 … → no |
| quotation sent | yes, ok, `ACCEPT`, terima, 接受 → accept |
| list of numbered options | `2`, `option 2` (a number on the list) |
| asked for the kWh | `620`, `1,250 kWh` |
| choosing how to pay | `full`, `6`, `12 months`, `ansuran 9 bulan`, `分12期` |
| details form sent | the form sent back, every line `Label: value` (English, Malay or Chinese labels; the address may run onto the next lines) |

Anything else, or a value that looks wrong (a phone without enough digits, an email without @, a question mark), still goes to the AI. Decide Reply's `debug.quick` shows which runs used it.

Here Decide Reply writes:
> Here are the prices: 1) Solar Panel 550W – RM620.00 2) Solar Panel 620W – RM700.00. Would you like a quotation?

### Part 3: reply and hand off

| # | Node | Type | What it does |
|---|---|---|---|
| 9 | **Has Message?** | IF | Is there something to send? "No" happens, for example, when the staff form used an unknown case number; the error goes back to the form instead. |
| 10 | **Send Reply** | HTTP Request | Asks the bot (`POST /send`) to send the reply. When an event brings a PDF (invoice or receipt), the reply is sent as that PDF with the text as its caption. |
| 10a | **Save to CRM Lead (SQ-05)** | Execute Workflow | Sends the customer's message, the reply and the details collected so far to [SQ-05](SQ-05-lead-log.md), which saves them on the customer's CRM Lead. It waits for SQ-05, so the Lead exists before a quotation is started. |
| 11 | **Quote Requested?** | IF | Did this message finish a quotation request (name, phone, email and address all collected)? |
| 12 | **Start Quote (SQ-02)** | Execute Workflow | Hands the job to [SQ-02](SQ-02-build-send-quote.md). |
| 12a | **Accept Requested?** | IF | Did the customer accept the quotation ("ACCEPT")? |
| 12b | **Start Accept (SQ-06)** | Execute Workflow | Hands over to [SQ-06](SQ-06-accepted-quote.md), which makes the invoice and sends it with the payment options. |
| 13 | **Roof Check Requested?** | IF | Did the customer give an address instead of a roof size? |
| 14 | **Start Roof Check (SQ-04)** | Execute Workflow | Hands the address to [SQ-04](SQ-04-roof-check.md). |
| 15 | **Close CRM Case?** | IF | Did the customer type "cancel" while an engineer case was open? |
| 16 | **Find CRM Case** | HTTP Request | Looks up that SuiteCRM Case by its exact name, `[SOLAR-SIZING] SZ-xxxxxx +<phone>`. |
| 17 | **Case Still Open?** | IF | Skips the close if staff already closed it. |
| 18 | **Close CRM Case** | HTTP Request | Sets the Case to **Closed** with the resolution "Customer cancelled the request on WhatsApp", so staff don't work on it. |
| 19 | **Done** | No Operation | An end point that does nothing. |

SQ-02 and SQ-04 run **separately**, so the customer sees "Preparing your quotation…" straight away while the slow work happens in the background.

## How it remembers a conversation

n8n normally forgets everything between executions. SQ-01 keeps a small notebook called **workflow static data**, with one page per phone number. Each page holds:

- the current step,
- the product asked about,
- the solar list,
- name, company, phone, email and address.

That's how a reply like "Yes please" makes sense: the notebook says the last question was "Would you like a quotation?".

How long things are kept:
- Casual chat resets after **30 minutes** of silence.
- Contact details are kept **24 hours**.
- Solar proposals, staff case numbers, sent quotations and payment choices are kept **14 days**.

## Solar questions answered one at a time

The bot asks 6 questions, but only 3 are needed to size a system: the monthly bill (or kWh), the roof area (or address) and the roof type. Project type, phase and battery are optional; it assumes single phase and no battery if they're not given.

If the customer answers only optional questions, for example "Home", the bot confirms them and asks only for what's still needed:
> Thanks, noted: home. To size your system I still need your average monthly TNB bill (RM) or kWh used, the roof area for the panels (or the property address so I can check it) and the roof type…

## Electricity bill (required before any quotation)

The customer can send a **photo or PDF** of their electricity bill: TNB, SESB (Sabah) or SEB (Sarawak).

1. The WhatsApp bot reads the text from the file (Google Vision for photos, pdf-extract for PDFs) and sends the text and the file to SQ-01.
2. The AI picks out the provider, account no., name, premises address, bill date and period, tariff and **kWh used**. It ignores meter readings and the usage-history chart.
3. The bot confirms what it read:
   > Thanks, I've read your TNB bill:
   > • Account no.: 2200 4417 8823 · • Tariff: Domestik · • Usage: 620 kWh · • Bill period: 2026-10-04 to 2026-11-03 · • Premises: 12 JALAN BUKIT…
   > If anything is wrong, just tell me the right value.
4. The values are used straight away:
   - the **kWh** sizes the solar system. A two-month bill (45 to 70 days, common for SESB/SEB) is converted to per month, and the proposal says "Usage from your electricity bill: N kWh/month";
   - the **tariff** sets the project type (Domestik → home, Komersial/B/C1/C2 → shop, Industri/D/E → factory) if the customer hasn't said;
   - the **premises address** is used for the roof check if no roof area was given.
5. SQ-05 saves the details and the file as a Note on the customer's CRM Lead. Only the kWh is kept, not the RM amounts.

**No quotation without a bill.** When the customer asks for a quotation (one product, several products or a solar system) and hasn't sent a bill yet, the bot asks for it first. Prices and browsing stay free. Once the bill arrives, the bot carries on: the details form for a product quotation, or the proposal sized again from the real kWh for a solar system.

| Situation | Bot reply |
|---|---|
| The photo isn't a bill | "That does not look like an electricity bill…" |
| Nothing could be read (blurry photo) | "Sorry, I could not read that file. Please send a clearer photo…" |
| A bill, but the kWh can't be read | Shows what it read, then asks the customer to type the kWh. That typed number is used and saved. |
| Page 2 of the same bill | Merged with page 1 (same day and account). |

The bill details stay in the conversation memory for 24 hours (14 days during a proposal or quotation). The text read from the photo is not saved in the chat log or on the Lead.

## Several products at once

A price list shows every product of the type asked for (up to 10). The customer can pick several in one message, each with its own quantity: "5 of 1, 2 and 4" or "2 Huawei and 3 Solis". The bot replies with the list, each line's total (with the bulk discount) and the grand total. The customer can still change it ("make the first one 3", "remove the Solis", "add 4 of the 15kW one"). "Yes" then collects the contact details, and SQ-02 makes **one quotation with a line for each product**.

## Accepting the quotation and paying

The quotation PDF tells the customer to reply **ACCEPT**. Then:

1. SQ-01 replies "Thank you for accepting the quotation! I'm preparing your invoice now." and starts SQ-06.
2. SQ-06 sends the event `invoice_ready`; SQ-01 sends the **invoice PDF** with the payment options:
   > How would you like to pay? Credit card only:
   > FULL: pay in full, RM6,000.00 · 3: 3 months, RM2,000.00 per month (interest free) · 6 (interest free) ·
   > 9: 9 months, RM673.33 per month (1% interest) · 12: 12 months, RM510.00 per month (2% interest)
   > Reply FULL, 3, 6, 9 or 12.
3. The customer replies, e.g. "6 months". SQ-01 sends the payment link for [SQ-07](SQ-07-payments.md).
4. After each payment SQ-07 sends `payment_received`; SQ-01 sends the **receipt PDF** with a thank-you.
5. Until the first payment, the customer can change their mind ("make it 12 months") and gets a new link. After the first payment the plan is locked: the bot replies "Your payment plan is already fixed: … It can't be changed after the first payment" with the link to their schedule.

When the conversation is at the quotation step, a plain "yes" or "ok" also counts as ACCEPT. "Accept" while a product list is still being discussed means "yes, quote me", not "accept the quotation".

## Company name

The bot asks for the quotation details as a short form the customer copies, fills in and sends back:

```
Name: 
Company name (if any): 
Phone: 
Email: 
Address: 
```

If some lines are still empty, it sends a smaller form with only those lines. The labels are in English, Malay or Chinese, matching the customer's language.

The form includes the **company name (if any)**. An empty company line means a home customer. If the customer leaves it out, it asks once: *"Which company is this quotation for? (Reply "skip" if it's for your home.)"* The company becomes the CRM **Account** in SQ-02. "skip" or a home answer means a home customer, whose Account is in their own name.

## Internal events it understands

When the false branch of node 6 is taken, the message is one of these, not a customer:

| Event | Sent by | SQ-01 then… |
|---|---|---|
| `roof_result` | SQ-04 | sizes the solar system from the measured roof and sends the product list |
| `staff_pending` | SQ-04 | records the case number and tells the customer an engineer will reply in 1–2 working days. The case waits **in the background**: the customer can keep asking prices or browsing the catalogue, and small talk gets a short "engineer is still working" reminder. |
| `staff_proposal` | SQ-03 | finds the customer by case number, prices the engineer's list from the CRM and sends it |
| `invoice_ready` | SQ-06 | sends the invoice PDF with the payment options and waits for the customer's choice |
| `accept_none` | SQ-06 | tells the customer no open quotation was found for their number |
| `payment_received` | SQ-07 | sends the receipt PDF and the next installment date |
| `payment_due` | SQ-07 | sends the installment reminder with the payment link |

## What you can safely change

| To change… | Go to |
|---|---|
| Prices and products | **SuiteCRM**, not n8n. They're read every 10 minutes (CRM Cache). |
| Reply wording | **Decide Reply**, the `en` / `ms` / `zh` texts near the top |
| Solar sizing rules | **Decide Reply**, the `CFG` block |
| Which WhatsApp number replies | `bot_url` in the **SQ Settings** data table |
| What the AI looks for | **Build AI Prompt** |
| Which short replies skip the AI | **Build AI Prompt**, `quickRead()` |

Source files: `../n8n/sq01-check.js`, `sq01-cache.js`, `sq01-prompt.js`, `sq01-decide.js`.
