#!/usr/bin/env python3
"""Client Python du service Traducteur Darija (translator-service).

Utilisation en ligne de commande :
    python translate_client.py "Where is the train station?" --source English
    echo "Bonjour" | python translate_client.py -

Utilisation comme bibliothèque :
    from translate_client import translate
    print(translate("Hello", username="sabrine", password="..."))

Configuration (variables d'environnement) : TRANSLATOR_URL, TRANSLATOR_USER, TRANSLATOR_PASSWORD.
"""
import argparse
import base64
import getpass
import os
import sys

import requests

DEFAULT_URL = "http://localhost:8080/translator/api"
DEFAULT_TIMEOUT = 40  # secondes : le LLM peut être lent


class TranslatorError(Exception):
    """Erreur lors de l'appel au service (réseau, authentification, erreur du serveur...)."""

    def __init__(self, message, status=None):
        super().__init__(message)
        self.status = status


def _basic_auth_header(username, password):
    # Le serveur décode les identifiants en UTF-8 ; "requests" les encoderait en Latin-1,
    # ce qui casserait les mots de passe contenant certains caractères accentués ou non latins.
    token = base64.b64encode(f"{username}:{password}".encode("utf-8")).decode("ascii")
    return f"Basic {token}"


def translate(text, source_lang=None, *, base_url=DEFAULT_URL, username, password, timeout=DEFAULT_TIMEOUT):
    """Traduit ``text`` en Darija et retourne la traduction.

    :param source_lang: langue source (ex. "English"), ou None pour la détection automatique
    :raises TranslatorError: en cas d'échec
    """
    if not text or not text.strip():
        raise TranslatorError("Le texte à traduire est vide.")

    try:
        response = requests.post(
            base_url.rstrip("/") + "/translate",
            json={"text": text, "sourceLang": source_lang},
            headers={"Authorization": _basic_auth_header(username, password)},
            timeout=timeout,
        )
    except requests.Timeout:
        raise TranslatorError(f"Le serveur met trop de temps à répondre (plus de {timeout} s).") from None
    except requests.ConnectionError:
        raise TranslatorError(
            "Impossible de joindre le serveur. Vérifiez l'URL et que WildFly est démarré."
        ) from None

    if response.status_code == 200:
        try:
            return response.json()["translation"]
        except (ValueError, KeyError):
            raise TranslatorError("Réponse inattendue du serveur.", 200) from None

    if response.status_code == 401:
        raise TranslatorError("Identifiants incorrects (401).", 401)

    message = None
    try:
        message = response.json().get("message")
    except (ValueError, AttributeError):
        pass  # corps non JSON (page d'erreur HTML du conteneur)
    raise TranslatorError(message or f"Erreur du serveur (HTTP {response.status_code}).", response.status_code)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Traduit un texte vers la Darija via translator-service.")
    parser.add_argument("text", help='texte à traduire, ou "-" pour lire l\'entrée standard')
    parser.add_argument("-s", "--source", help="langue source (ex. English, French) ; détection automatique par défaut")
    parser.add_argument("--url", default=os.environ.get("TRANSLATOR_URL", DEFAULT_URL), help="URL du service")
    parser.add_argument("-u", "--user", default=os.environ.get("TRANSLATOR_USER"), help="nom d'utilisateur")
    parser.add_argument("-p", "--password", default=os.environ.get("TRANSLATOR_PASSWORD"),
                        help="mot de passe (préférer la variable TRANSLATOR_PASSWORD)")
    args = parser.parse_args(argv)

    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # affichage de l'arabe sur les consoles Windows

    text = sys.stdin.read() if args.text == "-" else args.text
    username = args.user or input("Nom d'utilisateur : ")
    password = args.password or getpass.getpass("Mot de passe : ")

    try:
        print(translate(text, args.source, base_url=args.url, username=username, password=password))
    except TranslatorError as error:
        print(f"Erreur : {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
