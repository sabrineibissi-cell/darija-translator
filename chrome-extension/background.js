// Service worker (Manifest V3).
// Rôle : ajouter l'entrée "Traduire en Darija" au menu clic droit et transmettre
// le texte sélectionné au panneau latéral (side panel).

const MENU_ID = "translate-darija";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Traduire en Darija",
      contexts: ["selection"],
    });
  });

  // Un clic sur l'icône de l'extension ouvre aussi le panneau latéral.
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) => console.error("setPanelBehavior a échoué :", error));
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID) return;

  const text = (info.selectionText || "").trim();

  // sidePanel.open() n'est autorisé que pendant le geste de l'utilisateur :
  // il doit être appelé tout de suite, avant tout "await".
  const target =
    tab && typeof tab.id === "number" && tab.id >= 0
      ? { tabId: tab.id }
      : { windowId: tab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT };
  chrome.sidePanel.open(target).catch((error) => console.error("Ouverture du panneau impossible :", error));

  // Le panneau lit ce message à son ouverture, ou le reçoit via storage.onChanged s'il est déjà ouvert.
  chrome.storage.session
    .set({ pending: { id: crypto.randomUUID(), text, at: Date.now() } })
    .catch((error) => console.error("Enregistrement du texte impossible :", error));
});

// Sélection automatique : le script de la page envoie le texte ; le panneau (s'il est ouvert) le traduit.
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== "selection" || typeof message.text !== "string") return;
  chrome.storage.session
    .set({ selection: { id: crypto.randomUUID(), text: message.text.trim().slice(0, 5000), at: Date.now() } })
    .catch((error) => console.error("Enregistrement de la sélection impossible :", error));
});
