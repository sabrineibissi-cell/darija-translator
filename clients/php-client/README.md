# Client PHP : Traducteur Darija

Un client PHP (cURL) pour mon service `translator-service`. Il contient :

- `TranslatorClient.php` : la classe qu'on peut réutiliser (`translate($text, $sourceLang)`)
- `translate_cli.php` : l'utilisation en ligne de commande
- `index.php`, `api.php` et `assets/` : l'interface web (traduire, dicter, copier, écouter). `web_common.php` contient la logique commune (validation, jeton CSRF, appel du service).

## Ce qu'il faut avoir

PHP 8.1 ou plus avec l'extension cURL. Avec XAMPP ou WAMP elle est en général déjà activée, sinon il faut enlever le `;` devant `extension=curl` dans `php.ini`.

## Configuration

Page web : copier `config.example.php` en `config.php` et remplir l'URL, l'utilisateur et le mot de passe (créés avec `add-user.sh` dans WildFly). Les identifiants restent côté serveur PHP, ils ne vont jamais au navigateur. `config.php` n'est pas versionné par Git.

Ligne de commande : variables d'environnement `TRANSLATOR_URL` (par défaut `http://localhost:8080/translator/api`), `TRANSLATOR_USER` et `TRANSLATOR_PASSWORD`.

## Utilisation

```bash
# Page web
php -S localhost:8000          # puis ouvrir http://localhost:8000
# (ou copier le dossier dans htdocs avec Apache / XAMPP)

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

## Ce que fait l'interface web

- Traduire (ou `Ctrl+Entrée`) : choisir la langue source, ou laisser la détection automatique.
- Copier la traduction, ou l'écouter (synthèse vocale du navigateur, avec une voix arabe si elle est installée).
- Dicter : choisir d'abord la langue source (pas « Détection automatique »), appuyer sur *Dicter* et parler. Le texte reconnu s'affiche, il est traduit, puis la traduction est lue à voix haute. Il faut Chrome ou Edge et Internet (reconnaissance vocale en ligne), et le navigateur demande le micro à la première dictée. Sur `http://localhost` le micro est autorisé, sur une autre adresse il faut HTTPS.

## Tests

```bash
php tests/run_tests.php
```

Il y a 29 tests contre un faux serveur (le serveur PHP intégré) : 13 sur le client (succès, UTF-8 arabe et accentué, Basic Auth, 401, 502, page d'erreur HTML, réponse invalide, serveur injoignable, délai dépassé) et 16 sur la logique de l'interface web (jeton CSRF, validations, langue, configuration absente, erreurs du service). Ni Gemini ni WildFly ne sont nécessaires pour ces tests.

J'ai aussi essayé le client avec le vrai service (WildFly et Gemini), après avoir vérifié l'API avec Postman.

L'interface complète (dictée, lecture, copie...) est testée dans Chromium par `tests/web-clients/run.sh`, à la racine du dépôt (voir le README principal).

## Sécurité de la page web

- Les identifiants du service restent dans `config.php` ou dans l'environnement du serveur PHP : ni la page, ni `app.js`, ni le navigateur ne les voient.
- Il y a des en-têtes `Content-Security-Policy` (aucune ressource extérieure), `X-Content-Type-Options` et `Referrer-Policy`.
- Un jeton CSRF en session, parce que la page consomme le quota du LLM. Les langues sont limitées à une liste autorisée, et la sortie est échappée avec `htmlspecialchars`.
- Le texte est limité à 5000 caractères, comme sur le serveur.
- Pour un usage public, il faudrait ajouter HTTPS et une authentification des visiteurs : la page n'en a pas.
- `assets/app.js` et `assets/style.css` sont les mêmes fichiers que dans `static/` du client Python.
