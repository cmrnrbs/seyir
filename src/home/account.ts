// The TV's side of the account: signing in with the remote, and what is shown once signed in. Accounts are
// made on the phone, where typing is easy.
import { type Account, type AccountState, createAccount, type Session, type SessionStore } from '../shared/account/account';
import { accountConfig } from '../shared/account/config';
import type { DeviceStore } from '../shared/account/device';
import { webVault } from '../shared/account/webcrypto';
import { locale, t } from '../shared/i18n';
import { button, element } from './dom';

/** The address of the stand-in account server in a build for trying things out; empty in a real one. */
declare const __ACCOUNT_URL__: string;

const KEY = 'tvb:account';

/** The sign-in is kept in this app's own storage, which no site can read. */
const store: SessionStore = {
  async load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null;
      return saved && [saved.uid, saved.email, saved.refreshToken, saved.key].every((value) => typeof value === 'string') ? saved : null;
    } catch {
      return null;
    }
  },
  async save(session) {
    localStorage.setItem(KEY, JSON.stringify(session));
  },
  async clear() {
    localStorage.removeItem(KEY);
  },
};

/** Null while no account service is set up: the app then shows nothing about accounts. */
export function openAccount(device: DeviceStore, onData: () => void): Account | null {
  const config = accountConfig(__ACCOUNT_URL__);
  return config && createAccount({ config, vault: webVault, device, store, onData });
}

/** The account's state in a line of words. */
export function statusLine(state: AccountState): string {
  if (state.problem) return t(`problem.${state.problem}`);
  if (state.busy) return t(state.email ? 'account.syncing' : 'account.signingIn');
  if (!state.email) return t('account.signedOut');
  if (!state.syncedAt) return t('account.waiting');
  return t('account.synced', { time: new Date(state.syncedAt).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) });
}

/**
 * The account screen. `draw` writes it anew; `update` follows the account without taking away what the
 * viewer has typed or where the remote is.
 */
export function accountView(root: HTMLElement, account: Account) {
  let signedIn: boolean | null = null;
  let patch = () => {};

  function signedOutForm(): HTMLElement {
    const box = element('div', 'account');
    const form = element('form');
    const input = (id: string, label: string, type: 'email' | 'password') => {
      const text = element('label', '', label);
      text.htmlFor = id;
      const field = element('span', 'field');
      const made = element('input');
      made.id = id;
      made.type = type;
      made.autocomplete = 'off';
      made.spellcheck = false;
      field.append(made);
      return { text, field, input: made };
    };
    const email = input('account-email', t('account.email'), 'email');
    const password = input('account-password', t('account.password'), 'password');
    // Typing with a remote goes wrong easily: the password can be looked at.
    const reveal = button(t('settings.show'), () => {
      const hidden = password.input.type === 'password';
      password.input.type = hidden ? 'text' : 'password';
      reveal.textContent = t(hidden ? 'settings.hide' : 'settings.show');
    });
    reveal.id = 'account-reveal';
    const secret = element('div', 'password');
    secret.append(password.field, reveal);
    const notice = element('p', 'notice');
    notice.setAttribute('role', 'alert');

    const enter = async (startOver = false) => {
      if (account.state().busy) return;
      const address = email.input.value.trim();
      if (!address.includes('@') || !password.input.value) {
        notice.textContent = t('account.needBoth');
        (address.includes('@') ? password.input : email.input).focus();
        return;
      }
      await account.signIn(address, password.input.value, { startOver });
    };
    const submit = element('button', 'primary');
    submit.type = 'submit';
    // Throwing away what is in the account asks twice, like clearing the history.
    let armed = 0;
    const startOver = button(t('account.startOver'), () => {
      if (!armed) {
        armed = window.setTimeout(() => {
          armed = 0;
          startOver.textContent = t('account.startOver');
        }, 6000);
        startOver.textContent = t('clear.again');
        return;
      }
      clearTimeout(armed);
      armed = 0;
      void enter(true);
    }, 'danger');
    const actions = element('div', 'actions');
    actions.append(submit, startOver);
    form.append(email.text, email.field, password.text, secret, notice, actions);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      // Enter after the address goes on to the password.
      if (document.activeElement === email.input && !password.input.value) return password.input.focus();
      void enter();
    });
    box.append(element('p', 'pitch', t('account.pitch')), form, element('p', 'about', t('account.note')));

    patch = () => {
      const state = account.state();
      submit.textContent = t(state.busy ? 'account.signingIn' : 'account.signIn');
      submit.setAttribute('aria-busy', String(state.busy));
      notice.textContent = state.problem ? t(`problem.${state.problem}`) : '';
      startOver.hidden = state.problem !== 'unreadable';
    };
    return box;
  }

  function signedInCard(): HTMLElement {
    const box = element('div', 'account');
    const who = element('div', 'who');
    const email = account.state().email!;
    const text = element('div', '', email);
    const status = element('small');
    status.id = 'account-status';
    text.append(status);
    who.append(element('span', 'avatar', [...email][0]!.toUpperCase()), text);

    const sync = button(t('account.syncNow'), () => void account.sync(), 'primary', 'reload');
    sync.id = 'account-sync';
    let armed = 0;
    const leave = button(t('account.signOut'), () => {
      if (!armed) {
        armed = window.setTimeout(() => {
          armed = 0;
          leave.textContent = t('account.signOut');
        }, 6000);
        leave.textContent = t('account.signOutAgain');
        return;
      }
      clearTimeout(armed);
      armed = 0;
      void account.signOut();
    });
    leave.id = 'account-out';
    const actions = element('div', 'actions');
    actions.append(sync, leave);
    box.append(who, actions, element('p', 'about', t('account.signOutNote')));

    patch = () => {
      const state = account.state();
      status.textContent = statusLine(state);
      status.classList.toggle('bad', state.problem !== null);
    };
    return box;
  }

  function draw(): void {
    signedIn = account.state().email !== null;
    root.replaceChildren(signedIn ? signedInCard() : signedOutForm());
    patch();
  }

  return {
    draw,
    update(): void {
      if ((account.state().email !== null) === signedIn) return patch();
      draw();
      // The button that was pressed is gone with the old form.
      root.querySelector<HTMLElement>(signedIn ? '#account-sync' : '#account-email')?.focus();
    },
  };
}
