<?php
// The slip: the list the bot would send back. Same markup site.js writes, so the two look alike.
$L = $in['lang'];
if (!empty($size['tooSmall'])): ?>
      <p class="slip-head"><?= h(words('roofLimit', $L, 0)) ?></p>
<?php else: ?>
      <p class="slip-head"><?= h(words('head', $L)) ?></p>
      <ul class="slip-rows">
<?php foreach ($size['cart'] as $l): $it = by_id($l['id']); ?>
        <li><span><?= num($l['qty']) ?> × <?= h($it['name']) ?></span><span><?= money($it['price'] * $l['qty']) ?></span></li>
<?php endforeach ?>
      </ul>
      <p class="slip-size"><?= h(words('size', $L, num($size['kwp']), $size['kwhMonth'])) ?></p>
<?php if ($size['notes']): ?>
      <ul class="slip-notes">
<?php foreach ($size['notes'] as $n): ?>
        <li><?= h($n) ?></li>
<?php endforeach ?>
      </ul>
<?php endif ?>
      <p class="slip-prelim"><?= h(words('prelim', $L)) ?> <?= h(words('ask', $L)) ?></p>
      <p class="slip-total"><span><?= h(words('total', $L)) ?></span><span><?= money($size['total']) ?></span></p>
<?php endif;
