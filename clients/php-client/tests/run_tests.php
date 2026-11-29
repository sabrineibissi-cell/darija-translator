<?php
declare(strict_types=1);

/**
 * Tests du client PHP contre un faux serveur (serveur PHP intégré).
 * Lancement : php tests/run_tests.php
 */

require __DIR__ . '/../TranslatorClient.php';

// ---- petit cadre de test ----
$passed = 0;
$failed = 0;

function check(string $name, bool $condition, string $detail = ''): void
{
    global $passed, $failed;
    if ($condition) {
        $passed++;
        echo "PASS  $name\n";
    } else {
        $failed++;
        echo "FAIL  $name" . ($detail !== '' ? "  -> $detail" : '') . "\n";
    }
}

function expectError(string $name, callable $call, ?int $status, string $messagePart): void
{
    try {
        $call();
        check($name, false, "aucune exception levée");
    } catch (TranslatorException $e) {
        check($name, $e->getStatusCode() === $status && str_contains($e->getMessage(), $messagePart),
            "statut=" . var_export($e->getStatusCode(), true) . ' message="' . $e->getMessage() . '"');
    }
}

// ---- démarrage du faux serveur ----
$socket = stream_socket_server('tcp://127.0.0.1:0', $errno, $errstr);
$port = (int) explode(':', stream_socket_get_name($socket, false))[1];
fclose($socket);

$process = proc_open(
    [PHP_BINARY, '-S', "127.0.0.1:$port", __DIR__ . '/mock_api.php'],
    [0 => ['pipe', 'r'], 1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']],
    $pipes
);
register_shutdown_function(static function () use ($process): void {
    proc_terminate($process);
});
for ($i = 0; $i < 50; $i++) {
    $probe = @fsockopen('127.0.0.1', $port, $e, $s, 0.1);
    if ($probe) {
        fclose($probe);
        break;
    }
    usleep(100000);
}

$url = "http://127.0.0.1:$port/translator/api";
$good = new TranslatorClient($url, 'sabrine', 'Translator#2026');

// ---- tests ----
check('traduction réussie', $good->translate('Hello world') === 'DARIJA: Hello world');
check('URL de base avec slash final',
    (new TranslatorClient($url . '/', 'sabrine', 'Translator#2026'))->translate('Hi') === 'DARIJA: Hi');
check('langue source envoyée', $good->translate('Bonjour', 'French') === 'DARIJA(French): Bonjour');

$text = 'Où est la gare ? مرحبا';
check('texte arabe et accentué préservé', $good->translate($text) === "DARIJA: $text");

$accented = new TranslatorClient($url, 'sabrine', 'Pä55wörd');
check('identifiants accentués envoyés en UTF-8', $accented->translate('Hello') === 'DARIJA: Hello');

expectError('mauvais mot de passe -> 401',
    fn() => (new TranslatorClient($url, 'sabrine', 'faux'))->translate('Hello'), 401, 'Identifiants incorrects');
expectError('erreur du LLM -> 502 avec le message du serveur',
    fn() => $good->translate('FAIL please'), 502, 'Translation failed');
expectError('page d\'erreur HTML -> message générique',
    fn() => $good->translate('HTMLERR'), 500, 'HTTP 500');
expectError('réponse 200 invalide', fn() => $good->translate('BADJSON'), 200, 'inattendue');
expectError('texte vide refusé sans requête', fn() => $good->translate('   '), null, 'vide');
expectError('mauvaise URL -> 404',
    fn() => (new TranslatorClient($url . '/oups', 'sabrine', 'Translator#2026'))->translate('Hello'), 404, '404');
expectError('serveur injoignable',
    fn() => (new TranslatorClient('http://127.0.0.1:9/translator/api', 'a', 'b', 3))->translate('Hello'),
    null, 'Impossible de joindre');
expectError('délai dépassé',
    fn() => (new TranslatorClient($url, 'sabrine', 'Translator#2026', 1))->translate('SLOW'), null, 'trop de temps');

echo "\n$passed réussis, $failed échoués\n";
exit($failed === 0 ? 0 : 1);
