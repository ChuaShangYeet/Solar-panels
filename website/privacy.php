<?php
declare(strict_types=1);
require __DIR__ . '/includes/sizing.php';
$title = 'Privacy notice (PDPA 2010) | Bumbung Cerah Solar';
$description = "How Bumbung Cerah Solar handles what you send us on WhatsApp, under Malaysia's Personal Data Protection Act 2010.";
include __DIR__ . '/includes/head.php';
?>
<body>
<header class="plain-top">
  <a class="name" href="index.php">Bumbung Cerah Solar</a>
  <a class="btn" data-wa href="<?= wa_link() ?>">Chat on WhatsApp</a>
</header>
<main class="grid doc">
  <h1>Privacy notice</h1>
  <p class="lead">How we handle what you send us on WhatsApp, under Malaysia's Personal Data Protection Act 2010 (PDPA).</p>
  <p class="soft">Template notice: have it reviewed by your legal adviser before going live.</p>

  <h2>What we collect</h2>
  <ul>
    <li>Your WhatsApp number and the messages you send our bot, with its replies.</li>
    <li>What you tell us about the project: home, shop or factory, your TNB bill or kWh, roof area or address, roof type, phase and whether you want a battery.</li>
    <li>For a quotation: your name, company if any, phone number, email and address.</li>
  </ul>
  <p>We never ask for identity card numbers or bank details in the chat.</p>

  <h2>Why we use it</h2>
  <ul>
    <li>To size a solar system for you and send the quotation in the chat.</li>
    <li>When your roof can't be measured from the address, to let our engineer size it for you.</li>
    <li>When you accept a quotation, to issue the invoice and arrange the survey, the Solar ATAP application and the installation.</li>
    <li>To reply to your questions.</li>
  </ul>

  <h2>Where it is kept</h2>
  <p>Your conversation and details are saved in our customer records system, together with your quotation and any engineer request. The chat's working memory forgets casual messages after 30 minutes of silence and your contact details after 24 hours; open solar proposals and engineer requests are kept for 14 days.</p>

  <h2>Who we share it with</h2>
  <p>Only those needed to deliver your project: SEDA and TNB for the Solar ATAP application, and the service providers that run our messaging, language understanding, mapping and records systems under data protection terms. We never sell your data or use it for marketing.</p>

  <h2>Your rights</h2>
  <p>You can ask to see, correct or delete your data at any time. Send the request on WhatsApp or type “agent” and our team will handle it.</p>
</main>
<?php include __DIR__ . '/includes/footer.php'; ?>
