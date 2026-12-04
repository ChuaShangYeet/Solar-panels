<?php
// Bumbung Cerah Solar, home page. The sizer is drawn here from the query string first, so it works
// with scripts off (the form submits by GET); assets/site.js then redraws it live as answers change.
declare(strict_types=1);
require __DIR__ . '/includes/sizing.php';
$in = sizer_input($_GET);
// ' checked' on the radio button that matches the answer.
function ck(string $name, string $value): string {
    global $in;
    $v = $name === 'battery' ? ($in['battery'] ? 'yes' : 'no') : (string)$in[$name];
    return $v === $value ? ' checked' : '';
}
$size = size_system($in, $in['lang']);
$needAddr = $in['roofBy'] === 'address' && $in['address'] === '';
$sendHref = wa_link(first_message(['address' => $in['address'] ?: '…'] + $in, $in['lang']));
$title = 'Bumbung Cerah Solar | Rooftop solar, sized and quoted on WhatsApp';
$description = 'Answer six questions on WhatsApp and get a solar system sized from live prices, then the PDF quotation in the same chat. English, Bahasa Melayu or 中文. Peninsular Malaysia.';
include __DIR__ . '/includes/head.php';
?>
<body>
<a class="skip" href="#size">Skip to the sizer</a>

<div class="hero-pics">
  <figure class="hero-a">
    <img class="fade on" src="assets/img/taman-maklom-spu-district-20230307-075150.jpg" width="1920" height="1440" alt="Sunset over the clay-tiled roofs of two-storey terrace houses in Taman Maklom, Penang">
    <img class="fade" src="assets/img/taman-bidor-jaya-batang-padang-district-20231226.jpg" width="1920" height="1440" alt="A long row of tiled terrace roofs in Taman Bidor Jaya, Perak" loading="lazy">
    <img class="fade" src="assets/img/taman-sungai-puyu.jpg" width="1600" height="1200" alt="Corner terrace houses with metal and tile roofs in Taman Sungai Puyu, Penang" loading="lazy">
    <div class="hero-phone">
      <p>Six answers on WhatsApp, a priced system back, then the PDF quotation in the same chat.</p>
      <a class="btn" data-wa href="<?= wa_link() ?>">Chat on WhatsApp</a>
    </div>
  </figure>
  <figure class="hero-b">
    <img src="assets/img/corrugated-metal-roof-2.jpg" width="1920" height="1440" alt="Close view of a green metal-sheet roof, its ribs and screw heads" loading="lazy">
    <figcaption>Metal sheet: the roof type most shops and factories have.</figcaption>
  </figure>
</div>

<header class="rail">
  <h1><a href="#size">Bumbung Cerah Solar</a></h1>
  <p class="say">Six answers on WhatsApp, a priced system back.</p>
  <nav aria-label="Main">
    <a href="#chat">How it works</a>
    <a href="#prices">Prices</a>
    <a class="btn" data-wa href="<?= wa_link() ?>">Chat on WhatsApp</a>
  </nav>
</header>

<main id="after-hero">

<!-- The live thing: the bot's six questions, and the list it would send back -->
<section class="grid section" id="size" aria-labelledby="size-h">
  <div class="size-intro" data-rise>
    <h2 class="h2" id="size-h">Size your roof like the bot</h2>
    <p>These are the six questions our WhatsApp bot asks. Answer them here and the slip shows the list it will send you, priced from the same product list and checked by the same Solar ATAP rules.</p>
    <form id="sizer" data-roof-by="<?= $in['roofBy'] ?>" method="get" action="index.php#size" novalidate>
      <fieldset>
        <legend>What is the project?</legend>
        <div class="seg">
          <input type="radio" name="type" id="t-home" value="home"<?= ck('type', 'home') ?>><label for="t-home">Home</label>
          <input type="radio" name="type" id="t-shop" value="shop"<?= ck('type', 'shop') ?>><label for="t-shop">Shop</label>
          <input type="radio" name="type" id="t-fac" value="factory"<?= ck('type', 'factory') ?>><label for="t-fac">Factory</label>
        </div>
      </fieldset>
      <fieldset>
        <legend><label for="bill">Your average monthly TNB bill</label></legend>
        <div class="bill">
          <span class="money-in"><span>RM</span><input id="bill" name="bill" type="number" inputmode="numeric" min="50" max="50000" step="10" value="<?= num($in['bill']) ?>"></span>
          <input name="billRange" type="range" min="50" max="3000" step="10" value="<?= num(min(3000, $in['bill'])) ?>" aria-label="Monthly TNB bill">
        </div>
      </fieldset>
      <fieldset>
        <legend>The roof for the panels</legend>
        <div class="seg">
          <input type="radio" name="roofBy" id="r-area" value="area"<?= ck('roofBy', 'area') ?>><label for="r-area">I know the area</label>
          <input type="radio" name="roofBy" id="r-addr" value="address"<?= ck('roofBy', 'address') ?>><label for="r-addr">Not sure: use my address</label>
        </div>
        <div class="roof-by when-area"><label class="vh" for="area">Roof area in square metres</label><span class="money-in"><input id="area" name="area" type="number" inputmode="numeric" min="5" max="20000" value="<?= num($in['areaField']) ?>" style="width:6ch"><span style="padding-right:14px">m²</span></span></div>
        <div class="roof-by when-address"><label class="vh" for="address">Property address</label><input class="text-in" id="address" name="address" type="text" autocomplete="street-address" placeholder="e.g. 12, Jalan Maklom 3, Butterworth" value="<?= h($in['addressField']) ?>"></div>
      </fieldset>
      <fieldset>
        <legend>Roof type</legend>
        <div class="seg">
          <input type="radio" name="roof" id="f-metal" value="metal_deck"<?= ck('roof', 'metal_deck') ?>><label for="f-metal">Metal sheet</label>
          <input type="radio" name="roof" id="f-tile" value="tile"<?= ck('roof', 'tile') ?>><label for="f-tile">Tiles</label>
          <input type="radio" name="roof" id="f-flat" value="flat"<?= ck('roof', 'flat') ?>><label for="f-flat">Flat concrete</label>
        </div>
      </fieldset>
      <fieldset>
        <legend>Single- or three-phase supply?</legend>
        <div class="seg">
          <input type="radio" name="phase" id="p-1" value="single"<?= ck('phase', 'single') ?>><label for="p-1">Single</label>
          <input type="radio" name="phase" id="p-3" value="three"<?= ck('phase', 'three') ?>><label for="p-3">Three</label>
          <input type="radio" name="phase" id="p-u" value="unsure"<?= ck('phase', 'unsure') ?>><label for="p-u">Not sure</label>
        </div>
      </fieldset>
      <fieldset>
        <legend>Battery backup?</legend>
        <div class="seg">
          <input type="radio" name="battery" id="b-no" value="no"<?= ck('battery', 'no') ?>><label for="b-no">No</label>
          <input type="radio" name="battery" id="b-yes" value="yes"<?= ck('battery', 'yes') ?>><label for="b-yes">Yes</label>
        </div>
      </fieldset>
      <fieldset>
        <legend>Chat in</legend>
        <div class="seg">
          <input type="radio" name="lang" id="l-en" value="en"<?= ck('lang', 'en') ?>><label for="l-en">English</label>
          <input type="radio" name="lang" id="l-ms" value="ms"<?= ck('lang', 'ms') ?>><label for="l-ms">Bahasa Melayu</label>
          <input type="radio" name="lang" id="l-zh" value="zh"<?= ck('lang', 'zh') ?>><label for="l-zh" lang="zh">中文</label>
        </div>
      </fieldset>
      <button class="btn nojs-only" type="submit">Show my list</button>
    </form>
  </div>

  <div class="slip-field" aria-live="polite">
    <div id="slip" lang="<?= $in['lang'] ?>">
<?php include __DIR__ . '/includes/slip.php' ?>
    </div>
    <div class="send">
      <a class="btn" id="sendWa" href="<?= h($sendHref) ?>" target="_blank" rel="noopener"<?= $needAddr ? ' aria-disabled="true"' : '' ?>>Send these answers on WhatsApp</a>
      <p id="sendNote"><?= $needAddr ? 'Type the address first, or switch to roof area.' : 'Opens WhatsApp with your answers already typed. Press send and the bot replies with this list.' ?></p>
    </div>
  </div>
</section>

<!-- How the chat runs, beside the bot's own words -->
<section class="grid section" id="chat" aria-labelledby="chat-h">
  <div class="chat-list" data-rise>
    <h2 class="h2" id="chat-h">From hello to a PDF, in one chat</h2>
    <p>Nobody calls you and there is no form to fill. The bot answers day and night; an engineer steps in only when your roof needs measuring.</p>
    <div class="rows">
      <h3>In the chat</h3>
      <ul>
        <li><span>Say you want solar, in English, BM or 中文</span><span>any time</span></li>
        <li><span>Answer six questions, in any order</span><span>about 2 minutes</span></li>
        <li><span>Read your sized list with live prices</span><span>seconds</span></li>
        <li><span>Change it: “make it 10 panels”, “add a battery”</span><span>rechecked at once</span></li>
        <li><span>Send name, company, phone, email and address</span><span>one message</span></li>
        <li><span>Receive the PDF quotation in the same chat</span><span>moments later</span></li>
      </ul>
      <h3>If your roof needs measuring</h3>
      <ul class="eng">
        <li><span>The bot opens a request for our engineer</span><span>ref SZ-xxxxxx</span></li>
        <li><span>The engineer sends your list to the chat</span><span>1–2 working days</span></li>
        <li><span>Ask prices meanwhile, or type “cancel”</span><span>any time</span></li>
      </ul>
      <h3>After you accept the quotation</h3>
      <ul class="after">
        <li><span>Site survey</span><span>1 day, 3 days after</span></li>
        <li><span>SEDA and TNB application</span><span>5 days</span></li>
        <li><span>Equipment order and delivery</span><span>5 days</span></li>
        <li><span>Installation on the roof</span><span>3 days</span></li>
        <li><span>Testing and commissioning</span><span>1 day</span></li>
        <li><span>Handover and training</span><span>1 day</span></li>
      </ul>
    </div>
  </div>

  <figure class="convo" data-ui data-rise>
    <figcaption>The bot’s own replies, for a terrace house with a RM350 bill.</figcaption>
    <ol>
      <li class="me">I want solar for my house</li>
      <li class="bot">Great, I can suggest a solar system for you! Please tell me:
1) What is the project — home, shop or factory?
2) Your average monthly TNB bill (RM) or kWh used
3) The roof area for the panels — or, if you're not sure, the property address and I'll check the roof size
4) Roof type: metal sheet, tiles or flat concrete?
5) Single- or three-phase supply? (not sure is fine)
6) Do you want battery backup?</li>
      <li class="me">House, bill about RM350, roof around 60 m², tiles, not sure about phase, no battery</li>
      <li class="bot">Suggested solar system for you:
• 12 × Solar Panel 620W N-type — RM8,400.00
• 1 × On-grid Inverter 5kW 1-phase — RM4,200.00
• 12 × Mounting Kit – Tile Roof (per panel) — RM2,520.00
• 1 × Protection &amp; Cabling Kit 1-phase — RM1,800.00
• 7.44 × Installation &amp; Solar ATAP Application (per kWp) — RM6,696.00

System size: 7.44 kWp (about 781 kWh/month)
Estimated total: RM23,616.00</li>
      <li class="me">ok, quotation please</li>
      <li class="bot">Please provide your name, company name (if any), phone number, email and address.</li>
      <li class="bot pdf">Quotation-Q-2026….pdf<span>Here is your quotation. Our sales team will follow up with you.</span></li>
    </ol>
  </figure>
</section>

<!-- Roofs: the bot asks the roof type because the mounting changes -->
<section class="grid section" id="roofs" aria-labelledby="roofs-h">
  <div class="roofs-side" data-rise>
    <h2 class="h2" id="roofs-h">Three roofs we fit</h2>
    <a class="link" href="#prices">Mounting prices</a>
    <p class="note">The roof type changes only the mounting kit, one per panel. The panels, inverter and rules stay the same.</p>
  </div>
  <div class="run" data-rise>
    <figure class="frame lift"><img src="assets/img/taman-maklom-spu-district-20230307-075150.jpg" width="1920" height="1440" alt="Clay-tiled terrace roofs in Taman Maklom, Penang, at sunset" loading="lazy"><figcaption><span>Tiles, Taman Maklom</span><span>RM210 a panel</span></figcaption></figure>
    <figure class="frame"><img src="assets/img/corrugated-metal-roof-3.jpg" width="1920" height="1440" alt="A long metal-sheet roof seen from above" loading="lazy"><figcaption><span>Metal sheet</span><span>RM150 a panel</span></figcaption></figure>
    
    <figure class="frame"><img src="assets/img/renovation-of-a-two-storey-terraced-house.jpg" width="1920" height="1424" alt="A flat concrete roof terrace on a two-storey terrace house in Selangor" loading="lazy"><figcaption><span>Flat concrete, Selangor</span><span>RM260 a panel</span></figcaption></figure>
    <figure class="frame"><img src="assets/img/taman-bidor-jaya-batang-padang-district-20231226.jpg" width="1920" height="1440" alt="A row of tiled single-storey terrace roofs in Bidor, Perak" loading="lazy"><figcaption><span>Terrace row, Bidor</span><span>12 panels on single-phase</span></figcaption></figure>
    <figure class="frame"><img src="assets/img/solar-panels-on-metal-roof.jpg" width="1920" height="1440" alt="Rows of solar panels covering a pitched metal roof" loading="lazy"><figcaption><span>Panels on metal sheet</span><span>2.69 m² each</span></figcaption></figure>
    
  </div>
</section>

<!-- The rules, in the one yellow field -->
<section class="rules section" id="rules" aria-labelledby="rules-h">
  <div class="grid">
    <div class="rules-head" data-rise>
      <h2 class="h2" id="rules-h">The rules behind every list</h2>
      <p>The AI only reads what you mean. Sizes and prices come from these fixed rules and our product list, so the same answers always give the same system.</p>
    </div>
    <dl data-rise>
      <div><dt>Energy a month from each kWp of panels</dt><dd>105 kWh</dd></div>
      <div><dt>Bill turned into usage, per kWh</dt><dd>RM0.4443</dd></div>
      <div><dt>Most panels on single-phase, under the Solar ATAP inverter cap</dt><dd>12</dd></div>
      <div><dt>Most panels on three-phase</dt><dd>32</dd></div>
      <div><dt>Roof needed per 620 W panel, with walkways</dt><dd>3.36 m²</dd></div>
      <div><dt>Smallest inverter for your panels</dt><dd>kWp ÷ 1.5</dd></div>
      <div><dt>Most panels with a battery on three-phase, on our 10 kW hybrid</dt><dd>24</dd></div>
    </dl>
  </div>
</section>

<!-- Prices set like a menu -->
<section class="grid section" id="prices" aria-labelledby="prices-h">
  <div class="prices-side" data-rise>
    <h2 class="h2" id="prices-h">Price list</h2>
    <p>Every item the bot can put on your list. It reads these from our product list on every message, so a price change reaches the chat at once.</p>
    <img src="assets/img/solar-panels-on-metal-roof.jpg" width="1920" height="1440" alt="Solar panels on a pitched metal roof, close" loading="lazy">
  </div>
  <div class="menu" data-rise>
    <section>
      <h3>Panels</h3>
      <ul><li><b>Solar panel 620 W, N-type</b><span>RM700</span><i>Each. Takes 2.69 m² of roof.</i></li></ul>
    </section>
    <section>
      <h3>On-grid inverters</h3>
      <ul>
        <li><b>5 kW, single-phase</b><span>RM4,200</span><i>For up to 12 panels.</i></li>
        <li><b>5 kW, single-phase, Huawei</b><span>5,100</span><i>Ask for it by name in the chat.</i></li>
        <li><b>10 kW, three-phase</b><span>7,400</span><i>For up to 24 panels.</i></li>
        <li><b>15 kW, three-phase</b><span>9,800</span><i>For up to 32 panels.</i></li>
      </ul>
    </section>
    <section>
      <h3>Hybrid inverters and battery</h3>
      <ul>
        <li><b>Hybrid 5 kW, single-phase</b><span>RM6,900</span><i>Battery-ready.</i></li>
        <li><b>Hybrid 10 kW, three-phase</b><span>11,800</span><i>Battery-ready.</i></li>
        <li><b>Lithium battery 5 kWh</b><span>8,500</span><i>Sized to store about a third of what your panels make in a day.</i></li>
      </ul>
    </section>
    <section>
      <h3>Mounting, per panel</h3>
      <ul>
        <li><b>Metal sheet</b><span>RM150</span></li>
        <li><b>Tile roof</b><span>210</span></li>
        <li><b>Flat concrete</b><span>260</span></li>
      </ul>
    </section>
    <section>
      <h3>Protection and cabling</h3>
      <ul>
        <li><b>Single-phase kit</b><span>RM1,800</span><i>One per system.</i></li>
        <li><b>Three-phase kit</b><span>2,900</span><i>One per system.</i></li>
      </ul>
    </section>
    <section>
      <h3>Installation</h3>
      <ul><li><b>Installation and Solar ATAP application</b><span>RM900</span><i>Per kWp of panels, so 7.44 kWp is RM6,696.</i></li></ul>
    </section>
  </div>
</section>

<!-- Questions answered as reading text -->
<section class="grid section" id="faq" aria-labelledby="faq-h">
  <div class="faq-side" data-rise>
    <h2 class="h2" id="faq-h">Questions</h2>
    <p>Anything else, ask the bot, or type “agent” and our sales team replies in business hours.</p>
  </div>
  <div class="answers" data-rise>
    <p><b>Which languages does the bot speak?</b> English, Bahasa Melayu and Chinese. It replies in the language you write in, and the quotation follows.</p>
    <p><b>Do I have to answer in order?</b> No. Send everything in one message or a bit at a time; the bot keeps what you gave and asks only for what is missing.</p>
    <p><b>I don't know my phase.</b> Say “not sure”. The bot assumes single-phase for a home or shop and three-phase for a factory, and tells you so in the list.</p>
    <p><b>Why only 12 panels?</b> Solar ATAP limits a single-phase system to a 5 kW inverter, which carries about 7.44 kWp: twelve 620 W panels. Three-phase allows up to 32.</p>
    <p><b>I don't know my roof size.</b> Send the address instead. If the roof can't be measured from it, our engineer works it out and sends your list to the same chat, usually in 1–2 working days.</p>
    <p><b>Can I change the list?</b> Yes, in plain words: “make it 10 panels”, “add a battery”, “use the Huawei inverter”. The rules are checked again; a battery switches the inverter to hybrid, which on three-phase carries up to 24 panels.</p>
    <p><b>Is the price final?</b> The list is preliminary. The final design is confirmed at the site survey, before you pay anything.</p>
    <p><b>What goes on the quotation?</b> Every line of your list, with your name, company (reply “skip” for a home), phone, email and address in a Bill To block.</p>
    <p><b>Can I stop halfway?</b> Type “cancel”. It also closes any request waiting with our engineer.</p>
    <p><b>What happens when I accept?</b> We send the invoice, due in 30 days, and book the work: survey, SEDA and TNB application, equipment, installation, commissioning, handover.</p>
    <p><b>Do you work in Sabah or Sarawak?</b> Not yet. Solar ATAP covers Peninsular Malaysia, and so do our installation teams.</p>
    <p><b>What do you keep?</b> Your messages and details, in our customer records, to prepare your quotation and installation. The <a class="link" href="privacy.php">privacy notice</a> has the rest.</p>
  </div>
</section>

<section class="grid close" aria-labelledby="close-h">
  <h2 class="vh" id="close-h">Start the chat</h2>
  <div class="say-it" data-rise>
    <p>Send us one message on WhatsApp and the bot asks you the rest.</p>
    <div class="acts">
      <a class="btn" data-wa href="<?= wa_link() ?>">Chat on WhatsApp</a>
      <a class="link" data-wa href="<?= wa_link() ?>"><?= SITE_WHATSAPP_LABEL ?></a>
    </div>
  </div>
  <figure class="side">
    <img src="assets/img/taman-bidor-jaya-batang-padang-district-20231226.jpg" width="1920" height="1440" alt="Tiled terrace roofs in Bidor, Perak, under a cloudy sky" loading="lazy">
    <figcaption>Taman Bidor Jaya, Perak: a whole street of tiled roofs.</figcaption>
  </figure>
</section>

<div class="grid credits">
  <p>Photographs: “Taman Maklom, SPU District”, “Taman Bidor Jaya, Batang Padang District” and “Taman Sungai Puyu” by Wiki Farazi, CC0; “Renovation of a two-storey terraced house in Selangor” by Frostpolar, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>; “Corrugated metal roof” and “Solar panels on metal roof” by Wikideas1, CC0; all via <a href="https://commons.wikimedia.org/">Wikimedia Commons</a>.</p>
</div>
</main>

<?php $onHome = true; include __DIR__ . '/includes/footer.php'; ?>
