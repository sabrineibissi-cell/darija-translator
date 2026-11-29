<?php
declare(strict_types=1);

/**
 * Page web de démonstration : formulaire de traduction vers la Darija.
 * Le serveur PHP appelle le service REST ; les identifiants ne quittent jamais le serveur.
 *
 * Lancement local : php -S localhost:8000   puis http://localhost:8000
 */

require __DIR__ . '/TranslatorClient.php';

session_start();

const LANGUAGES = [
    '' => 'Détection automatique',
    'English' => 'Anglais',
    'French' => 'Français',
    'Spanish' => 'Espagnol',
    'German' => 'Allemand',
    'Standard Arabic' => 'Arabe standard',
];
const MAX_LENGTH = 5000;

function h(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** @return array{base_url: string, username: string, password: string} */
function loadConfig(): array
{
    $file = __DIR__ . '/config.php';
    if (is_file($file)) {
        $config = require $file;
        if (is_array($config)) {
            return $config + ['base_url' => '', 'username' => '', 'password' => ''];
        }
    }
    return [
        'base_url' => getenv('TRANSLATOR_URL') ?: 'http://localhost:8080/translator/api',
        'username' => getenv('TRANSLATOR_USER') ?: '',
        'password' => getenv('TRANSLATOR_PASSWORD') ?: '',
    ];
}

if (empty($_SESSION['csrf'])) {
    $_SESSION['csrf'] = bin2hex(random_bytes(16));
}

$text = '';
$source = '';
$translation = null;
$error = null;

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $text = (string) ($_POST['text'] ?? '');
    $source = (string) ($_POST['source'] ?? '');
    $config = loadConfig();

    if (!hash_equals($_SESSION['csrf'], (string) ($_POST['csrf'] ?? ''))) {
        $error = 'Session expirée : rechargez la page puis réessayez.';
    } elseif (!array_key_exists($source, LANGUAGES)) {
        $error = 'Langue source non reconnue.';
    } elseif (mb_strlen($text) > MAX_LENGTH) {
        $error = 'Le texte est trop long (maximum ' . MAX_LENGTH . ' caractères).';
    } elseif ($config['username'] === '' || $config['password'] === '') {
        $error = "Le service n'est pas configuré : créez config.php à partir de config.example.php.";
    } else {
        try {
            $client = new TranslatorClient($config['base_url'], $config['username'], $config['password']);
            $translation = $client->translate($text, $source !== '' ? $source : null);
        } catch (TranslatorException $e) {
            $error = $e->getMessage();
        }
    }
}
?>
<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Traducteur Darija</title>
  <style>
    :root { color-scheme: light dark; }
    body { font: 16px/1.5 system-ui, sans-serif; max-width: 640px; margin: 0 auto; padding: 16px; }
    h1 { font-size: 1.4rem; }
    label { display: block; font-weight: 600; margin: 12px 0 4px; }
    textarea, select, button { width: 100%; padding: 10px; font: inherit; box-sizing: border-box; border-radius: 6px; border: 1px solid #90a4ae; }
    button { margin-top: 14px; background: #1565c0; color: #fff; border-color: #1565c0; font-weight: 600; cursor: pointer; }
    .result { margin-top: 20px; padding: 12px; border: 1px solid #90a4ae; border-radius: 6px; font-size: 1.3rem; line-height: 1.7; white-space: pre-wrap; }
    .error { margin-top: 16px; padding: 10px; border-radius: 6px; background: #ffebee; color: #b71c1c; }
  </style>
</head>
<body>
  <h1>Traducteur Darija</h1>
  <form method="post">
    <input type="hidden" name="csrf" value="<?= h($_SESSION['csrf']) ?>">
    <label for="text">Texte à traduire</label>
    <textarea id="text" name="text" rows="5" maxlength="<?= MAX_LENGTH ?>" required><?= h($text) ?></textarea>
    <label for="source">Langue source</label>
    <select id="source" name="source">
      <?php foreach (LANGUAGES as $value => $label): ?>
        <option value="<?= h($value) ?>"<?= $value === $source ? ' selected' : '' ?>><?= h($label) ?></option>
      <?php endforeach; ?>
    </select>
    <button type="submit">Traduire</button>
  </form>

  <?php if ($error !== null): ?>
    <div class="error" role="alert"><?= h($error) ?></div>
  <?php endif; ?>

  <?php if ($translation !== null): ?>
    <div class="result" dir="rtl" lang="ar"><?= h($translation) ?></div>
  <?php endif; ?>
</body>
</html>
