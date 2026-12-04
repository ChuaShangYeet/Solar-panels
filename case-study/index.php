<?php
// Case study: WhatsApp solar quotation bot. Page parts are in includes/, the stack and toolkit in includes/stack.php.
declare(strict_types=1);
function h($s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
require __DIR__ . '/includes/stack.php';
$title = 'AI Workflow Automation for Solar Installers: WhatsApp Quotation to Payment | JustSimple.ai';
$description = 'Case study: a WhatsApp chatbot that sizes rooftop solar systems, sends CRM-priced PDF quotations, invoices on ACCEPT, collects instalments and opens the installation project. Built with Baileys, n8n, DeepSeek, SuiteCRM and PHP.';
include __DIR__ . '/includes/header.php';
?>

<section class="hero">
  <div class="wrap">
    <p class="crumb">AI solution case studies for solar installers</p>
    <h1>Solar sold on WhatsApp, from chat to paid invoice</h1>
    <p class="lede">A rooftop solar installer in Peninsular Malaysia now sells on one WhatsApp number. The bot asks six questions, sizes the system under Solar ATAP rules, prices it live from SuiteCRM, sends the PDF quotation, then invoices, takes the instalment plan and opens the installation project when the customer replies ACCEPT.</p>
    <ul class="tags" aria-label="Scope">
      <li>AI Workflow Automation</li>
      <li>WhatsApp AI Agent</li>
      <li>Solar EPC &bull; Solar ATAP</li>
      <li>SuiteCRM Integration</li>
    </ul>
  </div>
</section>

<div class="wrap layout">
  <aside class="side" aria-label="On this page">
    <figure class="side-pic">
      <img src="assets/img/solar-panels-on-metal-roof.jpg" alt="Solar panels mounted on a corrugated metal roof" width="1920" height="1440">
    </figure>
    <!-- taste-skill-ignore: numbered section index is the JustSimple case-study house style --><ol class="side-nav">
      <li><a href="#overview"><span>01</span>Overview</a></li>
      <li><a href="#summary"><span>02</span>Executive Summary</a></li>
      <li><a href="#problem"><span>03</span>The Problem</a></li>
      <li><a href="#solution"><span>04</span>The Solution</a></li>
      <li><a href="#showcase"><span>05</span>Product Showcase</a></li>
      <li><a href="#delivery"><span>06</span>How We Built It</a></li>
      <li><a href="#outcome"><span>07</span>The Outcome</a></li>
    </ol>
    <a class="side-repo" href="https://github.com/ChuaShangYeet/Solar-panels">Source on GitHub <span aria-hidden="true">&rarr;</span></a>
  </aside>

  <main class="main">

    <!-- 01 Overview -->
    <section id="overview" class="card reveal">
      <div class="overview-top">
        <figure class="overview-pic">
          <img src="assets/img/taman-maklom-spu-district-20230307-075150.jpg" alt="Rows of tiled terrace-house roofs in a Malaysian housing estate at sunset" width="1920" height="1440" loading="lazy">
        </figure>
        <div>
          <h2>One WhatsApp thread carries the whole sale</h2>
          <p>Sizing, quotation, invoice, payment and the installation hand-off all happen inside the customer's own chat. Staff only step in when a roof can't be measured automatically, and they answer from a console instead of typing on a phone.</p>
        </div>
      </div>
      <h3 class="sub">What the system does</h3>
      <dl class="stats">
        <div><dt>Questions to a sized system</dt><dd>6</dd><p>Bill, roof, roof type, project, phase, battery: in any order, in any message</p></div>
        <div><dt>n8n workflows</dt><dd>7</dd><p>SQ-01 to SQ-07, from chat to receipt</p></div>
        <div><dt>Languages understood</dt><dd>3</dd><p>English, Bahasa Malaysia and Chinese, replies in kind</p></div>
        <div><dt>Payment plans on WhatsApp</dt><dd>5</dd><p>Pay in full, or 3, 6, 9 or 12 monthly credit card instalments</p></div>
      </dl>
      <p class="note">Live on a demo WhatsApp number with a demo catalogue. Client anonymised; product prices are placeholders and the card checkout is a demo that charges nothing.</p>
    </section>

    <!-- 02 Executive Summary -->
    <section id="summary" class="card reveal">
      <h2>Executive Summary</h2>
      <p>Residential solar enquiries arrive on WhatsApp, at night and in three languages. Answering one well takes an engineer: work out kWh from the TNB bill, check the roof, respect the Solar ATAP inverter limits for single- and three-phase homes, then price five kinds of parts from supplier rate cards. By the time the quotation went out, the customer had often asked two other installers.</p>
      <p>JustSimple AI connected the installer's WhatsApp number to seven n8n workflows and their SuiteCRM. DeepSeek reads what the customer means; fixed rules size the system; prices come from the CRM at the moment they are quoted. The quotation PDF arrives in the chat. A reply of ACCEPT turns it into an invoice, a payment link with instalment options, a won opportunity and an installation project with six tasks assigned to the team.</p>
      <dl class="facts">
        <div><dt>Client region &amp; sector</dt><dd>Peninsular Malaysia &bull; residential and commercial rooftop solar (Solar ATAP)</dd></div>
        <div><dt>Channel</dt><dd>One WhatsApp number, linked by QR code to a self-hosted bot</dd></div>
        <div><dt>Systems connected</dt><dd>WhatsApp, n8n, DeepSeek, SuiteCRM, Google Geocoding and Solar API, PDF generators, staff console</dd></div>
      </dl>
    </section>

    <!-- 03 The Problem -->
    <section id="problem" class="card reveal">
      <h2>The Business Challenge</h2>
      <p class="intro">Before the build, every enquiry waited for a person, and every step after the quotation lived in a different place.</p>
      <div class="problems">
        <article>
          <h3>Chats that waited for an engineer</h3>
          <p>"How much for solar?" can't be answered without the bill, the roof and the supply phase. Customers who asked at 10 pm heard back the next working day, if the chat wasn't buried.</p>
        </article>
        <article>
          <h3>Sizing rules that live in one head</h3>
          <p>Solar ATAP caps a single-phase home at a 5 kW inverter, about 12 panels of 620 W. A battery forces a hybrid inverter. Mounting kits follow the roof type. Each quote was redone by hand.</p>
        </article>
        <article>
          <h3>Prices copied into spreadsheets</h3>
          <p>Panels, inverters, batteries, mounting, protection kits and installation per kWp were priced from separate lists. A changed supplier price reached quotations days late.</p>
        </article>
        <article>
          <h3>Nothing joined after "yes"</h3>
          <p>Invoices, instalment schedules, payment reminders and the site-survey hand-off were chased on WhatsApp and paper. The CRM forecast never matched what had actually been won.</p>
        </article>
      </div>
    </section>

    <!-- 04 The Solution -->
    <section id="solution" class="card reveal">
      <h2>Approach</h2>
      <p class="intro">The AI never writes a price. DeepSeek only labels each message ("wants a quote", "bill is RM450", "make it 10 panels"); the reply, the sizing and every ringgit come from fixed rules and SuiteCRM. That keeps quotations correct in any of the three languages.</p>

      <div class="steps">
        <details open>
          <summary>Chat &amp; sizing <span>SQ-01 Sales Chat</span></summary>
          <div class="step-body">
            <h3>Six questions, asked only once</h3>
            <p>The bot forwards every message to n8n. SQ-01 loads the live catalogue, asks DeepSeek what the customer means, and keeps a memory for each number, so "yes please" lands on the right question.</p>
            <ul>
              <li>Answers can come in any order and in one message: "RM450 bill, tile roof, single phase".</li>
              <li>Sizing: kWh from the bill, 105 kWh per kWp a month, capped by phase, roof area and the inverter.</li>
              <li>Customers change the list in words: "make it 10 panels", "add a battery", "use Huawei".</li>
            </ul>
          </div>
        </details>
        <details>
          <summary>Roof check &amp; engineer hand-off <span>SQ-04 &bull; SQ-03</span></summary>
          <div class="step-body">
            <h3>An address instead of a roof size</h3>
            <p>Google Geocoding finds the building and the Google Solar API measures its usable roof. The result is trusted only for a rooftop-precise address and a plausible area; a shared terrace roof is not.</p>
            <ul>
              <li>Otherwise a SuiteCRM Case <code>[SOLAR-SIZING] SZ-9EEL03</code> opens for an engineer, who gets a WhatsApp alert.</li>
              <li>The engineer answers from Solar Desk or the SQ-03 form; the bot prices the list and sends it.</li>
              <li>The customer can keep browsing prices while the case is open, or cancel it.</li>
            </ul>
          </div>
        </details>
        <details>
          <summary>Quotation PDF <span>SQ-02 &bull; SQ-05</span></summary>
          <div class="step-body">
            <h3>A form in the chat, a PDF back</h3>
            <p>The bot sends a short form (name, company, phone, email, address). SQ-02 finds or creates the Contact and Account, builds the CRM Quote with every line, draws the PDF and sends it.</p>
            <ul>
              <li>An Opportunity opens at 65% with a weighted amount in RM, so the forecast is real.</li>
              <li>SQ-05 keeps one Lead per WhatsApp number with the whole chat, then marks it Converted.</li>
              <li>The PDF is saved on the Quote, so staff open the same file the customer saw.</li>
            </ul>
          </div>
        </details>
        <details>
          <summary>ACCEPT, invoice &amp; project <span>SQ-06</span></summary>
          <div class="step-body">
            <h3>One word turns a quote into work</h3>
            <p>The customer replies ACCEPT, or staff set the Quote to Closed Accepted. SQ-06 copies it into an Invoice, sends the invoice PDF with the payment options, and marks the Opportunity Closed Won.</p>
            <ul>
              <li>An installation Project opens with six tasks: site survey, SEDA/TNB application, equipment order, installation, commissioning, handover.</li>
              <li>Each task is assigned to the surveyor, permit officer, procurement or install lead, one after another.</li>
              <li>Every five minutes, quote stages changed by hand are copied to the forecast.</li>
            </ul>
          </div>
        </details>
        <details>
          <summary>Payments &amp; reminders <span>SQ-07</span></summary>
          <div class="step-body">
            <h3>Instalments without a call</h3>
            <p>The customer replies FULL, 3, 6, 9 or 12 and gets a payment link. Each payment updates the CRM Invoice and sends a receipt PDF on WhatsApp; the plan locks after the first payment.</p>
            <ul>
              <li>3 and 6 months are interest free; 9 and 12 months add 1% and 2% once.</li>
              <li>At 09:00 every day, customers with an instalment due get one reminder with the link.</li>
              <li>The checkout is a demo card today; a payment gateway replaces only that box.</li>
            </ul>
          </div>
        </details>
      </div>

      <div class="calc" id="calc">
        <div class="calc-copy">
          <h3>Try the bot's sizing rule</h3>
          <p>The same arithmetic SQ-01 runs before it prices a system. Move the bill and see what the bot would propose.</p>
          <form class="calc-form" onsubmit="return false">
            <label for="bill">Monthly TNB bill <output id="billOut" for="bill">RM450</output></label>
            <input id="bill" type="range" min="80" max="2500" step="10" value="450">
            <fieldset>
              <legend>Supply</legend>
              <label><input type="radio" name="phase" value="single" checked> Single-phase</label>
              <label><input type="radio" name="phase" value="three"> Three-phase</label>
            </fieldset>
            <label for="roof">Roof area for panels, m&sup2; <small>(optional)</small></label>
            <input id="roof" type="number" min="0" max="2000" inputmode="numeric" placeholder="Not sure">
            <label class="check"><input id="bat" type="checkbox"> Battery backup</label>
          </form>
        </div>
        <div class="calc-out" aria-live="polite">
          <div class="calc-figs">
            <div><span>Panels, 620 W</span><strong id="oPanels">12</strong></div>
            <div><span>System size</span><strong id="oKwp">7.44 kWp</strong></div>
            <div><span>Generation</span><strong id="oGen">781 kWh</strong><small id="oCover">77% of 1,013 kWh used</small></div>
            <div><span>Inverter</span><strong id="oInv">&ge; 4.96 kW</strong><small id="oInvNote">on-grid, single-phase</small></div>
          </div>
          <p class="calc-why" id="oWhy">Capped at 12 panels: a single-phase home is limited to a 5 kW inverter under Solar ATAP.</p>
          <p class="calc-foot">Preliminary, as the bot says: the final design is confirmed after a site survey. Rules from <code>sq01-decide.js</code>; prices are left out because the demo catalogue uses placeholders.</p>
        </div>
      </div>
    </section>

    <!-- 05 Showcase -->
    <section id="showcase" class="showcase reveal">
      <div class="card show-head">
        <h2>Product Showcase</h2>
        <p class="intro">Five things the installer's customers and staff actually use, captured from the running system. Names and numbers are demo data.</p>
      </div>

      <article class="panel panel-night">
        <div class="panel-copy">
          <h3>The conversation</h3>
          <p>A homeowner in Kajang asks for solar. The roof can't be measured from the address, so an engineer answers through a CRM case. The grey lines show what n8n did behind each message. Scroll inside the phone to read the whole thread.</p>
        </div>
        <div class="phone">
          <div class="phone-top"><span class="avatar">S</span><div><b>Solar Sales</b><small>online</small></div></div>
          <ol class="thread" data-ui tabindex="0" aria-label="Sample WhatsApp conversation">
            <li class="in">Hi, I want solar for my house</li>
            <li class="out">Great, I can suggest a solar system for you! Please tell me:<br>1) What is the project: home, shop or factory?<br>2) Your average monthly TNB bill (RM) or kWh used<br>3) The roof area for the panels, or the property address and I'll check the roof size<br>4) Roof type: metal sheet, tiles or flat concrete?<br>5) Single- or three-phase supply?<br>6) Do you want battery backup?</li>
            <li class="in">Home. Bill about RM450, tile roof, 12 Jalan Contoh 3, Taman Demo, Kajang</li>
            <li class="out">Thanks! Let me check the roof size for that address, one moment&hellip;</li>
            <li class="sys">SQ-04 &bull; no rooftop-precise match &rarr; SuiteCRM Case SZ-9EEL03, engineer alerted</li>
            <li class="out">I couldn't measure your roof automatically, so I've passed it to our engineer (ref SZ-9EEL03). They will calculate the right system and send the product list to you here. This usually takes 1–2 working days.</li>
            <li class="sys">Engineer sends the list from Solar Desk &rarr; SQ-01 prices it from SuiteCRM</li>
            <li class="out">Our engineer prepared this solar system for you:<br>&bull; 12 &times; Solar Panel 620W N-type<br>&bull; 1 &times; On-grid Inverter 5kW 1-phase<br>&bull; 12 &times; Mounting Kit, Tile Roof<br>&bull; 1 &times; Protection &amp; Cabling Kit 1-phase<br>&bull; 7.44 &times; Installation &amp; Solar ATAP Application<br><br>System size: 7.44 kWp (about 781 kWh/month)<br>Are you OK with this list? Would you like a quotation?</li>
            <li class="in">OK, quotation please</li>
            <li class="sys">SQ-02 &bull; Contact, Account, Quote, Opportunity 65% &bull; PDF saved on the Quote</li>
            <li class="out file"><span class="pdf">PDF</span><span>Quotation-Q-20261204-0931.pdf<small>1 page</small></span></li>
            <li class="in">ACCEPT</li>
            <li class="sys">SQ-06 &bull; Invoice #2, Opportunity Closed Won, installation Project with 6 tasks</li>
            <li class="out">How would you like to pay? Credit card only. Reply FULL, 3, 6, 9 or 12.</li>
            <li class="in">6</li>
            <li class="sys">SQ-07 &bull; payment recorded on the Invoice &bull; receipt PDF RC2-01</li>
            <li class="out">Payment received, thank you! Receipt RC2-01. Our project team will contact you to arrange the site survey.</li>
          </ol>
        </div>
      </article>

      <article class="panel panel-sky">
        <div class="panel-copy">
          <h3>Quotation, invoice and payment</h3>
          <p>The quotation is drawn by the bot with pdfkit from the CRM Quote's own lines, with a Bill To block and decimal quantities such as 6.2 kWp of installation. After ACCEPT the customer picks a plan on a phone-sized page, and after the first payment sees the schedule with every receipt.</p>
          <ul class="panel-list">
            <li>Interest added once to the total, split into equal months</li>
            <li>Paying twice or refreshing never records a payment twice</li>
            <li>Every receipt is saved on the CRM Invoice</li>
          </ul>
        </div>
        <div class="trio">
          <figure class="doc"><img src="assets/shots/quote-pdf.jpg" alt="The quotation PDF: five lines from solar panels to installation, grand total RM19,160" width="1240" height="1754" loading="lazy"><figcaption>Quotation PDF</figcaption></figure>
          <figure class="ph"><img src="assets/shots/pay-choose.jpg" alt="Payment page on a phone with five plans and the 6-month plan selected" width="780" height="2128" loading="lazy"><figcaption>Choose a plan</figcaption></figure>
          <figure class="ph"><img src="assets/shots/pay-schedule.jpg" alt="Payment schedule on a phone showing payment 1 paid and payment 2 next" width="780" height="1688" loading="lazy"><figcaption>Schedule after payment 1</figcaption></figure>
        </div>
      </article>

      <article class="panel panel-stone">
        <div class="panel-copy">
          <h3>Solar Desk, the engineer's console</h3>
          <p>When the bot hands a roof to staff, the engineer opens the case and sees the customer, the address with a map link, why automatic sizing failed and the chat so far. They start from the bot's sizing, edit the lines against live CRM prices, and press send. The sizing rules are checked in the browser and again by the PHP back end before anything leaves.</p>
        </div>
        <figure class="wide"><img src="assets/shots/console-case.jpg" alt="Solar Desk case SZ-9EEL03: customer and site details on the left, the proposal with five product lines, 7.44 kWp and rule checks on the right" width="2880" height="1800" loading="lazy"></figure>
        <div class="pair">
          <figure><img src="assets/shots/console-overview.jpg" alt="Solar Desk overview with open sizing cases and latest conversations" width="2880" height="1800" loading="lazy"><figcaption>Overview</figcaption></figure>
          <figure><img src="assets/shots/console-quotes.jpg" alt="Solar Desk quotations list with totals and stages" width="2880" height="1800" loading="lazy"><figcaption>Quotations from SuiteCRM</figcaption></figure>
        </div>
      </article>

      <article class="panel panel-sun">
        <div class="panel-copy">
          <h3>The customer website</h3>
          <p>A small site for the installer (sample brand Bumbung Cerah Solar) that sends every visitor into the same WhatsApp flow: a bill calculator, the systems, the quotation steps and a PDPA privacy notice. The pages are PHP, so the calculator gives the same list even with JavaScript off.</p>
          <a class="text-link" href="https://github.com/ChuaShangYeet/Solar-panels/tree/main/website">Website source <span aria-hidden="true">&rarr;</span></a>
        </div>
        <div class="site-pair">
          <figure class="wide"><img src="assets/shots/site-home.jpg" alt="Website home page: terrace houses at sunset with the line Six answers on WhatsApp, a priced system back" width="2880" height="1800" loading="lazy"></figure>
          <figure class="ph"><img src="assets/shots/site-home-phone.jpg" alt="The same home page on a phone" width="780" height="1688" loading="lazy"></figure>
        </div>
      </article>
    </section>

    <!-- 06 Delivery -->
    <section id="delivery" class="card reveal">
      <h2>How We Built It</h2>
      <p class="intro">Three phases, each running on the live demo number before the next began.</p>
      <ol class="phases">
        <li>
          <span class="phase-tag">Phase 01 &bull; 27 Nov 2026</span>
          <h3>WhatsApp to quotation</h3>
          <p>Routed the bot's number to n8n, built the chat brain (SQ-01) and the quotation builder (SQ-02), then the solar sizing rules, the address roof check (SQ-04) and the engineer form (SQ-03). Fourteen solar products with specs went into SuiteCRM.</p>
        </li>
        <li>
          <span class="phase-tag">Phase 02 &bull; Sales pipeline</span>
          <h3>Leads, invoices, projects, payments</h3>
          <p>Added the CRM Lead log (SQ-05), ACCEPT to Invoice, Opportunity and Project (SQ-06), and the instalment checkout with receipts and daily reminders (SQ-07). Invoice and receipt PDFs are written inside n8n.</p>
        </li>
        <li>
          <span class="phase-tag">Phase 03 &bull; 30 Nov 2026</span>
          <h3>Staff console and website</h3>
          <p>Shipped Solar Desk in Docker next to the bot (its back end now plain PHP 8), assigned new cases and quotes to the sales engineer, turned on staff WhatsApp alerts, and built the customer website around the same flow.</p>
        </li>
      </ol>

      <h3 class="sub">Core technology stack &amp; business role</h3>
      <div class="table-wrap">
        <table class="stack">
          <thead><tr><th scope="col">Tool</th><th scope="col">What it does here</th></tr></thead>
          <tbody>
<?php foreach ($stack as [$tool, $code, $role]): ?>
            <tr><th scope="row"><?= h($tool) ?><?= $code ? ' <code>' . h($code) . '</code>' : '' ?></th><td><?= $role ?></td></tr>
<?php endforeach ?>
          </tbody>
        </table>
      </div>

      <h3 class="sub">How it was built, tested and shipped</h3>
      <ul class="toolkit">
<?php foreach ($toolkit as [$tool, $what]): ?>
        <li><b><?= h($tool) ?></b> <?= $what ?></li>
<?php endforeach ?>
      </ul>
    </section>

    <!-- 07 Outcome -->
    <section id="outcome" class="reveal">
      <h2 class="outcome-h">Business Impact</h2>
      <div class="impact">
        <article>
          <h3>A sized answer at any hour</h3>
          <p>A homeowner who messages at night gets the six questions straight away and a priced system as soon as the bill and roof are known, in the language they wrote in.</p>
        </article>
        <article>
          <h3>Quotes that can't drift from the CRM</h3>
          <p>Prices are read from SuiteCRM when the quote is built and the sizing rules are code, so every quotation follows the same Solar ATAP limits and the current price list.</p>
        </article>
        <article>
          <h3>Engineers work only on hard roofs</h3>
          <p>Shared terrace roofs and unclear addresses reach a named engineer as a CRM case with everything the bot already knows. Everything else never needs them.</p>
        </article>
        <article>
          <h3>A forecast that matches the chats</h3>
          <p>Every quotation is an Opportunity with a weighted amount in RM; ACCEPT closes it as won, opens the invoice and assigns the installation tasks the same minute.</p>
        </article>
      </div>
      <div class="next card">
        <h3>Before going live with real customers</h3>
        <ul>
          <li>Add a Google Cloud key so roofs are measured automatically instead of always going to the engineer.</li>
          <li>Swap the demo card box for a payment gateway such as Billplz, iPay88 or Stripe.</li>
          <li>Put a login on the engineer form and confirm the sizing rules and prices with the installer.</li>
        </ul>
      </div>
    </section>
  </main>
</div>

<?php include __DIR__ . '/includes/footer.php'; ?>
