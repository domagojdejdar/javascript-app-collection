/**
 * Everything only the full version has
 */
import type { Alpine } from 'alpinejs';
import accessStore from './access-store';
import AdminPage from './AdminPage';

export function startFullVersion(alpine: Alpine): void {
  const access = accessStore();
  alpine.store('access', access);
  alpine.data('adminPage', AdminPage);
  void (alpine.store('access') as typeof access).refresh();
}
