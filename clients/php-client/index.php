<?php
declare(strict_types=1);

/**
 * Page web du Traducteur Darija : traduire, dicter, copier, écouter.
 * Le navigateur parle à api.php ; c'est le serveur PHP qui appelle le service REST
 * avec les identifiants (ils ne quittent jamais le serveur).
 *
 * Lancement local : php -S localhost:8000   puis http://localhost:8000
 */

require __DIR__ . '/web_common.php';

sendSecurityHeaders();
header('Cache-Control: no-store');
$csrf = startWebSession();
?>
<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="translate-url" content="api.php">
  <meta name="csrf-token" content="<?= h($csrf) ?>">
  <title>Traducteur Darija</title>
  <link rel="stylesheet" href="assets/style.css">
</head>
<body>
<main>
  <h1>Traducteur Darija</h1>
  <p class="subtitle">Traduisez un texte en darija marocaine, à l'écrit ou à la voix.</p>
  <noscript><p class="status error">Cette page a besoin de JavaScript.</p></noscript>

  <label for="text">Texte à traduire</label>
  <textarea id="text" rows="5" autofocus></textarea>

  <div class="row options">
    <label for="source">Langue source</label>
    <select id="source">
      <?php foreach (LANGUAGES as $value => $label): ?>
        <option value="<?= h((string) $value) ?>"><?= h($label) ?></option>
      <?php endforeach; ?>
    </select>
    <span id="counter" class="counter"></span>
  </div>

  <div class="row actions">
    <button id="translateBtn" class="primary" type="button">Traduire</button>
    <button id="micBtn" type="button" aria-label="Dicter" title="Dicter le texte à traduire (la traduction est ensuite lue à voix haute)" hidden>Dicter</button>
  </div>
  <p id="voiceHint" class="hint" hidden>La dictée nécessite un navigateur Chrome ou Edge.</p>

  <label id="resultTitle">Traduction en Darija</label>
  <div id="result" class="result" dir="rtl" lang="ar" aria-labelledby="resultTitle"></div>
  <div class="row result-actions">
    <button id="copyBtn" type="button">Copier</button>
    <button id="speakBtn" type="button">Écouter</button>
  </div>

  <p id="status" class="status" role="status" aria-live="polite"></p>
</main>
<script src="assets/app.js"></script>
</body>
</html>
