# SQ-06 Accepted Quote → Invoice + Project

**n8n ID:** `SALESQ06ACCEPT01` · **Triggers:** *Called by SQ-01* (Execute Workflow; customer replied ACCEPT) and Schedule **every 5 minutes** (staff accepted in the CRM)

New to n8n? Read [README.md](README.md) first.

## What it does

A quotation is accepted in one of two ways:

- **The customer replies ACCEPT on WhatsApp.** SQ-01 calls SQ-06 at once. SQ-06 finds this customer's open quote (through their Lead's Opportunity, else their Contact's mobile) and sets it to **Closed Accepted** itself. If there's no open quote, the customer is told so. If it's already invoiced, the payment options are sent again.
- **Staff set Stage = Closed Accepted** on the Quote in SuiteCRM. The 5-minute timer picks it up. Only `[WA]` quotes message the customer.

For each accepted quote SQ-06:

1. creates an **Invoice**: a copy of the quote with all its line items, status **Unpaid**, invoice date today, due in **30 days**, linked back to the quote. The quote's *Invoice Status* becomes **Invoiced**, so it's never invoiced twice.
2. sets the quote's **Opportunity** to **Closed Won, 100%**, so the Weighted Amount becomes the full amount.
3. makes the **invoice PDF** (items, totals, the 5 payment options and the payment link) and saves it on the Invoice under *History / Notes*.
4. writes the payment record into the Invoice's **Description** (plan not chosen yet, payment link). [SQ-07](SQ-07-payments.md) keeps it up to date.
5. sends the invoice PDF and the payment options to the customer on WhatsApp (through SQ-01).
6. creates an installation **Project** (`Install Q#56 – <company>`), status Draft, project manager **Yeet**, linked to the Quote, Account, Contact and Opportunity, with these tasks one after another:

| # | Task | Days | Assigned to (demo staff) |
|---|---|---|---|
| 1 | Site survey | 1 | Aiman Hakim, Site Surveyor |
| 2 | SEDA / TNB application | 5 | Nurul Izzah, Permit Officer |
| 3 | Equipment order & delivery | 5 | Jason Lim, Procurement Executive |
| 4 | Installation | 3 | Ravi Kumar, Installation Team Lead |
| 5 | Testing & commissioning | 1 | Ravi Kumar |
| 6 | Handover & customer training | 1 | Ravi Kumar |

The first task starts 3 days after acceptance. Open the Project in SuiteCRM to see the tasks with their assignee and dates (and the Gantt chart). Staff can reassign each task.

The 4 demo staff are SuiteCRM users (`demo.surveyor`, `demo.permit`, `demo.procurement`, `demo.installer`) with **no password**, so they can't log in. They exist to show how the work is split.

## Keeping the forecast right

On every run it also checks the 100 most recently changed quotes and moves their Opportunity to match:

| Quote stage (set by staff) | Opportunity becomes |
|---|---|
| Negotiation | Negotiation/Review, **80%** |
| Closed Accepted | Closed Won, **100%** |
| Closed Lost or Closed Dead | Closed Lost, **0%** |
| any other stage | not touched (SQ-02 started it at 65%) |

## Weighted Amount

Every run it also sets **Weighted Amount (RM)** = Amount × Probability on the 100 most recently changed Opportunities, so a % or amount changed by hand in SuiteCRM shows up within 5 minutes. Example: RM20,852 at 30% → RM6,255.60.

## The nodes

| # | Node | Type | What it does |
|---|---|---|---|
| 1 | **Every 5 Minutes** | Schedule Trigger | The timer (staff acceptance, forecast sync). |
| 1b | **Called by SQ-01** | When Executed by Another Workflow | When the customer replies ACCEPT. SQ-01 doesn't wait for it. Both triggers then go through *Settings → Config → CRM Token*. |
| 2 | **Accepted Quotes** | Code | Does all the work above. Its output lists what it changed, so open **Executions** to see each run. The WhatsApp messages it wants sent are in `events`. |
| 3 | **Chat Events → Send to Chat (SQ-01)** | Split Out + Execute Workflow | Sends each message in `events` (invoice PDF, payment options) through SQ-01. |

## What you can safely change

At the top of `../n8n/sq06-accepted.js`:

| To change… | Edit |
|---|---|
| The tasks, their length or who they're assigned to | `TASKS` and `STAFF`, e.g. `{ name: 'Installation', days: 3, assignee: STAFF.installer }` |
| When the first task starts | `START_IN_DAYS` |
| The invoice due date | `INVOICE_DUE_DAYS` |
| Which % goes with which quote stage | `STAGE_MAP` |

Then run `python build.py` and re-import, as for the other workflows.

## Good to know

- It works for **any** quote set to Closed Accepted, not only WhatsApp `[WA]` quotes.
- Accepting a quote that has no Account or Opportunity still makes the Invoice and Project, with fewer links.
- Moving a quote back from Closed Accepted does **not** delete the Invoice or Project. Do that by hand.

Source file: `../n8n/sq06-accepted.js` (plus the shared helpers `crm-lib.js`, `pdf-lib.js` for the PDF and `pay-lib.js` for the payment plans).
