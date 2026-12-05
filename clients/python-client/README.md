# Client Python : Traducteur Darija

Un client pour mon service `translator-service`, avec trois usages : la ligne de commande, une bibliothèque (`requests`) et une interface web (Flask).

## Installation

```bash
pip install -r requirements.txt
```

## Configuration

Trois variables d'environnement (ou les options `--url`, `-u`, `-p`) :

| Variable | Défaut | À quoi elle sert |
|---|---|---|
| `TRANSLATOR_URL` | `http://localhost:8080/translator/api` | L'URL du service |
| `TRANSLATOR_USER` | aucun | L'utilisateur créé avec `add-user.sh` dans WildFly |
| `TRANSLATOR_PASSWORD` | aucun | Son mot de passe |

S'il manque l'utilisateur ou le mot de passe, le script les demande (le mot de passe ne s'affiche pas).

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

Le code de sortie est `0` si tout va bien et `1` en cas d'erreur (le message va sur la sortie d'erreur).

### Interface web (traduire, dicter, copier, écouter)

```bash
python web_app.py              # puis ouvrir http://127.0.0.1:5000 dans Chrome ou Edge
python web_app.py --port 8000  # pour un autre port
```

Si `TRANSLATOR_USER` et `TRANSLATOR_PASSWORD` ne sont pas définis, ils sont demandés au démarrage. Sur la page :

- Traduire (ou `Ctrl+Entrée`) : choisir la langue source, ou laisser la détection automatique.
- Copier la traduction, ou l'écouter (synthèse vocale du navigateur, avec une voix arabe si elle est installée).
- Dicter : choisir d'abord la langue source (pas « Détection automatique »), appuyer sur *Dicter* et parler. Le texte reconnu s'affiche, il est traduit, puis la traduction est lue à voix haute. Il faut Chrome ou Edge et une connexion Internet (la reconnaissance vocale est en ligne). À la première dictée, le navigateur demande l'autorisation du micro.

Le navigateur ne parle qu'à `web_app.py`. Les identifiants du service restent dans le processus Python et n'arrivent jamais dans la page. L'application écoute sur `127.0.0.1`, donc seulement sur cet ordinateur. Il ne faut pas l'exposer sur Internet sans HTTPS et sans authentification des visiteurs.

### Comme bibliothèque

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

Il y a 26 tests : 16 sur le client (succès, UTF-8 arabe et accentué, en-tête Basic Auth, 401, 502, page d'erreur HTML, serveur injoignable, délai dépassé, ligne de commande) et 10 sur l'interface web dans `test_web_app.py` (jeton CSRF, validations, identifiants absents de la page, erreurs du service). Ils utilisent un faux serveur local, donc ni Gemini ni WildFly ne sont nécessaires.

J'ai aussi essayé le client avec le vrai service (WildFly et Gemini), après avoir vérifié l'API avec Postman.

L'interface complète (dictée, lecture, copie...) est testée dans Chromium par `tests/web-clients/run.sh`, à la racine du dépôt (voir le README principal).

## Notes

- L'en-tête `Authorization` est construit en UTF-8, comme le serveur le décode : un mot de passe avec des accents marche.
- `static/app.js` et `static/style.css` sont les mêmes fichiers que dans `assets/` du client PHP, pour avoir la même interface.
- Le délai maximum est de 40 secondes (`timeout=`) parce que le LLM peut être lent.
