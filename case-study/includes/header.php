<?php
// Shared top of a JustSimple case study page: <head> and the black-pill header bar.
// Set $title and $description before including.
?><!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= h($title) ?></title>
<meta name="description" content="<?= h($description) ?>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="assets/case-study.css">
<script>document.documentElement.classList.add('js')</script>
</head>
<body>

<header class="bar">
  <div class="bar-in">
    <a class="logo" href="https://dev.justsimple.ai/" aria-label="JustSimple.ai home">JustSimple<span class="logo-ai">AI</span></a>
    <nav class="bar-links" aria-label="Site">
      <a href="https://dev.justsimple.ai/case-studies/">Case studies</a>
      <a href="#showcase">Product</a>
      <a href="#delivery">Tech stack</a>
    </nav>
    <a class="btn-black" href="https://dev.justsimple.ai/book-a-discovery-call/">Book a<span class="long"> Discovery</span> Call <span aria-hidden="true">&rarr;</span></a>
  </div>
</header>
