import './style.css';
import { showPage } from './page';

const show = () => showPage(document, location.hash, navigator.language);
window.addEventListener('hashchange', show);
show();
