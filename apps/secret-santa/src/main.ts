import Alpine from 'alpinejs';
import './styles/main.css';
import { resetToHome } from '@/utils/router';
import { initI18n } from '@/i18n';

// Import stores
import drawStore, { loadAll } from '@/stores/draw';
import participantsStore from '@/stores/participants';
import groupsStore from '@/stores/groups';
import historyStore from '@/stores/history';
import configStore from '@/stores/config';
import consentStore from '@/stores/consent';
import i18nStore from '@/stores/i18n';
import themeStore from '@/stores/theme';

// Import components
import Navigation from '@/components/Navigation';
import PageContainer from '@/components/PageContainer';
import HomePage from '@/components/HomePage';
import HowToPage from '@/components/HowToPage';
import NameInput from '@/components/NameInput';
import ParticipantList from '@/components/ParticipantList';
import GroupManager from '@/components/GroupManager';
import AssignmentGenerator from '@/components/AssignmentGenerator';
import AssignmentViewer from '@/components/AssignmentViewer';
import HistoryModal from '@/components/HistoryModal';
import ConfigPage from '@/components/ConfigPage';
import GlobalModal from '@/components/GlobalModal';

// Initialize i18n before Alpine
await initI18n();

// Stores and components find each other through the global Alpine
window.Alpine = Alpine;

// Register Alpine stores
Alpine.store('i18n', i18nStore());
Alpine.store('theme', themeStore());
Alpine.store('consent', consentStore());
Alpine.store('config', configStore());
Alpine.store('draw', drawStore());
Alpine.store('participants', participantsStore());
Alpine.store('groups', groupsStore());
Alpine.store('history', historyStore());
Alpine.store('globalModal', GlobalModal());

// Fill the stores with everything saved so far. The full version does this
// when a list is opened.
if (import.meta.env.VITE_TARGET !== 'full') await loadAll();

// Register Alpine components
Alpine.data('navigation', Navigation);
Alpine.data('pageContainer', PageContainer);
Alpine.data('homePage', HomePage);
Alpine.data('howToPage', HowToPage);
Alpine.data('nameInput', NameInput);
Alpine.data('participantList', ParticipantList);
Alpine.data('groupManager', GroupManager);
Alpine.data('assignmentGenerator', AssignmentGenerator);
Alpine.data('assignmentViewer', AssignmentViewer);
Alpine.data('historyModal', HistoryModal);
Alpine.data('configPage', ConfigPage);

// Add global translation magic property
Alpine.magic('t', () => {
  return (key: string, options?: any) => {
    const i18nStore = Alpine.store('i18n') as any;
    return i18nStore?.t(key, options) || key;
  };
});

// Add global modal helpers
(window as any).showAlert = (message: string) => {
  const modal = (window as any).Alpine?.store('globalModal');
  if (modal) modal.alert(message);
};

(window as any).showConfirm = (
  message: string,
  onConfirm: () => void,
  onCancel?: () => void
) => {
  const modal = (window as any).Alpine?.store('globalModal');
  if (modal) modal.confirm(message, onConfirm, onCancel);
};

// Left out of the free build
if (import.meta.env.VITE_TARGET === 'full') {
  const { startFullVersion } = await import('@/full');
  startFullVersion(Alpine);
}

await (Alpine.store('theme') as ReturnType<typeof themeStore>).start();

// Reset to home page on page load/refresh
resetToHome();

// Start Alpine
Alpine.start();

console.log('🎅 Secret Santa app initialized!');
