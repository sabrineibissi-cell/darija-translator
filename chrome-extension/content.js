// Script injecté dans les pages web (et leurs cadres) : signale le texte sélectionné au panneau latéral.
// Le panneau (s'il est ouvert) affiche le texte et lance la traduction automatiquement.

let timer = null;
let lastText = "";
let lastAt = 0;

function currentSelection() {
  const active = document.activeElement;
  if (active && (active.tagName === "TEXTAREA" || (active.tagName === "INPUT" && /^(text|search|url|email)$/i.test(active.type)))) {
    try {
      const inField = active.value.substring(active.selectionStart, active.selectionEnd).trim();
      if (inField) return inField;
    } catch (_) { /* certains champs n'ont pas de sélection */ }
  }
  return (window.getSelection()?.toString() || "").replace(/\s+/g, " ").trim();
}

function send() {
  const text = currentSelection();
  if (!text) { lastText = ""; return; }
  if (text.length < 2 || text.length > 5000) return;
  // Même texte : renvoyé seulement s'il n'a pas été envoyé à l'instant (évite les doublons des événements).
  if (text === lastText && Date.now() - lastAt < 1500) return;
  lastText = text;
  lastAt = Date.now();
  try {
    chrome.runtime.sendMessage({ type: "selection", text }).catch(() => {});
  } catch (_) { /* extension rechargée : la page doit être actualisée (F5) */ }
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(send, 400);
}

// Phase de capture : fonctionne même si la page bloque la propagation des événements.
document.addEventListener("mouseup", schedule, true);
document.addEventListener("keyup", schedule, true);
document.addEventListener("touchend", schedule, true);
document.addEventListener("selectionchange", schedule, true);
