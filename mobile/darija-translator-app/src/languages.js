// `value` est envoyé au serveur (champ sourceLang) ; `speechLang` sert à la dictée vocale.
export const LANGUAGES = [
  { id: 'auto', value: '', label: 'Auto', speechLang: null },
  { id: 'en', value: 'English', label: 'Anglais', speechLang: 'en-US' },
  { id: 'fr', value: 'French', label: 'Français', speechLang: 'fr-FR' },
  { id: 'es', value: 'Spanish', label: 'Espagnol', speechLang: 'es-ES' },
  { id: 'de', value: 'German', label: 'Allemand', speechLang: 'de-DE' },
  { id: 'ar', value: 'Standard Arabic', label: 'Arabe', speechLang: 'ar-SA' },
];
