# SQ-07 Payments (demo checkout)

**n8n ID:** `SALESQ07PAYMENT1` · **Triggers:** webhook `GET` and `POST /webhook/solar-pay`, and Schedule **every day at 09:00** (Malaysia time)

New to n8n? Read [README.md](README.md) first.

> **This is a DEMO checkout. No card is charged.** The card box shows a fixed demo card (4242 4242 4242 4242) and the customer can't type a card number. A real payment gateway (Stripe, Billplz, iPay88 and so on) replaces the card box and the "Pay" step later; the rest stays the same.

## What the customer sees

1. After accepting the quotation, the customer gets the invoice PDF and replies **FULL, 3, 6, 9 or 12**. SQ-01 sends the link:
   `https://n8n.example.com/webhook/solar-pay?inv=<invoice id>&plan=6`
2. **First visit:** the invoice total, the 5 payment choices with their amounts (their pick is preselected and can still be changed), the demo card, and **Pay RM… now**.
3. **After the first payment** the plan is fixed. The page shows the schedule (Paid / Next / due dates) and **Pay payment 2 of 6: RM…**. Paying early is allowed. If the customer asks on WhatsApp to change the plan, the bot replies that the plan is already fixed and sends the link to their schedule.
4. **Fully paid:** "Fully paid. Thank you!"

The link works because it contains the invoice's random CRM id, which nobody can guess.

## Payment rules

Credit card only. Interest is added **once** to the invoice total, then split into equal months (rounded down to the sen; the last month takes the few sen left over).

| Plan | Interest | RM6,000 invoice: total payable | Per month |
|---|---|---|---|
| Pay in full | none | RM6,000.00 | 1 payment |
| 3 months | 0% | RM6,000.00 | RM2,000.00 |
| 6 months | 0% | RM6,000.00 | RM1,000.00 |
| 9 months | 1% | RM6,060.00 | RM673.33 (last month RM673.36) |
| 12 months | 2% | RM6,120.00 | RM510.00 |

The CRM Invoice keeps the quoted total. The interest and the total payable are shown in the Invoice's Description, on the payment page and on every receipt.

## What happens on each payment

| Where | What changes |
|---|---|
| CRM Invoice, **Description** | Plan, paid so far, each receipt, next payment and due date, plus a `PAYPLAN {…}` line that n8n reads (don't edit that line) |
| CRM Invoice, **Status** | **Unpaid** until the last payment, then **Paid** |
| CRM Invoice, **History / Notes** | Receipt PDF, e.g. `Receipt RC2-01 (RM1,000.00)` |
| Customer's WhatsApp | The receipt PDF with "Payment received, thank you!…", the next installment date, and (after the first payment) "Our project team will contact you to arrange the site survey." |

Receipt numbers are `RC<invoice no>-<payment no>`, e.g. `RC2-01`. Pressing Pay twice (or refreshing) never records a payment twice.

## Monthly reminders

Every day at 09:00, SQ-07 looks at unpaid invoices that have a plan. When the next installment is due today or earlier, the customer gets one WhatsApp reminder with the link:
> Reminder: installment 2 of 6 for invoice #2, RM1,000.00, is due on 2027-01-01. Pay by credit card here: …

## The nodes

| # | Node | Type | What it does |
|---|---|---|---|
| 1 | **Open Payment Page** | Webhook (GET) | The customer opens the link. |
| 1b | **Settings → Config → CRM Token → Which Request?** | Data table, Code, HTTP Request, Switch | Shared by the 3 triggers: reads SQ Settings, logs in to SuiteCRM, then sends the run to the page, the payment or the reminders. |
| 2 | **Payment Page** | Code | Reads the Invoice from the CRM and builds the page. |
| 3 | **Show Page** | Respond to Webhook | Sends the page to the browser. |
| 4 | **Pay Button** | Webhook (POST) | The customer presses Pay. |
| 5 | **Record Payment** | Code | Fixes the plan, records the payment on the Invoice, makes the receipt PDF, saves it and sends it on WhatsApp (through SQ-01). |
| 6 | **Show Result** | Respond to Webhook | "Payment received…" page. |
| 7 | **Every Day 09:00** | Schedule Trigger | The reminder timer. |
| 8 | **Installment Reminders** | Code | Sends the due reminders. |

## What you can safely change

| To change… | Edit |
|---|---|
| The plans offered | `PLANS` in `../n8n/pay-lib.js`, and the same list in `sq01-decide.js` (`payOptions`) |
| The interest rates | `RATES` in `../n8n/pay-lib.js` **and** `RATES` in `sq01-decide.js` (keep both the same) |
| Company name on the PDFs | `SELLER` in `../n8n/pdf-lib.js` |
| Page look | `htmlPage` in `../n8n/pay-lib.js` |
| Reminder time | the `0 9 * * *` schedule in `build.py` |

Then run `python build.py` and re-import, as for the other workflows.

Source files: `../n8n/sq07-page.js`, `sq07-pay.js`, `sq07-remind.js` (plus `crm-lib.js`, `pdf-lib.js`, `pay-lib.js`).
