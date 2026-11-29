import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const KEY = 'darija-translator-settings';

export const DEFAULT_SETTINGS = {
  // L'émulateur Android voit l'ordinateur sous 10.0.2.2 ; sur un vrai téléphone, utiliser l'IP de l'ordinateur.
  serverUrl: Platform.select({
    android: 'http://10.0.2.2:8080/translator/api',
    default: 'http://localhost:8080/translator/api',
  }),
  username: '',
  password: '',
  autoSpeak: false,
};

// Téléphone : Keychain (iOS) / Keystore (Android) via SecureStore. Web : localStorage (SecureStore n'y existe pas).
async function readRaw() {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
  return SecureStore.getItemAsync(KEY);
}

async function writeRaw(value) {
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(KEY, value);
    return;
  }
  await SecureStore.setItemAsync(KEY, value);
}

export async function loadSettings() {
  try {
    const raw = await readRaw();
    return { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) };
  } catch (_) {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(settings) {
  await writeRaw(JSON.stringify(settings));
}
