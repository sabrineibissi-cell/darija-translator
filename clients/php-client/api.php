<?php
declare(strict_types=1);

/**
 * Point d'entrée JSON utilisé par la page (assets/app.js).
 *   POST api.php   {"text": "...", "sourceLang": "French" | null}   en-tête X-CSRF-Token
 *   → 200 {"translation": "..."}   ou   {"status": N, "message": "..."}
 */

require __DIR__ . '/web_common.php';

sendSecurityHeaders();
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store');

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    http_response_code(405);
    header('Allow: POST');
    echo json_encode(['status' => 405, 'message' => 'Méthode non autorisée.'], JSON_UNESCAPED_UNICODE);
    exit;
}

$csrfExpected = startWebSession();
$payload = json_decode((string) file_get_contents('php://input'), true);
[$status, $body] = handleTranslateRequest($payload, (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''), $csrfExpected, loadConfig());

http_response_code($status);
echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
