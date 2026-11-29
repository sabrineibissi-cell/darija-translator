<?php
declare(strict_types=1);

/**
 * Utilisation :
 *   php translate_cli.php "Where is the train station?" [Langue source]
 *   echo "Bonjour" | php translate_cli.php - French
 *
 * Variables d'environnement : TRANSLATOR_URL, TRANSLATOR_USER, TRANSLATOR_PASSWORD.
 */

require __DIR__ . '/TranslatorClient.php';

if ($argc < 2) {
    fwrite(STDERR, "Usage : php translate_cli.php \"texte\" [langue source]\n");
    exit(2);
}

$text = $argv[1] === '-' ? (string) stream_get_contents(STDIN) : $argv[1];
$source = $argv[2] ?? null;

$url = getenv('TRANSLATOR_URL') ?: 'http://localhost:8080/translator/api';
$user = getenv('TRANSLATOR_USER') ?: '';
$password = getenv('TRANSLATOR_PASSWORD') ?: '';
if ($user === '' || $password === '') {
    fwrite(STDERR, "Erreur : définissez TRANSLATOR_USER et TRANSLATOR_PASSWORD.\n");
    exit(2);
}

try {
    echo (new TranslatorClient($url, $user, $password))->translate($text, $source), PHP_EOL;
} catch (TranslatorException $e) {
    fwrite(STDERR, 'Erreur : ' . $e->getMessage() . PHP_EOL);
    exit(1);
}
