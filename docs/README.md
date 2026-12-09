# n8n workflow guide (for new n8n users)

This folder explains the n8n workflows (SQ-00 Setup plus the seven SQ-01 to SQ-07) behind the WhatsApp quotation bot (number **+60 11-5858 5878**) in plain language.

| File | Workflow | One-line summary |
|---|---|---|
| [SQ-01-sales-chat.md](SQ-01-sales-chat.md) | SQ-01 Sales Chat | Reads every customer message, understands it, replies, and hands off to the others |
| [SQ-02-build-send-quote.md](SQ-02-build-send-quote.md) | SQ-02 Build & Send Quote | Makes the CRM contact and quote, builds the PDF, sends it on WhatsApp |
| [SQ-03-staff-proposal-form.md](SQ-03-staff-proposal-form.md) | SQ-03 Staff Solar Proposal Form | A web form where an engineer types a product list for a customer |
| [SQ-04-roof-check.md](SQ-04-roof-check.md) | SQ-04 Roof Check & Staff Hand-off | Tries to measure a roof from an address; if it can't, opens a CRM case for staff |
| [SQ-05-lead-log.md](SQ-05-lead-log.md) | SQ-05 CRM Lead Log | Keeps one SuiteCRM Lead per WhatsApp number, with the chat and the customer's details |
| [SQ-06-accepted-quote.md](SQ-06-accepted-quote.md) | SQ-06 Accepted Quote → Invoice + Project | Customer replies ACCEPT (or staff accept in the CRM): Invoice + PDF, payment options on WhatsApp, Opportunity 100%, installation Project with tasks for 4 staff |
| [SQ-07-payments.md](SQ-07-payments.md) | SQ-07 Payments | DEMO credit card checkout: pay in full or 3/6/9/12 monthly installments, receipt PDF on WhatsApp, monthly reminders |

## Five n8n ideas you need first

1. **Workflow:** one canvas of connected boxes. Each SQ-0x is one workflow.
2. **Node:** one box that does one job: receive something, call a website, run some code, or make a yes/no choice.
3. **Trigger:** the first node, which starts the workflow. Every time it fires, the workflow runs once from left to right. One run is called an **execution**.
4. **Data flows along the lines.** Each node gets what the node before it produced, does its job, and passes its result on as a small JSON package.
5. **Node types used here:**
   - **Webhook:** a web address other systems can send data to.
   - **Schedule Trigger:** starts the workflow on a timer (SQ-06 every 5 minutes, SQ-07 every day at 09:00).
   - **Respond to Webhook:** sends a web page back to the browser (SQ-07's payment page).
   - **Form Trigger / Form:** a web page with fields (SQ-03 only).
   - **HTTP Request:** calls another system (SuiteCRM, DeepSeek, Google or the WhatsApp bot), signed with one of the 4 credentials.
   - **Execute Workflow / When Executed by Another Workflow:** one SQ workflow starting another (e.g. SQ-01 → SQ-02). The caller hands over one object, `data`.
   - **Data table:** reads the **SQ Settings** table (first two nodes of every workflow: *Settings* → *Config*).
   - **Code:** a box of JavaScript for detailed logic.
   - **IF:** a fork. The top output is **true**, the bottom output is **false**.

## v2: keys, settings and sub-workflows

Nothing client-specific is in the server environment any more, so the same workflow files work for every client.

| What | Where in n8n | Used by |
|---|---|---|
| Bot secret (`x-webhook-secret`) | Credential **SQ WhatsApp Bot** (Header Auth) | the *WhatsApp In* webhook (rejects calls without it) and every call to the bot |
| SuiteCRM login | Credential **SQ SuiteCRM** (Custom Auth, JSON body) | every **CRM Token** node; the Code nodes reuse that node's token |
| DeepSeek key | Credential **SQ DeepSeek** | *AI Understand* (SQ-01) |
| Google key | Credential **SQ Google Maps** (Query Auth) | *Geocode Address*, *Solar API Roof* (SQ-04) |
| Addresses, company, staff, model, roof check | Data table **SQ Settings** (key / value / note), created by **SQ-00 Setup** | the *Settings* → *Config* nodes at the start of each workflow; other nodes read `$('Config').first().json.<key>` |

- The 4 credentials have fixed ids (`SQCRED…`), so the workflows find them after import. Their values are encrypted in n8n and never in the workflow files.
- The workflows start each other with **Execute Workflow**, which runs the **published** version of the other workflow. Only the bot comes in through a webhook (*WhatsApp In*), and SQ-01 accepts events (`roof_result`, `invoice_ready`, …) only from the other workflows.
- n8n publishes a workflow only once the workflows it calls are published. SQ-01 and SQ-04 / SQ-06 call each other, so SQ-01's calls to those two give the id as an expression (n8n doesn't check those). Publish order: SQ-05, SQ-02, SQ-01, then SQ-03, SQ-04, SQ-06, SQ-07.
- SQ-06 and SQ-07 Code nodes don't call SQ-01 themselves any more: they list the WhatsApp messages in `events`, and a **Split Out** + **Execute Workflow** pair after them sends each one through SQ-01.

## How they fit together

```
Customer on WhatsApp
      │
      ▼
 WhatsApp bot ──► SQ-01 Sales Chat ──(all details collected)──► SQ-02 Build & Send Quote ──► PDF on WhatsApp
                     ▲   │
                     │   └──(customer gave an address)──► SQ-04 Roof Check
                     │                                         │
                     ├──── roof size found ◄───────────────────┤
                     ├──── "engineer will reply" ◄─────────────┘ (CRM Case created)
                     │
                     └──── product list ◄── SQ-03 Staff Form ◄── engineer reads the CRM Case
```

### The sales pipeline in SuiteCRM

```
first WhatsApp message ──SQ-05──► Lead (New → In Process; chat saved on it)
quotation sent ──────────SQ-02──► Account (company) + Contact + Quote
                                  Opportunity: quote total, 65% "Proposal/Price Quote"
                                  Lead → Converted
staff set Quote stage ────SQ-06──► Negotiation → Opportunity 80%
                                  Closed Lost / Dead → Opportunity Closed Lost 0%
customer replies ACCEPT ──SQ-06──► Quote Closed Accepted (staff can also set it in the CRM)
                                  Opportunity Closed Won 100% (Weighted Amount = full amount)
                                  Invoice (Unpaid, due in 30 days) + invoice PDF saved on it
                                  WhatsApp: invoice PDF + payment options
                                  Project with 6 tasks, each assigned to a staff member
customer picks a plan ────SQ-01──► payment link
customer pays ────────────SQ-07──► payment recorded on the Invoice (Paid when complete)
                                  receipt PDF saved on the Invoice + sent on WhatsApp
installment due ──────────SQ-07──► WhatsApp reminder with the link (daily 09:00)
```

The forecast is in **Opportunities**. *Amount* is the full quote total; the custom field **Weighted Amount (RM)** (`weighted_amount_rm_c`, a plain Decimal so SuiteCRM never converts it from US dollars) = Amount × Probability (RM6,000 at 65% = RM3,900). SQ-02 fills it, and SQ-06 recalculates it every 5 minutes, so it follows when staff change the stage, the % or the amount by hand.

**SQ-01 is the only workflow that talks to the customer in conversation.** The others report back to SQ-01 with an internal "event" message, and SQ-01 decides what to say (and attaches the invoice or receipt PDF when the event brings one). The one exception is SQ-02, which sends the quotation PDF directly.

## Where things live

- **Server (live, real customers):** https://n8n.example.com, container `hermes-n8n-vps` on vps1.
- **Your localhost copy:** http://localhost:5678. It's view-only (not published), so it's a safe place to explore.
- **Workflow source files:** `../n8n/` (`build.py` + the `sq0*.js` Code-node files). The workflows are regenerated from these files, so **edits made only in the n8n editor are overwritten by the next re-import**. Copy any change back into the `.js` file, or tell whoever maintains the files.

## Learning tip

Open any workflow → **Executions** tab → click a run. Then click each node to see exactly what went in and what came out. It's the fastest way to understand why something happened.
