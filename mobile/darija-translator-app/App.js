import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Clipboard from 'expo-clipboard';
import * as Speech from 'expo-speech';

import { MAX_TEXT_LENGTH, TranslatorError, testConnection, translate } from './src/api';
import { LANGUAGES } from './src/languages';
import { loadSettings, saveSettings } from './src/storage';
import { isVoiceInputAvailable, startListening, stopListening } from './src/voice';
import { colors } from './src/theme';
import AppButton from './src/components/AppButton';
import SettingsPanel from './src/components/SettingsPanel';

/** Attend `promise` au plus `ms` millisecondes, puis retourne `fallback` (aussi en cas d'échec). */
function withTimeout(promise, ms, fallback) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
}

export default function App() {
  return (
    <SafeAreaProvider>
      <TranslatorScreen />
    </SafeAreaProvider>
  );
}

function TranslatorScreen() {
  const [settings, setSettings] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [source, setSource] = useState('');
  const [langId, setLangId] = useState('auto');
  const [result, setResult] = useState('');
  const [status, setStatus] = useState(null); // { kind: 'error' | 'ok' | 'info', text }
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceAvailable] = useState(() => isVoiceInputAvailable());
  const busyRef = useRef(false);

  const lang = LANGUAGES.find((l) => l.id === langId) ?? LANGUAGES[0];

  useEffect(() => {
    loadSettings().then((loaded) => {
      setSettings(loaded);
      if (!loaded.username || !loaded.password) setSettingsOpen(true);
    });
    return () => {
      Speech.stop();
      stopListening();
    };
  }, []);

  // ---------- Lecture à voix haute ----------

  function stopSpeaking() {
    Speech.stop();
    setSpeaking(false);
  }

  async function speak(text) {
    Speech.stop();
    // Sur le web, getAvailableVoicesAsync() ne se termine jamais s'il n'y a aucune voix : délai maximal obligatoire.
    const voices = await withTimeout(Speech.getAvailableVoicesAsync(), 1500, []);
    const voice =
      voices.find((v) => /^ar[-_]ma/i.test(v.language)) ?? voices.find((v) => /^ar/i.test(v.language)) ?? null;
    if (!voice) {
      setStatus({
        kind: 'info',
        text: "Aucune voix arabe détectée sur cet appareil : la lecture peut être absente ou approximative. Installez une voix arabe dans les réglages de synthèse vocale.",
      });
    }
    setSpeaking(true);
    Speech.speak(text, {
      language: voice?.language ?? 'ar-SA',
      voice: voice?.identifier,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  }

  // ---------- Traduction ----------

  async function runTranslation(text, speakResult = false) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setStatus(null);
    stopSpeaking();
    try {
      const translation = await translate(text, lang.value, settings);
      setResult(translation);
      // Lecture lancée sans attendre : la traduction est déjà affichée et le bouton redevient disponible.
      if (speakResult || settings.autoSpeak) speak(translation);
    } catch (error) {
      setResult('');
      if (error instanceof TranslatorError) {
        setStatus({ kind: 'error', text: error.message });
        if (error.code === 'NO_CREDENTIALS' || error.code === 'AUTH') setSettingsOpen(true);
      } else {
        setStatus({ kind: 'error', text: 'Une erreur inattendue est survenue.' });
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  // ---------- Dictée vocale (voix vers voix) ----------

  async function toggleMic() {
    if (listening) {
      stopListening();
      return;
    }
    if (!lang.speechLang) {
      setStatus({ kind: 'info', text: "Choisissez d'abord la langue source (autre que « Auto ») pour dicter." });
      return;
    }
    setStatus(null);
    stopSpeaking();
    setListening(true);
    await startListening({
      lang: lang.speechLang,
      onPartial: (text) => setSource(text),
      onFinal: (text) => {
        setSource(text);
        // Traduction vocale : le texte dicté est traduit puis la traduction est lue à voix haute.
        if (text.trim()) runTranslation(text, true);
      },
      onError: (message) => setStatus({ kind: 'error', text: message }),
      onEnd: () => setListening(false),
    });
  }

  // ---------- Copier ----------

  async function copyResult() {
    try {
      await Clipboard.setStringAsync(result);
      setStatus({ kind: 'ok', text: 'Traduction copiée dans le presse-papiers.' });
    } catch (_) {
      setStatus({ kind: 'error', text: 'Impossible de copier la traduction.' });
    }
  }

  // ---------- Paramètres ----------

  function validateUrl(url) {
    try {
      const parsed = new URL(url.trim());
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch (_) {
      return false;
    }
  }

  async function handleSave(next) {
    if (!validateUrl(next.serverUrl)) {
      setStatus({ kind: 'error', text: "L'URL du service n'est pas valide (exemple : http://192.168.1.20:8080/translator/api)." });
      return;
    }
    try {
      await saveSettings(next);
      setSettings(next);
      setStatus({ kind: 'ok', text: 'Paramètres enregistrés.' });
    } catch (_) {
      setStatus({ kind: 'error', text: "Impossible d'enregistrer les paramètres sur cet appareil." });
    }
  }

  async function handleTest(draft) {
    if (!validateUrl(draft.serverUrl)) {
      setStatus({ kind: 'error', text: "L'URL du service n'est pas valide." });
      return;
    }
    setBusy(true);
    setStatus({ kind: 'info', text: 'Test en cours…' });
    try {
      setStatus({ kind: 'ok', text: await testConnection(draft) });
    } catch (error) {
      setStatus({ kind: 'error', text: error instanceof TranslatorError ? error.message : 'Test impossible.' });
    } finally {
      setBusy(false);
    }
  }

  // ---------- Interface ----------

  const length = source.trim().length;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            Traducteur Darija
          </Text>
          <Pressable
            testID="settings-toggle"
            onPress={() => setSettingsOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityLabel="Paramètres"
            accessibilityState={{ expanded: settingsOpen }}
            style={styles.settingsButton}
          >
            <Text style={styles.settingsButtonText}>{settingsOpen ? 'Fermer' : 'Paramètres'}</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {settingsOpen && settings && (
            <SettingsPanel settings={settings} onSave={handleSave} onTest={handleTest} busy={busy} />
          )}

          <View>
            <Text style={styles.label}>Texte à traduire</Text>
            <TextInput
              testID="source-input"
              style={[styles.input, styles.sourceInput]}
              value={source}
              onChangeText={setSource}
              multiline
              textAlignVertical="top"
              placeholder="Écrivez ou dictez le texte à traduire"
              placeholderTextColor={colors.muted}
              accessibilityLabel="Texte à traduire"
            />
            <Text testID="counter" style={[styles.counter, length > MAX_TEXT_LENGTH && styles.counterOver]}>
              {length} / {MAX_TEXT_LENGTH}
            </Text>
          </View>

          <View>
            <Text style={styles.label}>Langue source</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {LANGUAGES.map((l) => (
                <Pressable
                  key={l.id}
                  testID={`lang-${l.id}`}
                  onPress={() => setLangId(l.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: langId === l.id }}
                  style={[styles.chip, langId === l.id && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, langId === l.id && styles.chipTextSelected]}>{l.label}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          <View style={styles.row}>
            <AppButton
              testID="translate-button"
              title={busy ? 'Traduction en cours…' : 'Traduire'}
              variant="primary"
              onPress={() => runTranslation(source)}
              disabled={busy}
              style={styles.flex}
            />
            {voiceAvailable && (
              <AppButton
                testID="mic-button"
                title={listening ? 'Arrêter' : 'Dicter'}
                variant={listening ? 'danger' : 'secondary'}
                onPress={toggleMic}
                disabled={busy && !listening}
              />
            )}
          </View>
          {!voiceAvailable && Platform.OS !== 'web' && (
            <Text style={styles.hint}>
              Dictée vocale indisponible : elle nécessite un build de développement (voir le README), pas Expo Go.
            </Text>
          )}

          <View>
            <Text style={styles.label}>Traduction en Darija</Text>
            <View style={[styles.input, styles.resultBox, busy && styles.resultBusy]}>
              {result ? (
                <Text testID="result-text" selectable style={styles.resultText}>
                  {result}
                </Text>
              ) : (
                <Text style={styles.placeholder}>La traduction apparaîtra ici.</Text>
              )}
            </View>
            <View style={[styles.row, styles.rowTop]}>
              <AppButton testID="copy-button" title="Copier" onPress={copyResult} disabled={!result} style={styles.flex} />
              <AppButton
                testID="speak-button"
                title={speaking ? 'Arrêter' : 'Écouter'}
                onPress={() => (speaking ? stopSpeaking() : speak(result))}
                disabled={!result}
                style={styles.flex}
              />
            </View>
          </View>

          {status && (
            <View
              testID="status"
              accessibilityLiveRegion="polite"
              style={[styles.status, status.kind === 'error' ? styles.statusError : status.kind === 'ok' ? styles.statusOk : styles.statusInfo]}
            >
              <Text
                style={status.kind === 'error' ? styles.statusErrorText : status.kind === 'ok' ? styles.statusOkText : styles.statusInfoText}
              >
                {status.text}
              </Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { fontSize: 20, fontWeight: '700', color: colors.fg },
  settingsButton: { paddingVertical: 8, paddingHorizontal: 12, minHeight: 44, justifyContent: 'center' },
  settingsButtonText: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  content: { padding: 16, gap: 16 },
  label: { fontWeight: '600', color: colors.fg, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.fg,
  },
  sourceInput: { minHeight: 110 },
  counter: { alignSelf: 'flex-end', color: colors.muted, fontSize: 12, marginTop: 4 },
  counterOver: { color: colors.errorFg, fontWeight: '700' },
  chips: { gap: 8 },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    minHeight: 40,
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.fg, fontSize: 15 },
  chipTextSelected: { color: colors.primaryFg, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8 },
  rowTop: { marginTop: 8 },
  hint: { color: colors.muted, fontSize: 12 },
  resultBox: { minHeight: 110 },
  resultBusy: { opacity: 0.6 },
  resultText: { fontSize: 22, lineHeight: 36, textAlign: 'right', writingDirection: 'rtl', color: colors.fg },
  placeholder: { color: colors.muted },
  status: { padding: 10, borderRadius: 8 },
  statusError: { backgroundColor: colors.errorBg },
  statusOk: { backgroundColor: colors.okBg },
  statusInfo: { backgroundColor: colors.infoBg },
  statusErrorText: { color: colors.errorFg },
  statusOkText: { color: colors.okFg },
  statusInfoText: { color: colors.infoFg },
});
