# Client Python — Traducteur Darija

Client en ligne de commande et bibliothèque (`requests`) pour le service `translator-service`.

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

Le code de sortie est `0` en cas de succès, `1` en cas d'erreur (message sur la sortie d'erreur).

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

16 tests contre un faux serveur local (succès, UTF-8 arabe et accentué, en-tête Basic Auth, 401, 502, page d'erreur HTML, serveur injoignable, délai dépassé, ligne de commande). Aucun appel à Gemini, aucun serveur WildFly nécessaire.

## Notes

- L'en-tête `Authorization` est construit en UTF-8 (comme le décode le serveur) : un mot de passe accentué fonctionne.
- Le délai maximal est de 40 s (`timeout=`), car le LLM peut être lent.
