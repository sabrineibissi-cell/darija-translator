// Interface web du Traducteur Darija : traduction, copie, lecture à voix haute et dictée
// (traduction voix-à-voix). Le navigateur ne parle qu'à CE serveur (PHP ou Python) :
// c'est lui qui appelle le service REST avec les identifiants, qui ne quittent jamais le serveur.
"use strict";

const MAX_LENGTH = 5000;
const REQUEST_TIMEOUT_MS = 60000; // le LLM peut être lent
const VOICES_WAIT_MS = 500; // Chrome charge la liste des voix après le premier appel

// Langue parlée pour la reconnaissance vocale, selon la « langue source » choisie.
const RECOGNITION_LANGS = {
  English: "en-US",
  French: "fr-FR",
  Spanish: "es-ES",
  German: "de-DE",
  "Standard Arabic": "ar-SA",
};
const SpeechRecognitionImpl = window.SpeechRecognition || window.webkitSpeechRecognition;

const $ = (id) => document.getElementById(id);
const els = {
  text: $("text"),
  source: $("source"),
  counter: $("counter"),
  translateBtn: $("translateBtn"),
  micBtn: $("micBtn"),
  result: $("result"),
  copyBtn: $("copyBtn"),
  speakBtn: $("speakBtn"),
  status: $("status"),
  voiceHint: $("voiceHint"),
};
const translateUrl = document.querySelector('meta[name="translate-url"]').content;
const csrfToken = (document.querySelector('meta[name="csrf-token"]') || {}).content || "";

let busy = false;
let speaking = false;
let recognition = null; // reconnaissance en cours, sinon null

// ---------- Affichage ----------

function setStatus(message, kind) {
  els.status.textContent = message || "";
  els.status.className = "status" + (message && kind ? " " + kind : "");
}

function setResult(text) {
  els.result.textContent = text;
  els.copyBtn.disabled = !text;
  els.speakBtn.disabled = !text;
}

function setBusy(value) {
  busy = value;
  els.translateBtn.disabled = value;
  els.translateBtn.textContent = value ? "Traduction en cours…" : "Traduire";
  els.result.classList.toggle("loading", value);
}

function updateCounter() {
  els.counter.textContent = `${els.text.value.length} / ${MAX_LENGTH}`;
  els.counter.classList.toggle("over", els.text.value.length > MAX_LENGTH);
}

// ---------- Traduction ----------

/** Traduit le texte saisi. Renvoie true si une traduction a été affichée. */
async function translate() {
  if (busy) return false;
  const text = els.text.value.trim();
  if (!text) {
    setStatus("Entrez ou dictez un texte à traduire.", "error");
    return false;
  }
  if (text.length > MAX_LENGTH) {
    setStatus(`Le texte est trop long (${text.length} caractères, maximum ${MAX_LENGTH}).`, "error");
    return false;
  }

  stopSpeaking();
  setBusy(true);
  setResult("");
  setStatus("Traduction en cours…", "info");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(translateUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
      body: JSON.stringify({ text, sourceLang: els.source.value || null }),
      credentials: "same-origin",
      signal: controller.signal,
    });
    let data = null;
    try {
      data = await response.json();
    } catch (_) {
      /* corps non JSON : message générique ci-dessous */
    }
    if (response.ok && data && typeof data.translation === "string") {
      setResult(data.translation);
      setStatus("", "");
      return true;
    }
    setStatus((data && data.message) || `Erreur du serveur (HTTP ${response.status}).`, "error");
    return false;
  } catch (error) {
    setStatus(
      error && error.name === "AbortError"
        ? "Le serveur met trop de temps à répondre."
        : "Impossible de joindre le serveur de cette page : est-il toujours lancé ?",
      "error"
    );
    return false;
  } finally {
    clearTimeout(timer);
    setBusy(false);
  }
}

// ---------- Copie et lecture à voix haute ----------

async function copyResult() {
  const text = els.result.textContent;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    setStatus("Traduction copiée dans le presse-papiers.", "ok");
  } catch (_) {
    setStatus("Copie impossible : sélectionnez le texte et utilisez Ctrl+C.", "error");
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

/** Attend (au plus VOICES_WAIT_MS) que Chrome ait chargé la liste des voix. */
function voicesReady() {
  const synth = window.speechSynthesis;
  if (synth.getVoices().length > 0) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      synth.removeEventListener("voiceschanged", done);
      resolve();
    };
    synth.addEventListener("voiceschanged", done);
    setTimeout(done, VOICES_WAIT_MS);
  });
}

function stopSpeaking() {
  window.speechSynthesis.cancel();
  speaking = false;
  els.speakBtn.textContent = "Écouter";
}

async function speakResult() {
  if (speaking) {
    stopSpeaking();
    return;
  }
  const text = els.result.textContent;
  if (!text) return;

  speaking = true; // bloque un second clic pendant l'attente des voix
  await voicesReady();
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
  els.speakBtn.textContent = "Arrêter";
  window.speechSynthesis.speak(utterance);
}

// ---------- Dictée et traduction voix-à-voix ----------

function setListening(value) {
  els.micBtn.textContent = value ? "Arrêter" : "Dicter";
  els.micBtn.setAttribute("aria-label", value ? "Arrêter la dictée" : "Dicter");
  els.micBtn.classList.toggle("listening", value);
}

/** Message affiché pour une erreur de la reconnaissance vocale (codes de l'API Web Speech). */
function describeRecognitionError(code) {
  switch (code) {
    case "no-speech":
      return "Aucune parole détectée. Appuyez sur « Dicter » et parlez plus près du micro.";
    case "audio-capture":
      return "Aucun micro détecté sur cet appareil.";
    case "not-allowed":
    case "service-not-allowed":
      return "Accès au micro refusé. Cliquez sur l'icône à gauche de la barre d'adresse, autorisez le micro pour ce site, puis réessayez.";
    case "network":
      return "Reconnaissance vocale indisponible : le navigateur utilise un service en ligne, vérifiez votre connexion Internet.";
    case "language-not-supported":
      return "Cette langue n'est pas prise en charge par la reconnaissance vocale.";
    default:
      return `Erreur de reconnaissance vocale (${code}).`;
  }
}

function toggleDictation() {
  if (recognition) {
    recognition.stop(); // déclenche onend, qui lance la traduction du texte déjà reconnu
    return;
  }

  const lang = RECOGNITION_LANGS[els.source.value];
  if (!lang) {
    setStatus("Choisissez d'abord la langue source (pas « Détection automatique ») : la reconnaissance vocale doit connaître la langue parlée.", "error");
    return;
  }

  stopSpeaking();
  const rec = new SpeechRecognitionImpl();
  rec.lang = lang;
  rec.interimResults = true; // affiche le texte pendant que vous parlez
  rec.continuous = false; // s'arrête après la première phrase
  rec.maxAlternatives = 1;

  let finalText = "";
  let interimText = "";
  let errorCode = null;

  rec.onstart = () => {
    setListening(true);
    setStatus("Je vous écoute… parlez maintenant.", "info");
  };
  rec.onresult = (event) => {
    interimText = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const alternative = event.results[i][0];
      if (event.results[i].isFinal) finalText += alternative.transcript;
      else interimText += alternative.transcript;
    }
    els.text.value = (finalText + interimText).trim();
    updateCounter();
  };
  rec.onerror = (event) => {
    if (event.error !== "aborted") errorCode = event.error;
  };
  rec.onend = async () => {
    recognition = null;
    setListening(false);

    if (errorCode) {
      setStatus(describeRecognitionError(errorCode), "error");
      return;
    }
    const text = (finalText + interimText).trim();
    if (!text) {
      setStatus(describeRecognitionError("no-speech"), "error");
      return;
    }

    // Traduction voix-à-voix : le texte dicté est traduit, puis la traduction est lue à voix haute.
    els.text.value = text;
    updateCounter();
    if (await translate()) speakResult();
  };

  recognition = rec;
  try {
    rec.start();
  } catch (_) {
    recognition = null;
    setStatus("Impossible de démarrer la reconnaissance vocale.", "error");
  }
}

// ---------- Démarrage ----------

els.text.addEventListener("input", updateCounter);
els.text.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    translate();
  }
});
els.translateBtn.addEventListener("click", translate);
els.copyBtn.addEventListener("click", copyResult);
els.speakBtn.addEventListener("click", speakResult);

if (SpeechRecognitionImpl) {
  els.micBtn.hidden = false;
  els.micBtn.addEventListener("click", toggleDictation);
} else {
  els.voiceHint.hidden = false; // « La dictée nécessite Chrome ou Edge. »
}

setResult("");
updateCounter();
