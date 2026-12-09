# SQ-03 Staff Solar Proposal Form

**n8n ID:** `SALESQ03STAFF001` · **Trigger:** Form Trigger at **https://n8n.example.com/form/solar-proposal** · **Started by:** a staff member pressing "Send to customer"

New to n8n? Read [README.md](README.md) first.

## What it does

It's the engineer's reply slip. When the bot can't size a solar system automatically, [SQ-04](SQ-04-roof-check.md) opens a CRM Case such as `[SOLAR-SIZING] SZ-9EEL03`. The engineer works out the right products, then fills in this form. SQ-03:

1. reads and checks the form,
2. passes the list to [SQ-01](SQ-01-sales-chat.md),
3. shows the engineer whether it worked.

SQ-01 then looks up the prices in the CRM and sends the list to the customer on WhatsApp. The customer can change it ("make it 10 panels") or ask for a quotation, exactly as if the bot had calculated it.

## The form

| Field | Example | Rules |
|---|---|---|
| **Case number** | `SZ-9EEL03` | Copy it from the CRM Case title. Format `SZ-` + 6 letters/digits. |
| **Product lines** | `SOLAR-PNL-620 x 11`<br>`SOLAR-INV-5K-1P x 1`<br>`SOLAR-MNT-TILE x 11`<br>`SOLAR-BOS-1P x 1`<br>`SOLAR-SVC-KWP x 6.82` | One product per line: **CRM part number**, then `x`, then quantity. Decimals are allowed (e.g. kWp of installation). `×` and `*` also work. |
| **Note to customer** (optional) | "East-facing roof, so we used 11 panels." | Sent with the list. Up to 300 characters. |

The form page also lists the demo part numbers, so staff don't have to look them up.

## The journey, node by node

| # | Node | Type | What it does |
|---|---|---|---|
| 1 | **Staff Proposal Form** | Form Trigger | Shows the web form. When staff press **Send to customer**, the workflow starts with the three answers. The page keeps waiting for the last node's message. |
| 2 | **Parse Proposal** | Code | Reads each line and checks it looks like `PART x QTY`. It collects every bad line and checks the case number format. It produces either "OK + clean list" or "not OK + list of problems". |
| 3 | **Lines OK?** | IF | **True:** send it. **False:** skip straight to the Result, with the problems. |
| 4 | **Send to SQ-01** | Execute Workflow | Sends a `staff_proposal` event to SQ-01. SQ-01 finds the customer through the case number in its memory, prices each part number from the CRM, and sends the list on WhatsApp. |
| 5 | **Result** | Code | Turns the outcome into one sentence for the engineer. |
| 6 | **Show Result** | Form (completion) | Shows that sentence on the page in place of a generic "Form submitted". |

## What the engineer sees after pressing the button

- ✅ **Sent to the customer on WhatsApp (case SZ-9EEL03). They can now customise it and ask for a quotation.**
- ❌ **NOT SENT — please fix:** followed by the bad lines, e.g. `SOLAR-PNL-620 11` (missing `x`), or `case number "SZ-12" should look like SZ-ABC123`.
- ❌ **NOT SENT —** followed by an error from SQ-01, e.g. an unknown case number (older than 14 days, or mistyped), or a part number that isn't in the CRM.

Nothing reaches the customer unless the first message appears.

## Good to know

- **The form has no login.** Anyone with the link who knows a valid case number could send a list. Keep the link internal. Adding n8n form authentication is a production to-do.
- Part numbers must exist in SuiteCRM **AOS_Products**. To offer a new product, add it to the CRM first.
- Case numbers are remembered by SQ-01 for **14 days**.

## What you can safely change

| To change… | Go to |
|---|---|
| Form title, help text, placeholders, button label | **Staff Proposal Form** node settings |
| Messages shown after submitting | **Result** node |
| Line format rules | **Parse Proposal** |

Source files: `../n8n/sq03-parse.js`, `sq03-result.js`. The form fields are defined in `../n8n/build.py`.
