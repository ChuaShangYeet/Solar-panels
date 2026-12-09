# SQ-05 CRM Lead Log

**n8n ID:** `SALESQ05LEAD0001` · **Trigger:** *Called by SQ-01* (Execute Workflow) · **Started by:** SQ-01, after every reply it sends

New to n8n? Read [README.md](README.md) first.

## What it does

It keeps **one SuiteCRM Lead per WhatsApp number**, so sales staff can see everyone who has chatted with the bot, even people who never asked for a quotation.

| When | What happens to the Lead |
|---|---|
| First message from a new number | A Lead is created with status **New**, the WhatsApp number in *Mobile*, lead source "Other" / "WhatsApp chatbot (n8n SQ-05)", assigned to Yeet. |
| Every message after that | The customer's message and the bot's reply are added to the bottom of the Lead's **Description**, with the date and time. |
| The customer gives quotation details | Name, company (*Account Name*), email and address are filled in. The status changes from New to **In Process**. |
| The customer sends their electricity bill | A **Note** is added to the Lead (History), named e.g. `Electricity bill (TNB): 620 kWh, 2026-11-05`. It contains the provider, account no., name on the bill, premises address, bill date and period, tariff and kWh used, with the bill photo or PDF attached. RM amounts are not stored. If the customer typed the kWh because the photo didn't show it, a second Note records that. |
| The quotation is sent (SQ-02) | Status **Converted**, linked to the Account, Contact and Opportunity. |

Until the customer gives a name, the Lead uses their WhatsApp display name, or `+60…` if there's none. A name typed in by staff is never replaced by the display name.

## The nodes

| # | Node | Type | What it does |
|---|---|---|---|
| 1 | **Called by SQ-01** | When Executed by Another Workflow | Receives `{ phone, push_name, in_text, out_text, details, bill? }` from SQ-01. SQ-01 waits for the answer, so one customer's messages are saved in order. |
| 2 | **Save to Lead** | Code | *(after Settings → Config → CRM Token)* Finds the Lead by WhatsApp number, then creates it or adds the new lines and details. |

## Good to know

- Only the last **20,000 characters** of chat are kept on the Lead; older lines drop off the top. Change `MAX_LOG` in `sq05-lead.js`.
- SuiteCRM shows quotes as `&#039;` in the raw API, but the Lead page shows the text normally.
- If SuiteCRM is down, the customer still gets their reply. Only that line is missing from the Lead.

Source file: `../n8n/sq05-lead.js` (plus the shared CRM helper `crm-lib.js`).
