<?php
declare(strict_types=1);

/** Erreur lors de l'appel au service (réseau, authentification, erreur du serveur...). */
final class TranslatorException extends RuntimeException
{
    public function __construct(string $message, private readonly ?int $statusCode = null)
    {
        parent::__construct($message);
    }

    /** Code HTTP renvoyé par le serveur, ou null pour une erreur réseau ou de validation locale. */
    public function getStatusCode(): ?int
    {
        return $this->statusCode;
    }
}

/**
 * Client PHP (cURL) du service Traducteur Darija.
 *
 *   $client = new TranslatorClient('http://localhost:8080/translator/api', 'sabrine', 'mot-de-passe');
 *   echo $client->translate('Where is the train station?', 'English');
 */
final class TranslatorClient
{
    private string $baseUrl;

    public function __construct(
        string $baseUrl,
        private readonly string $username,
        private readonly string $password,
        private readonly int $timeoutSeconds = 40, // le LLM peut être lent
    ) {
        $this->baseUrl = rtrim($baseUrl, '/');
    }

    /**
     * Traduit $text en Darija.
     *
     * @param string|null $sourceLang langue source (ex. "English"), ou null pour la détection automatique
     * @throws TranslatorException en cas d'échec
     */
    public function translate(string $text, ?string $sourceLang = null): string
    {
        if (trim($text) === '') {
            throw new TranslatorException('Le texte à traduire est vide.');
        }
        if (!function_exists('curl_init')) {
            throw new TranslatorException("L'extension PHP cURL n'est pas activée.");
        }

        $payload = json_encode(
            ['text' => $text, 'sourceLang' => $sourceLang],
            JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR
        );

        $curl = curl_init($this->baseUrl . '/translate');
        curl_setopt_array($curl, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_TIMEOUT => $this->timeoutSeconds,
            CURLOPT_HTTPHEADER => [
                'Content-Type: application/json; charset=UTF-8',
                'Accept: application/json',
                // Les identifiants sont envoyés en UTF-8, comme les décode le serveur.
                'Authorization: Basic ' . base64_encode($this->username . ':' . $this->password),
            ],
        ]);

        $body = curl_exec($curl);
        $errno = curl_errno($curl);
        $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);

        if ($body === false) {
            if ($errno === CURLE_OPERATION_TIMEDOUT) {
                throw new TranslatorException(
                    "Le serveur met trop de temps à répondre (plus de {$this->timeoutSeconds} s)."
                );
            }
            throw new TranslatorException(
                "Impossible de joindre le serveur. Vérifiez l'URL et que WildFly est démarré."
            );
        }

        if ($status === 200) {
            $data = json_decode((string) $body, true);
            if (!is_array($data) || !isset($data['translation']) || !is_string($data['translation'])) {
                throw new TranslatorException('Réponse inattendue du serveur.', 200);
            }
            return $data['translation'];
        }

        if ($status === 401) {
            throw new TranslatorException('Identifiants incorrects (401).', 401);
        }

        $data = json_decode((string) $body, true); // corps non JSON : page d'erreur HTML du conteneur
        $message = is_array($data) && isset($data['message']) && is_string($data['message']) ? $data['message'] : null;
        throw new TranslatorException($message ?? "Erreur du serveur (HTTP {$status}).", $status);
    }
}
