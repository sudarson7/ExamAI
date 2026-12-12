export const SUPPORTED_LANGUAGES = [
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    sttLocale: 'en-IN',
    ttsLangPrefix: 'en',
  },
  {
    code: 'ta',
    label: 'Tamil',
    nativeLabel: 'தமிழ்',
    sttLocale: 'ta-IN',
    ttsLangPrefix: 'ta',
  },
  {
    code: 'tanglish',
    label: 'Tanglish',
    nativeLabel: 'Ta-En',
    sttLocale: 'en-IN',
    ttsLangPrefix: 'en',
  },
];

export function getLanguageConfig(code = 'en') {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) || SUPPORTED_LANGUAGES[0];
}
