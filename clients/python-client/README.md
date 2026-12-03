# Client Python — Traducteur Darija

Client en ligne de commande, bibliothèque (`requests`) et **interface web** (Flask) pour le service `translator-service`.

## Installation

```bash
pip install -r requirements.txt
```

## Configuration

Trois variables d'environnement (ou les options `--url`, `-u`, `-p`) :

| Variable | Défaut | Rôle |
|---|---|---|
| `TRANSLATOR_URL` | `http://localhost:8080/translator/api` | URL du service |
| `TRANSLATOR_USER` | — | Utilisateur créé avec `add-user.sh` dans WildFly |
| `TRANSLATOR_PASSWORD` | — | Mot de passe |

Si l'utilisateur ou le mot de passe manque, le script les demande (le mot de passe n'est pas affiché).

```bash
# Linux / macOS
export TRANSLATOR_USER=sabrine
export TRANSLATOR_PASSWORD='Translator#2026'
```

```powershell
# Windows PowerShell
$env:TRANSLATOR_USER="sabrine"
$env:TRANSLATOR_PASSWORD="Translator#2026"
```

## Utilisation

```bash
python translate_client.py "Where is the train station?" --source English
echo "Bonjour tout le monde" | python translate_client.py -
```

### Interface web (traduire, dicter, copier, écouter)

```bash
python web_app.py              # puis ouvrir http://127.0.0.1:5000 dans Chrome ou Edge
python web_app.py --port 8000  # autre port
```

Si `TRANSLATOR_USER` / `TRANSLATOR_PASSWORD` ne sont pas définis, ils sont demandés au démarrage. La page :

- **Traduire** (ou `Ctrl+Entrée`) : choix de la langue source, ou détection automatique.
- **Copier** la traduction ; **Écouter** : lecture à voix haute (synthèse vocale du navigateur, voix arabe si elle est installée).
- **Dicter** : choisir d'abord la langue source (pas « Détection automatique »), appuyer sur **Dicter** et parler ; le texte reconnu s'affiche, il est traduit, puis la traduction est **lue à voix haute** (traduction voix-à-voix). Chrome ou Edge sont nécessaires, avec une connexion Internet (reconnaissance vocale en ligne) ; à la première dictée, le navigateur demande l'autorisation du micro (autoriser).

Le navigateur ne parle qu'à `web_app.py` : les identifiants du service restent dans le processus Python, jamais dans la page. L'application écoute sur `127.0.0.1` (cet ordinateur seulement) ; ne l'exposez pas sur Internet sans HTTPS ni authentification des visiteurs.

Le code de sortie de la ligne de commande est `0` en cas de succès, `1` en cas d'erreur (message sur la sortie d'erreur).

Comme bibliothèque :

```python
from translate_client import translate, TranslatorError

try:
    print(translate("Hello", "English", username="sabrine", password="..."))
except TranslatorError as e:
    print(e, e.status)
```

## Tests

```bash
python -m unittest -v
```

26 tests : 16 sur le client (faux serveur local : succès, UTF-8 arabe et accentué, en-tête Basic Auth, 401, 502, page d'erreur HTML, serveur injoignable, délai dépassé, ligne de commande) et 10 sur l'interface web (`test_web_app.py` : jeton CSRF, validations, identifiants absents de la page, erreurs du service en 502). Aucun appel à Gemini, aucun serveur WildFly nécessaire.

L'interface complète (dictée, lecture, copie…) est testée dans Chromium par `tests/web-clients/run.sh` à la racine du dépôt (voir le README principal).

## Notes

- L'en-tête `Authorization` est construit en UTF-8 (comme le décode le serveur) : un mot de passe accentué fonctionne.
- `static/app.js` et `static/style.css` sont identiques à `assets/` du client PHP (même interface).
- Le délai maximal est de 40 s (`timeout=`), car le LLM peut être lent.
