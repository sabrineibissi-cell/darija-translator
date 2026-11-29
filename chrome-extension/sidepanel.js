// Logique du panneau latéral : réception du texte sélectionné, appel du service REST,
// affichage de la traduction, copie et lecture à voix haute.

const DEFAULT_SETTINGS = {
  serverUrl: "http://localhost:8080/translator/api",
  username: "",
  password: "",
};
const MAX_LENGTH = 5000; // limite appliquée par le serveur
const REQUEST_TIMEOUT_MS = 40000;
const PENDING_MAX_AGE_MS = 10000; // un texte en attente plus ancien est ignoré à l'ouverture

const $ = (id) => document.getElementById(id);
const els = {
  source: $("source"),
  sourceLang: $("sourceLang"),
  counter: $("counter"),
  translateBtn: $("translateBtn"),
  result: $("result"),
  copyBtn: $("copyBtn"),
  speakBtn: $("speakBtn"),
  status: $("status"),
  settings: $("settings"),
  serverUrl: $("serverUrl"),
  username: $("username"),
  password: $("password"),
  saveBtn: $("saveBtn"),
  testBtn: $("testBtn"),
};

let lastHandledId = null;
let busy = false;
let speaking = false;

// ---------- Utilitaires ----------

function setStatus(message, kind = "info") {
  els.status.textContent = message || "";
  els.status.className = "status" + (message ? " " + kind : "");
}

function updateCounter() {
  const length = els.source.value.trim().length;
  els.counter.textContent = `${length} / ${MAX_LENGTH}`;
  els.counter.classList.toggle("over", length > MAX_LENGTH);
}

function basicAuthHeader(username, password) {
  // btoa() n'accepte que le Latin-1 : on encode d'abord en UTF-8.
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return "Basic " + btoa(binary);
}

function normalizeUrl(url) {
  return url.trim().replace(/\/+$/, "");
}

async function loadSettings() {
  return chrome.storage.local.get(DEFAULT_SETTINGS);
}

/** Envoie une requête au service. Les cookies et la boîte de dialogue d'authentification du navigateur sont désactivés. */
async function callApi(settings, path, { method = "GET", body } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const headers = { Authorization: basicAuthHeader(settings.username, settings.password) };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    return await fetch(normalizeUrl(settings.serverUrl) + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "omit",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function readErrorMessage(response) {
  try {
    const data = await response.json();
    if (data && data.message) return data.message;
  } catch (_) {
    // corps non JSON (ex. page d'erreur HTML du conteneur)
  }
  return null;
}

function describeFailure(error) {
  if (error && error.name === "AbortError") {
    return "Le serveur met trop de temps à répondre (plus de 40 s).";
  }
  return "Impossible de joindre le serveur. Vérifiez l'URL dans les paramètres et que WildFly est démarré.";
}

function setBusy(value) {
  busy = value;
  els.translateBtn.disabled = value;
  els.translateBtn.textContent = value ? "Traduction en cours…" : "Traduire";
  els.result.classList.toggle("loading", value);
}

function setResult(text) {
  els.result.textContent = text;
  const hasText = Boolean(text);
  els.copyBtn.disabled = !hasText;
  els.speakBtn.disabled = !hasText;
}

// ---------- Traduction ----------

async function translate() {
  if (busy) return;
  const text = els.source.value.trim();

  if (!text) {
    setStatus("Entrez ou sélectionnez un texte à traduire.", "error");
    return;
  }
  if (text.length > MAX_LENGTH) {
    setStatus(`Le texte est trop long (${text.length} caractères, maximum ${MAX_LENGTH}).`, "error");
    return;
  }

  const settings = await loadSettings();
  if (!settings.username || !settings.password) {
    els.settings.open = true;
    setStatus("Renseignez d'abord votre nom d'utilisateur et votre mot de passe dans les paramètres.", "error");
    return;
  }

  stopSpeaking();
  setBusy(true);
  setStatus("");
  try {
    const response = await callApi(settings, "/translate", {
      method: "POST",
      body: { text, sourceLang: els.sourceLang.value || null },
    });

    if (response.ok) {
      const data = await response.json();
      setResult(data.translation);
      return;
    }

    setResult("");
    if (response.status === 401) {
      els.settings.open = true;
      setStatus("Identifiants incorrects (401). Vérifiez-les dans les paramètres.", "error");
    } else {
      const message = await readErrorMessage(response);
      setStatus(message || `Erreur du serveur (${response.status}).`, "error");
    }
  } catch (error) {
    setResult("");
    setStatus(describeFailure(error), "error");
  } finally {
    setBusy(false);
  }
}

// ---------- Texte reçu depuis le menu clic droit ----------

async function consumePending({ onLoad = false } = {}) {
  const { pending } = await chrome.storage.session.get("pending");
  if (!pending || pending.id === lastHandledId) return;
  if (onLoad && Date.now() - pending.at > PENDING_MAX_AGE_MS) return;

  lastHandledId = pending.id;
  els.source.value = pending.text;
  updateCounter();
  await translate();
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "session" && changes.pending) consumePending();
});

// ---------- Copier / écouter ----------

async function copyResult() {
  try {
    await navigator.clipboard.writeText(els.result.textContent);
    setStatus("Traduction copiée dans le presse-papiers.", "ok");
  } catch (_) {
    setStatus("Impossible de copier la traduction.", "error");
  }
}

function pickArabicVoice() {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang.toLowerCase().replace("_", "-").startsWith("ar-ma")) ||
    voices.find((v) => v.lang.toLowerCase().startsWith("ar")) ||
    null
  );
}

function stopSpeaking() {
  window.speechSynthesis.cancel();
  speaking = false;
  els.speakBtn.textContent = "Écouter";
}

function speakResult() {
  if (speaking) {
    stopSpeaking();
    return;
  }
  const text = els.result.textContent;
  if (!text) return;

  const voice = pickArabicVoice();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice ? voice.lang : "ar-SA";
  utterance.onend = utterance.onerror = () => {
    speaking = false;
    els.speakBtn.textContent = "Écouter";
  };
  if (!voice) {
    setStatus("Aucune voix arabe installée sur cet appareil : la lecture peut être absente ou approximative.", "info");
  }
  speaking = true;
  els.speakBtn.textContent = "Arrêter";
  window.speechSynthesis.speak(utterance);
}

// ---------- Paramètres ----------

async function saveSettings() {
  let url;
  try {
    url = new URL(normalizeUrl(els.serverUrl.value));
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("protocole");
  } catch (_) {
    setStatus("L'URL du service n'est pas valide (exemple : http://localhost:8080/translator/api).", "error");
    return false;
  }

  // localhost est déjà autorisé par le manifeste ; toute autre machine demande l'accord de l'utilisateur.
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
    const granted = await chrome.permissions.request({ origins: [`${url.protocol}//${url.hostname}/*`] });
    if (!granted) {
      setStatus("L'accès à ce serveur a été refusé : l'extension ne pourra pas l'appeler.", "error");
      return false;
    }
  }

  await chrome.storage.local.set({
    serverUrl: normalizeUrl(els.serverUrl.value),
    username: els.username.value.trim(),
    password: els.password.value,
  });
  setStatus("Paramètres enregistrés.", "ok");
  return true;
}

/**
 * Teste le serveur sans appeler le LLM : GET /translate/health (public), puis un POST avec un texte
 * vide, que le conteneur n'accepte qu'avec de bons identifiants (401 sinon, 400 si tout est correct).
 */
async function testConnection() {
  const settings = {
    serverUrl: els.serverUrl.value,
    username: els.username.value.trim(),
    password: els.password.value,
  };
  setStatus("Test en cours…", "info");
  try {
    const health = await callApi(settings, "/translate/health");
    if (!health.ok) {
      setStatus(`Le serveur répond, mais l'URL semble incorrecte (HTTP ${health.status}).`, "error");
      return;
    }
    const auth = await callApi(settings, "/translate", { method: "POST", body: { text: "" } });
    if (auth.status === 401) {
      setStatus("Serveur joignable, mais identifiants incorrects (401).", "error");
    } else if (auth.status === 400) {
      setStatus("Connexion réussie : serveur joignable et identifiants valides.", "ok");
    } else {
      setStatus(`Serveur joignable, réponse inattendue (HTTP ${auth.status}).`, "error");
    }
  } catch (error) {
    setStatus(describeFailure(error), "error");
  }
}

// ---------- Initialisation ----------

els.translateBtn.addEventListener("click", translate);
els.copyBtn.addEventListener("click", copyResult);
els.speakBtn.addEventListener("click", speakResult);
els.saveBtn.addEventListener("click", saveSettings);
els.testBtn.addEventListener("click", testConnection);
els.source.addEventListener("input", updateCounter);
els.source.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) translate();
});

(async function init() {
  const settings = await loadSettings();
  els.serverUrl.value = settings.serverUrl;
  els.username.value = settings.username;
  els.password.value = settings.password;
  if (!settings.username || !settings.password) els.settings.open = true;
  updateCounter();
  await consumePending({ onLoad: true });
})();
