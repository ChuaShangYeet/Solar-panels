<?php
// Shared footer. $onHome: links point at sections of this page instead of index.php.
$base = !empty($onHome) ? '' : 'index.php';
$links = ['#size' => 'Size my roof', '#chat' => 'How it works', '#prices' => 'Prices', '#faq' => 'Questions'];
?>
<footer class="foot">
  <span class="what">Rooftop solar, Peninsular Malaysia</span>
  <nav aria-label="Footer">
<?php foreach ($links as $href => $label): ?>
    <a href="<?= $base . $href ?>"><?= h($label) ?></a>
<?php endforeach ?>
  </nav>
  <span class="end">© <?= date('Y') ?> Bumbung Cerah Solar<?= !empty($onHome) ? ' · <a href="privacy.php">Privacy</a>' : '' ?></span>
</footer>

<script src="assets/site.js"></script>
</body>
</html>
