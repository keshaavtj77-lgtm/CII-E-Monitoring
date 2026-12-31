// Login screen, account dialog, and the manager's dialog for staff logins.
import { logIn, logOut, sendReset, changePassword, createLogin, setLogin, currentEmail } from './store.js';
import { mountGetApp } from './pwa.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MIN = 8;
const why = e => ({
  'auth/invalid-credential': 'The email or password is not correct.',
  'auth/wrong-password': 'The password is not correct.',
  'auth/user-not-found': 'The email or password is not correct.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/user-disabled': 'This login has been turned off.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
  'auth/network-request-failed': 'No connection. Check the internet and try again.',
  'auth/email-already-in-use': 'This email already has a login. Use a different email.',
  'auth/weak-password': `Use at least ${MIN} characters.`,
  'auth/operation-not-allowed': 'Email and password login is not switched on in Firebase yet. Enable Email/Password in Firebase Console > Authentication > Sign-in method.',
  'permission-denied': 'Firebase refused this. Only the manager can do it.',
}[e?.code] || 'That did not work. Try again.');

// Runs an action from a form: locks the button, shows any error in place.
async function run(form, action) {
  const go = form.querySelector('.go'), err = form.querySelector('.err');
  err.textContent = '';
  go.disabled = true;
  try { await action(); return true; } catch (e) { if (!e?.code?.startsWith('auth/')) console.error(e); err.textContent = e.message && !e.code ? e.message : why(e); return false; } finally { go.disabled = false; }
}

export function loginScreen({ state, reason }) {
  document.body.classList.add('solo');
  document.querySelector('#fab').hidden = true;
  document.querySelector('#head').className = 'home';
  document.querySelector('#head').innerHTML = '<h1>CII&amp;E Monitoring</h1><span>PSG College of Arts &amp; Science</span>';
  const view = document.querySelector('#view');
  if (state === 'blocked') {
    view.innerHTML = `<section class="card login"><h2>No access</h2><p>${esc(reason)}</p><p class="soft" style="margin:8px 0 16px">${esc(currentEmail())}</p><button type="button" class="go">Log out</button></section>`;
    view.querySelector('button').onclick = logOut;
    return;
  }
  view.innerHTML = `<form class="card login" novalidate><h2>Log in</h2><p class="soft">Use the email and password given by the Incubation Manager.</p>
    <div class="f"><label>Email<input id="l-e" type="email" autocomplete="username" required></label><label>Password<input id="l-p" type="password" autocomplete="current-password" required></label></div>
    <p class="err" role="alert"></p><button class="go">Log in</button><button type="button" class="link">Forgot password?</button></form>
    <div class="get-app-wrap"><button type="button" id="get-app"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg><span>Get app</span></button></div>`;
  const f = view.querySelector('form'), email = f.querySelector('#l-e');
  f.onsubmit = e => { e.preventDefault(); if (f.reportValidity()) run(f, () => logIn(email.value.trim(), f.querySelector('#l-p').value)); };
  f.querySelector('.link').onclick = async () => {
    if (!email.reportValidity()) return;
    const err = f.querySelector('.err');
    try { await sendReset(email.value.trim()); } catch (e) { if (e.code !== 'auth/user-not-found') { err.textContent = why(e); return; } }
    err.textContent = 'If this email has a login, a reset link has been sent to it. Check the spam folder too.';
  };
  mountGetApp(view, document.querySelector('#dlg'));
}

export function accountDialog(d, toast) {
  d.innerHTML = `<form><h2>My account</h2><p class="soft" style="margin:8px 0 18px;overflow-wrap:anywhere">${esc(currentEmail())}</p><div class="row"><button type="button" data-p>Change password</button><button type="button" data-o>Log out</button></div><div class="row end"><button type="button" class="go">Close</button></div></form>`;
  d.querySelector('[data-p]').onclick = () => { d.close(); passwordDialog(d, false, toast); };
  d.querySelector('[data-o]').onclick = logOut;
  d.querySelector('.go').onclick = () => d.close();
  d.showModal();
}

export function passwordDialog(d, must, toast) {
  d.innerHTML = `<form novalidate><h2>${must ? 'Choose your own password' : 'Change password'}</h2>${must ? '<p class="soft" style="margin-top:8px">You logged in with a temporary password. Set a new one that only you know.</p>' : ''}
    <div class="f"><label class="w">${must ? 'Temporary password' : 'Current password'}<input id="p-0" type="password" autocomplete="current-password" required></label><label>New password<input id="p-1" type="password" autocomplete="new-password" minlength="${MIN}" required></label><label>New password again<input id="p-2" type="password" autocomplete="new-password" required></label></div>
    <p class="err" role="alert"></p><div class="row end"><button class="go">Save password</button><button type="button">${must ? 'Log out' : 'Cancel'}</button></div></form>`;
  const f = d.querySelector('form'), v = n => f.querySelector('#p-' + n).value;
  const stay = e => e.preventDefault();
  if (must) { d.classList.add('must'); d.addEventListener('cancel', stay); }
  f.querySelector('[type=button]').onclick = () => must ? logOut() : d.close();
  f.onsubmit = async e => {
    e.preventDefault();
    if (!f.reportValidity()) return;
    if (await run(f, async () => {
      if (v(1).length < MIN) throw new Error(`Use at least ${MIN} characters.`);
      if (v(1) !== v(2)) throw new Error('The two new passwords are not the same.');
      if (v(1) === v(0)) throw new Error('Choose a password different from the present one.');
      await changePassword(v(0), v(1));
    })) { d.classList.remove('must'); d.removeEventListener('cancel', stay); d.close(); toast('Password changed.'); }
  };
  d.showModal();
}

// Easy to read out: no 0/O or 1/l.
const makePassword = () => Array.from(crypto.getRandomValues(new Uint32Array(10)), n => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');

export function loginDialog(d, staff, m, toast) {
  if (m) {
    d.innerHTML = `<form><h2>Login for ${esc(staff.name)}</h2><p class="soft" style="margin:8px 0 18px;overflow-wrap:anywhere">${esc(m.email)}</p><div class="row"><button type="button" data-r>Send password reset email</button><button type="button" data-t>${m.active ? 'Turn login off' : 'Turn login on'}</button></div><p class="err" role="alert" style="margin-top:12px"></p><div class="row end"><button type="button" class="go">Close</button></div></form>`;
    const f = d.querySelector('form');
    f.querySelector('.go').onclick = () => d.close();
    f.querySelector('[data-r]').onclick = async () => { if (await run(f, () => sendReset(m.email))) { d.close(); toast('Reset email sent to ' + m.email + '.'); } };
    f.querySelector('[data-t]').onclick = async () => { if (await run(f, () => setLogin(m.id, !m.active))) { d.close(); toast(m.active ? 'Login turned off.' : 'Login turned on.'); } };
    d.showModal();
    return;
  }
  d.innerHTML = `<form novalidate autocomplete="off"><h2>Create login for ${esc(staff.name)}</h2><div class="f"><label class="w">Email<input id="c-e" type="email" required value="${esc(staff.email)}"></label><label class="w">Temporary password<input id="c-p" type="text" minlength="${MIN}" required value="${makePassword()}"></label></div><p class="soft">They must change this password the first time they log in.</p><p class="err" role="alert"></p><div class="row end"><button class="go">Create login</button><button type="button">Cancel</button></div></form>`;
  const f = d.querySelector('form');
  f.querySelector('[type=button]').onclick = () => d.close();
  f.onsubmit = async e => {
    e.preventDefault();
    if (!f.reportValidity()) return;
    const email = f.querySelector('#c-e').value.trim().toLowerCase(), pass = f.querySelector('#c-p').value;
    if (!await run(f, async () => { if (pass.length < MIN) throw new Error(`Use at least ${MIN} characters.`); await createLogin(staff.id, email, pass); })) return;
    const text = `CII&E Monitoring\nAddress: ${location.origin}\nEmail: ${email}\nTemporary password: ${pass}`;
    d.innerHTML = `<form><h2>Login created</h2><p class="soft" style="margin-top:8px">Give this to ${esc(staff.name)} privately. The password is not shown again.</p><p class="hand">${esc(text)}</p><div class="row end"><button type="button" class="go">Copy</button><button type="button" data-x>Close</button></div></form>`;
    d.querySelector('.go').onclick = () => navigator.clipboard.writeText(text).then(() => toast('Copied.'), () => toast('Copy did not work. Select the text and copy it.'));
    d.querySelector('[data-x]').onclick = () => d.close();
  };
  d.showModal();
}
