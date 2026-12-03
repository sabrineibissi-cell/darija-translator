"""Tests de l'interface web (web_app.py) : le service REST est remplacé par un faux appel."""
import re
import unittest
from unittest import mock

try:
    import web_app
except ImportError:  # Flask non installé : pip install -r requirements.txt
    web_app = None

from translate_client import TranslatorError


@unittest.skipIf(web_app is None, "Flask n'est pas installé (pip install -r requirements.txt)")
class WebAppTest(unittest.TestCase):
    def setUp(self):
        self.app = web_app.create_app("http://service/api", "sabrine", "Pä55wörd")
        self.client = self.app.test_client()
        page = self.client.get("/").get_data(as_text=True)
        self.token = re.search(r'name="csrf-token" content="([^"]+)"', page).group(1)

    def static(self, name):
        response = self.client.get(f"/static/{name}")
        data = response.get_data(as_text=True)
        response.close()
        return response.status_code, data

    def post(self, payload, token=None, **kwargs):
        headers = {"X-CSRF-Token": self.token if token is None else token}
        return self.client.post("/api/translate", json=payload, headers=headers, **kwargs)

    def test_page_contient_les_commandes_et_les_langues(self):
        response = self.client.get("/")
        page = response.get_data(as_text=True)
        for identifiant in ("text", "source", "translateBtn", "micBtn", "copyBtn", "speakBtn", "result", "status"):
            self.assertIn(f'id="{identifiant}"', page)
        for langue in ("Détection automatique", "Français", "Arabe standard"):
            self.assertIn(langue, page)
        self.assertIn("default-src 'self'", response.headers["Content-Security-Policy"])
        self.assertEqual(self.static("app.js")[0], 200)
        self.assertEqual(self.static("style.css")[0], 200)

    def test_identifiants_jamais_envoyes_au_navigateur(self):
        page = self.client.get("/").get_data(as_text=True)
        self.assertNotIn("Pä55wörd", page)
        self.assertNotIn("sabrine", page)
        self.assertNotIn("Pä55wörd", self.static("app.js")[1])

    def test_traduction_reussie(self):
        with mock.patch.object(web_app, "translate", return_value="مرحبا") as fake:
            response = self.post({"text": "  Hello  ", "sourceLang": "English"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {"translation": "مرحبا"})
        self.assertIn("مرحبا", response.get_data(as_text=True))  # arabe non échappé
        fake.assert_called_once_with("Hello", "English", base_url="http://service/api", username="sabrine", password="Pä55wörd")

    def test_langue_vide_ou_absente_devient_detection_automatique(self):
        for payload in ({"text": "Hi"}, {"text": "Hi", "sourceLang": None}, {"text": "Hi", "sourceLang": ""}):
            with mock.patch.object(web_app, "translate", return_value="x") as fake:
                self.assertEqual(self.post(payload).status_code, 200)
            self.assertIsNone(fake.call_args.args[1])

    def test_jeton_csrf_obligatoire(self):
        with mock.patch.object(web_app, "translate") as fake:
            self.assertEqual(self.post({"text": "Hi"}, token="faux").status_code, 403)
            self.assertEqual(self.client.post("/api/translate", json={"text": "Hi"}).status_code, 403)
        fake.assert_not_called()

    def test_requetes_invalides(self):
        cas = [
            ({}, "obligatoire"),
            ({"text": 42}, "obligatoire"),
            ({"text": "   "}, "Entrez"),
            ({"text": "a" * 5001}, "trop long"),
            ({"text": "Hi", "sourceLang": "Klingon"}, "Langue source"),
            ({"text": "Hi", "sourceLang": 7}, "Langue source"),
        ]
        with mock.patch.object(web_app, "translate") as fake:
            for payload, morceau in cas:
                response = self.post(payload)
                self.assertEqual(response.status_code, 400, payload)
                self.assertIn(morceau, response.get_json()["message"])
            response = self.client.post("/api/translate", data="pas du json", headers={"X-CSRF-Token": self.token, "Content-Type": "application/json"})
            self.assertEqual(response.status_code, 400)
        fake.assert_not_called()

    def test_texte_de_5000_caracteres_accepte(self):
        with mock.patch.object(web_app, "translate", return_value="x"):
            self.assertEqual(self.post({"text": "é" * 5000}).status_code, 200)

    def test_erreur_du_service_renvoyee_en_502(self):
        with mock.patch.object(web_app, "translate", side_effect=TranslatorError("Identifiants incorrects (401).", 401)):
            response = self.post({"text": "Hi"})
        self.assertEqual(response.status_code, 502)
        self.assertEqual(response.get_json(), {"status": 502, "message": "Identifiants incorrects (401)."})

    def test_service_non_configure(self):
        client = web_app.create_app("http://service/api", "", "").test_client()
        page = client.get("/").get_data(as_text=True)
        token = re.search(r'name="csrf-token" content="([^"]+)"', page).group(1)
        response = client.post("/api/translate", json={"text": "Hi"}, headers={"X-CSRF-Token": token})
        self.assertEqual(response.status_code, 500)
        self.assertIn("TRANSLATOR_USER", response.get_json()["message"])

    def test_get_sur_l_api_refuse(self):
        self.assertEqual(self.client.get("/api/translate").status_code, 405)


if __name__ == "__main__":
    unittest.main()
