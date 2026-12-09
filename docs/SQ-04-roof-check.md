# SQ-04 Roof Check & Staff Hand-off

**n8n ID:** `SALESQ04ROOF0001` · **Trigger:** *Called by SQ-01* (Execute Workflow) · **Started by:** SQ-01, when a solar customer gives an **address** instead of a roof size

New to n8n? Read [README.md](README.md) first.

## What it does

To size a solar system, the bot needs to know how much roof there is. A customer who doesn't know their roof size can send their address instead. SQ-04 then:

- **Plan A, automatic:** finds the building on Google Maps and asks the **Google Solar API** how much usable roof it has. If the answer is trustworthy, SQ-01 sizes the system straight away.
- **Plan B, staff:** if Plan A isn't possible or the answer looks wrong, it opens a **CRM Case** for an engineer, can optionally WhatsApp the staff, and tells the customer an engineer will reply in 1–2 working days. The engineer later answers with the [SQ-03 form](SQ-03-staff-proposal-form.md).

> **Current status:** the roof check is off (`roof_check` = `off` in SQ Settings; on vps1 v1: no `GOOGLE_SOLAR_API_KEY`), so **every address goes to Plan B**. That's by design for the demo.

## The journey, node by node

Example: the customer writes **"12 Jalan Mawar, Taman Bukit, 43000 Kajang"**.

### Part 1: check

| # | Node | Type | What it does |
|---|---|---|---|
| 1 | **Called by SQ-01** | When Executed by Another Workflow | The front door. SQ-01 doesn't wait for it. Then *Settings → Config* read the SQ Settings table. |
| 2 | **Check & Prepare** | Code | A phone and an address must be present, and the bot address must look right. It also reads `roof_check` from SQ Settings. |
| 3 | **Roof Check On?** | IF | **True:** try Plan A. **False:** go to *Roof Check Off*, which is Plan B. |

### Part 2, Plan A: measure the roof automatically (top row)

| # | Node | Type | What it does |
|---|---|---|---|
| 4 | **Geocode Address** | HTTP Request | (credential **SQ Google Maps**) Google Geocoding turns the address into map coordinates, limited to Malaysia. |
| 5 | **Solar API Roof** | HTTP Request | Google Solar API returns the building's usable roof area at those coordinates. |
| 6 | **Evaluate Roof** | Code | **The sceptic.** It trusts the result only if all of these hold: the address was found **exactly** (rooftop-level, not just the street or area), Google has solar data for it, the roof area is **plausible** for the project type (a house roof must be 15–400 m²; anything bigger is probably a whole terrace row), and at least 4 panels fit. It works out how many panels fit (area ÷ 2.69 m²). |
| 7 | **Roof Check Off** | Code | *(Bottom row.)* Produces a "not OK, automatic roof check is off" result so the flow continues to Plan B. |

### Part 3: which plan won?

| # | Node | Type | What it does |
|---|---|---|---|
| 8 | **Roof OK?** | IF | **True:** go to Send Roof Result. **False:** go to Plan B. |
| 9 | **Send Roof Result (SQ-01)** | Execute Workflow | Sends a `roof_result` event, e.g. "about 60 m², up to 22 panels", to SQ-01. SQ-01 sizes the system and sends the product list. **Plan A ends here.** |

### Part 4, Plan B: hand over to staff

| # | Node | Type | What it does |
|---|---|---|---|
| 10 | **Prepare Staff Case** | Code | Makes a case number such as `SZ-9EEL03` and writes the case text: customer WhatsApp, address with a Google Maps link, project type, monthly bill or kWh, roof type, phase, battery, **why automatic sizing failed**, and how to reply via the SQ-03 form. |
| 11 | **CRM Token** | HTTP Request | Logs in to SuiteCRM. |
| 12 | **Create CRM Case** | HTTP Request | Creates a SuiteCRM **Case** `[SOLAR-SIZING] SZ-9EEL03 +60123…` with priority P2 and status New. This is the engineer's to-do item. |
| 13 | **Alert Staff?** | IF | Is a staff WhatsApp number set (`CONFIG.STAFF_WA`)? It's currently **empty**, so the answer is no. |
| 14 | **WhatsApp Staff** | HTTP Request | *(if set)* Sends staff a short alert: "☀️ New solar sizing request SZ-…". |
| 15 | **Tell Customer: Staff (SQ-01)** | Execute Workflow | Sends a `staff_pending` event to SQ-01. SQ-01 remembers the case number for this customer and tells them an engineer will reply in 1–2 working days. |

## What the engineer does next

New cases are assigned to SuiteCRM user **Yeet** automatically (`ASSIGNEE_ID` in `../n8n/build.py`), so they show under Yeet's "My Cases".

1. Open the Case in SuiteCRM (**Cases** module, title starts with `[SOLAR-SIZING]`).
2. Check the roof on the map link and work out the system.
3. Fill in the SQ-03 form at https://n8n.example.com/form/solar-proposal with the case number and product lines.

## To switch on Plan A (automatic)

1. Create a Google Cloud API key with the **Geocoding API** and **Solar API** enabled. Google charges per use.
2. n8n → Credentials → **SQ Google Maps**: Value = the key.
3. n8n → Data tables → **SQ Settings**: `roof_check` = `on`. (v1 used `GOOGLE_SOLAR_API_KEY` in the container environment instead.)

## To get WhatsApp alerts for staff

**On since 2026-11-30:** alerts go to **+60 11-6100 3009** (Yeet). To turn them off, set `STAFF_WA: ''` in `../n8n/sq04-case.js`, run `python build.py`, then re-import and publish SQ-04 and restart n8n. The pre-change flow is backed up at `/root/n8n-backups/sq04-before-staff-alert-20261130-0418.json` on vps1.

In **Prepare Staff Case**, set `CONFIG.STAFF_WA` to the staff number in digits, e.g. `'60123456789'`. Only the first number is used today. Also update `../n8n/sq04-case.js`, or the next re-import will clear it.

## What you can safely change

| To change… | Go to |
|---|---|
| Staff alert number, form link | **Prepare Staff Case**, `CONFIG` |
| What counts as a believable roof size | **Evaluate Roof**, `RANGE` |
| Case text and the alert wording | **Prepare Staff Case** |
| What the customer is told | Not here. It's in SQ-01's **Decide Reply** templates. |

Source files: `../n8n/sq04-check.js`, `sq04-evaluate.js`, `sq04-case.js`.
