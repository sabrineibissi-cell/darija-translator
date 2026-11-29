import { Pressable, StyleSheet, Text } from 'react-native';
import { colors } from '../theme';

/** Bouton simple. variant : "primary" | "secondary" | "danger". */
export default function AppButton({ title, onPress, variant = 'secondary', disabled = false, testID, style }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.base,
        variant === 'primary' && styles.primary,
        variant === 'danger' && styles.danger,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
        style,
      ]}
    >
      <Text style={[styles.text, (variant === 'primary' || variant === 'danger') && styles.textOnColor]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44, // zone tactile recommandée
  },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  danger: { backgroundColor: colors.recording, borderColor: colors.recording },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
  text: { color: colors.fg, fontSize: 16, fontWeight: '600' },
  textOnColor: { color: colors.primaryFg },
});
