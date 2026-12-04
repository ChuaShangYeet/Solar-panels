<?php
// Front controller: Apache (see docker/apache.conf) and router.php send /api/* and /healthz here.
require dirname(__DIR__) . '/src/app.php';
