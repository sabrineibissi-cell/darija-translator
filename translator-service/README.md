# Service de traduction Darija

C'est la partie serveur de mon projet : un service web RESTful en Jakarta REST, déployé sur WildFly, qui traduit un texte vers la Darija (l'arabe marocain) avec un LLM. J'utilise Google Gemini, avec le modèle `gemini-3.5-flash-lite`. L'accès est protégé par une Basic Auth gérée par WildFly (Elytron), pas par mon code.

Projet : Mini Project 2, *LLM-powered RESTful Web Service* (Pr. El Habib Nfaoui).

## Ce qu'il faut avoir

- Java 21 ou plus
- Maven 3.9 ou plus
- WildFly 42.0.0.Final (c'est la version que j'ai utilisée)
- Une clé API Gemini gratuite : <https://aistudio.google.com/apikey>

## Configuration

| Variable | Obligatoire | Défaut | À quoi elle sert |
|---|---|---|---|
| `GEMINI_API_KEY` | oui | aucun | La clé Gemini. Elle reste sur le serveur. |
| `GEMINI_MODEL` | non | `gemini-3.5-flash-lite` | Le modèle Gemini. À changer si Google le retire. |
| `CORS_ALLOWED_ORIGIN` | non | `*` | L'origine autorisée pour les appels depuis un navigateur. |

Ces valeurs sont lues dans les variables d'environnement du processus WildFly, ou dans des propriétés JVM (`-DGEMINI_API_KEY=...`).

## Installation et lancement

### 1. Construire le WAR

```bash
mvn package        # donne target/translator.war
```

### 2. Créer l'utilisateur dans WildFly

Les identifiants sont gérés par WildFly (ApplicationRealm). Je n'ai mis aucun mot de passe dans le code.

```bash
# Linux / macOS
$WILDFLY_HOME/bin/add-user.sh -a -u sabrine -p 'Translator#2026' -g translator

# Windows
%WILDFLY_HOME%\bin\add-user.bat -a -u sabrine -p "Translator#2026" -g translator
```

- `-a` : utilisateur de l'ApplicationRealm
- `-g translator` : le groupe (le rôle) demandé dans `WEB-INF/web.xml`
- WildFly refuse les mots de passe trop simples, il faut des lettres, un chiffre et un symbole.

### 3. Démarrer WildFly avec la clé Gemini

```bash
# Linux / macOS
export GEMINI_API_KEY="votre-cle"
$WILDFLY_HOME/bin/standalone.sh
```

```powershell
# Windows PowerShell
$env:GEMINI_API_KEY="votre-cle"
& "$env:WILDFLY_HOME\bin\standalone.bat"
```

Pour qu'un téléphone ou un autre PC puisse se connecter, ajouter `-b 0.0.0.0` à la commande.

### 4. Déployer

Copier `target/translator.war` dans `$WILDFLY_HOME/standalone/deployments/`. Dans le journal, on doit voir `WFLYSRV0010: Deployed "translator.war"`.

L'API est alors sur `http://localhost:8080/translator/api`.

## L'API

### `POST /translator/api/translate` (authentification obligatoire)

Requête :

```json
{ "text": "How are you?", "sourceLang": "English" }
```

`sourceLang` est facultatif : sans lui, la langue est détectée automatiquement. Le texte est limité à 5000 caractères.

Réponse `200` :

```json
{ "original": "How are you?", "translation": "...", "targetLang": "Darija" }
```

Erreurs possibles :

| Code | Cause | Corps de la réponse |
|---|---|---|
| 400 | Texte vide, trop long ou JSON invalide | JSON `{status, message}` |
| 401 | Identifiants absents ou faux | Réponse de WildFly (avec `WWW-Authenticate: Basic`) |
| 502 | Gemini injoignable, requête refusée (quota, clé) ou réponse vide | JSON `{status, message}` |

### `GET /translator/api/translate/health` (public)

Renvoie `{"status":"UP"}`.

## Tester avec Postman

C'est avec Postman que j'ai testé le service avant de faire les clients.

1. Créer une requête `POST` vers `http://localhost:8080/translator/api/translate`.
2. Onglet *Authorization* : type *Basic Auth*, avec l'utilisateur et le mot de passe créés avec `add-user`.
3. Onglet *Body* : choisir *raw* et *JSON*, puis mettre par exemple `{"text":"Where is the train station?","sourceLang":"English"}`.
4. Envoyer : on doit recevoir un `200` avec la traduction.

Ce que j'ai vérifié :

- sans Basic Auth, ou avec un mauvais mot de passe : `401`
- avec un texte vide : `400`
- avec une clé Gemini fausse : `502`
- `GET /translator/api/translate/health` fonctionne sans identifiants

On peut aussi tester avec cURL :

```bash
curl -u sabrine:'Translator#2026' \
     -H "Content-Type: application/json" \
     -d '{"text":"Where is the train station?","sourceLang":"English"}' \
     http://localhost:8080/translator/api/translate
```

## Tests automatiques

```bash
mvn test
```

`GeminiLlmServiceTest` teste mon client Gemini contre un faux serveur local : la requête envoyée, l'échappement du JSON, la lecture de la réponse et les erreurs. Il n'a pas besoin de clé API. L'API déployée, elle, se teste avec Postman comme ci-dessus.

## Structure du code

```
src/main/java/ma/umi/translator/
├── TranslatorApplication.java   @ApplicationPath("/api")
├── ApiExceptionMapper.java      transforme les erreurs en JSON
├── config/AppConfig.java        lit la configuration
├── dto/                         TranslationRequest, TranslationResponse, ApiError
├── resource/TranslatorResource  POST /translate et GET /translate/health
├── security/CorsFilter          en-têtes CORS
└── service/                     LlmService (interface), GeminiLlmService,
                                 LlmServiceProducer (CDI), LlmException
src/main/webapp/WEB-INF/
├── web.xml                      Basic Auth et contrainte de sécurité sur POST /api/translate
├── jboss-web.xml                domaine de sécurité WildFly
└── beans.xml                    CDI
```

J'ai mis une interface `LlmService` pour pouvoir remplacer Gemini par un autre LLM sans modifier la ressource REST. Le diagramme de classes est dans [`../docs/uml`](../docs/uml).

## Sécurité

- La Basic Auth envoie les identifiants en Base64, ce n'est pas chiffré. Hors de mon poste, il faut activer HTTPS sur WildFly.
- Seul `POST /api/translate` est protégé. Le health check et les requêtes `OPTIONS` (le préflight CORS, que le navigateur envoie sans identifiants) restent publics.
- La clé Gemini n'est jamais envoyée aux clients.
- Le texte de l'utilisateur est séparé des consignes (`systemInstruction`), pour qu'il ne soit pas pris pour un ordre.

## Si ça ne marche pas

| Ce que je vois | Cause probable |
|---|---|
| `401` alors que les identifiants sont bons | Utilisateur créé sans `-a` ou sans `-g translator`. Refaire `add-user` puis redémarrer WildFly. |
| `500 Internal server error` | `GEMINI_API_KEY` absente du processus WildFly (voir le journal) |
| `502 ... HTTP 404` | Nom de modèle Gemini invalide : changer `GEMINI_MODEL` |
| `502 ... HTTP 429` | Quota gratuit Gemini dépassé |
| Le téléphone ne se connecte pas | WildFly lancé sans `-b 0.0.0.0`, `localhost` utilisé au lieu de l'IP du PC, ou port 8080 bloqué |
