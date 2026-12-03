<?php
declare(strict_types=1);

/**
 * Tests du client PHP contre un faux serveur (serveur PHP intégré).
 * Lancement : php tests/run_tests.php
 */

require __DIR__ . '/../TranslatorClient.php';
require __DIR__ . '/../web_common.php';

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

// ---- interface web : handleTranslateRequest (web_common.php) ----
$cfg = ['base_url' => $url, 'username' => 'sabrine', 'password' => 'Translator#2026'];
$tok = 'jeton-de-test';
[$st, $body] = handleTranslateRequest(['text' => '  Hello  ', 'sourceLang' => 'French'], $tok, $tok, $cfg);
check('web : traduction réussie (texte nettoyé, langue transmise)', $st === 200 && $body === ['translation' => 'DARIJA(French): Hello'], json_encode($body));
[$st, $body] = handleTranslateRequest(['text' => 'Hi', 'sourceLang' => null], $tok, $tok, $cfg);
check('web : langue absente -> détection automatique', $st === 200 && $body['translation'] === 'DARIJA: Hi');
[$st, $body] = handleTranslateRequest(['text' => 'Hi', 'sourceLang' => ''], $tok, $tok, $cfg);
check('web : langue vide -> détection automatique', $st === 200 && $body['translation'] === 'DARIJA: Hi');
[$st] = handleTranslateRequest(['text' => 'Hi'], 'faux', $tok, $cfg);
check('web : jeton CSRF incorrect -> 403', $st === 403);
[$st] = handleTranslateRequest(['text' => 'Hi'], '', '', $cfg);
check('web : session sans jeton -> 403', $st === 403);
foreach ([[null, 'corps absent'], [[], 'text manquant'], [['text' => 42], 'text numérique'], [['text' => '   '], 'texte vide'],
          [['text' => str_repeat('a', 5001)], 'texte trop long'], [['text' => 'Hi', 'sourceLang' => 'Klingon'], 'langue inconnue'],
          [['text' => 'Hi', 'sourceLang' => 7], 'langue non textuelle']] as [$payload, $label]) {
    [$st] = handleTranslateRequest($payload, $tok, $tok, $cfg);
    check("web : requête invalide ($label) -> 400", $st === 400, (string) $st);
}
[$st] = handleTranslateRequest(['text' => str_repeat('é', 5000)], $tok, $tok, $cfg);
check('web : 5000 caractères accentués acceptés', $st === 200, (string) $st);
[$st, $body] = handleTranslateRequest(['text' => 'Hi'], $tok, $tok, ['base_url' => $url, 'username' => '', 'password' => '']);
check('web : service non configuré -> 500', $st === 500 && str_contains($body['message'], 'config.php'));
[$st, $body] = handleTranslateRequest(['text' => 'FAIL please'], $tok, $tok, $cfg);
check('web : erreur du service -> 502 avec son message', $st === 502 && str_contains($body['message'], 'Translation failed'), json_encode($body));
[$st, $body] = handleTranslateRequest(['text' => 'Hi'], $tok, $tok, ['base_url' => $url, 'username' => 'sabrine', 'password' => 'faux']);
check('web : mauvais identifiants du service -> 502 « Identifiants incorrects »', $st === 502 && str_contains($body['message'], 'Identifiants incorrects'));

echo "\n$passed réussis, $failed échoués\n";
exit($failed === 0 ? 0 : 1);
