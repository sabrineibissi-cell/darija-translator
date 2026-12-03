<?php
declare(strict_types=1);

/**
 * Logique commune de l'interface web : configuration, validation et appel du service.
 * Les identifiants du service restent sur le serveur PHP ; le navigateur n'y a jamais accès.
 */

require_once __DIR__ . '/TranslatorClient.php';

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

/** Démarre la session et renvoie le jeton CSRF (la page consomme le quota du LLM). */
function startWebSession(): string
{
    if (session_status() !== PHP_SESSION_ACTIVE) {
        session_set_cookie_params(['httponly' => true, 'samesite' => 'Lax']);
        session_start();
    }
    if (empty($_SESSION['csrf'])) {
        $_SESSION['csrf'] = bin2hex(random_bytes(16));
    }
    return $_SESSION['csrf'];
}

function textLength(string $text): int
{
    return function_exists('mb_strlen') ? mb_strlen($text, 'UTF-8') : count(preg_split('//u', $text, -1, PREG_SPLIT_NO_EMPTY) ?: []);
}

/**
 * Traite une demande de traduction venant de la page.
 *
 * @param mixed $payload  corps JSON décodé de la requête
 * @return array{0: int, 1: array<string, mixed>}  [code HTTP, corps JSON de la réponse]
 */
function handleTranslateRequest(mixed $payload, string $csrfSent, string $csrfExpected, array $config): array
{
    if ($csrfExpected === '' || !hash_equals($csrfExpected, $csrfSent)) {
        return [403, ['status' => 403, 'message' => 'Session expirée : rechargez la page puis réessayez.']];
    }
    if (!is_array($payload) || !isset($payload['text']) || !is_string($payload['text'])) {
        return [400, ['status' => 400, 'message' => "Requête invalide : le champ « text » est obligatoire."]];
    }
    $text = trim($payload['text']);
    if ($text === '') {
        return [400, ['status' => 400, 'message' => 'Entrez ou dictez un texte à traduire.']];
    }
    if (textLength($text) > MAX_LENGTH) {
        return [400, ['status' => 400, 'message' => 'Le texte est trop long (maximum ' . MAX_LENGTH . ' caractères).']];
    }
    $source = $payload['sourceLang'] ?? null;
    if ($source !== null && (!is_string($source) || !array_key_exists($source, LANGUAGES))) {
        return [400, ['status' => 400, 'message' => 'Langue source non reconnue.']];
    }
    if (($config['username'] ?? '') === '' || ($config['password'] ?? '') === '') {
        return [500, ['status' => 500, 'message' => "Le service n'est pas configuré : créez config.php à partir de config.example.php."]];
    }

    try {
        $client = new TranslatorClient($config['base_url'], $config['username'], $config['password']);
        $translation = $client->translate($text, ($source === null || $source === '') ? null : $source);
    } catch (TranslatorException $e) {
        return [502, ['status' => 502, 'message' => $e->getMessage()]];
    }
    return [200, ['translation' => $translation]];
}

/** En-têtes de sécurité : aucun script, style ni connexion en dehors de ce site. */
function sendSecurityHeaders(): void
{
    header("Content-Security-Policy: default-src 'self'; frame-ancestors 'none'");
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
}
