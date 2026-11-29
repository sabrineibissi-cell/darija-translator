# Traducteur Darija — application mobile (React Native / Expo)

Client mobile du service REST **translator-service** (WildFly + Gemini) : traduit un texte
(anglais, français, espagnol, allemand, arabe standard, ou langue détectée automatiquement) vers
la **Darija marocaine**. Fonctionne sur Android, iOS et dans le navigateur (utile pour les tests).

| Fonction | Détail |
|---|---|
| Traduction | `POST /translator/api/translate` avec Basic Auth (`{text, sourceLang}`) |
| Paramètres | URL du serveur, utilisateur, mot de passe (stockés avec `expo-secure-store`) |
| Test de connexion | `GET …/health` puis `POST` avec texte vide : 400 = identifiants OK, 401 = mauvais identifiants |
| Copier | `expo-clipboard` |
| Écouter (synthèse vocale) | `expo-speech`, voix `ar-MA` puis `ar` si disponible |
| Dictée (reconnaissance vocale) | `expo-speech-recognition`, **build de développement requis** (voir plus bas) |
| Traduction vocale | dictée → traduction → lecture automatique de la Darija |

## Structure

```
App.js                      écran unique (saisie, langue, résultat, actions)
src/api.js                  appel REST, Basic Auth UTF-8, gestion d'erreurs (testé)
src/voice.js                dictée (chargement protégé : l'app marche sans le module natif)
src/storage.js              SecureStore (mobile) / localStorage (web)
src/languages.js            langues source proposées
src/components/             AppButton, SettingsPanel
tests/api.test.mjs          17 tests de la couche API
tests/mock-server.cjs       faux service qui imite WildFly (401 HTML, 400/502 JSON, UTF-8)
```

## Installation

```bash
npm install
npx expo start
```

Scannez le QR code avec **Expo Go** (Android/iOS), ou appuyez sur `a` (émulateur Android) / `w` (navigateur).

## Configurer l'adresse du serveur

Dans l'app : **Paramètres** → URL du serveur. L'URL doit se terminer par `/translator/api`.

| Où tourne l'app | URL à saisir |
|---|---|
| Émulateur Android | `http://10.0.2.2:8080/translator/api` (valeur par défaut sur Android) |
| Simulateur iOS / navigateur | `http://localhost:8080/translator/api` |
| **Téléphone réel** | `http://<IP de votre PC>:8080/translator/api` (même Wi-Fi) |

Pour un téléphone réel : trouvez l'IP du PC (`ipconfig` / `ip a`), puis lancez WildFly accessible
depuis le réseau : `standalone.sh -b 0.0.0.0` (et autorisez le port 8080 dans le pare-feu).
`localhost` sur un téléphone désigne le téléphone lui-même, d'où l'erreur « Impossible de joindre le serveur ».

Dans **Paramètres**, appuyez sur **Tester la connexion** avant d'enregistrer : le message dit précisément
si l'URL, le serveur ou les identifiants sont en cause.

### HTTP en clair (développement)

WildFly en local sert du HTTP simple. C'est autorisé dans `app.json` :
Android `usesCleartextTraffic` (via `expo-build-properties`) et iOS `NSAllowsLocalNetworking`.
**En production, utilisez HTTPS** (le mot de passe Basic circule en clair sur HTTP) et retirez ces réglages.

## Essayer sans WildFly ni clé Gemini

```bash
npm run mock          # faux service sur le port 8080
```

Identifiants : `sabrine` / `Translator#2026`. Le faux service préfixe le texte par « دارجة » ;
il simule aussi les erreurs : un texte contenant `FAIL` renvoie une erreur 502, `SLOW` un délai, `HTMLERR` une page HTML 500.

## Tests

```bash
npm test              # 17 tests de src/api.js contre le faux service
```

## Dictée et traduction vocale

- **Écouter** fonctionne dans Expo Go (le texte arabe est lu avec la voix arabe du téléphone si elle est installée ;
  sinon l'app affiche « Aucune voix arabe… » et ne se bloque pas).
- **Dicter** utilise `expo-speech-recognition`, un module natif **absent d'Expo Go**. Dans Expo Go, le bouton
  est masqué et un message explicatif s'affiche. Pour l'activer, créez un build de développement :

```bash
npx expo run:android      # nécessite Android Studio / SDK
# ou : npx expo run:ios   # nécessite un Mac + Xcode
```

- Choisissez d'abord la **langue source** (pas « Auto ») : la reconnaissance vocale a besoin de connaître la langue parlée.
- Appuyer sur **Dicter**, parler : à la fin de la phrase, la traduction est lancée puis **lue à voix haute** (voice-to-voice).
- Réglage **« Lire la traduction à voix haute automatiquement »** dans les paramètres : lit aussi chaque traduction lancée avec le bouton Traduire.

## Ce qui a été vérifié

| Vérifié | Comment |
|---|---|
| Couche API (UTF-8, 401, 400, 502, HTML, délai, serveur arrêté) | `npm test` : 17/17 |
| Interface complète (paramètres, traduction, erreurs, copie, persistance, 401, serveur arrêté) | Version web pilotée dans Chromium (Playwright), 30/30 |
| Dictée → traduction → lecture | Navigateur avec reconnaissance et synthèse vocales **simulées** |

| **Non** vérifié | Pourquoi |
|---|---|
| Appareil Android/iOS réel ou émulateur | Pas disponible dans l'environnement de développement |
| Vraie reconnaissance vocale native | Nécessite un build de développement sur appareil |
| Voix arabe réelle (ar-MA) | Dépend du téléphone |
| Dialogue avec un vrai WildFly + Gemini | Le faux service imite le contrat de l'API, pas le serveur réel |

Lancez donc au moins une fois l'app sur votre téléphone avec le vrai service avant la démo.

## Dépannage

| Symptôme | Cause probable |
|---|---|
| « Impossible de joindre le serveur » | Mauvaise IP/URL, WildFly lancé sans `-b 0.0.0.0`, pare-feu, téléphone sur un autre réseau |
| « Identifiants incorrects (401) » | Utilisateur absent du groupe `translator` (`add-user.sh -a -u … -g translator`) |
| « L'URL semble incorrecte (404) » | URL sans `/translator/api` ou nom du WAR différent |
| Erreur 502 « Translation failed » | Clé `GEMINI_API_KEY` absente/invalide ou quota Gemini dépassé |
| Pas de bouton Dicter | Application lancée dans Expo Go (build de développement requis) |
