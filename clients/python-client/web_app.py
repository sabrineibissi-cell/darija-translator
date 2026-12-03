#!/usr/bin/env python3
"""Interface web du client Python : traduire, dicter, copier, écouter.

Le navigateur parle à CE serveur (Flask) ; c'est lui qui appelle le service REST
translator-service avec les identifiants, qui ne quittent jamais le serveur.

Lancement :
    pip install -r requirements.txt
    python web_app.py                  # puis ouvrir http://127.0.0.1:5000

Configuration (variables d'environnement) : TRANSLATOR_URL, TRANSLATOR_USER, TRANSLATOR_PASSWORD.
Si l'utilisateur ou le mot de passe manque, ils sont demandés au démarrage.
"""
import argparse
import getpass
import hmac
import os
import secrets

from flask import Flask, jsonify, render_template, request

from translate_client import DEFAULT_URL, TranslatorError, translate

LANGUAGES = [
    ("", "Détection automatique"),
    ("English", "Anglais"),
    ("French", "Français"),
    ("Spanish", "Espagnol"),
    ("German", "Allemand"),
    ("Standard Arabic", "Arabe standard"),
]
MAX_LENGTH = 5000


def create_app(base_url=DEFAULT_URL, username="", password=""):
    """Crée l'application Flask. Les identifiants restent dans ce processus."""
    app = Flask(__name__)
    app.json.ensure_ascii = False  # l'arabe est renvoyé tel quel, pas en \\uXXXX
    csrf_token = secrets.token_urlsafe(16)  # propre à ce démarrage ; la page le renvoie à chaque requête

    @app.after_request
    def security_headers(response):
        # Aucun script, style ni connexion en dehors de ce site.
        response.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/")
    def index():
        return render_template("index.html", languages=LANGUAGES, csrf_token=csrf_token)

    @app.post("/api/translate")
    def api_translate():
        sent = request.headers.get("X-CSRF-Token", "")
        if not hmac.compare_digest(sent.encode(), csrf_token.encode()):
            return _error(403, "Session expirée : rechargez la page puis réessayez.")

        payload = request.get_json(silent=True)
        if not isinstance(payload, dict) or not isinstance(payload.get("text"), str):
            return _error(400, "Requête invalide : le champ « text » est obligatoire.")
        text = payload["text"].strip()
        if not text:
            return _error(400, "Entrez ou dictez un texte à traduire.")
        if len(text) > MAX_LENGTH:
            return _error(400, f"Le texte est trop long (maximum {MAX_LENGTH} caractères).")

        source = payload.get("sourceLang")
        if source is not None and source not in dict(LANGUAGES):
            return _error(400, "Langue source non reconnue.")
        if not username or not password:
            return _error(500, "Le service n'est pas configuré : définissez TRANSLATOR_USER et TRANSLATOR_PASSWORD.")

        try:
            translation = translate(text, source or None, base_url=base_url, username=username, password=password)
        except TranslatorError as error:
            return _error(502, str(error))
        return jsonify({"translation": translation})

    return app


def _error(status, message):
    return jsonify({"status": status, "message": message}), status


def main(argv=None):
    parser = argparse.ArgumentParser(description="Interface web du Traducteur Darija.")
    parser.add_argument("--host", default="127.0.0.1", help="adresse d'écoute (127.0.0.1 : cet ordinateur seulement)")
    parser.add_argument("--port", type=int, default=5000)
    parser.add_argument("--url", default=os.environ.get("TRANSLATOR_URL", DEFAULT_URL), help="URL du service")
    args = parser.parse_args(argv)

    username = os.environ.get("TRANSLATOR_USER") or input("Nom d'utilisateur : ")
    password = os.environ.get("TRANSLATOR_PASSWORD") or getpass.getpass("Mot de passe : ")

    app = create_app(args.url, username, password)
    print(f"Interface web : http://{args.host}:{args.port}  (service : {args.url})")
    app.run(host=args.host, port=args.port, debug=False)


if __name__ == "__main__":
    main()
