# Client PHP — Traducteur Darija

Client PHP (cURL) pour le service `translator-service`, avec :

- `TranslatorClient.php` : la classe réutilisable (`translate($text, $sourceLang)`)
- `translate_cli.php` : utilisation en ligne de commande
- `index.php` + `api.php` + `assets/` : **interface web** (traduire, dicter, copier, écouter) ; `web_common.php` contient la logique commune (validation, jeton CSRF, appel du service)

## Prérequis

PHP 8.1 ou plus avec l'extension **cURL** (sous XAMPP/WAMP, elle est généralement activée ; sinon décommenter `extension=curl` dans `php.ini`).

## Configuration

**Page web** : copier `config.example.php` en `config.php` et renseigner l'URL, l'utilisateur et le mot de passe (créés avec `add-user.sh` dans WildFly). Les identifiants restent côté serveur PHP, ils ne sont jamais envoyés au navigateur. `config.php` est exclu de Git.

**Ligne de commande** : variables d'environnement `TRANSLATOR_URL` (défaut `http://localhost:8080/translator/api`), `TRANSLATOR_USER`, `TRANSLATOR_PASSWORD`.

## Utilisation

```bash
# Page web
php -S localhost:8000          # puis ouvrir http://localhost:8000
# (ou copier le dossier dans htdocs avec Apache/XAMPP)

# Ligne de commande
php translate_cli.php "Where is the train station?" English
echo "Bonjour" | php translate_cli.php - French
```

Comme bibliothèque :

```php
require 'TranslatorClient.php';

$client = new TranslatorClient('http://localhost:8080/translator/api', 'sabrine', 'mot-de-passe');
try {
    echo $client->translate('Hello', 'English');
} catch (TranslatorException $e) {
    echo $e->getMessage(), ' (', $e->getStatusCode() ?? 'réseau', ')';
}
```

## Interface web : fonctions

- **Traduire** (ou `Ctrl+Entrée`) : choix de la langue source, ou détection automatique.
- **Copier** la traduction ; **Écouter** : lecture à voix haute (synthèse vocale du navigateur, voix arabe si elle est installée).
- **Dicter** : choisir d'abord la langue source (pas « Détection automatique »), appuyer sur **Dicter** et parler ; le texte reconnu s'affiche, il est traduit, puis la traduction est **lue à voix haute** (traduction voix-à-voix). Chrome ou Edge sont nécessaires, avec une connexion Internet (reconnaissance vocale en ligne) ; à la première dictée, le navigateur demande l'autorisation du micro (autoriser). Sur `http://localhost`, le micro est autorisé ; sur une autre adresse, il faut HTTPS.

## Tests

```bash
php tests/run_tests.php
```

29 tests contre un faux serveur (serveur PHP intégré) : 13 sur le client (succès, UTF-8 arabe et accentué, Basic Auth, 401, 502, page d'erreur HTML, réponse invalide, serveur injoignable, délai dépassé) et 16 sur la logique de l'interface web (jeton CSRF, validations, langue, configuration absente, erreurs du service). Aucun appel à Gemini, aucun WildFly nécessaire.

L'interface complète (dictée, lecture, copie…) est testée dans Chromium par `tests/web-clients/run.sh` à la racine du dépôt (voir le README principal).

## Sécurité de la page web

- Les identifiants du service restent dans `config.php` / l'environnement du serveur PHP : ni la page, ni `app.js`, ni le navigateur ne les voient.
- En-têtes `Content-Security-Policy` (aucune ressource extérieure), `X-Content-Type-Options`, `Referrer-Policy`.
- Jeton CSRF en session (la page consomme le quota du LLM) ; liste blanche des langues ; sortie échappée (`htmlspecialchars`).
- Limite de 5000 caractères, comme le serveur.
- Pour un usage public, ajouter une authentification des visiteurs et HTTPS : la page n'en a pas.
- `assets/app.js` et `assets/style.css` sont identiques à `static/` du client Python (même interface).
