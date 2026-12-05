# Traducteur Darija : application mobile (React Native / Expo)

C'est le client mobile de mon service REST `translator-service` (WildFly et Gemini). Il traduit un texte (anglais, français, espagnol, allemand, arabe standard, ou langue détectée automatiquement) vers la Darija marocaine. Je l'ai lancé avec Expo Go. Il marche aussi dans le navigateur, ce qui est pratique pour les tests.

| Fonction | Détail |
|---|---|
| Traduction | `POST /translator/api/translate` avec Basic Auth (`{text, sourceLang}`) |
| Paramètres | URL du serveur, utilisateur, mot de passe (gardés avec `expo-secure-store`) |
| Test de connexion | `GET …/health`, puis `POST` avec un texte vide : 400 veut dire identifiants corrects, 401 veut dire identifiants faux |
| Copier | `expo-clipboard` |
| Écouter | `expo-speech`, voix `ar-MA` puis `ar` si elle existe |
| Dictée | `expo-speech-recognition`, qui demande un build de développement (voir plus bas) |
| Traduction vocale | dictée, traduction, puis lecture automatique de la Darija |

## Structure

```
App.js                      écran unique (saisie, langue, résultat, actions)
src/api.js                  appel REST, Basic Auth en UTF-8, erreurs (testé)
src/voice.js                dictée (chargement protégé : l'app marche sans le module natif)
src/storage.js              SecureStore (mobile) ou localStorage (web)
src/languages.js            langues source proposées
src/components/             AppButton, SettingsPanel
tests/api.test.mjs          17 tests de la couche API
tests/mock-server.cjs       faux service qui imite WildFly (401 HTML, 400 et 502 JSON, UTF-8)
```

## Installation

```bash
npm install
npx expo start
```

Ensuite, scanner le QR code avec Expo Go, ou appuyer sur `a` (émulateur Android) ou `w` (navigateur).

## Configurer l'adresse du serveur

Dans l'application : *Paramètres*, puis URL du serveur. Elle doit finir par `/translator/api`.

| Où tourne l'app | URL à mettre |
|---|---|
| Émulateur Android | `http://10.0.2.2:8080/translator/api` (valeur par défaut sur Android) |
| Simulateur iOS ou navigateur | `http://localhost:8080/translator/api` |
| Téléphone réel avec Expo Go | `http://<IP de mon PC>:8080/translator/api` (même Wi-Fi) |

Pour un vrai téléphone, il faut trouver l'IP du PC (`ipconfig` ou `ip a`), démarrer WildFly avec `standalone.sh -b 0.0.0.0` et autoriser le port 8080 dans le pare-feu. Sur un téléphone, `localhost` veut dire le téléphone lui-même, c'est pour ça qu'on a l'erreur « Impossible de joindre le serveur ».

Dans *Paramètres*, appuyer sur *Tester la connexion* avant d'enregistrer : le message dit si le problème vient de l'URL, du serveur ou des identifiants.

### HTTP en clair (pour le développement)

WildFly en local sert du HTTP simple. `app.json` l'autorise : `usesCleartextTraffic` sur Android (avec `expo-build-properties`) et `NSAllowsLocalNetworking` sur iOS. En production, il faut utiliser HTTPS (le mot de passe Basic circule en clair sur HTTP) et retirer ces réglages.

## Essayer sans WildFly ni clé Gemini

```bash
npm run mock          # faux service sur le port 8080
```

Identifiants : `sabrine` / `Translator#2026`. Le faux service met « دارجة » devant le texte. Il simule aussi des erreurs : un texte avec `FAIL` donne une erreur 502, `SLOW` un délai, et `HTMLERR` une page HTML 500.

## Tests

```bash
npm test              # 17 tests de src/api.js contre le faux service
```

J'ai aussi piloté la version web de l'interface dans Chromium avec Playwright (30 vérifications : paramètres, traduction, erreurs, copie, mémorisation, 401, serveur arrêté). Et j'ai essayé l'application avec Expo Go sur le vrai service (WildFly et Gemini), après avoir vérifié l'API avec Postman.

## Dictée et traduction vocale

- Écouter marche dans Expo Go. Le texte arabe est lu avec la voix arabe du téléphone si elle est installée. Sinon l'application affiche « Aucune voix arabe… » et continue de marcher.
- Dicter utilise `expo-speech-recognition`, un module natif qui n'existe pas dans Expo Go. Dans Expo Go, le bouton est donc caché et un message explique pourquoi. Pour l'avoir, il faut un build de développement :

```bash
npx expo run:android      # demande Android Studio et le SDK
# ou : npx expo run:ios   # demande un Mac et Xcode
```

- Choisir d'abord la langue source (pas « Auto »), parce que la reconnaissance vocale a besoin de connaître la langue parlée.
- Appuyer sur *Dicter* et parler : à la fin de la phrase, la traduction se lance puis elle est lue à voix haute.
- Le réglage « Lire la traduction à voix haute automatiquement » (dans les paramètres) lit aussi les traductions lancées avec le bouton *Traduire*.

## Si ça ne marche pas

| Ce que je vois | Cause probable |
|---|---|
| « Impossible de joindre le serveur » | Mauvaise IP ou URL, WildFly lancé sans `-b 0.0.0.0`, pare-feu, ou téléphone sur un autre réseau |
| « Identifiants incorrects (401) » | Utilisateur absent du groupe `translator` (`add-user.sh -a -u … -g translator`) |
| « L'URL semble incorrecte (404) » | URL sans `/translator/api`, ou nom du WAR différent |
| Erreur 502 « Translation failed » | Clé `GEMINI_API_KEY` absente ou fausse, ou quota Gemini dépassé |
| Pas de bouton Dicter | L'application tourne dans Expo Go (il faut un build de développement) |
