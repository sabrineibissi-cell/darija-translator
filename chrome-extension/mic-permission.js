// Demande l'accès au micro pour l'origine de l'extension. L'autorisation est ensuite
// valable aussi dans le panneau latéral (même origine chrome-extension://).

const statusEl = document.getElementById("status");

function show(message, kind) {
  statusEl.textContent = message;
  statusEl.className = "status " + kind;
}

async function requestMic() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop()); // on ne veut que l'autorisation
    show("Micro autorisé. Vous pouvez fermer cet onglet et appuyer sur « Dicter » dans le panneau.", "ok");
  } catch (error) {
    if (error && error.name === "NotFoundError") {
      show("Aucun micro détecté sur cet appareil.", "error");
    } else {
      show(
        "Accès au micro refusé. Cliquez sur l'icône de cadenas à gauche de la barre d'adresse, autorisez le micro, puis rechargez cette page.",
        "error"
      );
    }
  }
}

document.getElementById("allowBtn").addEventListener("click", requestMic);
