# Client PHP — Traducteur Darija

Client PHP (cURL) pour le service `translator-service`, avec :

- `TranslatorClient.php` : la classe réutilisable (`translate($text, $sourceLang)`)
- `translate_cli.php` : utilisation en ligne de commande
- `index.php` : page web de démonstration (formulaire)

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

## Tests

```bash
php tests/run_tests.php
```

13 tests contre un faux serveur (serveur PHP intégré) : succès, UTF-8 arabe et accentué, Basic Auth, 401, 502, page d'erreur HTML, réponse invalide, serveur injoignable, délai dépassé. Aucun appel à Gemini, aucun WildFly nécessaire.

## Sécurité de la page web

- Jeton CSRF en session (la page consomme le quota du LLM) ; liste blanche des langues ; sortie échappée (`htmlspecialchars`).
- Limite de 5000 caractères, comme le serveur.
- Pour un usage public, ajouter une authentification des visiteurs et HTTPS : la page n'en a pas.
