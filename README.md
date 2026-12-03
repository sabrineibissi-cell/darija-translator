# Traducteur Darija — LLM-powered RESTful Web Service

Mini Project 2 (Pr. El Habib Nfaoui) : un **service web RESTful Java** qui traduit un texte vers la **Darija marocaine** grâce à un LLM (Google Gemini), protégé par **Basic Auth**, et **quatre clients** qui le consomment.

```
 Extension Chrome ─┐
 Client Python ────┤  HTTP + Basic Auth       ┌──────────────────────────┐        ┌────────┐
 Client PHP ───────┼─────────────────────────▶│ translator-service       │───────▶│ Gemini │
 App React Native ─┘  POST /translator/api/   │ Jakarta REST sur WildFly │ HTTPS  │  API   │
                      translate (JSON)        └──────────────────────────┘        └────────┘
```

## Contenu du dépôt

| Dossier | Rôle | Technologies |
|---|---|---|
| [`translator-service/`](translator-service) | Service REST + Basic Auth du conteneur + appel au LLM | Jakarta EE 10, JAX-RS, CDI, WildFly 31+, Maven |
| [`chrome-extension/`](chrome-extension) | Traduit le texte sélectionné dans le panneau latéral (menu contextuel) ; lecture vocale ; dictée avec traduction voix-à-voix | Chrome Manifest V3, `sidePanel`, `contextMenus` |
| [`clients/python-client/`](clients/python-client) | Ligne de commande, bibliothèque et **interface web** (traduire, dicter, copier, écouter) | Python 3, Flask |
| [`clients/php-client/`](clients/php-client) | Bibliothèque, ligne de commande et **interface web** (traduire, dicter, copier, écouter) | PHP 8 |
| [`mobile/darija-translator-app/`](mobile/darija-translator-app) | Application mobile avec dictée et traduction vocale | React Native, Expo SDK 58 |
| [`docs/uml/`](docs/uml) | Diagrammes de cas d'utilisation, de classes, de séquence et de déploiement (sources PlantUML + PDF) | PlantUML |
| [`tests/chrome-extension/`](tests/chrome-extension) | Test automatique de l'extension contre un faux serveur | Playwright |
| [`tests/web-clients/`](tests/web-clients) | Test automatique des deux interfaces web (PHP et Python) dans Chromium | Playwright |

Chaque dossier a son propre README (installation, configuration, tests).

## Démarrage rapide

### 1. Le service

```bash
cd translator-service
mvn package                                    # produit target/translator.war
$WILDFLY_HOME/bin/add-user.sh -a -u sabrine -p 'Translator#2026' -g translator
export GEMINI_API_KEY="votre-cle"              # clé gratuite : https://aistudio.google.com/apikey
$WILDFLY_HOME/bin/standalone.sh                # (+ -b 0.0.0.0 pour un téléphone)
cp target/translator.war $WILDFLY_HOME/standalone/deployments/
```

Vérification :

```bash
curl http://localhost:8080/translator/api/translate/health            # {"status":"UP"}
curl -u sabrine:'Translator#2026' -H "Content-Type: application/json" \
     -d '{"text":"Where is the train station?","sourceLang":"English"}' \
     http://localhost:8080/translator/api/translate
```

### 2. Les clients

| Client | Commande | Détails |
|---|---|---|
| Python (ligne de commande) | `python translate_client.py "Hello" --source English` | [README](clients/python-client/README.md) |
| Python (interface web) | `pip install -r requirements.txt` puis `python web_app.py` → http://127.0.0.1:5000 | [README](clients/python-client/README.md) |
| PHP (interface web) | copier `config.example.php` en `config.php`, puis `php -S localhost:8000` → http://localhost:8000 | [README](clients/php-client/README.md) |
| PHP (ligne de commande) | `php translate_cli.php "Hello" English` | [README](clients/php-client/README.md) |
| Extension Chrome | `chrome://extensions` → Mode développeur → *Charger l'extension non empaquetée* → `chrome-extension/` | [README](chrome-extension/README.md) |
| Application mobile | `cd mobile/darija-translator-app && npm install && npx expo start` | [README](mobile/darija-translator-app/README.md) |

## Contrat de l'API

| Méthode et chemin | Accès | Corps de la requête | Réponse |
|---|---|---|---|
| `POST /translator/api/translate` | **Basic Auth** (rôle `translator`) | `{"text": "...", "sourceLang": "French" \| null}` | `200` `{"original", "translation", "targetLang": "Darija"}` |
| `GET /translator/api/translate/health` | public | — | `200` `{"status":"UP"}` |

| Code | Cause |
|---|---|
| 400 | Texte vide, de plus de 5000 caractères, ou JSON invalide (corps JSON `{status, message}`) |
| 401 | Identifiants absents ou incorrects (réponse HTML du conteneur, en-tête `WWW-Authenticate`) |
| 502 | Le LLM est injoignable, a refusé la requête (clé, quota) ou n'a rien renvoyé (corps JSON `{status, message}`) |

## Choix de conception

| Sujet | Choix | Raison |
|---|---|---|
| Plateforme | Jakarta REST sur **WildFly** | Plateforme Jakarta EE complète avec sécurité gérée par le conteneur |
| Authentification | Basic Auth déclarée dans `web.xml`, utilisateurs créés avec `add-user.sh` | Le code Java ne manipule aucun mot de passe |
| Clé du LLM | Variable d'environnement côté serveur uniquement | Elle n'est jamais envoyée aux clients |
| Fournisseur de LLM | Interface `LlmService` + producteur CDI | Remplacer Gemini par un autre LLM sans toucher à la ressource REST |
| Injection de prompt | Instructions (`systemInstruction`) séparées du texte de l'utilisateur | Le texte à traduire n'est pas interprété comme une consigne |
| Extension Chrome | `host_permissions` pour localhost, `fetch` sans cookies | Pas de problème CORS pour l'extension ; mot de passe encodé en UTF-8 |
| Navigateur (autres clients web) | Filtre CORS (`CORS_ALLOWED_ORIGIN`) ; `OPTIONS` et `health` publics | Le préflight CORS est envoyé sans identifiants |

Les diagrammes UML correspondent à cette implémentation : voir [`docs/uml/Diagrammes_UML_Traducteur_Darija.pdf`](docs/uml/Diagrammes_UML_Traducteur_Darija.pdf).

## Tests

| Composant | Commande | Ce qui est testé | Statut |
|---|---|---|---|
| Client Python | `python -m unittest` dans `clients/python-client` | 26 tests : 16 sur le client (faux serveur : 401, 502, UTF-8, délai…) et 10 sur l'interface web (CSRF, validations) | exécutés, réussis |
| Client PHP | `php tests/run_tests.php` dans `clients/php-client` | 29 tests : 13 sur le client (faux serveur) et 16 sur la logique de l'interface web | exécutés, réussis |
| Interfaces web PHP et Python | `tests/web-clients/run.sh` (vrais serveurs PHP et Flask, Chromium, faux service) | 44 vérifications par interface : traduction, erreurs, copie, lecture, dictée et voix-à-voix (simulées), identifiants absents de la page, CSRF, petit écran | exécutées, réussies |
| Application mobile | `npm test` dans `mobile/darija-translator-app` | 17 tests de la couche API | exécutés, réussis |
| Application mobile (interface) | version web pilotée dans Chromium | 30 vérifications, dictée et synthèse vocales simulées | exécutées, réussies |
| Extension Chrome | `node tests/chrome-extension/ext-test.js` (Playwright, Chromium avec écran, ex. `xvfb-run`) | 46 vérifications du panneau, des réglages, des erreurs et de la dictée (reconnaissance vocale simulée) | exécutées, réussies |
| Service Java | `mvn test` dans `translator-service` | 7 tests du client Gemini contre un faux serveur | **non exécutés** |

## Limites connues

- **Le service Java n'a jamais été compilé ni déployé** par moi : Maven Central n'était pas accessible dans l'environnement de développement. Les fichiers XML sont bien formés, mais `mvn package`, le déploiement sur WildFly et un appel réel à Gemini restent à faire sur votre machine. Les clients ont été testés contre des faux serveurs qui imitent le contrat de l'API, pas contre le vrai service.
- Le modèle par défaut `gemini-3.5-flash-lite` peut être retiré par Google (c'est déjà arrivé à `gemini-2.5-flash`, qui répondait `404 … no longer available to new users`) : changer `GEMINI_MODEL` (une erreur `502 … HTTP 404` l'indique).
- Interfaces web PHP et Python : la vraie reconnaissance vocale (micro) n'est pas testable automatiquement ; elle dépend de Chrome ou Edge et d'Internet.
- Dans l'extension, le clic réel sur le menu contextuel, l'ouverture réelle du panneau latéral et la vraie reconnaissance vocale (dictée) ne sont pas automatisables ; ils sont à vérifier à la main.
- Application mobile : Android et iOS, la vraie dictée vocale (build de développement requis) et la voix arabe n'ont pas été testés.
- Basic Auth envoie les identifiants en Base64 : utiliser **HTTPS** dès que le service n'est plus sur le poste local.

## Licence

[MIT](LICENSE)
