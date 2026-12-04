"""Assemble the two n8n workflow JSON files from the .js Code-node sources.

Run:  python build.py   →  writes sq01 … sq07 workflow JSON files
Import on the VPS with:  n8n import:workflow --input=<file>
"""
import json
import pathlib

HERE = pathlib.Path(__file__).parent
code = lambda f: (HERE / f).read_text(encoding="utf-8")

CRM = "={{ $env.SUITECRM_URL }}/Api"
SECRET_HDR = {"name": "x-webhook-secret", "value": "={{ $env.N8N_FORWARD_SECRET }}"}
CRM_HDRS = [
    {"name": "Authorization", "value": "=Bearer {{ $('CRM Token').first().json.access_token }}"},
    {"name": "Accept", "value": "application/vnd.api+json"},
    {"name": "Content-Type", "value": "application/vnd.api+json"},
]
JSON_RESP = {"response": {"response": {"responseFormat": "json"}}}
# SuiteCRM user who owns every new [SOLAR-SIZING] case (SQ-04) and [WA] quotation (SQ-02).
# Yeet (login ChuaYeet), created 2026-11-30. Set to "" to stop auto-assigning.
ASSIGNEE_ID = "585e65e5-74b6-446c-ad5d-5b2cc7dac5c5"


def node(id_, name, type_, version, params, x, y=0, notes="", **extra):
    n = {"parameters": params, "id": id_, "name": name, "type": type_,
         "typeVersion": version, "position": [x, y]}
    if notes:
        n["notes"] = notes
        n["notesInFlow"] = True
    n.update(extra)
    return n


def code_node(id_, name, file, x, y=0, notes="", crm_lib=False, pdf_lib=False, pay_lib=False, **extra):
    js = code(file)
    # Shared helpers, prepended in this order: payment plans (pay-lib) use rm() from the PDF writer (pdf-lib).
    if pay_lib:
        js = code("pay-lib.js") + "\n" + js
    if pdf_lib or pay_lib:
        js = code("pdf-lib.js") + "\n" + js
    if crm_lib:  # the shared SuiteCRM helper (crm.list / get / create / update / link)
        js = code("crm-lib.js").replace("__ASSIGNEE_ID__", ASSIGNEE_ID) + "\n" + js
    return node(id_, name, "n8n-nodes-base.code", 2, {"jsCode": js}, x, y, notes, **extra)


def http(id_, name, method, url, x, y=0, headers=None, body=None, query=None, form=None,
         timeout=30000, notes="", continue_on_fail=True):
    p = {"method": method, "url": url, "options": {**JSON_RESP, "timeout": timeout}}
    if headers:
        p["sendHeaders"] = True
        p["headerParameters"] = {"parameters": headers}
    if query:
        p["sendQuery"] = True
        p["queryParameters"] = {"parameters": query}
    if body is not None:
        p["sendBody"] = True
        p["specifyBody"] = "json"
        p["jsonBody"] = body
    if form:
        p["sendBody"] = True
        p["contentType"] = "form-urlencoded"
        p["bodyParameters"] = {"parameters": form}
    extra = {"onError": "continueRegularOutput"} if continue_on_fail else {}
    return node(id_, name, "n8n-nodes-base.httpRequest", 4.2, p, x, y, notes, **extra)


def if_true(id_, name, expr, x, y=0, notes="", **extra):
    return node(id_, name, "n8n-nodes-base.if", 2, {
        "conditions": {
            "combinator": "and",
            "conditions": [{"id": "c1", "leftValue": expr, "rightValue": "",
                            "operator": {"type": "boolean", "operation": "true", "singleValue": True}}],
            "options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose", "version": 1},
        },
        "options": {},
    }, x, y, notes, **extra)


def crm_token(id_, x, y=0):
    return http(id_, "CRM Token", "POST", f"{CRM}/access_token", x, y, form=[
        {"name": "grant_type", "value": "password"},
        {"name": "client_id", "value": "={{ $env.SUITECRM_OAUTH_CLIENT_ID }}"},
        {"name": "client_secret", "value": "={{ $env.SUITECRM_OAUTH_CLIENT_SECRET }}"},
        {"name": "username", "value": "={{ $env.SUITECRM_USER }}"},
        {"name": "password", "value": "={{ $env.SUITECRM_PASS }}"},
    ], continue_on_fail=False, notes="Logs in to SuiteCRM")


def chain(*names):
    """main-output connections for a straight line of nodes"""
    out = {}
    for a, b in zip(names, names[1:]):
        out.setdefault(a, {"main": [[]]})["main"][0].append({"node": b, "type": "main", "index": 0})
    return out


def connect(conns, src, dst, output=0):
    m = conns.setdefault(src, {"main": [[]]})["main"]
    while len(m) <= output:
        m.append([])
    m[output].append({"node": dst, "type": "main", "index": 0})


SETTINGS = {"executionOrder": "v1", "timezone": "Asia/Kuala_Lumpur",
            "saveDataSuccessExecution": "all", "saveDataErrorExecution": "all"}

# ─────────────────────────── SQ-01 Sales Chat ───────────────────────────
sq01_nodes = [
    node("5a1e0001-0000-4000-8000-000000000001", "WhatsApp In", "n8n-nodes-base.webhook", 2,
         {"httpMethod": "POST", "path": "sales-chat", "responseMode": "lastNode", "options": {}},
         0, notes="Customer messages (bot N8N_CHAT_URL) + events from SQ-03/SQ-04",
         webhookId="5a1e0001-aaaa-4000-8000-0000000000a1"),
    code_node("5a1e0001-0000-4000-8000-000000000002", "Check & Normalize", "sq01-check.js", 220,
              notes="Secret check, de-duplicate, bot address (CONFIG)"),
    crm_token("5a1e0001-0000-4000-8000-000000000003", 440),
    http("5a1e0001-0000-4000-8000-000000000004", "CRM Products", "GET",
         f"{CRM}/V8/module/AOS_Products", 660, headers=CRM_HDRS,
         query=[{"name": "page[size]", "value": "100"},
                {"name": "fields[AOS_Products]", "value": "name,price,part_number,description"}],
         continue_on_fail=False, notes="Live catalogue, prices and solar specs from SuiteCRM"),
    code_node("5a1e0001-0000-4000-8000-000000000005", "Build AI Prompt", "sq01-prompt.js", 880,
              notes="Loads this customer's chat state"),
    if_true("5a1e0001-0000-4000-8000-00000000000c", "Customer Message?", "={{ $json.needs_ai }}", 1100,
            notes="Events skip the AI"),
    http("5a1e0001-0000-4000-8000-000000000006", "AI Understand", "POST",
         "https://api.deepseek.com/chat/completions", 1320, -120,
         headers=[{"name": "Authorization", "value": "=Bearer {{ $env.DEEPSEEK_KEY }}"}],
         body="={{ JSON.stringify($json.body) }}", timeout=45000,
         notes="DeepSeek reads the message (intent, product, project, changes)"),
    code_node("5a1e0001-0000-4000-8000-000000000007", "Decide Reply", "sq01-decide.js", 1540,
              notes="State machine, solar calculator, reply text (prices from CRM)"),
    if_true("5a1e0001-0000-4000-8000-00000000000d", "Has Message?", "={{ !!$json.text && !!$json.to }}", 1760),
    http("5a1e0001-0000-4000-8000-000000000008", "Send Reply", "POST",
         "={{ $json.bot_url }}/send", 1980, -120, headers=[SECRET_HDR],
         body="={{ JSON.stringify($json.doc ? { to: $json.to, jid: $json.jid, text: $json.text, document_base64: $json.doc.base64, file_name: $json.doc.file_name } : { to: $json.to, jid: $json.jid, text: $json.text }) }}",
         timeout=60000, notes="WhatsApp reply through the bot (with the invoice or receipt PDF when there is one)"),
    http("5a1e0001-0000-4000-8000-000000000014", "Save to CRM Lead (SQ-05)", "POST",
         "http://localhost:5678/webhook/sales-lead-log", 2090, -260, headers=[SECRET_HDR],
         body="={{ JSON.stringify($('Decide Reply').first().json.lead_log || {}) }}", timeout=20000,
         notes="Chat + details → SuiteCRM Lead"),
    if_true("5a1e0001-0000-4000-8000-000000000009", "Quote Requested?",
            "={{ !!$('Decide Reply').first().json.build }}", 2200, -120, executeOnce=True),
    http("5a1e0001-0000-4000-8000-00000000000a", "Start Quote (SQ-02)", "POST",
         "http://localhost:5678/webhook/sales-quote-build", 2420, -240, headers=[SECRET_HDR],
         body="={{ JSON.stringify($('Decide Reply').first().json.build) }}",
         notes="Hands over to SQ-02"),
    if_true("5a1e0001-0000-4000-8000-000000000015", "Accept Requested?",
            "={{ !!$('Decide Reply').first().json.accept }}", 2420, -40, executeOnce=True,
            notes="Customer accepted the quotation on WhatsApp"),
    http("5a1e0001-0000-4000-8000-000000000016", "Start Accept (SQ-06)", "POST",
         "http://localhost:5678/webhook/sales-accept", 2640, -160, headers=[SECRET_HDR],
         body="={{ JSON.stringify($('Decide Reply').first().json.accept) }}",
         notes="Hands over to SQ-06: invoice, payment options, project"),
    if_true("5a1e0001-0000-4000-8000-00000000000e", "Roof Check Requested?",
            "={{ !!$('Decide Reply').first().json.roof_check }}", 2420, 0, executeOnce=True),
    http("5a1e0001-0000-4000-8000-00000000000f", "Start Roof Check (SQ-04)", "POST",
         "http://localhost:5678/webhook/sales-roof-check", 2640, -60, headers=[SECRET_HDR],
         body="={{ JSON.stringify($('Decide Reply').first().json.roof_check) }}",
         notes="Address → roof size, else staff"),
    if_true("5a1e0001-0000-4000-8000-000000000010", "Close CRM Case?",
            "={{ !!$('Decide Reply').first().json.close_case }}", 2640, 160, executeOnce=True,
            notes="Customer cancelled while an engineer case was open"),
    http("5a1e0001-0000-4000-8000-000000000011", "Find CRM Case", "GET",
         f"{CRM}/V8/module/Cases", 2860, 80, headers=CRM_HDRS,
         query=[{"name": "filter[name][eq]", "value": "={{ $('Decide Reply').first().json.close_case }}"},
                {"name": "fields[Cases]", "value": "name,state"}]),
    if_true("5a1e0001-0000-4000-8000-000000000012", "Case Still Open?",
            "={{ ($json.data || []).some(c => c.attributes.state !== 'Closed') }}", 3080, 80),
    http("5a1e0001-0000-4000-8000-000000000013", "Close CRM Case", "PATCH",
         f"{CRM}/V8/module", 3300, 0, headers=CRM_HDRS,
         body="={{ JSON.stringify({ data: { type: 'Cases', id: $json.data.find(c => c.attributes.state !== 'Closed').id, "
              "attributes: { state: 'Closed', status: 'Closed_Closed', resolution: 'Customer cancelled the request on WhatsApp.' } } }) }}",
         notes="Case → Closed, so staff don't work on it"),
    node("5a1e0001-0000-4000-8000-00000000000b", "Done", "n8n-nodes-base.noOp", 1, {}, 3520, 240),
]
sq01_conns = chain("WhatsApp In", "Check & Normalize", "CRM Token", "CRM Products", "Build AI Prompt",
                   "Customer Message?")
connect(sq01_conns, "Customer Message?", "AI Understand", 0)
connect(sq01_conns, "Customer Message?", "Decide Reply", 1)
connect(sq01_conns, "AI Understand", "Decide Reply")
connect(sq01_conns, "Decide Reply", "Has Message?")
connect(sq01_conns, "Has Message?", "Send Reply", 0)
connect(sq01_conns, "Has Message?", "Done", 1)
connect(sq01_conns, "Send Reply", "Save to CRM Lead (SQ-05)")
connect(sq01_conns, "Save to CRM Lead (SQ-05)", "Quote Requested?")
connect(sq01_conns, "Quote Requested?", "Start Quote (SQ-02)", 0)
connect(sq01_conns, "Quote Requested?", "Accept Requested?", 1)
connect(sq01_conns, "Accept Requested?", "Start Accept (SQ-06)", 0)
connect(sq01_conns, "Accept Requested?", "Roof Check Requested?", 1)
connect(sq01_conns, "Roof Check Requested?", "Start Roof Check (SQ-04)", 0)
connect(sq01_conns, "Roof Check Requested?", "Close CRM Case?", 1)
connect(sq01_conns, "Close CRM Case?", "Find CRM Case", 0)
connect(sq01_conns, "Close CRM Case?", "Done", 1)
connect(sq01_conns, "Find CRM Case", "Case Still Open?")
connect(sq01_conns, "Case Still Open?", "Close CRM Case", 0)
connect(sq01_conns, "Case Still Open?", "Done", 1)
connect(sq01_conns, "Close CRM Case", "Done")

sq01 = {"id": "SALESQ01CHAT0001", "name": "SQ-01 Sales Chat (WhatsApp price / solar project → quotation)",
        "nodes": sq01_nodes, "connections": sq01_conns, "settings": SETTINGS, "active": False,
        "pinData": {}}

# ─────────────────────────── SQ-02 Build & Send Quote ───────────────────────────
crm_rec = lambda: "={{ $('Build Quote').first().json"
sq02_nodes = [
    node("5a1e0002-0000-4000-8000-000000000001", "Quote Request", "n8n-nodes-base.webhook", 2,
         {"httpMethod": "POST", "path": "sales-quote-build", "responseMode": "onReceived", "options": {}},
         0, notes="Called by SQ-01 when all details are collected",
         webhookId="5a1e0002-aaaa-4000-8000-0000000000a2"),
    code_node("5a1e0002-0000-4000-8000-000000000002", "Check & Prepare", "sq02-check.js", 220),
    crm_token("5a1e0002-0000-4000-8000-000000000003", 440),
    http("5a1e0002-0000-4000-8000-000000000004", "Find Contact", "GET",
         f"{CRM}/V8/module/Contacts", 660, headers=CRM_HDRS,
         query=[{"name": "filter[phone_mobile][eq]", "value": "={{ $('Check & Prepare').first().json.customer.phone }}"},
                {"name": "fields[Contacts]", "value": "first_name,last_name,phone_mobile"}],
         notes="Existing customer? (by mobile number)"),
    if_true("5a1e0002-0000-4000-8000-000000000005", "Contact Found?",
            "={{ ($json.data || []).length > 0 }}", 880),
    http("5a1e0002-0000-4000-8000-000000000006", "Create Contact", "POST",
         f"{CRM}/V8/module", 1100, 200, headers=CRM_HDRS,
         body="={{ JSON.stringify({ data: { type: 'Contacts', attributes: { "
              "first_name: $('Check & Prepare').first().json.customer.first_name, "
              "last_name: $('Check & Prepare').first().json.customer.last_name, "
              "phone_mobile: $('Check & Prepare').first().json.customer.phone, "
              "email1: $('Check & Prepare').first().json.customer.email, "
              "primary_address_street: $('Check & Prepare').first().json.customer.address, "
              "lead_source: 'Other', "
              "description: 'Created by the WhatsApp quotation bot (n8n SQ-02)' } } }) }}",
         notes="New customer → CRM Contact"),
    code_node("5a1e0002-0000-4000-8000-000000000007", "Quote Payload", "sq02-payload.js", 1320),
    http("5a1e0002-0000-4000-8000-000000000008", "Build Quote", "POST",
         "={{ $('Check & Prepare').first().json.bot_url }}/quote/build", 1540, headers=[SECRET_HDR],
         body="={{ JSON.stringify($json.body) }}", timeout=120000,
         notes="Bot: CRM Quote + line items + PDF"),
    code_node("5a1e0002-0000-4000-8000-000000000009", "Captions", "sq02-captions.js", 1760),
    # The bot's /quote/build creates the CRM Quote; this gives it an owner. Never blocks the PDF.
    http("5a1e0002-0000-4000-8000-00000000000e", "Assign Quote", "PATCH",
         f"{CRM}/V8/module", 1870, -160, headers=CRM_HDRS,
         body="={{ JSON.stringify({ data: { type: 'AOS_Quotes', id: $('Build Quote').first().json.crm_ref, "
              f"attributes: {{ assigned_user_id: '{ASSIGNEE_ID}' }} }} }}) }}}}",
         notes="Quote owner → Yeet (ASSIGNEE_ID in build.py)"),
    code_node("5a1e0002-0000-4000-8000-00000000000f", "Sales Records", "sq02-sales.js", 1925, 120, crm_lib=True,
              notes="Account, Opportunity (65%), Lead → Converted", onError="continueRegularOutput"),
    if_true("5a1e0002-0000-4000-8000-00000000000a", "Quote OK?",
            "={{ !!$('Build Quote').first().json.pdf_base64 }}", 1980),
    http("5a1e0002-0000-4000-8000-00000000000b", "Attach PDF to CRM", "POST",
         f"{CRM}/V8/module", 2200, headers=CRM_HDRS,
         body="={{ JSON.stringify({ data: { type: 'Notes', attributes: { "
              "name: 'Quotation PDF ' + $('Build Quote').first().json.track_no, "
              "filename: $('Captions').first().json.file_name, "
              "file_mime_type: 'application/pdf', "
              "filecontents: $('Build Quote').first().json.pdf_base64, "
              "parent_type: 'AOS_Quotes', "
              "parent_id: $('Build Quote').first().json.crm_ref, "
              "contact_id: $('Quote Payload').first().json.contact_id, "
              "description: 'Sent to the customer on WhatsApp by n8n SQ-02' } } }) }}",
         notes="Saves the PDF on the CRM Quote"),
    http("5a1e0002-0000-4000-8000-00000000000c", "Send PDF", "POST",
         "={{ $('Check & Prepare').first().json.bot_url }}/send", 2420, headers=[SECRET_HDR],
         body="={{ JSON.stringify({ to: $('Check & Prepare').first().json.to, "
              "jid: $('Check & Prepare').first().json.jid, "
              "document_base64: $('Build Quote').first().json.pdf_base64, "
              "file_name: $('Captions').first().json.file_name, "
              "text: $('Captions').first().json.ok_text }) }}",
         notes="PDF to the customer on WhatsApp"),
    http("5a1e0002-0000-4000-8000-00000000000d", "Send Apology", "POST",
         "={{ $('Check & Prepare').first().json.bot_url }}/send", 2200, 200, headers=[SECRET_HDR],
         body="={{ JSON.stringify({ to: $('Check & Prepare').first().json.to, "
              "jid: $('Check & Prepare').first().json.jid, "
              "text: $('Captions').first().json.fail_text }) }}"),
]
sq02_conns = chain("Quote Request", "Check & Prepare", "CRM Token", "Find Contact", "Contact Found?")
connect(sq02_conns, "Contact Found?", "Quote Payload", 0)
connect(sq02_conns, "Contact Found?", "Create Contact", 1)
connect(sq02_conns, "Create Contact", "Quote Payload")
for a, b in [("Quote Payload", "Build Quote"), ("Build Quote", "Captions"),
             ("Captions", "Assign Quote") if ASSIGNEE_ID else ("Captions", "Sales Records"), ("Assign Quote", "Sales Records"),
             ("Sales Records", "Quote OK?"),
             ("Attach PDF to CRM", "Send PDF")]:
    connect(sq02_conns, a, b)
connect(sq02_conns, "Quote OK?", "Attach PDF to CRM", 0)
connect(sq02_conns, "Quote OK?", "Send Apology", 1)

sq02 = {"id": "SALESQ02QUOTE001", "name": "SQ-02 Build & Send Quote (CRM + PDF + WhatsApp)",
        "nodes": sq02_nodes, "connections": sq02_conns, "settings": SETTINGS, "active": False,
        "pinData": {}}

# ─────────────────────────── SQ-03 Staff Proposal Form ───────────────────────────
DEMO_PARTS = ("Demo part numbers: SOLAR-PNL-620 (panel 620W) · SOLAR-INV-5K-1P / SOLAR-INV-5K-1P-H (5kW 1-phase) · "
              "SOLAR-INV-10K-3P · SOLAR-INV-15K-3P · SOLAR-HYB-5K-1P · SOLAR-HYB-10K-3P (hybrid) · SOLAR-BAT-5KWH · "
              "SOLAR-MNT-METAL / SOLAR-MNT-TILE / SOLAR-MNT-FLAT (per panel) · SOLAR-BOS-1P / SOLAR-BOS-3P · SOLAR-SVC-KWP (per kWp)")
sq03_nodes = [
    node("5a1e0003-0000-4000-8000-000000000001", "Staff Proposal Form", "n8n-nodes-base.formTrigger", 2.6, {
        "formTitle": "Send a solar proposal to a customer",
        "formDescription": "For staff. Enter the case number from the CRM case ([SOLAR-SIZING] SZ-...) and one product per line as PART-NUMBER x QTY. "
                           "The customer receives the list with CRM prices on WhatsApp and can customise it or ask for a quotation.\n\n" + DEMO_PARTS,
        "formFields": {"values": [
            {"fieldLabel": "Case number", "fieldName": "case_no", "requiredField": True, "placeholder": "SZ-ABC123"},
            {"fieldType": "textarea", "fieldLabel": "Product lines (PART-NUMBER x QTY)", "fieldName": "lines", "requiredField": True,
             "placeholder": "SOLAR-PNL-620 x 11\nSOLAR-INV-5K-1P x 1\nSOLAR-MNT-TILE x 11\nSOLAR-BOS-1P x 1\nSOLAR-SVC-KWP x 6.82"},
            {"fieldType": "textarea", "fieldLabel": "Note to customer (optional)", "fieldName": "note", "requiredField": False,
             "placeholder": "e.g. East-facing roof, so we used 11 panels instead of 12."},
        ]},
        "responseMode": "lastNode",
        "options": {"path": "solar-proposal", "appendAttribution": False, "buttonLabel": "Send to customer"},
    }, 0, webhookId="5a1e0003-aaaa-4000-8000-0000000000a3"),
    code_node("5a1e0003-0000-4000-8000-000000000002", "Parse Proposal", "sq03-parse.js", 220),
    if_true("5a1e0003-0000-4000-8000-000000000003", "Lines OK?", "={{ $json.ok }}", 440),
    http("5a1e0003-0000-4000-8000-000000000004", "Send to SQ-01", "POST",
         "http://localhost:5678/webhook/sales-chat", 660, -100, headers=[SECRET_HDR],
         body="={{ JSON.stringify($json.body) }}", timeout=60000,
         notes="SQ-01 prices it from the CRM and sends it on WhatsApp"),
    code_node("5a1e0003-0000-4000-8000-000000000005", "Result", "sq03-result.js", 880),
    node("5a1e0003-0000-4000-8000-000000000006", "Show Result", "n8n-nodes-base.form", 2.5, {
        "operation": "completion", "respondWith": "text",
        "completionTitle": "Solar proposal", "completionMessage": "={{ $json.result }}", "options": {},
    }, 1100),
]
sq03_conns = chain("Staff Proposal Form", "Parse Proposal", "Lines OK?")
connect(sq03_conns, "Lines OK?", "Send to SQ-01", 0)
connect(sq03_conns, "Lines OK?", "Result", 1)
connect(sq03_conns, "Send to SQ-01", "Result")
connect(sq03_conns, "Result", "Show Result")
sq03 = {"id": "SALESQ03STAFF001", "name": "SQ-03 Staff Solar Proposal Form",
        "nodes": sq03_nodes, "connections": sq03_conns, "settings": SETTINGS, "active": False, "pinData": {}}

# ─────────────────────────── SQ-04 Roof Check & Staff Hand-off ───────────────────────────
GKEY = "={{ $env.GOOGLE_SOLAR_API_KEY }}"
sq04_nodes = [
    node("5a1e0004-0000-4000-8000-000000000001", "Roof Check Request", "n8n-nodes-base.webhook", 2,
         {"httpMethod": "POST", "path": "sales-roof-check", "responseMode": "onReceived", "options": {}},
         0, notes="From SQ-01 when the customer gave an address", webhookId="5a1e0004-aaaa-4000-8000-0000000000a4"),
    code_node("5a1e0004-0000-4000-8000-000000000002", "Check & Prepare", "sq04-check.js", 220),
    if_true("5a1e0004-0000-4000-8000-000000000003", "Have Google Key?", "={{ $json.has_key }}", 440,
            notes="env GOOGLE_SOLAR_API_KEY"),
    http("5a1e0004-0000-4000-8000-000000000004", "Geocode Address", "GET",
         "https://maps.googleapis.com/maps/api/geocode/json", 660, -120,
         query=[{"name": "address", "value": "={{ $json.address }}"}, {"name": "region", "value": "my"},
                {"name": "components", "value": "country:MY"}, {"name": "key", "value": GKEY}]),
    http("5a1e0004-0000-4000-8000-000000000005", "Solar API Roof", "GET",
         "https://solar.googleapis.com/v1/buildingInsights:findClosest", 880, -120,
         query=[{"name": "location.latitude", "value": "={{ $json.results?.[0]?.geometry?.location?.lat || 0 }}"},
                {"name": "location.longitude", "value": "={{ $json.results?.[0]?.geometry?.location?.lng || 0 }}"},
                {"name": "requiredQuality", "value": "BASE"}, {"name": "key", "value": GKEY}]),
    code_node("5a1e0004-0000-4000-8000-000000000006", "Evaluate Roof", "sq04-evaluate.js", 1100, -120,
              notes="Trust only a precise, plausible single-building result"),
    node("5a1e0004-0000-4000-8000-000000000007", "No Google Key", "n8n-nodes-base.code", 2,
         {"jsCode": "return [{ json: { ok: false, reason: 'automatic roof check not configured (no GOOGLE_SOLAR_API_KEY)', area_m2: 0, max_panels: 0 } }];"},
         1100, 120),
    if_true("5a1e0004-0000-4000-8000-000000000008", "Roof OK?", "={{ $json.ok }}", 1320),
    http("5a1e0004-0000-4000-8000-000000000009", "Send Roof Result", "POST",
         "http://localhost:5678/webhook/sales-chat", 1540, -120, headers=[SECRET_HDR],
         body="={{ JSON.stringify({ event: 'roof_result', from: $('Check & Prepare').first().json.phone, ok: true, "
              "area_m2: $json.area_m2, max_panels: $json.max_panels, source: $json.source }) }}", timeout=60000,
         notes="SQ-01 sizes the system and sends the proposal"),
    code_node("5a1e0004-0000-4000-8000-00000000000a", "Prepare Staff Case", "sq04-case.js", 1540, 120,
              notes="CONFIG.STAFF_WA = staff WhatsApp to alert"),
    crm_token("5a1e0004-0000-4000-8000-00000000000b", 1760, 120),
    http("5a1e0004-0000-4000-8000-00000000000c", "Create CRM Case", "POST", f"{CRM}/V8/module", 1980, 120,
         headers=CRM_HDRS,
         body="={{ JSON.stringify({ data: { type: 'Cases', attributes: { "
              "name: $('Prepare Staff Case').first().json.case_name, "
              "description: $('Prepare Staff Case').first().json.description, "
              f"priority: 'P2', status: 'New', assigned_user_id: '{ASSIGNEE_ID}' }} }} }}) }}}}",
         notes="Staff work queue in SuiteCRM"),
    if_true("5a1e0004-0000-4000-8000-00000000000d", "Alert Staff?", "={{ !!$('Prepare Staff Case').first().json.staff_to }}", 2200, 120),
    http("5a1e0004-0000-4000-8000-00000000000e", "WhatsApp Staff", "POST",
         "={{ $('Check & Prepare').first().json.bot_url }}/send", 2420, 40, headers=[SECRET_HDR],
         body="={{ JSON.stringify({ to: $('Prepare Staff Case').first().json.staff_to, text: $('Prepare Staff Case').first().json.staff_text }) }}"),
    http("5a1e0004-0000-4000-8000-00000000000f", "Tell Customer: Staff", "POST",
         "http://localhost:5678/webhook/sales-chat", 2640, 120, headers=[SECRET_HDR],
         body="={{ JSON.stringify({ event: 'staff_pending', from: $('Check & Prepare').first().json.phone, "
              "case_no: $('Prepare Staff Case').first().json.case_no }) }}", timeout=60000,
         notes="SQ-01 tells the customer an engineer will reply"),
]
sq04_conns = chain("Roof Check Request", "Check & Prepare", "Have Google Key?")
connect(sq04_conns, "Have Google Key?", "Geocode Address", 0)
connect(sq04_conns, "Have Google Key?", "No Google Key", 1)
connect(sq04_conns, "Geocode Address", "Solar API Roof")
connect(sq04_conns, "Solar API Roof", "Evaluate Roof")
connect(sq04_conns, "Evaluate Roof", "Roof OK?")
connect(sq04_conns, "No Google Key", "Roof OK?")
connect(sq04_conns, "Roof OK?", "Send Roof Result", 0)
connect(sq04_conns, "Roof OK?", "Prepare Staff Case", 1)
connect(sq04_conns, "Prepare Staff Case", "CRM Token")
connect(sq04_conns, "CRM Token", "Create CRM Case")
connect(sq04_conns, "Create CRM Case", "Alert Staff?")
connect(sq04_conns, "Alert Staff?", "WhatsApp Staff", 0)
connect(sq04_conns, "Alert Staff?", "Tell Customer: Staff", 1)
connect(sq04_conns, "WhatsApp Staff", "Tell Customer: Staff")
sq04 = {"id": "SALESQ04ROOF0001", "name": "SQ-04 Roof Check & Staff Hand-off",
        "nodes": sq04_nodes, "connections": sq04_conns, "settings": SETTINGS, "active": False, "pinData": {}}

# ─────────────────────────── SQ-05 CRM Lead Log ───────────────────────────
sq05_nodes = [
    node("5a1e0005-0000-4000-8000-000000000001", "Lead Log", "n8n-nodes-base.webhook", 2,
         {"httpMethod": "POST", "path": "sales-lead-log", "responseMode": "lastNode", "options": {}},
         0, notes="From SQ-01 after every reply", webhookId="5a1e0005-aaaa-4000-8000-0000000000a5"),
    code_node("5a1e0005-0000-4000-8000-000000000002", "Save to Lead", "sq05-lead.js", 220, crm_lib=True,
              notes="Find by WhatsApp number → create or update the Lead"),
]
sq05 = {"id": "SALESQ05LEAD0001", "name": "SQ-05 CRM Lead Log (WhatsApp chat → Leads)",
        "nodes": sq05_nodes, "connections": chain("Lead Log", "Save to Lead"), "settings": SETTINGS,
        "active": False, "pinData": {}}

# ─────────────────────────── SQ-06 Accepted Quote → Invoice + Project ───────────────────────────
sq06_nodes = [
    node("5a1e0006-0000-4000-8000-000000000001", "Every 5 Minutes", "n8n-nodes-base.scheduleTrigger", 1.2,
         {"rule": {"interval": [{"field": "minutes", "minutesInterval": 5}]}}, 0, notes="Quotes accepted by staff in the CRM"),
    node("5a1e0006-0000-4000-8000-000000000003", "Customer Accepted", "n8n-nodes-base.webhook", 2,
         {"httpMethod": "POST", "path": "sales-accept", "responseMode": "onReceived", "options": {}},
         0, 200, notes="From SQ-01 when the customer replies ACCEPT", webhookId="5a1e0006-aaaa-4000-8000-0000000000a6"),
    code_node("5a1e0006-0000-4000-8000-000000000002", "Accepted Quotes", "sq06-accepted.js", 260, 100, crm_lib=True, pay_lib=True,
              notes="Invoice + PDF + payment options + Opportunity 100% + Project and tasks"),
]
sq06_conns = chain("Every 5 Minutes", "Accepted Quotes")
connect(sq06_conns, "Customer Accepted", "Accepted Quotes")
sq06 = {"id": "SALESQ06ACCEPT01", "name": "SQ-06 Accepted Quote → Invoice + Project",
        "nodes": sq06_nodes, "connections": sq06_conns, "settings": SETTINGS,
        "active": False, "pinData": {}}

# ─────────────────────────── SQ-07 Payments (DEMO checkout) ───────────────────────────
def respond(id_, name, x, y):
    return node(id_, name, "n8n-nodes-base.respondToWebhook", 1.1, {
        "respondWith": "text", "responseBody": "={{ $json.html }}",
        "options": {"responseHeaders": {"entries": [{"name": "Content-Type", "value": "text/html; charset=utf-8"}]}},
    }, x, y)


sq07_nodes = [
    node("5a1e0007-0000-4000-8000-000000000001", "Open Payment Page", "n8n-nodes-base.webhook", 2,
         {"httpMethod": "GET", "path": "solar-pay", "responseMode": "responseNode", "options": {}},
         0, 0, notes="Customer opens the link from WhatsApp", webhookId="5a1e0007-aaaa-4000-8000-0000000000a7"),
    code_node("5a1e0007-0000-4000-8000-000000000002", "Payment Page", "sq07-page.js", 220, 0, crm_lib=True, pay_lib=True,
              notes="Invoice, plan choice or schedule, demo card"),
    respond("5a1e0007-0000-4000-8000-000000000003", "Show Page", 440, 0),
    node("5a1e0007-0000-4000-8000-000000000004", "Pay Button", "n8n-nodes-base.webhook", 2,
         {"httpMethod": "POST", "path": "solar-pay", "responseMode": "responseNode", "options": {}},
         0, 200, notes="Customer presses Pay (demo, nothing charged)", webhookId="5a1e0007-aaaa-4000-8000-0000000000a8"),
    code_node("5a1e0007-0000-4000-8000-000000000005", "Record Payment", "sq07-pay.js", 220, 200, crm_lib=True, pay_lib=True,
              notes="Invoice updated, receipt PDF saved and sent on WhatsApp"),
    respond("5a1e0007-0000-4000-8000-000000000006", "Show Result", 440, 200),
    node("5a1e0007-0000-4000-8000-000000000007", "Every Day 09:00", "n8n-nodes-base.scheduleTrigger", 1.2,
         {"rule": {"interval": [{"field": "cronExpression", "expression": "0 9 * * *"}]}}, 0, 400),
    code_node("5a1e0007-0000-4000-8000-000000000008", "Installment Reminders", "sq07-remind.js", 220, 400, crm_lib=True, pay_lib=True,
              notes="WhatsApp reminder when the next installment is due"),
]
sq07_conns = chain("Open Payment Page", "Payment Page", "Show Page")
sq07_conns.update(chain("Pay Button", "Record Payment", "Show Result"))
sq07_conns.update(chain("Every Day 09:00", "Installment Reminders"))
sq07 = {"id": "SALESQ07PAYMENT1", "name": "SQ-07 Payments (demo checkout, installments, receipts)",
        "nodes": sq07_nodes, "connections": sq07_conns, "settings": SETTINGS, "active": False, "pinData": {}}

for wf, fn in [(sq01, "sq01-sales-chat.json"), (sq02, "sq02-build-send-quote.json"),
               (sq03, "sq03-staff-proposal-form.json"), (sq04, "sq04-roof-check.json"),
               (sq05, "sq05-lead-log.json"), (sq06, "sq06-accepted-quote.json"), (sq07, "sq07-payments.json")]:
    (HERE / fn).write_text(json.dumps(wf, ensure_ascii=False, indent=2), encoding="utf-8")
    print("wrote", fn, len(wf["nodes"]), "nodes")
