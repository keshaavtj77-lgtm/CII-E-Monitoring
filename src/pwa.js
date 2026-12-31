// Handles PWA installation (beforeinstallprompt, standalone detection, iOS guide).
import { registerSW } from 'virtual:pwa-register';

let deferredPrompt = null;
let installed =
  window.matchMedia('(display-mode: standalone)').matches ||
  window.navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase());
const listeners = new Set();

const notify = () => listeners.forEach(fn => fn());

export function initPWA() {
  registerSW({ immediate: true });
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferredPrompt = null;
    notify();
  });
}

export const isStandalone = () => installed;

function installGuide(dlg) {
  const steps = isIOS
    ? '<ol class="steps"><li>Open this page in <strong>Safari</strong>.</li><li>Tap the <strong>Share</strong> button in the toolbar.</li><li>Scroll down and tap <strong>Add to Home Screen</strong>.</li><li>Tap <strong>Add</strong>.</li></ol>'
    : '<ol class="steps"><li>Open this link in <strong>Chrome</strong> or <strong>Edge</strong> on your phone or computer (outside an embedded preview).</li><li>Tap the browser menu (<strong>⋮</strong>) and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li><li>Confirm to place CII&amp;E Monitoring on your home screen.</li></ol>';
  dlg.innerHTML = `<form><h2>Get the app</h2><p class="soft" style="margin-top:8px">Install CII&amp;E Monitoring for quick access from your home screen.</p>${steps}<div class="row end"><button type="button" data-copy>Copy link</button><button type="button" class="go">Close</button></div></form>`;
  dlg.querySelector('[data-copy]').onclick = () => {
    const u = location.origin + '/';
    navigator.clipboard?.writeText(u).then(
      () => { dlg.querySelector('[data-copy]').textContent = 'Copied'; },
      () => { dlg.querySelector('[data-copy]').textContent = 'Copy manually'; },
    );
  };
  dlg.querySelector('.go').onclick = () => dlg.close();
  dlg.showModal();
}

export function mountGetApp(container, dlg) {
  const sync = () => {
    const wrap = container.querySelector('.get-app-wrap');
    if (installed) {
      if (wrap) wrap.hidden = true;
      return;
    }
    if (wrap) {
      wrap.hidden = false;
      const btn = wrap.querySelector('#get-app');
      if (btn) {
        btn.onclick = async () => {
          if (deferredPrompt) {
            deferredPrompt.prompt();
            const { outcome } = await deferredPrompt.userChoice;
            if (outcome === 'accepted') {
              installed = true;
              deferredPrompt = null;
              sync();
            }
            return;
          }
          installGuide(dlg);
        };
      }
    }
  };
  listeners.add(sync);
  sync();
  return () => listeners.delete(sync);
}
