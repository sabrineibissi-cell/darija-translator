# Extension Chrome : Traducteur Darija

Une extension Manifest V3 qui traduit le texte sélectionné vers la Darija dans le panneau latéral de Chrome (`chrome.sidePanel`). Elle appelle mon service `translator-service` (Jakarta REST sur WildFly, avec Basic Auth).

## Installation

1. Démarrer le service (voir le README de `translator-service`) et vérifier que `http://localhost:8080/translator/api/translate/health` renvoie `{"status":"UP"}`.
2. Ouvrir `chrome://extensions` et activer le *Mode développeur*.
3. Cliquer sur *Charger l'extension non empaquetée* et choisir le dossier `chrome-extension`.
4. Épingler l'extension (icône puzzle) pour la retrouver facilement.

Il faut Chrome 116 ou plus à cause de `sidePanel.open`.

## Configuration (à faire une seule fois)

1. Cliquer sur l'icône de l'extension : le panneau latéral s'ouvre.
2. Dans *Paramètres du serveur*, remplir :
   - l'URL du service, par défaut `http://localhost:8080/translator/api`
   - l'utilisateur et le mot de passe créés avec `add-user.sh` dans WildFly
3. Cliquer sur *Tester la connexion* : elle vérifie le serveur et les identifiants sans appeler Gemini. Puis *Enregistrer*.

Si le serveur est sur une autre machine (par exemple `http://192.168.1.20:8080/translator/api`, avec WildFly lancé en `-b 0.0.0.0`), Chrome demande l'autorisation d'accéder à cette adresse au moment de l'enregistrement.

## Utilisation

- Menu clic droit : sélectionner du texte sur une page, faire clic droit puis *Traduire en Darija*. Le texte est copié dans le panneau, qui s'ouvre et lance la traduction.
- Saisie directe : cliquer sur l'icône, écrire ou coller un texte, puis *Traduire* (ou `Ctrl+Entrée`).
- Langue source : détection automatique par défaut, ou choix dans la liste.
- Copier : met la traduction dans le presse-papiers.
- Écouter : lit la traduction à voix haute (synthèse vocale du navigateur).
- Dicter (traduction voix à voix) : choisir d'abord la langue source (pas « Détection automatique »), appuyer sur *Dicter* et parler. Le texte reconnu s'affiche pendant qu'on parle. À la fin de la phrase (ou avec *Arrêter*), il est traduit, puis la traduction est lue à voix haute. La reconnaissance vocale de Chrome passe par un service en ligne, donc il faut Internet.
- Première dictée : Chrome doit autoriser le micro pour l'extension. Si le panneau ne peut pas afficher la demande, il ouvre un onglet « Autoriser le micro ». Cliquer sur le bouton, répondre *Autoriser* à Chrome, revenir au panneau et appuyer de nouveau sur *Dicter*.

## Comment ça marche

```
Clic droit → background.js (service worker)
               ├─ chrome.sidePanel.open()               ouvre le panneau
               └─ chrome.storage.session.set(pending)   passe le texte
                                   │
sidepanel.js ◄─────────────────────┘  (lit le texte à l'ouverture, ou storage.onChanged si déjà ouvert)
     │  POST {serverUrl}/translate   Authorization: Basic ...   {text, sourceLang}
     ▼
translator-service (WildFly) → Gemini → { original, translation, targetLang }
```

| Fichier | Rôle |
|---|---|
| `manifest.json` | Déclaration MV3 : permissions, service worker, panneau latéral |
| `background.js` | Menu contextuel, ouverture du panneau, transmission du texte |
| `sidepanel.html` / `.css` | Interface du panneau (clair ou sombre, arabe de droite à gauche) |
| `sidepanel.js` | Appel REST, erreurs, copie, lecture vocale, dictée, paramètres |
| `mic-permission.html` / `.js` | Page qui demande le micro quand le panneau ne peut pas le faire |

Le diagramme de séquence de ce scénario est dans [`../docs/uml`](../docs/uml).

## Permissions demandées

| Permission | Pourquoi |
|---|---|
| `contextMenus` | L'entrée « Traduire en Darija » du clic droit |
| `sidePanel` | Le panneau latéral |
| `storage` | Les paramètres (local) et le texte sélectionné (session) |
| `clipboardWrite` | Le bouton Copier |
| `http://localhost/*`, `http://127.0.0.1/*` | Appeler le service en local sans problème de CORS |
| hôtes optionnels `http(s)://*/*` | Demandés seulement si le service est sur une autre machine |

## Messages d'erreur

| Message | Cause |
|---|---|
| Identifiants incorrects (401) | Utilisateur absent de WildFly, mauvais mot de passe ou groupe `translator` manquant |
| Impossible de joindre le serveur | WildFly arrêté, mauvaise URL ou port bloqué |
| Translation failed: ... (502) | Gemini a refusé la requête (quota, clé, modèle) |
| Le texte est trop long | Plus de 5000 caractères, limite du serveur |
| Aucune parole détectée / Aucun micro détecté | Rien n'a été entendu, ou pas de micro branché |
| Reconnaissance vocale indisponible | Pas de connexion Internet |
| Aucune voix arabe installée | Le système n'a pas de voix arabe pour *Écouter* : en installer une dans les paramètres vocaux |

## Tests

J'ai testé l'extension avec le vrai service (WildFly et Gemini, appelé d'abord avec Postman pour vérifier l'API), puis à la main dans Chrome : clic droit, panneau latéral, copie, lecture et dictée.

Il y a aussi des tests automatiques dans `tests/chrome-extension` (Playwright et Chromium, contre un faux serveur qui imite l'API). Ils font 46 vérifications : 27 sur la traduction (UTF-8, en-tête Basic Auth, erreurs 400, 401 et 502, serveur arrêté, texte venu du clic droit, copie) et 19 sur la dictée (langue automatique refusée, texte partiel, traduction puis lecture, arrêt manuel, erreurs de micro et de réseau). Dans ces tests, la reconnaissance et la synthèse vocales sont simulées.

## Limites

- Les identifiants sont gardés en clair dans le stockage local de l'extension (propre à ce navigateur). Il faut HTTPS dès que le serveur n'est plus sur mon poste.
- La dictée dépend de la reconnaissance vocale de Chrome (un service en ligne de Google). Elle n'existe pas dans les navigateurs sans cette API.
