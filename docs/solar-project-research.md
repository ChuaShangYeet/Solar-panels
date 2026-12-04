# Rooftop solar in Malaysia: what a project needs, how to size it, and how the bot should handle it

Research for Scenario 2 ("I want solar for my project"), done 2026-11-27.

**How reliable this is:** prices and sizing come from Malaysian installer websites (mostly Trexon and GetSolar), the Solar ATAP rules, and manufacturer pages. Shopee and Lazada listings could not be read directly, because the searches only returned category pages without prices. Installer figures disagree by up to 2–3×, so treat every price here as an **indicative placeholder**. The sizing rules in §4 are my proposal, built from those sources. **A licensed solar installer or engineer should check them before real customers see the numbers.**

---

## 1. What a rooftop solar system is made of

A grid-connected home or shop system ("on-grid", the normal Solar ATAP type):

```
Sun → PANELS on MOUNTING ─DC cable/MC4→ DC isolator + DC surge protector → INVERTER
      → AC breaker + AC surge protector (ACDB) → house DB → TNB bidirectional meter → grid
                                   (optional) BATTERY ↔ HYBRID inverter
```

| # | Item | What it does | How many | Typical spec (2026) | Indicative price (RM) |
|---|---|---|---|---|---|
| 1 | **Solar panel (PV module)** | Turns sunlight into DC power | Main sizing item | 590–655 W N-type TOPCon mono. ~2.38 m × 1.13 m (≈2.69 m²), ~32 kg, 30 mm frame. Brands: Jinko Tiger Neo, LONGi Hi-MO, Trina Vertex, JA, Canadian, AIKO | Supply RM0.85–1.45/W, so a 620 W panel ≈ RM530–900 (Trexon, Mar 2026). Retail RM1,000–2,000 per panel (GetSolar, Nov 2026) |
| 2 | **Inverter (on-grid / string)** | Converts DC to AC, syncs with TNB, monitoring | 1 per system (2+ for big roofs) | Single-phase up to **5 kWac**, three-phase up to **15 kWac** (Solar ATAP limits). Brands: Huawei SUN2000, Solis, Sungrow, GoodWe | Huawei 5 kW single-phase ≈ RM4,200. Ranges: Huawei RM2,800–45,000, Solis RM2,400–38,000, Sungrow RM2,600–42,000 (3 kW→100 kW). Solis is the budget option, Huawei +RM3,000, Sungrow +RM5,000 in packages |
| 2b | **Hybrid inverter** (only with a battery) | Inverter plus battery charger/backup | Replaces item 2 | Deye, Huawei, GoodWe, FoxESS | Deye 5 kW RM3,000–3,800; 10 kW RM5,200–6,800 |
| 3 | **Battery** (optional) | Stores daytime surplus for night or backup | 0–n modules | LiFePO4, 51.2 V, 5 kWh modules (Huawei LUNA2000, Dyness etc.) | Sources disagree: LUNA2000 5 kWh ≈ RM7,999 installed; 14 kWh RM9,500–12,500; rule of thumb RM2,500–4,000 per usable kWh installed |
| 4 | **Mounting structure** | Fixes panels to the roof | Per panel, by roof type | **Metal deck**: rails + L-feet/clamps. **Clay/concrete tile**: rails + tile hooks. **Flat concrete**: tilt frames + ballast/anchors. Plus 2 mid clamps per panel joint and end clamps at row ends (e.g. Clenergy PV-ezRack, MY catalogue) | Usually included in installation. No reliable MY per-panel price found; ask a distributor |
| 5 | **PV DC cable + MC4 connectors** | Connect panels to inverter | Metres per string | 4 mm² or 6 mm² solar-rated DC cable, MC4 connector pairs | Included in installation |
| 6 | **DC isolator + DC SPD** (DCDB if several strings) | Safe disconnect; lightning/surge protection | 1 set per inverter | Rated for max DC system voltage | Included in installation |
| 7 | **AC breaker + AC SPD (ACDB)** | AC protection between inverter and house DB | 1 per inverter | Required in SEDA/TNB testing & commissioning | Included in installation |
| 8 | **Earthing** | Safety earth for frames and equipment | 1 per system | — | Included |
| 9 | **Monitoring dongle / app** | Shows production | 1 per inverter | Wi-Fi/4G dongle (Huawei includes it) | Usually bundled |
| 10 | **TNB bidirectional meter** | Measures import and export | 1 | Replaced by TNB under Solar ATAP | Bundled in installer packages |
| 11 | **Labour, transport, scaffolding, Solar ATAP/SEDA application** | Installation and paperwork | Per job | Scaffolding for roofs over 2 storeys | Installed price = panels + RM1,800–2,500 per kWp (Trexon) |

**Installed benchmarks (full turnkey):** RM2,700–3,400 per kWp (GetSolar, Nov 2026). Trexon packages with 620 W panels:
- 5.58 kWp (9 panels): RM15,999 (Solis) to RM18,999 (Huawei)
- 8.06 kWp (13 panels): RM24,499 (Huawei)
- 9.92 kWp (16 panels): RM26,999 (Huawei)
- 19.84 kWp (32 panels): RM35,499 (Solis) to RM38,499 (Huawei)

Use these to sanity-check what the bot quotes.

---

## 2. Malaysian rules that shape the design (Solar ATAP, from 1 Jan 2026)

- **Solar ATAP replaced NEM** (NEM 3.0 closed 30 Jun 2025). Governed by Energy Commission gazette GP/ST/No. 60/2025.
- **Size limits by inverter AC rating, not panel kWp:**
  - Single-phase house: max **5 kWac**. Installers put up to ~**7.44 kWp** of panels (12 × 620 W) on it.
  - Three-phase: max **15 kWac** (~**19.84 kWp**, 32 × 620 W).
  - Bigger needs a TNB Connection Confirmation Check (RM1,000 fee, not automatic).
- **Money (domestic, tariff since 1 Jul 2025):**
  - Each solar kWh used in the house saves ~**44.43 sen** (energy 27.03 + capacity 4.55 + network 12.85).
  - Exported surplus earns only **27.03 sen** (the energy charge).
  - Unused credit is **forfeited monthly**, so systems should be sized to **daytime use**, not oversized.
  - Non-domestic exports are paid at the System Marginal Price.
- **Apartments/condos:** individual units can't join; only common-area systems via JMB/MC.
- Single vs three phase can't be guessed from house type. The customer should check their DB/bill (60 A/100 A single-phase is common in terraces).

---

## 3. Inputs the bot must collect

| Input | Why | How the bot asks |
|---|---|---|
| Project type: home / shop / factory / other | Domestic vs commercial rules, typical size | "What is the project — your home, a shop, or a factory?" |
| **Monthly electricity use** (kWh from the TNB bill; RM bill if that's all they know) | Main sizing input | "Roughly how much is your monthly TNB bill? If you have it, the 'kWh used' number is even better." |
| **Roof**: usable area **or address** | Limits how many panels fit | "Do you know the roof area? If not, send me the address and I'll estimate it." |
| Roof type: metal deck / tile / flat concrete | Picks the mounting kit | "Is the roof metal sheet, tiles, or flat concrete?" |
| Supply phase: single / three / not sure | Inverter and size cap | "Is your electricity single-phase or three-phase? (Not sure is fine.)" |
| Battery wanted? | Hybrid inverter + battery | "Do you want battery backup for night/power cuts?" |

The AI extracts these from free text in any order, like the details step in Scenario 1, and only asks for what's missing.

---

## 4. Proposed sizing calculator (n8n Code node, specs from SuiteCRM)

All constants live in one CONFIG block so an engineer can tune them.

```
CONFIG
  YIELD_KWH_PER_KWP_MONTH = 105      # = 3.5 effective sun-hours × 30 days (conservative, after losses)
  PANEL_AREA_M2           = from CRM panel spec (≈2.69 for 620 W)
  LAYOUT_FACTOR           = 1.25     # +25% spacing/walkways/setbacks on usable roof
  ROOF_M2_PER_KWP_ROUGH   = 10       # when the customer gives a whole-roof/footprint size
  DOMESTIC_RM_PER_KWH     = 0.4443   # only to convert an RM bill → kWh (rough)
  MAX_DC_AC_RATIO         = 1.5      # 7.44 kWp on 5 kWac
  PHASE_CAP_KWAC          = { single: 5, three: 15 }
  PHASE_MAX_KWP           = { single: 7.44, three: 19.84 }   # what installers fit on those inverters
  BATTERY_SHARE_OF_DAILY  = 0.35     # night use estimate when a battery is wanted

1. Monthly kWh: from the bill, or bill RM ÷ 0.4443.
   Bill-based is rough (±20%), so the reply says "estimate".
2. Target kWp      = monthly kWh ÷ 105                  (size to consumption, not more: export pays less)
3. Panels wanted   = ceil(target kWp ÷ panel kWp)
4. Roof cap        = floor(usable m² ÷ (panel m² × 1.25))
                     or floor((roof m² ÷ 10) ÷ panel kWp) if it's a rough whole-roof size
5. Phase cap       = floor(PHASE_MAX_KWP ÷ panel kWp)          → single = 12, three = 32 panels at 620 W
6. Panels          = min(wanted, roof cap, phase cap, inverter cap).
                     Inverter cap = floor(largest usable inverter kWac × 1.5 ÷ panel kWp); with a battery only hybrids count
                     (three-phase + battery = 24 panels on the 10 kW hybrid). Changed 2026-11-30: it used to send no inverter.
   Battery         = ceil(min(usage, system output) ÷ 30 × 0.35 ÷ battery kWh), sized after the panels are final.
                     Changed 2026-11-30: it used the whole bill, so a RM1,500 factory bill got 8 batteries.
                     If the phase cap binds, tell the customer
                     (three-phase upgrade or a CCC application may be needed).
7. Inverter        = smallest catalogue inverter (matching phase; hybrid if battery) with
                     kWac ≥ panels × panel kWp ÷ 1.5, and ≤ phase cap
8. Battery         = if wanted: ceil(monthly kWh ÷ 30 × 0.35 ÷ module kWh) modules
9. Mounting        = mounting kit for the roof type × panels
10. BOS kit        = 1 × "DC/AC protection & cabling kit" per inverter (isolator, SPDs, ACDB, cable, MC4, earthing)
11. Installation   = 1 × "Installation & Solar ATAP application" per kWp (labour, transport, paperwork, meter)
12. Output         = product list + total + "Preliminary — final design after a site survey"
```

Example (single-phase terrace, RM300 bill, metal deck, no battery):
- 300 ÷ 0.4443 ≈ 675 kWh → 6.4 kWp → 11 panels of 620 W (6.82 kWp)
- Phase cap 12, so 11 panels fit
- 5 kW single-phase inverter + 11 metal-deck kits + 1 BOS kit + 6.82 kWp of installation
- This matches the size Malaysian installers sell for that bill.

**Customisation loop:** the AI turns free text into changes such as "remove battery", "panels = 15", "change inverter to Huawei" or "add 1 battery". The calculator re-checks every change against the roof cap, phase cap, inverter range (DC/AC ratio) and CRM stock/price. It then re-sends the list and total and asks "Are you OK with this list? Would you like a quotation?" If a change breaks a rule, it explains why and suggests the nearest valid option (e.g. "15 panels need a 10 kW three-phase inverter; your supply is single-phase, so the maximum is 12").

---

## 5. Customer gives an address: automatic first, staff as fallback

```
Address ─► Google Geocoding API (address → lat/lng)
        ─► Google Solar API buildingInsights:findClosest (requiredQuality=BASE)
              OK + plausible single building?
              ├─ YES → roof area & max panel count = roof cap → calculator → proposal
              │        ("roof size estimated from satellite imagery, confirmed at site survey")
              └─ NO / error / not plausible ─► STAFF SIZING (manual)
```

**Why the fallback will fire often in Malaysia:**
- Google's Solar API has only **BASE-quality** data for Malaysia (lowest tier).
- Better Malaysian coverage is in an **experimental programme** you must enrol in.
- **Terrace and semi-D roofs are joined**, so "closest building" may be the whole row.

The automatic result is used only when all of these hold:
1. The geocoding match is a precise address, not just a street.
2. The Solar API returns data.
3. The roof area is in a plausible range for the stated project type (e.g. 40–250 m² for a house).

Anything else goes to staff.

**Manual (staff) path:**
1. The bot tells the customer: "Thanks! Our engineer will check your roof and send you a suggested system. This usually takes about 1–2 working days. You'll get it right here on WhatsApp." The wait time is a placeholder for you to set.
2. n8n creates a **SuiteCRM Case** ("Solar sizing needed") with the address, the customer's answers (bill, phase, roof type, battery), the customer's WhatsApp number and a map link. It's assigned to the sales/engineering staff, and optionally pings the staff WhatsApp/Telegram.
3. Staff open an **n8n form** "Send solar proposal": they pick the customer (case number), then the products and quantities from the CRM catalogue, with optional notes.
4. n8n validates and prices it from the CRM, sends it to the customer, and the conversation continues in the same customisation → "OK? quotation?" loop as the automatic path.
5. While waiting, any customer message gets "Our engineer is still working on your proposal". Questions still get answered.
6. If staff haven't responded after N hours, n8n reminds them.

**Needs:** a Google Cloud API key with billing turned on (Geocoding + Solar API), and a decision on who the staff are and how they're notified.

---

## 6. CRM catalogue needed (SuiteCRM AOS_Products)

Each product needs **spec fields** the calculator can read. Add custom fields, or a structured `part_number` plus a description JSON:

| category | spec fields |
|---|---|
| `panel` | watt, length_mm, width_mm, area_m2 |
| `inverter` | kwac, phase (single/three), type (ongrid/hybrid), brand |
| `battery` | kwh, compatible_with (hybrid brand) |
| `mounting` | roof_type (metal_deck/tile/flat), unit = per panel |
| `bos_kit` | phase, unit = per inverter |
| `service` | unit = per kWp (installation & Solar ATAP application) |

Suggested starter catalogue (prices are **placeholders from §1**; replace with your supplier prices):
- **Panels:** 620 W N-type panel
- **Inverters:** 5 kW single-phase on-grid (Solis-class and Huawei-class); 10 kW and 15 kW three-phase on-grid; 5 kW hybrid
- **Battery:** 5 kWh LiFePO4 module
- **Mounting kits** (per panel): metal deck; tile; flat roof
- **BOS kits:** single-phase; three-phase
- **Service:** installation & Solar ATAP application (per kWp)

---

## 7. Decisions and inputs needed from you

1. **Who validates the sizing rules?** A licensed installer or PV engineer should approve §4 and the CONFIG numbers.
2. **Real products and prices:** your supplier list, or I load the starter catalogue above with placeholder prices for a demo, clearly marked as demo.
3. **Google Cloud API key** with billing turned on, for the address → roof estimate. Without it, every address goes to staff.
4. **Staff path:** who receives sizing cases, how they're notified (WhatsApp / Telegram / CRM only), and the promised waiting time.
5. **Battery policy:** offer only when asked, or always mention it as an option.

---

## Sources

- [pv magazine: Malaysia launches Solar ATAP (Jan 2026)](https://www.pv-magazine.com/2026/01/09/malaysia-introduces-rooftop-solar-scheme-to-replace-net-metering-program-solar-atap/)
- [Baker McKenzie: Malaysia 2026 updates to renewable energy schemes](https://www.bakermckenzie.com/en/insight/publications/2026/01/malaysia-2026-updates-to-renewable-energy-schemes)
- [SEDA: Solar ATAP](https://www.seda.gov.my/reportal/?p=3262)
- [Trexon: Single vs three phase solar (Sep 2026)](https://trexon.my/blog/single-phase-vs-three-phase-solar-malaysia)
- [Trexon: How to read a TNB bill & size solar (Feb 2026)](https://trexon.my/blog/how-to-read-tnb-bill-size-solar-system)
- [Trexon: How many solar panels do I need (2026)](https://trexon.my/blog/how-many-solar-panels-need-malaysia-2026)
- [Trexon: Solar panel price list Malaysia 2026](https://trexon.my/blog/solar-panel-price-list-malaysia-2026)
- [Trexon: Solar price cost breakdown 2026](https://trexon.my/blog/solar-panel-price-malaysia-cost-breakdown-2026)
- [GetSolar: Solar panel price list Malaysia (updated Nov 2026)](https://getsolar.ai/en-my/blog/solar-panel-price-list-malaysia)
- [Trexon: Perbandingan inverter solar Malaysia 2026 (Deye prices)](https://trexon.my/blog/perbandingan-inverter-solar-malaysia-2026)
- [Trexon: Solar battery home pricing guide 2026](https://trexon.my/blog/solar-battery-home-malaysia-2026-pricing-guide)
- [Trexon: Best solar batteries Malaysia 2026](https://trexon.my/blog/best-solar-batteries-malaysia-2026-comparison)
- [Lazada: 550 W solar panel category](https://www.lazada.com.my/tag/550-watt-solar-panel/)
- [Solardir: Kos pemasangan solar Malaysia](https://solardir.com/panduan-solar/kos-pemasangan-solar-malaysia/)
- [Grid-connected PV BOS overview (EP Solar)](https://www.myrubbercouncil.com/specialfund/documents/sharing/EP%20Solar.pdf)
- [SEDA: Testing & commissioning of grid-connected PV in Malaysia](https://policy.asiapacificenergy.org/sites/default/files/Procedure%20for%20the%20Testing%20and%20Commissioning%20of%20Grid-Connected%20PV%20Systems%20in%20Malaysia.pdf)
- [Sarawak Energy: Testing & commissioning form (microinverter, May 2026)](https://www.sarawakenergy.com/assets/pdf/Testing-Commissioning-Form-for-Solar-System-Using-Microinverter-May-2026.pdf)
- [Clenergy PV-ezRack catalogue, Malaysia (Aug 2025)](https://jj-lapp.com/wp-content/uploads/2026/01/Clenergy-Pvezrack-Product-Catalogue-English-MY-AUG2025.pdf)
- [Jinko 620 W Tiger Neo listing (dimensions)](https://www.vicoexport.com/en/product/620w-jinko-solar-tiger-neo-jkm620n-66hl4m-bdv-n-type-bifacial/)
- [Google Solar API coverage](https://developers.google.com/maps/documentation/solar/coverage?hl=en)
- [Google Solar API release notes](https://developers.google.com/maps/documentation/solar/release-notes?authuser=77)
- [Google Solar API expanded coverage (experimental)](https://developers.google.com/maps/documentation/solar/expand-coverage?authuser=5)
- [Google Research: satellite estimation of solar potential](https://research.google/blog/satellite-powered-estimation-of-global-solar-potential/)
