# SQ-01 Sales Chat

**n8n ID:** `SALESQ01CHAT0001` · **Trigger:** webhook `/webhook/sales-chat` · **Started by:** the WhatsApp bot (every customer message), plus SQ-03, SQ-04, SQ-06 and SQ-07 (internal events)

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
| 1 | **WhatsApp In** | Webhook | The front door. The bot forwards every customer message here and waits for the workflow to finish, so one customer's messages are handled in order. |
| 2 | **Check & Normalize** | Code | The security guard. It checks the secret header so outsiders can't fake messages, tidies the phone number and text, and drops duplicates. **`CONFIG` at the top sets which WhatsApp bot replies** (`BOT_URL`). |
| 3 | **CRM Token** | HTTP Request | Logs in to SuiteCRM and gets a temporary key, like a visitor badge. |
| 4 | **CRM Products** | HTTP Request | Downloads the live product list with prices. A price changed in the CRM is used on the next message. |
| 5 | **Build AI Prompt** | Code | Opens this customer's **conversation memory** (which step they're at), and writes the AI instructions with the product list and recent messages. |

### Part 2: understand and decide

| # | Node | Type | What it does |
|---|---|---|---|
| 6 | **Customer Message?** | IF | Customer typing → **true** → the AI. Internal event from SQ-03/SQ-04 → **false** → skip the AI, since there's nothing to interpret. |
| 7 | **AI Understand** | HTTP Request | Sends the message to DeepSeek, which returns structured data such as `{ intent: "price_inquiry", products: [...], lang: "en" }`. |
| 8 | **Decide Reply** | Code | **The main brain.** It combines the AI's label, the conversation memory and the CRM prices, picks the next step, and writes the reply in English, Malay or Chinese. The solar sizing calculator is here too. It saves the updated memory. |

Here Decide Reply writes:
> Here are the prices: 1) Solar Panel 550W – RM620.00 2) Solar Panel 620W – RM700.00. Would you like a quotation?

### Part 3: reply and hand off

| # | Node | Type | What it does |
|---|---|---|---|
| 9 | **Has Message?** | IF | Is there something to send? "No" happens, for example, when the staff form used an unknown case number; the error goes back to the form instead. |
| 10 | **Send Reply** | HTTP Request | Asks the bot (`POST /send`) to send the reply. When an event brings a PDF (invoice or receipt), the reply is sent as that PDF with the text as its caption. |
| 10a | **Save to CRM Lead (SQ-05)** | HTTP Request | Sends the customer's message, the reply and the details collected so far to [SQ-05](SQ-05-lead-log.md), which saves them on the customer's CRM Lead. It waits for SQ-05, so the Lead exists before a quotation is started. |
| 11 | **Quote Requested?** | IF | Did this message finish a quotation request (name, phone, email and address all collected)? |
| 12 | **Start Quote (SQ-02)** | HTTP Request | Hands the job to [SQ-02](SQ-02-build-send-quote.md). |
| 12a | **Accept Requested?** | IF | Did the customer accept the quotation ("ACCEPT")? |
| 12b | **Start Accept (SQ-06)** | HTTP Request | Hands over to [SQ-06](SQ-06-accepted-quote.md), which makes the invoice and sends it with the payment options. |
| 13 | **Roof Check Requested?** | IF | Did the customer give an address instead of a roof size? |
| 14 | **Start Roof Check (SQ-04)** | HTTP Request | Hands the address to [SQ-04](SQ-04-roof-check.md). |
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
| Prices and products | **SuiteCRM**, not n8n. They're read live. |
| Reply wording | **Decide Reply**, the `en` / `ms` / `zh` texts near the top |
| Solar sizing rules | **Decide Reply**, the `CFG` block |
| Which WhatsApp number replies | **Check & Normalize**, `CONFIG.BOT_URL` |
| What the AI looks for | **Build AI Prompt** |

Source files: `../n8n/sq01-check.js`, `sq01-prompt.js`, `sq01-decide.js`.
