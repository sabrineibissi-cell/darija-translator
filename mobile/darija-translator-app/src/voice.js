// Dictée vocale (voix vers texte), facultative.
// expo-speech-recognition contient du code natif : il n'est pas disponible dans Expo Go, mais seulement dans
// un build de développement (npx expo run:android). Le chargement est protégé pour que l'application
// fonctionne quand même sans lui : le bouton micro est alors simplement masqué.

let Module = null;
try {
  // eslint-disable-next-line global-require
  Module = require('expo-speech-recognition').ExpoSpeechRecognitionModule;
} catch (_) {
  Module = null;
}

export function isVoiceInputAvailable() {
  try {
    if (!Module) return false;
    return typeof Module.isRecognitionAvailable === 'function' ? Boolean(Module.isRecognitionAvailable()) : true;
  } catch (_) {
    return false;
  }
}

const ERROR_MESSAGES = {
  'no-speech': "Aucune parole détectée. Réessayez en parlant plus près du micro.",
  'not-allowed': "L'accès au micro est refusé. Autorisez-le dans les réglages du téléphone.",
  'service-not-allowed': "Le service de reconnaissance vocale n'est pas autorisé sur cet appareil.",
  'language-not-supported': "Cette langue n'est pas prise en charge par la reconnaissance vocale de l'appareil.",
  network: 'La reconnaissance vocale a besoin de la connexion Internet.',
};

let subscriptions = [];

function cleanup() {
  subscriptions.forEach((subscription) => subscription?.remove?.());
  subscriptions = [];
}

/**
 * Démarre l'écoute.
 * @param {{lang: string, onPartial: (text: string) => void, onFinal: (text: string) => void,
 *          onError: (message: string) => void, onEnd: () => void}} handlers
 */
export async function startListening({ lang, onPartial, onFinal, onError, onEnd }) {
  if (!isVoiceInputAvailable()) {
    onError("La dictée vocale n'est pas disponible sur cet appareil.");
    onEnd();
    return;
  }
  cleanup();

  const permission = await Module.requestPermissionsAsync();
  if (!permission.granted) {
    onError(ERROR_MESSAGES['not-allowed']);
    onEnd();
    return;
  }

  let finalDelivered = false;
  subscriptions = [
    Module.addListener('result', (event) => {
      const transcript = event.results?.[0]?.transcript ?? '';
      if (event.isFinal) {
        finalDelivered = true;
        onFinal(transcript);
      } else {
        onPartial(transcript);
      }
    }),
    Module.addListener('error', (event) => {
      onError(ERROR_MESSAGES[event.error] ?? event.message ?? 'Erreur de reconnaissance vocale.');
    }),
    Module.addListener('end', () => {
      cleanup();
      onEnd(finalDelivered);
    }),
  ];

  Module.start({ lang, interimResults: true, continuous: false });
}

export function stopListening() {
  try {
    Module?.stop();
  } catch (_) {
    // rien à arrêter
  }
}
