# Traducteur Darija <img src="https://flagcdn.com/w40/ma.png" width="32" alt="Drapeau du Maroc">

Mini Project du module encadré par Pr. El Habib NFAOUI : un service web RESTful en Java qui traduit un texte vers la Darija marocaine avec un LLM (Google Gemini), protégé par Basic Auth, et quatre clients qui l'utilisent.

Le modèle utilisé est `gemini-3.5-flash-lite`. J'ai travaillé avec Java 21+, WildFly 42.0.0.Final et Expo Go pour l'application mobile, et j'ai testé l'API avec Postman.

```
 Extension Chrome ─┐
 Client Python ────┤  HTTP + Basic Auth       ┌──────────────────────────┐         ┌────────┐
 Client PHP ───────┼─────────────────────────▶│ translator-service       │───────▶│ Gemini │
 App React Native ─┘  POST /translator/api/   │ Jakarta REST sur WildFly │ HTTPS   │  API   │
                      translate (JSON)        └──────────────────────────┘         └────────┘
```
## Vidéo de démonstration 📺 : 
[Voir la vidéo](https://github.com/sabrineibissi-cell/darija-translator/releases/tag/v1.0) 

## Ce qu'il y a dans le dépôt

| Dossier | Rôle | Technologies |
|---|---|---|
| [`translator-service/`](translator-service) | Le service REST, la Basic Auth gérée par WildFly et l'appel à Gemini | Jakarta EE 10, JAX-RS, CDI, WildFly, Maven |
| [`chrome-extension/`](chrome-extension) | Traduit le texte sélectionné dans un panneau latéral, avec lecture vocale et dictée | Chrome Manifest V3 |
| [`clients/python-client/`](clients/python-client) | Ligne de commande, bibliothèque et interface web | Python 3, Flask |
| [`clients/php-client/`](clients/php-client) | Bibliothèque, ligne de commande et interface web | PHP 8 |
| [`mobile/darija-translator-app/`](mobile/darija-translator-app) | Application mobile avec dictée et traduction vocale | React Native, Expo |
| [`docs/uml/`](docs/uml) | Diagrammes UML (cas d'utilisation, classes, séquence, déploiement) | PlantUML |
| [`tests/`](tests) | Tests automatiques de l'extension et des interfaces web | Playwright |

Chaque dossier a son propre README avec l'installation et les tests.

## Démarrage rapide

### 1. Lancer le service

Il faut Java 21 ou plus, Maven 3.9+, WildFly 42.0.0.Final et une clé API Gemini.

```bash
cd translator-service
mvn package                                    # produit target/translator.war
$WILDFLY_HOME/bin/add-user.sh -a -u sabrine -p 'Translator#2026' -g translator
export GEMINI_API_KEY="votre-cle"              # clé gratuite : https://aistudio.google.com/apikey
$WILDFLY_HOME/bin/standalone.sh                # ajouter -b 0.0.0.0 pour tester avec un téléphone
cp target/translator.war $WILDFLY_HOME/standalone/deployments/
```

Pour vérifier que tout marche, j'utilise Postman : un `GET` sur `http://localhost:8080/translator/api/translate/health` doit renvoyer `{"status":"UP"}`, puis un `POST` sur `/translator/api/translate` (Basic Auth, corps JSON `{"text":"Where is the train station?","sourceLang":"English"}`) doit renvoyer la traduction. Le détail est dans le [README du service](translator-service/README.md), avec l'équivalent en cURL.

### 2. Lancer les clients

| Client | Commande | Détails |
|---|---|---|
| Python (ligne de commande) | `python translate_client.py "Hello" --source English` | [README](clients/python-client/README.md) |
| Python (interface web) | `pip install -r requirements.txt` puis `python web_app.py`, ouvrir http://127.0.0.1:5000 | [README](clients/python-client/README.md) |
| PHP (interface web) | copier `config.example.php` en `config.php`, puis `php -S localhost:8000` | [README](clients/php-client/README.md) |
| PHP (ligne de commande) | `php translate_cli.php "Hello" English` | [README](clients/php-client/README.md) |
| Extension Chrome | `chrome://extensions`, mode développeur, *Charger l'extension non empaquetée*, choisir `chrome-extension/` | [README](chrome-extension/README.md) |
| Application mobile | `cd mobile/darija-translator-app && npm install && npx expo start`, puis scanner le QR code avec Expo Go | [README](mobile/darija-translator-app/README.md) |

## L'API

| Méthode et chemin | Accès | Corps de la requête | Réponse |
|---|---|---|---|
| `POST /translator/api/translate` | Basic Auth (rôle `translator`) | `{"text": "...", "sourceLang": "French" ou null}` | `200` avec `{"original", "translation", "targetLang": "Darija"}` |
| `GET /translator/api/translate/health` | public | aucun | `200` avec `{"status":"UP"}` |

Codes d'erreur :

| Code | Cause |
|---|---|
| 400 | Texte vide, de plus de 5000 caractères, ou JSON invalide (corps JSON `{status, message}`) |
| 401 | Identifiants absents ou incorrects (réponse HTML de WildFly avec l'en-tête `WWW-Authenticate`) |
| 502 | Gemini injoignable, requête refusée (clé, quota) ou réponse vide (corps JSON `{status, message}`) |

## Mes choix de conception

- **WildFly et Jakarta REST** : j'ai voulu une vraie plateforme Jakarta EE où la sécurité est gérée par le conteneur.
- **Basic Auth déclarée dans `web.xml`**, avec les utilisateurs créés par `add-user.sh`. Le code Java ne touche à aucun mot de passe.
- **La clé Gemini reste côté serveur**, dans une variable d'environnement. Les clients ne la voient jamais.
- **Interface `LlmService` et producteur CDI** : on pourrait remplacer Gemini par un autre LLM sans modifier la ressource REST.
- **Protection contre l'injection de prompt** : les consignes passent par `systemInstruction`, séparées du texte de l'utilisateur, pour que ce texte ne soit pas pris pour un ordre.
- **Extension Chrome** : `host_permissions` pour localhost et `fetch` sans cookies, ce qui évite les soucis de CORS. Le mot de passe est encodé en UTF-8.
- **Autres clients web** : un filtre CORS (`CORS_ALLOWED_ORIGIN`) et des chemins `OPTIONS` et `health` publics, parce que le préflight CORS part sans identifiants.

Les diagrammes UML (cas d'utilisation, classes, séquence, déploiement) correspondent à cette implémentation. Dans [`docs/uml/Diagrammes_UML_Traducteur_Darija.pdf`](docs/uml/Diagrammes_UML_Traducteur_Darija.pdf), chaque diagramme a une petite introduction et une explication simple et la conclusion explique le rôle de l'interopérabilité dans le projet. Les sources PlantUML sont dans le même dossier.

## Tests

J'ai tout testé en vrai : le service déployé sur WildFly 42.0.0.Final avec de vrais appels à Gemini, d'abord avec Postman, puis chaque client.

| Composant | Commande | Ce qui est testé |
|---|---|---|
| Service Java | `mvn test` dans `translator-service` | 7 tests du client Gemini contre un faux serveur, puis essais réels avec Postman sur le service déployé (200, 400, 401, 502) |
| Client Python | `python -m unittest` dans `clients/python-client` | 26 tests : 16 sur le client (401, 502, UTF-8, délai...) et 10 sur l'interface web (CSRF, validations) |
| Client PHP | `php tests/run_tests.php` dans `clients/php-client` | 29 tests : 13 sur le client et 16 sur la logique de l'interface web |
| Interfaces web PHP et Python | `tests/web-clients/run.sh` | 44 vérifications par interface dans Chromium : traduction, erreurs, copie, lecture, dictée, identifiants absents de la page, CSRF, petit écran |
| Application mobile | `npm test` dans `mobile/darija-translator-app` | 17 tests de la couche API |
| Application mobile (interface) | version web pilotée dans Chromium | 30 vérifications |
| Extension Chrome | `node tests/chrome-extension/ext-test.js` (Playwright, Chromium avec écran, par exemple avec `xvfb-run`) | 46 vérifications du panneau, des réglages, des erreurs et de la dictée |

Dans les tests automatiques, la dictée et la synthèse vocale sont simulées. Je les ai aussi essayées à la main : le clic sur le menu contextuel et le panneau latéral de l'extension, le micro dans les interfaces web, puis l'application mobile avec Expo Go sur téléphone. Dans Expo Go, la dictée n'est pas disponible (il faut un build de développement), mais la lecture à voix haute marche.

## À savoir

- Le modèle par défaut est `gemini-3.5-flash-lite`. Google peut retirer un modèle : ça m'est arrivé avec `gemini-2.5-flash`, qui répondait `404 ... no longer available to new users`. Si le service renvoie `502 ... HTTP 404`, il suffit de changer la variable `GEMINI_MODEL`.
- La reconnaissance vocale des interfaces web dépend de Chrome ou Edge et d'une connexion Internet.
- La Basic Auth envoie les identifiants en Base64. Dès que le service n'est plus sur mon poste, il faut passer en HTTPS.

## Pistes d'amélioration

- Passer en HTTPS dès que le service n'est plus sur le poste local.
- Utiliser un LLM léger hébergé localement, et conteneuriser le service.
- Tester l'application mobile sur un appareil réel avec la dictée vocale.

## Licence

[MIT](LICENSE)
