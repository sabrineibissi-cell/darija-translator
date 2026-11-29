import { useState } from 'react';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import AppButton from './AppButton';
import { colors } from '../theme';

/** Paramètres du serveur et option de lecture automatique. */
export default function SettingsPanel({ settings, onSave, onTest, busy }) {
  const [serverUrl, setServerUrl] = useState(settings.serverUrl);
  const [username, setUsername] = useState(settings.username);
  const [password, setPassword] = useState(settings.password);
  const [autoSpeak, setAutoSpeak] = useState(settings.autoSpeak);

  const draft = () => ({ ...settings, serverUrl, username: username.trim(), password, autoSpeak });

  return (
    <View style={styles.panel}>
      <Text style={styles.label}>URL du service</Text>
      <TextInput
        testID="server-url"
        style={styles.input}
        value={serverUrl}
        onChangeText={setServerUrl}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        placeholder="http://192.168.1.20:8080/translator/api"
      />

      <Text style={styles.label}>Nom d'utilisateur</Text>
      <TextInput
        testID="username"
        style={styles.input}
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
        autoCorrect={false}
      />

      <Text style={styles.label}>Mot de passe</Text>
      <TextInput
        testID="password"
        style={styles.input}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
      />

      <View style={styles.switchRow}>
        <Text style={[styles.label, styles.switchLabel]}>Lire la traduction à voix haute automatiquement</Text>
        <Switch testID="autospeak-switch" value={autoSpeak} onValueChange={setAutoSpeak} />
      </View>

      <View style={styles.buttons}>
        <AppButton testID="save-button" title="Enregistrer" onPress={() => onSave(draft())} style={styles.flex} />
        <AppButton testID="test-button" title="Tester la connexion" onPress={() => onTest(draft())} disabled={busy} style={styles.flex} />
      </View>
      <Text style={styles.hint}>
        Sur un téléphone, remplacez « localhost » par l'adresse IP de l'ordinateur. Les identifiants sont conservés dans le
        stockage sécurisé de l'appareil.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, gap: 6 },
  label: { fontWeight: '600', color: colors.fg, marginTop: 6 },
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
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 8 },
  switchLabel: { flex: 1, marginTop: 0 },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 12 },
  flex: { flex: 1 },
  hint: { color: colors.muted, fontSize: 12, marginTop: 8 },
});
