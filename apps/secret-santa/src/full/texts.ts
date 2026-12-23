/**
 * Texts of the free version that would be wrong here
 */
import i18next, { LANGUAGES } from '@/i18n';

const REPLACED = {
  'errors.saveFailed': 'lists.saveFailed',
  'howTo.tips.tip3': 'lists.savedTip',
  'history.remakePrompt': 'lists.restorePrompt',
  'history.clearPrompt': 'lists.clearDrawsPrompt',
};

export function useFullTexts(): void {
  for (const language of Object.keys(LANGUAGES)) {
    for (const [key, replacement] of Object.entries(REPLACED)) {
      const text = i18next.getResource(language, 'translation', replacement);
      i18next.addResource(language, 'translation', key, text);
    }
  }
}
