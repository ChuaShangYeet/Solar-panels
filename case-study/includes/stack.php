<?php
// The tech stack table and the build toolkit on the case study. Roles may hold <code> markup.
$stack = [
    ['Baileys', '@whiskeysockets/baileys', 'Keeps the WhatsApp connection open and receives text and voice messages.'],
    ['baileys-antiban', '', 'Paces outgoing messages so the number behaves like a person, not a broadcaster.'],
    ['Node.js', '', 'The bot program: a queue per customer, <code>/send</code> and <code>/quote/build</code> for n8n.'],
    ['n8n', '', 'Seven workflows, SQ-01 to SQ-07: chat, quotation, engineer form, roof check, lead log, accepted quote, payments.'],
    ['DeepSeek', 'deepseek-chat', 'Understands each message in English, Malay or Chinese and returns a label, never a price.'],
    ['SuiteCRM V8 REST API', '', 'Products, leads, contacts, accounts, quotes, opportunities, invoices, cases and projects.'],
    ['PHP 8', '', 'Solar Desk&rsquo;s back end (sign-in, CRM and n8n calls, sizing checks, audit log) and the customer website&rsquo;s pages, with no framework.'],
    ['Google Geocoding + Solar API', '', 'Turns an address into a measured roof area, when the match is precise enough to trust.'],
    ['pdfkit', '', 'Draws the quotation PDF with a Bill To block and every line.'],
    ['Custom PDF writer in n8n', 'pdf-lib.js', 'Writes invoice and receipt PDFs inside the workflow, with no extra service.'],
    ['Docker', '', 'Runs the bot, n8n and Solar Desk (PHP on Apache) side by side on one VPS.'],
    ['qrcode', '', 'Shows the QR code that links the installer&rsquo;s WhatsApp number to the bot.'],
    ['sql.js', '', 'The bot&rsquo;s local database: message guard, rate limits, duplicates.'],
];
$toolkit = [
    ['SSH and scp', 'to reach the VPS and copy workflow files'],
    ['Docker CLI', '<code>docker cp</code>, <code>exec</code>, <code>restart</code> to deploy'],
    ['n8n CLI', '<code>import:workflow</code>, <code>publish:workflow</code>, <code>unpublish:workflow</code>'],
    ['Python', '<code>build.py</code> turns the Code-node sources into importable workflows'],
    ['Node.js', 'syntax checks and CRM test scripts before every import'],
    ['PHP CLI', '<code>php -l</code> and the built-in server <code>php -S</code> to run Solar Desk and the website locally'],
    ['Test replay scripts', 'that play whole conversations with fake numbers'],
    ['A built-in browser pane', 'to check the form, console and payment pages'],
    ['Docker Desktop', 'with a localhost n8n copy for safe exploring'],
];
