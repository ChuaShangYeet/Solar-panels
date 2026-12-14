"""Assemble the n8n workflow JSON files (v2) from the .js Code-node sources.

Run:  python build.py   →  writes sq00 … sq07 workflow JSON files
Import with:  n8n import:workflow --input=<file>

v2: nothing client-specific is in the server environment any more.
  - Keys and passwords: 4 n8n Credentials (fixed ids below, filled in by the client in n8n → Credentials).
  - Everything else (addresses, company name, staff): the "SQ Settings" data table (created by SQ-00 Setup).
  - The workflows call each other with Execute Workflow (no localhost HTTP calls, no shared secret between them).
"""
import json
import pathlib

HERE = pathlib.Path(__file__).parent
code = lambda f: (HERE / f).read_text(encoding="utf-8")

CFG = "$('Config').first().json"
CRM = "={{ " + CFG + ".crm_url }}/Api"
# The 4 credentials. Fixed ids so every workflow finds them after import; the client only fills in the values.
CREDS = {
    "bot": ("httpHeaderAuth", "SQCREDWABOT00001", "SQ WhatsApp Bot"),     # x-webhook-secret, same value as the bot's N8N_FORWARD_SECRET
    "crm": ("httpCustomAuth", "SQCREDSUITECRM01", "SQ SuiteCRM"),         # {"body": {grant_type, client_id, client_secret, username, password}}
    "ai": ("deepSeekApi", "SQCREDDEEPSEEK01", "SQ DeepSeek"),             # DeepSeek API key
    "google": ("httpQueryAuth", "SQCREDGOOGLE0001", "SQ Google Maps"),    # key=<Google Maps Platform key>
}
SETTINGS_TABLE = {"__rl": True, "mode": "name", "value": "SQ Settings"}
WF = {"sq00": "SALESQ00SETUP001", "sq01": "SALESQ01CHAT0001", "sq02": "SALESQ02QUOTE001", "sq03": "SALESQ03STAFF001",
      "sq04": "SALESQ04ROOF0001", "sq05": "SALESQ05LEAD0001", "sq06": "SALESQ06ACCEPT01", "sq07": "SALESQ07PAYMENT1"}
CRM_HDRS = [
    {"name": "Authorization", "value": "=Bearer {{ $('CRM Token').first().json.access_token }}"},
    {"name": "Accept", "value": "application/vnd.api+json"},
    {"name": "Content-Type", "value": "application/vnd.api+json"},
]
JSON_RESP = {"response": {"response": {"responseFormat": "json"}}}
# Everything that differs per client is in the credentials and the SQ Settings table, so the JSON is the same for every client.


def cred(kind):
    t, i, n = CREDS[kind]
    return {t: {"id": i, "name": n}}


def node(id_, name, type_, version, params, x, y=0, notes="", **extra):
    n = {"parameters": params, "id": id_, "name": name, "type": type_,
         "typeVersion": version, "position": [x, y]}
    if notes:
        n["notes"] = notes
        n["notesInFlow"] = True
    n.update(extra)
    return n


def code_node(id_, name, file, x, y=0, notes="", crm_lib=False, pdf_lib=False, pay_lib=False, **extra):
    js = code(file) if file.endswith(".js") else file
    # Shared helpers, prepended in this order: payment plans (pay-lib) use rm() from the PDF writer (pdf-lib).
    if pay_lib:
        js = code("pay-lib.js") + "\n" + js
    if pdf_lib or pay_lib:
        js = code("pdf-lib.js") + "\n" + js
    if crm_lib:  # the shared SuiteCRM helper (crm.list / get / create / update / link)
        js = code("crm-lib.js") + "\n" + js
    if crm_lib or pdf_lib or pay_lib:  # the libraries read the SQ Settings through the "Config" node
        js = "const CFG = " + CFG + ";   // SQ Settings (see the Config node)\n" + js
    return node(id_, name, "n8n-nodes-base.code", 2, {"jsCode": js}, x, y, notes, **extra)


def http(id_, name, method, url, x, y=0, headers=None, body=None, query=None, form=None,
         timeout=30000, notes="", continue_on_fail=True, auth=None, **more):
    p = {"method": method, "url": url, "options": {**JSON_RESP, "timeout": timeout}}
    if auth == "ai":
        p["authentication"] = "predefinedCredentialType"
        p["nodeCredentialType"] = CREDS[auth][0]
    elif auth:
        p["authentication"] = "genericCredentialType"
        p["genericAuthType"] = CREDS[auth][0]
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
    if auth:
        extra["credentials"] = cred(auth)
    return node(id_, name, "n8n-nodes-base.httpRequest", 4.2, p, x, y, notes, **extra, **more)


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
    # The login details are in the "SQ SuiteCRM" credential (Custom Auth, added to the JSON body); crm_url in SQ Settings.
    return http(id_, "CRM Token", "POST", f"{CRM}/access_token", x, y, body="{}", auth="crm",
                continue_on_fail=False, notes="Logs in to SuiteCRM (credential SQ SuiteCRM)", executeOnce=True)


def settings(id_a, id_b, x, y=0):
    """The SQ Settings data table → one "Config" item that every later node reads with $('Config')."""
    return [
        node(id_a, "Settings", "n8n-nodes-base.dataTable", 1.1,
             {"operation": "get", "dataTableId": SETTINGS_TABLE, "returnAll": True}, x, y,
             notes="Data table SQ Settings (n8n → Data tables)", executeOnce=True, alwaysOutputData=True),
        code_node(id_b, "Config", "// Turns the SQ Settings rows (key, value) into one object: $('Config').first().json.<key>\n"
                  "const cfg = {};\n"
                  "for (const r of $('Settings').all()) { const k = String(r.json.key || '').trim(); if (k) cfg[k] = String(r.json.value ?? '').trim(); }\n"
                  "const url = v => String(v || '').trim().replace(/\\/+$/, '');\n"
                  "cfg.bot_url = url(cfg.bot_url); cfg.crm_url = url(cfg.crm_url); cfg.public_url = url(cfg.public_url) + '/';\n"
                  "return [{ json: cfg }];", x + 220, y),
    ]


def called_by(id_, name, x, y=0, notes=""):
    """Sub-workflow trigger: the caller passes one object, "data"."""
    return node(id_, name, "n8n-nodes-base.executeWorkflowTrigger", 1.1,
                {"inputSource": "workflowInputs", "workflowInputs": {"values": [{"name": "data", "type": "object"}]}},
                x, y, notes)


def call_wf(id_, name, wf, data, x, y=0, wait=True, each=False, notes="", back_call=False):
    """Execute Workflow: runs the PUBLISHED version of another SQ workflow by its fixed id and hands it {data}.
    n8n only publishes a workflow once the workflows it calls are published. SQ-01 and SQ-04 / SQ-06 call each other,
    so SQ-01's calls to them give the id as an expression (back_call=True), which n8n doesn't check at publish time.
    Publish order: SQ-05, SQ-02, SQ-01, then SQ-03, SQ-04, SQ-06, SQ-07."""
    return node(id_, name, "n8n-nodes-base.executeWorkflow", 1.2, {
        "workflowId": {"__rl": True, "mode": "id", "value": ("=" if back_call else "") + WF[wf]},
        "workflowInputs": {"mappingMode": "defineBelow", "value": {"data": data}, "matchingColumns": [],
                           "schema": [{"id": "data", "displayName": "data", "required": False, "defaultMatch": False,
                                       "display": True, "canBeUsedToMatch": True, "type": "object", "removed": False}],
                           "attemptToConvertTypes": False, "convertFieldsToString": True},
        "mode": "each" if each else "once",
        "options": {"waitForSubWorkflow": wait},
    }, x, y, notes, onError="continueRegularOutput")


def split_events(id_, name, x, y=0):
    """One item per WhatsApp event in $json.events (none → the branch stops)."""
    return node(id_, name, "n8n-nodes-base.splitOut", 1, {"fieldToSplitOut": "events", "include": "noOtherFields", "options": {}},
                x, y, alwaysOutputData=False)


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

# ─────────────────────────── SQ-00 Setup (creates the SQ Settings data table) ───────────────────────────
DEFAULTS = [  # key, default value, what it is (shown in the table's "note" column)
    ("public_url", "", "Public address of this n8n, e.g. https://n8n.yourdomain.com/ (payment links and the staff form)"),
    ("bot_url", "", "The WhatsApp bot that sends the replies, e.g. http://chatbot-bot-clientname-1:3200"),
    ("crm_url", "", "SuiteCRM address where /Api/access_token answers. SuiteCRM 8: https://crm.yourdomain.com/public, SuiteCRM 7: no /public"),
    ("company_name", "", "Company name on the invoice, receipt and payment page (same as the bot's QUOTE_COMPANY)"),
    ("company_line", "", "One line under the company name on the PDFs, e.g. Solar systems & installation, Malaysia"),
    ("assignee_id", "", "SuiteCRM user id (36 characters) that owns new Leads, Quotes, Cases and Projects. Empty = unassigned"),
    ("currency_id", "-99", "SuiteCRM currency id for Ringgit. -99 if RM is the CRM's default currency"),
    ("staff_wa", "", "Staff WhatsApp number(s) told about new engineer cases, digits only, comma separated. Empty = no alert"),
    ("staff_surveyor", "", "SuiteCRM user id for site survey tasks. Empty = assignee_id"),
    ("staff_permit", "", "SuiteCRM user id for SEDA / TNB application tasks. Empty = assignee_id"),
    ("staff_procurement", "", "SuiteCRM user id for equipment order tasks. Empty = assignee_id"),
    ("staff_installer", "", "SuiteCRM user id for installation, testing and handover tasks. Empty = assignee_id"),
    ("deepseek_model", "deepseek-chat", "DeepSeek model name"),
    ("roof_check", "off", "on = estimate the roof from the customer's address with Google (needs the SQ Google Maps credential). off = staff do it"),
]
SETUP_NOTE = """## Setup, step by step
1. **Credentials** (left menu → Credentials): open each one and fill it in.
   - **SQ WhatsApp Bot**: Name `x-webhook-secret`, Value = the bot's N8N_FORWARD_SECRET
   - **SQ SuiteCRM**: the JSON with client_id, client_secret, username, password
   - **SQ DeepSeek**: API key
   - **SQ Google Maps**: Name `key`, Value = Google key (only if roof_check is on)
2. Click **Execute workflow** below. It creates the **SQ Settings** data table (running it again only adds missing rows).
3. Left menu → **Data tables → SQ Settings**: fill in the **value** column. The **note** column says what each one is.
4. Publish SQ-01 to SQ-07."""
sq00_nodes = [
    node("5a1e0000-0000-4000-8000-000000000001", "Run Setup", "n8n-nodes-base.manualTrigger", 1, {}, 0, 0),
    node("5a1e0000-0000-4000-8000-000000000002", "Create Settings Table", "n8n-nodes-base.dataTable", 1.1, {
        "resource": "table", "operation": "create", "tableName": "SQ Settings",
        "columns": {"column": [{"name": "key", "type": "string"}, {"name": "value", "type": "string"},
                               {"name": "note", "type": "string"}]},
        "options": {"createIfNotExists": True}}, 220, 0, notes="Keeps the table if it's already there"),
    code_node("5a1e0000-0000-4000-8000-000000000003", "Default Rows",
              "// One row per setting. Values are only used for rows that don't exist yet.\nreturn " +
              json.dumps([{"key": k, "value": v, "note": n} for k, v, n in DEFAULTS], ensure_ascii=False) +
              ".map(r => ({ json: r }));", 440, 0, executeOnce=True),
    node("5a1e0000-0000-4000-8000-000000000004", "Only New Settings", "n8n-nodes-base.dataTable", 1.1, {
        "operation": "rowNotExists", "dataTableId": SETTINGS_TABLE,
        "filters": {"conditions": [{"keyName": "key", "condition": "eq", "keyValue": "={{ $json.key }}"}]}},
        660, 0, notes="Never overwrites a value you already set"),
    node("5a1e0000-0000-4000-8000-000000000005", "Add Rows", "n8n-nodes-base.dataTable", 1.1, {
        "operation": "insert", "dataTableId": SETTINGS_TABLE,
        "columns": {"mappingMode": "autoMapInputData", "value": {}, "matchingColumns": [], "schema": []}, "options": {}},
        880, 0),
    node("5a1e0000-0000-4000-8000-000000000006", "Setup Guide", "n8n-nodes-base.stickyNote", 1,
         {"content": SETUP_NOTE, "height": 360, "width": 620, "color": 4}, 0, -420),
]
sq00 = {"id": WF["sq00"], "name": "SQ-00 Setup (run once: creates the SQ Settings table)",
        "nodes": sq00_nodes, "connections": chain("Run Setup", "Create Settings Table", "Default Rows", "Only New Settings", "Add Rows"),
        "settings": SETTINGS, "active": False, "pinData": {}}

# ─────────────────────────── SQ-01 Sales Chat ───────────────────────────
# SQ-01 keeps the CRM token for 10 minutes (CRM Cache), so later CRM calls take it from Build AI Prompt.
SQ01_HDRS = [{"name": "Authorization", "value": "=Bearer {{ $('Build AI Prompt').first().json.crm_token }}"}] + CRM_HDRS[1:]
sq01_nodes = [
    node("5a1e0001-0000-4000-8000-000000000001", "WhatsApp In", "n8n-nodes-base.webhook", 2,
         {"httpMethod": "POST", "path": "sales-chat", "authentication": "headerAuth", "responseMode": "lastNode", "options": {}},
         0, notes="Customer messages from the bot (N8N_CHAT_URL). Secret: credential SQ WhatsApp Bot",
         webhookId="5a1e0001-aaaa-4000-8000-0000000000a1", credentials=cred("bot")),
    called_by("5a1e0001-0000-4000-8000-000000000017", "Called by Other Workflows", 0, 200,
              notes="Events from SQ-03, SQ-04, SQ-06, SQ-07"),
    *settings("5a1e0001-0000-4000-8000-000000000018", "5a1e0001-0000-4000-8000-000000000019", 220, 100),
    code_node("5a1e0001-0000-4000-8000-000000000002", "Check & Normalize", "sq01-check.js", 660,
              notes="De-duplicate, events only from other workflows"),
    code_node("5a1e0001-0000-4000-8000-00000000001a", "CRM Cache", "sq01-cache.js", 880,
              notes="CRM login + products kept 10 min"),
    if_true("5a1e0001-0000-4000-8000-00000000001b", "Refresh CRM?", "={{ $json.refresh }}", 1100,
            notes="Only every 10 minutes"),
    crm_token("5a1e0001-0000-4000-8000-000000000003", 1320, -140),
    http("5a1e0001-0000-4000-8000-000000000004", "CRM Products", "GET",
         f"{CRM}/V8/module/AOS_Products", 1540, -140, headers=CRM_HDRS,
         query=[{"name": "page[size]", "value": "100"},
                {"name": "fields[AOS_Products]", "value": "name,price,part_number,description"}],
         continue_on_fail=False, notes="Live catalogue, prices and solar specs from SuiteCRM"),
    code_node("5a1e0001-0000-4000-8000-000000000005", "Build AI Prompt", "sq01-prompt.js", 1320,
              notes="Loads this customer's chat state"),
    if_true("5a1e0001-0000-4000-8000-00000000000c", "Customer Message?", "={{ $json.needs_ai }}", 1540,
            notes="Events skip the AI"),
    http("5a1e0001-0000-4000-8000-000000000006", "AI Understand", "POST",
         "https://api.deepseek.com/chat/completions", 1760, -120, auth="ai",
         body="={{ JSON.stringify($json.body) }}", timeout=45000,
         notes="DeepSeek reads the message (credential SQ DeepSeek)"),
    code_node("5a1e0001-0000-4000-8000-000000000007", "Decide Reply", "sq01-decide.js", 1980,
              notes="State machine, solar calculator, reply text (prices from CRM)"),
    if_true("5a1e0001-0000-4000-8000-00000000000d", "Has Message?", "={{ !!$json.text && !!$json.to }}", 2200),
    http("5a1e0001-0000-4000-8000-000000000008", "Send Reply", "POST",
         "={{ $json.bot_url }}/send", 2420, -120, auth="bot",
         body="={{ JSON.stringify($json.doc ? { to: $json.to, jid: $json.jid, text: $json.text, document_base64: $json.doc.base64, file_name: $json.doc.file_name } : { to: $json.to, jid: $json.jid, text: $json.text }) }}",
         timeout=60000, notes="WhatsApp reply through the bot (credential SQ WhatsApp Bot)"),
    call_wf("5a1e0001-0000-4000-8000-000000000014", "Save to CRM Lead (SQ-05)", "sq05",
            "={{ $('Decide Reply').first().json.lead_log || {} }}", 2530, -260, notes="Chat + details → SuiteCRM Lead"),
    if_true("5a1e0001-0000-4000-8000-000000000009", "Quote Requested?",
            "={{ !!$('Decide Reply').first().json.build }}", 2640, -120, executeOnce=True),
    call_wf("5a1e0001-0000-4000-8000-00000000000a", "Start Quote (SQ-02)", "sq02",
            "={{ $('Decide Reply').first().json.build }}", 2860, -240, wait=False, notes="Hands over to SQ-02"),
    if_true("5a1e0001-0000-4000-8000-000000000015", "Accept Requested?",
            "={{ !!$('Decide Reply').first().json.accept }}", 2860, -40, executeOnce=True,
            notes="Customer accepted the quotation on WhatsApp"),
    call_wf("5a1e0001-0000-4000-8000-000000000016", "Start Accept (SQ-06)", "sq06",
            "={{ $('Decide Reply').first().json.accept }}", 3080, -160, wait=False, back_call=True,
            notes="Hands over to SQ-06: invoice, payment options, project"),
    if_true("5a1e0001-0000-4000-8000-00000000000e", "Roof Check Requested?",
            "={{ !!$('Decide Reply').first().json.roof_check }}", 2860, 0, executeOnce=True),
    call_wf("5a1e0001-0000-4000-8000-00000000000f", "Start Roof Check (SQ-04)", "sq04",
            "={{ $('Decide Reply').first().json.roof_check }}", 3080, -60, wait=False, back_call=True, notes="Address → roof size, else staff"),
    if_true("5a1e0001-0000-4000-8000-000000000010", "Close CRM Case?",
            "={{ !!$('Decide Reply').first().json.close_case }}", 3080, 160, executeOnce=True,
            notes="Customer cancelled while an engineer case was open"),
    http("5a1e0001-0000-4000-8000-000000000011", "Find CRM Case", "GET",
         f"{CRM}/V8/module/Cases", 3300, 80, headers=SQ01_HDRS,
         query=[{"name": "filter[name][eq]", "value": "={{ $('Decide Reply').first().json.close_case }}"},
                {"name": "fields[Cases]", "value": "name,state"}]),
    if_true("5a1e0001-0000-4000-8000-000000000012", "Case Still Open?",
            "={{ ($json.data || []).some(c => c.attributes.state !== 'Closed') }}", 3520, 80),
    http("5a1e0001-0000-4000-8000-000000000013", "Close CRM Case", "PATCH",
         f"{CRM}/V8/module", 3740, 0, headers=SQ01_HDRS,
         body="={{ JSON.stringify({ data: { type: 'Cases', id: $json.data.find(c => c.attributes.state !== 'Closed').id, "
              "attributes: { state: 'Closed', status: 'Closed_Closed', resolution: 'Customer cancelled the request on WhatsApp.' } } }) }}",
         notes="Case → Closed, so staff don't work on it"),
    node("5a1e0001-0000-4000-8000-00000000000b", "Done", "n8n-nodes-base.noOp", 1, {}, 3960, 240),
]
# Moves the nodes after the CRM calls right, to make room for CRM Cache / Refresh CRM?
for n in sq01_nodes:
    if n["position"][0] >= 1320 and n["name"] not in ("CRM Token", "CRM Products"):
        n["position"][0] += 440
sq01_conns = chain("WhatsApp In", "Settings", "Config", "Check & Normalize", "CRM Cache", "Refresh CRM?", "CRM Token",
                   "CRM Products", "Build AI Prompt", "Customer Message?")
connect(sq01_conns, "Refresh CRM?", "Build AI Prompt", 1)
connect(sq01_conns, "Called by Other Workflows", "Settings")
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

sq01 = {"id": WF["sq01"], "name": "SQ-01 Sales Chat (WhatsApp price / solar project → quotation)",
        "nodes": sq01_nodes, "connections": sq01_conns, "settings": SETTINGS, "active": False,
        "pinData": {}}

# ─────────────────────────── SQ-02 Build & Send Quote ───────────────────────────
sq02_nodes = [
    called_by("5a1e0002-0000-4000-8000-000000000001", "Called by SQ-01", 0, notes="SQ-01 has all the details"),
    *settings("5a1e0002-0000-4000-8000-000000000010", "5a1e0002-0000-4000-8000-000000000011", 220),
    code_node("5a1e0002-0000-4000-8000-000000000002", "Check & Prepare", "sq02-check.js", 660),
    crm_token("5a1e0002-0000-4000-8000-000000000003", 880),
    http("5a1e0002-0000-4000-8000-000000000004", "Find Contact", "GET",
         f"{CRM}/V8/module/Contacts", 1100, headers=CRM_HDRS,
         query=[{"name": "filter[phone_mobile][eq]", "value": "={{ $('Check & Prepare').first().json.customer.phone }}"},
                {"name": "fields[Contacts]", "value": "first_name,last_name,phone_mobile"}],
         notes="Existing customer? (by mobile number)"),
    if_true("5a1e0002-0000-4000-8000-000000000005", "Contact Found?",
            "={{ ($json.data || []).length > 0 }}", 1320),
    http("5a1e0002-0000-4000-8000-000000000006", "Create Contact", "POST",
         f"{CRM}/V8/module", 1540, 200, headers=CRM_HDRS,
         body="={{ JSON.stringify({ data: { type: 'Contacts', attributes: { "
              "first_name: $('Check & Prepare').first().json.customer.first_name, "
              "last_name: $('Check & Prepare').first().json.customer.last_name, "
              "phone_mobile: $('Check & Prepare').first().json.customer.phone, "
              "email1: $('Check & Prepare').first().json.customer.email, "
              "primary_address_street: $('Check & Prepare').first().json.customer.address, "
              "lead_source: 'Other', "
              "description: 'Created by the WhatsApp quotation bot (n8n SQ-02)' } } }) }}",
         notes="New customer → CRM Contact"),
    code_node("5a1e0002-0000-4000-8000-000000000007", "Quote Payload", "sq02-payload.js", 1760),
    http("5a1e0002-0000-4000-8000-000000000008", "Build Quote", "POST",
         "={{ $('Check & Prepare').first().json.bot_url }}/quote/build", 1980, auth="bot",
         body="={{ JSON.stringify($json.body) }}", timeout=120000,
         notes="Bot: CRM Quote + line items + PDF"),
    code_node("5a1e0002-0000-4000-8000-000000000009", "Captions", "sq02-captions.js", 2200),
    # The bot's /quote/build creates the CRM Quote; this gives it an owner. Never blocks the PDF.
    http("5a1e0002-0000-4000-8000-00000000000e", "Assign Quote", "PATCH",
         f"{CRM}/V8/module", 2310, -160, headers=CRM_HDRS,
         body="={{ JSON.stringify({ data: { type: 'AOS_Quotes', id: $('Build Quote').first().json.crm_ref, "
              "attributes: { assigned_user_id: $('Config').first().json.assignee_id || '' } } }) }}",
         notes="Quote owner → assignee_id in SQ Settings"),
    code_node("5a1e0002-0000-4000-8000-00000000000f", "Sales Records", "sq02-sales.js", 2365, 120, crm_lib=True,
              notes="Account, Opportunity (65%), Lead → Converted", onError="continueRegularOutput"),
    if_true("5a1e0002-0000-4000-8000-00000000000a", "Quote OK?",
            "={{ !!$('Build Quote').first().json.pdf_base64 }}", 2420),
    http("5a1e0002-0000-4000-8000-00000000000b", "Attach PDF to CRM", "POST",
         f"{CRM}/V8/module", 2640, headers=CRM_HDRS,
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
         "={{ $('Check & Prepare').first().json.bot_url }}/send", 2860, auth="bot",
         body="={{ JSON.stringify({ to: $('Check & Prepare').first().json.to, "
              "jid: $('Check & Prepare').first().json.jid, "
              "document_base64: $('Build Quote').first().json.pdf_base64, "
              "file_name: $('Captions').first().json.file_name, "
              "text: $('Captions').first().json.ok_text }) }}",
         notes="PDF to the customer on WhatsApp"),
    http("5a1e0002-0000-4000-8000-00000000000d", "Send Apology", "POST",
         "={{ $('Check & Prepare').first().json.bot_url }}/send", 2640, 200, auth="bot",
         body="={{ JSON.stringify({ to: $('Check & Prepare').first().json.to, "
              "jid: $('Check & Prepare').first().json.jid, "
              "text: $('Captions').first().json.fail_text }) }}"),
]
sq02_conns = chain("Called by SQ-01", "Settings", "Config", "Check & Prepare", "CRM Token", "Find Contact", "Contact Found?")
connect(sq02_conns, "Contact Found?", "Quote Payload", 0)
connect(sq02_conns, "Contact Found?", "Create Contact", 1)
connect(sq02_conns, "Create Contact", "Quote Payload")
for a, b in [("Quote Payload", "Build Quote"), ("Build Quote", "Captions"),
             ("Captions", "Assign Quote"), ("Assign Quote", "Sales Records"),
             ("Sales Records", "Quote OK?"),
             ("Attach PDF to CRM", "Send PDF")]:
    connect(sq02_conns, a, b)
connect(sq02_conns, "Quote OK?", "Attach PDF to CRM", 0)
connect(sq02_conns, "Quote OK?", "Send Apology", 1)

sq02 = {"id": WF["sq02"], "name": "SQ-02 Build & Send Quote (CRM + PDF + WhatsApp)",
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
    call_wf("5a1e0003-0000-4000-8000-000000000004", "Send to SQ-01", "sq01", "={{ $json.body }}", 660, -100,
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
sq03 = {"id": WF["sq03"], "name": "SQ-03 Staff Solar Proposal Form",
        "nodes": sq03_nodes, "connections": sq03_conns, "settings": SETTINGS, "active": False, "pinData": {}}

# ─────────────────────────── SQ-04 Roof Check & Staff Hand-off ───────────────────────────
sq04_nodes = [
    called_by("5a1e0004-0000-4000-8000-000000000001", "Called by SQ-01", 0, notes="The customer gave an address"),
    *settings("5a1e0004-0000-4000-8000-000000000010", "5a1e0004-0000-4000-8000-000000000011", 220),
    code_node("5a1e0004-0000-4000-8000-000000000002", "Check & Prepare", "sq04-check.js", 660),
    if_true("5a1e0004-0000-4000-8000-000000000003", "Roof Check On?", "={{ $json.has_key }}", 880,
            notes="roof_check in SQ Settings"),
    http("5a1e0004-0000-4000-8000-000000000004", "Geocode Address", "GET",
         "https://maps.googleapis.com/maps/api/geocode/json", 1100, -120, auth="google",
         query=[{"name": "address", "value": "={{ $json.address }}"}, {"name": "region", "value": "my"},
                {"name": "components", "value": "country:MY"}], notes="Credential SQ Google Maps"),
    http("5a1e0004-0000-4000-8000-000000000005", "Solar API Roof", "GET",
         "https://solar.googleapis.com/v1/buildingInsights:findClosest", 1320, -120, auth="google",
         query=[{"name": "location.latitude", "value": "={{ $json.results?.[0]?.geometry?.location?.lat || 0 }}"},
                {"name": "location.longitude", "value": "={{ $json.results?.[0]?.geometry?.location?.lng || 0 }}"},
                {"name": "requiredQuality", "value": "BASE"}]),
    code_node("5a1e0004-0000-4000-8000-000000000006", "Evaluate Roof", "sq04-evaluate.js", 1540, -120,
              notes="Trust only a precise, plausible single-building result"),
    code_node("5a1e0004-0000-4000-8000-000000000007", "Roof Check Off",
              "return [{ json: { ok: false, reason: 'automatic roof check is off (roof_check in SQ Settings)', area_m2: 0, max_panels: 0 } }];",
              1540, 120),
    if_true("5a1e0004-0000-4000-8000-000000000008", "Roof OK?", "={{ $json.ok }}", 1760),
    call_wf("5a1e0004-0000-4000-8000-000000000009", "Send Roof Result (SQ-01)", "sq01",
            "={{ { event: 'roof_result', from: $('Check & Prepare').first().json.phone, ok: true, "
            "area_m2: $json.area_m2, max_panels: $json.max_panels, source: $json.source } }}", 1980, -120,
            notes="SQ-01 sizes the system and sends the proposal"),
    code_node("5a1e0004-0000-4000-8000-00000000000a", "Prepare Staff Case", "sq04-case.js", 1980, 120,
              notes="staff_wa in SQ Settings = staff WhatsApp to alert"),
    crm_token("5a1e0004-0000-4000-8000-00000000000b", 2200, 120),
    http("5a1e0004-0000-4000-8000-00000000000c", "Create CRM Case", "POST", f"{CRM}/V8/module", 2420, 120,
         headers=CRM_HDRS,
         body="={{ JSON.stringify({ data: { type: 'Cases', attributes: { "
              "name: $('Prepare Staff Case').first().json.case_name, "
              "description: $('Prepare Staff Case').first().json.description, "
              "priority: 'P2', status: 'New', assigned_user_id: $('Config').first().json.assignee_id || '' } } }) }}",
         notes="Staff work queue in SuiteCRM"),
    if_true("5a1e0004-0000-4000-8000-00000000000d", "Alert Staff?", "={{ !!$('Prepare Staff Case').first().json.staff_to }}", 2640, 120),
    http("5a1e0004-0000-4000-8000-00000000000e", "WhatsApp Staff", "POST",
         "={{ $('Check & Prepare').first().json.bot_url }}/send", 2860, 40, auth="bot",
         body="={{ JSON.stringify({ to: $('Prepare Staff Case').first().json.staff_to, text: $('Prepare Staff Case').first().json.staff_text }) }}"),
    call_wf("5a1e0004-0000-4000-8000-00000000000f", "Tell Customer: Staff (SQ-01)", "sq01",
            "={{ { event: 'staff_pending', from: $('Check & Prepare').first().json.phone, "
            "case_no: $('Prepare Staff Case').first().json.case_no } }}", 3080, 120,
            notes="SQ-01 tells the customer an engineer will reply"),
]
sq04_conns = chain("Called by SQ-01", "Settings", "Config", "Check & Prepare", "Roof Check On?")
connect(sq04_conns, "Roof Check On?", "Geocode Address", 0)
connect(sq04_conns, "Roof Check On?", "Roof Check Off", 1)
connect(sq04_conns, "Geocode Address", "Solar API Roof")
connect(sq04_conns, "Solar API Roof", "Evaluate Roof")
connect(sq04_conns, "Evaluate Roof", "Roof OK?")
connect(sq04_conns, "Roof Check Off", "Roof OK?")
connect(sq04_conns, "Roof OK?", "Send Roof Result (SQ-01)", 0)
connect(sq04_conns, "Roof OK?", "Prepare Staff Case", 1)
connect(sq04_conns, "Prepare Staff Case", "CRM Token")
connect(sq04_conns, "CRM Token", "Create CRM Case")
connect(sq04_conns, "Create CRM Case", "Alert Staff?")
connect(sq04_conns, "Alert Staff?", "WhatsApp Staff", 0)
connect(sq04_conns, "Alert Staff?", "Tell Customer: Staff (SQ-01)", 1)
connect(sq04_conns, "WhatsApp Staff", "Tell Customer: Staff (SQ-01)")
sq04 = {"id": WF["sq04"], "name": "SQ-04 Roof Check & Staff Hand-off",
        "nodes": sq04_nodes, "connections": sq04_conns, "settings": SETTINGS, "active": False, "pinData": {}}

# ─────────────────────────── SQ-05 CRM Lead Log ───────────────────────────
sq05_nodes = [
    called_by("5a1e0005-0000-4000-8000-000000000001", "Called by SQ-01", 0, notes="After every reply"),
    *settings("5a1e0005-0000-4000-8000-000000000010", "5a1e0005-0000-4000-8000-000000000011", 220),
    crm_token("5a1e0005-0000-4000-8000-000000000012", 660),
    code_node("5a1e0005-0000-4000-8000-000000000002", "Save to Lead", "sq05-lead.js", 880, crm_lib=True,
              notes="Find by WhatsApp number → create or update the Lead"),
]
sq05 = {"id": WF["sq05"], "name": "SQ-05 CRM Lead Log (WhatsApp chat → Leads)",
        "nodes": sq05_nodes, "connections": chain("Called by SQ-01", "Settings", "Config", "CRM Token", "Save to Lead"),
        "settings": SETTINGS, "active": False, "pinData": {}}

# ─────────────────────────── SQ-06 Accepted Quote → Invoice + Project ───────────────────────────
sq06_nodes = [
    node("5a1e0006-0000-4000-8000-000000000001", "Every 5 Minutes", "n8n-nodes-base.scheduleTrigger", 1.2,
         {"rule": {"interval": [{"field": "minutes", "minutesInterval": 5}]}}, 0, notes="Quotes accepted by staff in the CRM"),
    called_by("5a1e0006-0000-4000-8000-000000000003", "Called by SQ-01", 0, 200, notes="The customer replied ACCEPT"),
    *settings("5a1e0006-0000-4000-8000-000000000010", "5a1e0006-0000-4000-8000-000000000011", 220, 100),
    crm_token("5a1e0006-0000-4000-8000-000000000012", 660, 100),
    code_node("5a1e0006-0000-4000-8000-000000000002", "Accepted Quotes", "sq06-accepted.js", 880, 100, crm_lib=True, pay_lib=True,
              notes="Invoice + PDF + payment options + Opportunity 100% + Project and tasks"),
    split_events("5a1e0006-0000-4000-8000-000000000013", "Chat Events", 1100, 100),
    call_wf("5a1e0006-0000-4000-8000-000000000014", "Send to Chat (SQ-01)", "sq01", "={{ $json }}", 1320, 100, each=True,
            notes="Invoice PDF and payment options on WhatsApp"),
]
sq06_conns = chain("Every 5 Minutes", "Settings", "Config", "CRM Token", "Accepted Quotes", "Chat Events", "Send to Chat (SQ-01)")
connect(sq06_conns, "Called by SQ-01", "Settings")
sq06 = {"id": WF["sq06"], "name": "SQ-06 Accepted Quote → Invoice + Project",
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
    node("5a1e0007-0000-4000-8000-000000000004", "Pay Button", "n8n-nodes-base.webhook", 2,
         {"httpMethod": "POST", "path": "solar-pay", "responseMode": "responseNode", "options": {}},
         0, 200, notes="Customer presses Pay (demo, nothing charged)", webhookId="5a1e0007-aaaa-4000-8000-0000000000a8"),
    node("5a1e0007-0000-4000-8000-000000000007", "Every Day 09:00", "n8n-nodes-base.scheduleTrigger", 1.2,
         {"rule": {"interval": [{"field": "cronExpression", "expression": "0 9 * * *"}]}}, 0, 400),
    *settings("5a1e0007-0000-4000-8000-000000000010", "5a1e0007-0000-4000-8000-000000000011", 220, 200),
    crm_token("5a1e0007-0000-4000-8000-000000000012", 660, 200),
    node("5a1e0007-0000-4000-8000-000000000013", "Which Request?", "n8n-nodes-base.switch", 3, {
        "mode": "expression", "numberOutputs": 3,
        "output": "={{ $('Open Payment Page').isExecuted ? 0 : $('Pay Button').isExecuted ? 1 : 2 }}", "options": {}},
        880, 200, notes="Page, Pay, or the 09:00 reminders"),
    code_node("5a1e0007-0000-4000-8000-000000000002", "Payment Page", "sq07-page.js", 1100, 0, crm_lib=True, pay_lib=True,
              notes="Invoice, plan choice or schedule, demo card"),
    respond("5a1e0007-0000-4000-8000-000000000003", "Show Page", 1320, 0),
    code_node("5a1e0007-0000-4000-8000-000000000005", "Record Payment", "sq07-pay.js", 1100, 200, crm_lib=True, pay_lib=True,
              notes="Invoice updated, receipt PDF saved"),
    respond("5a1e0007-0000-4000-8000-000000000006", "Show Result", 1320, 200),
    split_events("5a1e0007-0000-4000-8000-000000000014", "Receipt Events", 1540, 200),
    call_wf("5a1e0007-0000-4000-8000-000000000015", "Send Receipt (SQ-01)", "sq01", "={{ $json }}", 1760, 200, each=True,
            notes="Receipt PDF on WhatsApp"),
    code_node("5a1e0007-0000-4000-8000-000000000008", "Installment Reminders", "sq07-remind.js", 1100, 400, crm_lib=True, pay_lib=True,
              notes="Finds installments that are due"),
    split_events("5a1e0007-0000-4000-8000-000000000016", "Reminder Events", 1320, 400),
    call_wf("5a1e0007-0000-4000-8000-000000000017", "Send Reminders (SQ-01)", "sq01", "={{ $json }}", 1540, 400, each=True,
            notes="WhatsApp reminder with the payment link"),
]
sq07_conns = chain("Open Payment Page", "Settings", "Config", "CRM Token", "Which Request?")
connect(sq07_conns, "Pay Button", "Settings")
connect(sq07_conns, "Every Day 09:00", "Settings")
connect(sq07_conns, "Which Request?", "Payment Page", 0)
connect(sq07_conns, "Which Request?", "Record Payment", 1)
connect(sq07_conns, "Which Request?", "Installment Reminders", 2)
sq07_conns.update(chain("Payment Page", "Show Page"))
sq07_conns.update(chain("Record Payment", "Show Result", "Receipt Events", "Send Receipt (SQ-01)"))
sq07_conns.update(chain("Installment Reminders", "Reminder Events", "Send Reminders (SQ-01)"))
sq07 = {"id": WF["sq07"], "name": "SQ-07 Payments (demo checkout, installments, receipts)",
        "nodes": sq07_nodes, "connections": sq07_conns, "settings": SETTINGS, "active": False, "pinData": {}}

for wf, fn in [(sq00, "sq00-setup.json"), (sq01, "sq01-sales-chat.json"), (sq02, "sq02-build-send-quote.json"),
               (sq03, "sq03-staff-proposal-form.json"), (sq04, "sq04-roof-check.json"),
               (sq05, "sq05-lead-log.json"), (sq06, "sq06-accepted-quote.json"), (sq07, "sq07-payments.json")]:
    js = json.dumps(wf, ensure_ascii=False, indent=2)
    assert "$env" not in js, fn + " still uses $env"
    (HERE / fn).write_text(js, encoding="utf-8")
    print("wrote", fn, len(wf["nodes"]), "nodes")
