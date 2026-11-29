<?php
// Faux service pour les tests (serveur PHP intégré) : imite l'API WildFly. Aucun appel à Gemini.
// Lancement : php -S 127.0.0.1:PORT tests/mock_api.php

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$method = $_SERVER['REQUEST_METHOD'];

function send(int $status, string $body, string $type = 'application/json;charset=UTF-8', array $headers = []): never
{
    http_response_code($status);
    header('Content-Type: ' . $type);
    foreach ($headers as $header) {
        header($header);
    }
    echo $body;
    exit;
}

if ($path !== '/translator/api/translate' || $method !== 'POST') {
    send(404, json_encode(['status' => 404, 'message' => 'HTTP 404 Not Found']));
}

$headers = array_change_key_case(getallheaders(), CASE_LOWER);
$authorization = $headers['authorization'] ?? '';
$valid = ['sabrine:Translator#2026', 'sabrine:Pä55wörd'];
$authorized = stripos($authorization, 'Basic ') === 0 && in_array(base64_decode(substr($authorization, 6)), $valid, true);
if (!$authorized) {
    send(401, '<html>401 Unauthorized</html>', 'text/html', ['WWW-Authenticate: Basic realm="Darija Translator"']);
}

$raw = file_get_contents('php://input');
$payload = json_decode($raw, true);
if (!is_array($payload) || !isset($payload['text'])) {
    send(400, json_encode(['status' => 400, 'message' => 'Malformed JSON request.']));
}
$text = $payload['text'];

if (str_contains($text, 'SLOW')) {
    sleep(3);
}
if (str_contains($text, 'FAIL')) {
    send(502, json_encode(['status' => 502, 'message' => 'Translation failed: Gemini API returned HTTP 429']));
}
if (str_contains($text, 'HTMLERR')) {
    send(500, '<html>Internal error</html>', 'text/html');
}
if (str_contains($text, 'BADJSON')) {
    send(200, 'not json at all');
}

$source = $payload['sourceLang'] ?? null;
$prefix = $source ? "DARIJA($source)" : 'DARIJA';
send(200, json_encode(
    ['original' => $text, 'translation' => "$prefix: $text", 'targetLang' => 'Darija'],
    JSON_UNESCAPED_UNICODE
));
