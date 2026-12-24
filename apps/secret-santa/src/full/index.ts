/**
 * Everything only the full version has
 */
import type { Alpine } from 'alpinejs';
import accessStore, { followCookies } from './access-store';
import AdminPage from './AdminPage';
import emailsStore, { followOpenDraw } from './emails-store';
import listsStore from './lists-store';
import PersonEditor from './PersonEditor';
import { useFullTexts } from './texts';

export function startFullVersion(alpine: Alpine): void {
  useFullTexts();
  alpine.store('lists', listsStore());
  const access = accessStore();
  alpine.store('access', access);
  alpine.store('emails', emailsStore());
  (alpine.store('consent') as any).onWithdraw = () =>
    (alpine.store('access') as typeof access).leave();
  followCookies(alpine);
  followOpenDraw(alpine);
  alpine.data('adminPage', AdminPage);
  alpine.data('personEditor', PersonEditor);
  void (alpine.store('access') as typeof access).refresh();
}
