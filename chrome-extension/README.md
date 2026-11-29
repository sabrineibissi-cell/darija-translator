# Extension Chrome — Traducteur Darija

Extension **Manifest V3** qui traduit le texte sélectionné vers la **Darija** dans le **panneau latéral** de Chrome (`chrome.sidePanel`), en appelant le service REST `translator-service` (Jakarta REST sur WildFly, Basic Auth).

## Installation

1. Démarrer le service (voir le README de `translator-service`) et vérifier :
   `http://localhost:8080/translator/api/translate/health` renvoie `{"status":"UP"}`.
2. Ouvrir `chrome://extensions`, activer le **Mode développeur**.
3. Cliquer sur **Charger l'extension non empaquetée** et choisir le dossier `chrome-extension`.
4. Épingler l'extension (icône puzzle) pour la retrouver facilement.

Chrome 116 ou plus est requis (`sidePanel.open`).

## Configuration (une seule fois)

1. Cliquer sur l'icône de l'extension : le panneau latéral s'ouvre.
2. Dans **Paramètres du serveur**, renseigner :
   - l'URL du service, par défaut `http://localhost:8080/translator/api`
   - le nom d'utilisateur et le mot de passe créés avec `add-user.sh` dans WildFly
3. Cliquer sur **Tester la connexion** : elle vérifie le serveur et les identifiants **sans appeler Gemini**. Puis **Enregistrer**.

Pour un serveur sur une autre machine (ex. `http://192.168.1.20:8080/translator/api`, WildFly lancé avec `-b 0.0.0.0`), Chrome demande l'autorisation d'accéder à cette adresse au moment de l'enregistrement.

## Utilisation

- **Menu clic droit** : sélectionner du texte sur une page, clic droit, **Traduire en Darija**. Le texte est copié automatiquement dans le panneau, qui s'ouvre et lance la traduction.
- **Saisie directe** : cliquer sur l'icône de l'extension, écrire ou coller un texte, puis **Traduire** (ou `Ctrl+Entrée`).
- **Langue source** : détection automatique par défaut, ou choix dans la liste.
- **Copier** : copie la traduction dans le presse-papiers.
- **Écouter** : lit la traduction à voix haute (synthèse vocale du navigateur).

## Fonctionnement

```
Clic droit → background.js (service worker)
               ├─ chrome.sidePanel.open()               ouvre le panneau
               └─ chrome.storage.session.set(pending)   transmet le texte
                                   │
sidepanel.js ◄─────────────────────┘  (lecture à l'ouverture, ou storage.onChanged si déjà ouvert)
     │  POST {serverUrl}/translate   Authorization: Basic ...   {text, sourceLang}
     ▼
translator-service (WildFly) → Gemini → { original, translation, targetLang }
```

| Fichier | Rôle |
|---|---|
| `manifest.json` | Déclaration MV3 : permissions, service worker, panneau latéral |
| `background.js` | Menu contextuel, ouverture du panneau, transmission du texte |
| `sidepanel.html` / `.css` | Interface du panneau (clair/sombre, sortie en arabe de droite à gauche) |
| `sidepanel.js` | Appel REST, gestion des erreurs, copie, lecture vocale, paramètres |

## Permissions demandées

| Permission | Pourquoi |
|---|---|
| `contextMenus` | Entrée « Traduire en Darija » du clic droit |
| `sidePanel` | Panneau latéral |
| `storage` | Paramètres (local) et texte sélectionné (session) |
| `clipboardWrite` | Bouton Copier |
| `http://localhost/*`, `http://127.0.0.1/*` | Appeler le service en local (sans CORS) |
| hôtes optionnels `http(s)://*/*` | Demandés uniquement si l'URL du service est une autre machine |

## Messages d'erreur

| Message | Cause |
|---|---|
| Identifiants incorrects (401) | Utilisateur absent de WildFly, mauvais mot de passe ou groupe `translator` manquant |
| Impossible de joindre le serveur | WildFly arrêté, URL erronée ou port bloqué |
| Translation failed: ... (502) | Gemini a refusé la requête (quota, clé, modèle) |
| Le texte est trop long | Plus de 5000 caractères (limite du serveur) |
| Aucune voix arabe installée | Le système n'a pas de voix arabe pour « Écouter » : installer une voix dans les paramètres vocaux du système |

## Tests réalisés

Le panneau a été testé automatiquement dans Chromium (extension chargée) contre un faux serveur imitant l'API : 27 vérifications (traduction, UTF-8 arabe/accentué, en-tête Basic Auth, erreurs 400/401/502, serveur arrêté, texte transmis depuis le clic droit, texte ancien ignoré, copie).

**Non testé automatiquement** : le clic sur l'entrée du menu contextuel natif de Chrome et l'ouverture réelle du panneau latéral (`sidePanel.open` exige un vrai geste de l'utilisateur). Le message transmis par `background.js` au panneau a, lui, été testé avec le même format.

## Limites

- Les identifiants sont stockés en clair dans le stockage local de l'extension (propre à ce navigateur). Utiliser HTTPS dès que le serveur n'est pas sur votre machine.
- La reconnaissance vocale (voix vers texte) n'est pas incluse dans l'extension : Chrome n'affiche pas la demande de micro dans un panneau latéral. Elle est prévue côté application mobile.
