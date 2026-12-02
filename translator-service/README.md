# Darija Translator Service

Service web RESTful (**Jakarta REST**, déployé sur **WildFly**) qui traduit un texte vers la **Darija** (arabe marocain) grâce à un LLM (Google Gemini). L'endpoint est sécurisé par **Basic Auth gérée par le conteneur** (Jakarta Security / Elytron).

Projet : Mini Project 2 — *LLM-powered RESTful Web Service* (Pr. El Habib Nfaoui).

## Prérequis

- Java 17 ou plus
- Maven 3.9+
- WildFly 31 ou plus (Jakarta EE 10)
- Une clé API Gemini gratuite : <https://aistudio.google.com/apikey>

## Configuration

| Variable | Obligatoire | Défaut | Rôle |
|---|---|---|---|
| `GEMINI_API_KEY` | oui | — | Clé API Gemini (reste côté serveur) |
| `GEMINI_MODEL` | non | `gemini-3.5-flash-lite` | Modèle Gemini (à changer si Google le retire) |
| `CORS_ALLOWED_ORIGIN` | non | `*` | Origine autorisée pour les appels depuis un navigateur |

Ces valeurs se lisent dans les variables d'environnement du processus WildFly, ou dans des propriétés JVM (`-DGEMINI_API_KEY=...`).

## Installation et lancement

### 1. Construire le WAR

```bash
mvn package        # produit target/translator.war
```

### 2. Créer l'utilisateur Basic Auth dans WildFly

Les identifiants sont gérés par WildFly (ApplicationRealm), pas par le code :

```bash
# Linux / macOS
$WILDFLY_HOME/bin/add-user.sh -a -u sabrine -p 'Translator#2026' -g translator

# Windows
%WILDFLY_HOME%\bin\add-user.bat -a -u sabrine -p "Translator#2026" -g translator
```

- `-a` : utilisateur de l'ApplicationRealm
- `-g translator` : groupe (rôle) exigé par `WEB-INF/web.xml`
- WildFly refuse les mots de passe trop simples : utiliser des lettres, un chiffre et un symbole.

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

Ajouter `-b 0.0.0.0` à la commande pour accepter les connexions depuis un autre appareil (téléphone, autre PC).

### 4. Déployer

Copier `target/translator.war` dans `$WILDFLY_HOME/standalone/deployments/`. Le journal affiche `WFLYSRV0010: Deployed "translator.war"`.

L'API est alors disponible sur `http://localhost:8080/translator/api`.

## API

### `POST /translator/api/translate` (authentification requise)

Requête :

```json
{ "text": "How are you?", "sourceLang": "English" }
```

`sourceLang` est optionnel (langue détectée automatiquement). Texte limité à 5000 caractères.

Réponse `200` :

```json
{ "original": "How are you?", "translation": "...", "targetLang": "Darija" }
```

Erreurs :

| Code | Cause | Corps |
|---|---|---|
| 400 | Texte vide, trop long ou JSON invalide | JSON `{status, message}` |
| 401 | Identifiants absents ou incorrects | Réponse du conteneur (`WWW-Authenticate: Basic`) |
| 502 | Le LLM est injoignable, a refusé la requête (quota, clé) ou n'a rien renvoyé | JSON `{status, message}` |

### `GET /translator/api/translate/health` (public)

Retourne `{"status":"UP"}`.

## Tester avec cURL

```bash
curl -u sabrine:'Translator#2026' \
     -H "Content-Type: application/json" \
     -d '{"text":"Where is the train station?","sourceLang":"English"}' \
     http://localhost:8080/translator/api/translate
```

- Sans `-u` : `401`.
- Avec Postman : onglet *Authorization*, type *Basic Auth*.
- Santé : `curl http://localhost:8080/translator/api/translate/health`

## Tests

```bash
mvn test
```

`GeminiLlmServiceTest` vérifie le client Gemini contre un faux serveur local (requête envoyée, échappement JSON, parsing, erreurs). Aucune clé n'est nécessaire. L'API déployée se teste avec les commandes cURL ci-dessus.

## Structure

```
src/main/java/ma/umi/translator/
├── TranslatorApplication.java   @ApplicationPath("/api")
├── ApiExceptionMapper.java      erreurs -> JSON
├── config/AppConfig.java        lecture de la configuration
├── dto/                         TranslationRequest, TranslationResponse, ApiError
├── resource/TranslatorResource  POST /translate, GET /translate/health
├── security/CorsFilter          en-têtes CORS
└── service/                     LlmService (interface), GeminiLlmService,
                                 LlmServiceProducer (CDI), LlmException
src/main/webapp/WEB-INF/
├── web.xml                      Basic Auth + contrainte de sécurité sur POST /api/translate
├── jboss-web.xml                domaine de sécurité WildFly
└── beans.xml                    CDI
```

L'interface `LlmService` permet de remplacer Gemini par un autre fournisseur ou un LLM local sans modifier la ressource REST.

## Sécurité

- Basic Auth transmet les identifiants en Base64 (non chiffrés) : activer **HTTPS** sur WildFly hors du poste local.
- Seul `POST /api/translate` est protégé. Le health check et les requêtes `OPTIONS` (préflight CORS, envoyées sans identifiants par le navigateur) restent publics.
- La clé Gemini n'est jamais envoyée aux clients.
- Le texte de l'utilisateur est envoyé comme contenu à traduire, séparé des instructions (`systemInstruction`).

## Dépannage

| Symptôme | Cause probable |
|---|---|
| `401` alors que les identifiants sont corrects | Utilisateur créé sans `-a` ou sans `-g translator` ; relancer `add-user` puis redémarrer WildFly |
| `500 Internal server error` | `GEMINI_API_KEY` absente du processus WildFly (voir le journal du serveur) |
| `502 ... HTTP 404` | Nom de modèle Gemini invalide : changer `GEMINI_MODEL` |
| `502 ... HTTP 429` | Quota gratuit Gemini dépassé |
| Téléphone qui ne se connecte pas | Démarrer WildFly avec `-b 0.0.0.0`, utiliser l'IP du PC (pas `localhost`), ouvrir le port 8080 |
