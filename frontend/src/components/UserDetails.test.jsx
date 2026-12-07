import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import UserDetails from './UserDetails';
import PasswordState from '../context/PasswordState';
import { getPendingRecoveryKey, saveSignIn, saveVaultKey, setPendingRecoveryKey } from '../lib/session';
import { deriveKeys, encryptItem, exportVaultKey, newVaultKey, unwrapVaultKey, wrapVaultKey } from '../lib/vaultCrypto';
import { parseCsv } from '../lib/import/csv.js';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

// 1000 rounds keeps the key derivation fast; the account's kdf comes from the stand-in API like it does in production
const KDF = { name: 'PBKDF2-SHA256', iterations: 1000, salt: 'AAAAAAAAAAAAAAAAAAAAAA==' };
const MASTER = 'current-master-pw';

// a stand-in API: the profile (with the kdf and wrapped key), and settable answers to the destructive calls
let answers, vaultKey;
beforeEach(async () => {
    saveSignIn({ token: 'tok-123', userId: 'user-1' });
    vaultKey = await newVaultKey();
    await saveVaultKey(vaultKey);
    const { wrapKey } = await deriveKeys(MASTER, KDF);
    const wrappedVaultKey = await wrapVaultKey(vaultKey, wrapKey);
    vi.stubEnv('VITE_BACKEND', 'http://api.test');
    answers = { DELETE: { success: true, message: 'deleted' }, POST: { success: true, authToken: 'tok-new' }, LIST: [], listFails: false };
    vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
        const list = url.endsWith('/api/passwords') && options.method === 'GET';
        return {
            status: list && answers.listFails ? 500 : 200,
            ok: !(list && answers.listFails),
            json: async () => (list ? answers.LIST : answers[options.method])
                ?? { username: 'tester', email: 't@example.com', createdAt: '2026-01-01', lastLogin: '2026-02-02', kdf: KDF, wrappedVaultKey }
        };
    }));
});

const calls = (method) => fetch.mock.calls.filter(([, options]) => options?.method === method);
const deletions = () => calls('DELETE');
const confirm = () => screen.getByRole('button', { name: /Yes, I'm sure/ });
const passwordBox = () => screen.getByPlaceholderText(/Enter your master password/);
const authKeyFor = async (password) => (await deriveKeys(password, KDF)).authKey;

function show() {
    render(<PasswordState><MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><UserDetails /></MemoryRouter></PasswordState>);
}
async function openDialog(user, buttonName) {
    show();
    await user.click(screen.getByRole('button', { name: buttonName }));
    return passwordBox();
}

describe('the recovery key popup on the Account page', () => {
    const KEY = '1A2B-3C4D-5E6F-7A8B-9C0D-1E2F-3A4B-5C6D';

    it('shows the key made at sign-up the first time, and not again once it has been saved', async () => {
        setPendingRecoveryKey(KEY);
        const user = userEvent.setup();
        show();
        expect((await screen.findByTestId('recovery-key')).textContent).toBe(KEY);
        const next = screen.getByRole('button', { name: /Continue/ });
        expect(next.disabled).toBe(true); // it cannot be dismissed without ticking the box
        await user.click(screen.getByRole('checkbox', { name: 'I have saved my recovery key' }));
        await user.click(next);
        await waitFor(() => expect(screen.queryByTestId('recovery-key')).toBeNull());
        expect(getPendingRecoveryKey()).toBeNull();
    });

    it('shows nothing when there is no key waiting', async () => {
        show();
        await screen.findByText('tester');
        expect(screen.queryByTestId('recovery-key')).toBeNull();
    });
});

describe('making a new recovery key from the Account page', () => {
    it('asks for the master password, then shows the new key once in the popup, sending only proofs', async () => {
        const user = userEvent.setup();
        show();
        await user.click(await screen.findByRole('button', { name: /Make a new recovery key/ }));
        expect(screen.getByText(/replaces the current one/)).toBeTruthy();
        await user.type(passwordBox(), MASTER);
        await user.click(screen.getByRole('button', { name: /Make a new key/ }));

        const shown = (await screen.findByTestId('recovery-key')).textContent;
        expect(shown).toMatch(/^([0-9A-F]{4}-){7}[0-9A-F]{4}$/);
        const [url, options] = calls('POST').at(-1);
        expect(url).toBe('http://api.test/api/auth/recovery/rotate');
        const sent = JSON.parse(options.body);
        expect(Object.keys(sent).sort()).toEqual(['currentAuthKey', 'recoveryAuthKey', 'recoveryWrappedKey']);
        expect(sent.currentAuthKey).toBe(await authKeyFor(MASTER));
        expect(options.body).not.toContain(MASTER);
        expect(options.body).not.toContain(shown.replaceAll('-', ''));
        expect(options.body).not.toContain(shown);

        await user.click(screen.getByRole('checkbox', { name: 'I have saved my recovery key' }));
        await user.click(screen.getByRole('button', { name: /Continue/ }));
        await waitFor(() => expect(screen.queryByTestId('recovery-key')).toBeNull());
        expect(getPendingRecoveryKey()).toBeNull();
    });

    it('says so when the master password is wrong, and makes no new key', async () => {
        const user = userEvent.setup();
        show();
        await user.click(await screen.findByRole('button', { name: /Make a new recovery key/ }));
        await user.type(passwordBox(), 'not-the-password');
        await user.click(screen.getByRole('button', { name: /Make a new key/ }));
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('That is not your master password.'));
        expect(screen.queryByTestId('recovery-key')).toBeNull();
        expect(calls('POST')).toHaveLength(0);
    });
});

describe('deleting from the Account page', () => {
    it('Delete All Passwords sends a currentAuthKey derived from the master password that was typed', async () => {
        const user = userEvent.setup();
        await user.type(await openDialog(user, /Delete All Passwords/), MASTER);
        await user.click(confirm());

        await waitFor(() => expect(deletions()).toHaveLength(1));
        const [url, options] = deletions()[0];
        expect(url).toBe('http://api.test/api/passwords');
        expect(JSON.parse(options.body)).toEqual({ currentAuthKey: await authKeyFor(MASTER) });
        expect(options.body).not.toContain(MASTER);
        expect(options.headers['auth-token']).toBe('tok-123');
        await waitFor(() => expect(toast.success).toHaveBeenCalled());
    });

    it('Delete Account sends a currentAuthKey derived from the master password that was typed', async () => {
        const user = userEvent.setup();
        await user.type(await openDialog(user, /Delete PassDrop Account/), 'another-pw');
        await user.click(confirm());

        await waitFor(() => expect(deletions()).toHaveLength(1));
        const [url, options] = deletions()[0];
        expect(url).toBe('http://api.test/api/auth/me');
        expect(JSON.parse(options.body)).toEqual({ currentAuthKey: await authKeyFor('another-pw') });
        // deleting the account signs out: the token and the vault key both go
        await waitFor(() => expect(localStorage.getItem('passdrop.token')).toBeNull());
        expect(sessionStorage.getItem('passdrop.vaultKey')).toBeNull();
    });

    // the bug this guards against: the dialog remembered the password box as it was when it OPENED (empty)
    it('sends the proof of the password as it is when the button is pressed, however it was edited after the dialog opened', async () => {
        const user = userEvent.setup();
        const box = await openDialog(user, /Delete All Passwords/);
        await user.type(box, 'wrong-guess');
        await user.clear(box);
        await user.type(box, 'right-one');
        await user.click(confirm());

        await waitFor(() => expect(deletions()).toHaveLength(1));
        expect(JSON.parse(deletions()[0][1].body).currentAuthKey).toBe(await authKeyFor('right-one'));
    });

    it("shows the server's message when the master password is refused, and keeps the dialog open", async () => {
        answers.DELETE = { success: false, error: 'Current master password is incorrect' };
        const user = userEvent.setup();
        await user.type(await openDialog(user, /Delete All Passwords/), 'nope');
        await user.click(confirm());

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Current master password is incorrect'));
        expect(passwordBox()).toBeTruthy();
    });

    it('Cancel closes the dialog and forgets the typed password', async () => {
        const user = userEvent.setup();
        await user.type(await openDialog(user, /Delete All Passwords/), 'secret-typed');
        await user.click(screen.getByRole('button', { name: /^Cancel/ }));
        await waitFor(() => expect(screen.queryByPlaceholderText(/Enter your master password/)).toBeNull());

        await user.click(screen.getByRole('button', { name: /Delete All Passwords/ }));
        expect(passwordBox().value).toBe('');
        expect(deletions()).toHaveLength(0);
    });
});

describe('changing the master password from the Account page', () => {
    async function change(user, current, next) {
        show();
        await user.type(screen.getByPlaceholderText('Enter your current master password'), current);
        await user.type(screen.getByPlaceholderText('Enter strong new master password'), next);
        await user.type(screen.getByPlaceholderText('Repeat new master password'), next);
        await user.click(screen.getByRole('button', { name: /Update Master Password/ }));
    }

    it('sends currentAuthKey, newAuthKey, newKdf and newWrappedVaultKey, keeps the vault key and saves the new token', async () => {
        const user = userEvent.setup();
        const keyBefore = sessionStorage.getItem('passdrop.vaultKey');
        await change(user, MASTER, 'a-new-master-pw');

        await waitFor(() => expect(calls('POST')).toHaveLength(1));
        const [url, options] = calls('POST')[0];
        expect(url).toBe('http://api.test/api/auth/change-password');
        expect(options.headers['auth-token']).toBe('tok-123');
        const sent = JSON.parse(options.body);
        expect(Object.keys(sent).sort()).toEqual(['currentAuthKey', 'newAuthKey', 'newKdf', 'newWrappedVaultKey']);
        expect(sent.currentAuthKey).toBe(await authKeyFor(MASTER));
        expect(sent.newAuthKey).toBe(await authKeyFor('a-new-master-pw'));
        expect(sent.newKdf).toEqual(KDF); // the same salt: the recovery key is derived with it
        expect(options.body).not.toMatch(/current-master-pw|a-new-master-pw/);

        // the new password's key opens the very same vault key
        const { wrapKey } = await deriveKeys('a-new-master-pw', KDF);
        expect(await exportVaultKey(await unwrapVaultKey(sent.newWrappedVaultKey, wrapKey))).toBe(await exportVaultKey(vaultKey));

        await waitFor(() => expect(localStorage.getItem('passdrop.token')).toBe('tok-new'));
        expect(localStorage.getItem('passdrop.userId')).toBe('user-1');
        expect(sessionStorage.getItem('passdrop.vaultKey')).toBe(keyBefore);
    });

    it('in a locked tab the current password opens the vault key for the change, and the tab stays locked', async () => {
        sessionStorage.removeItem('passdrop.vaultKey');
        const user = userEvent.setup();
        await change(user, MASTER, 'a-new-master-pw');
        await waitFor(() => expect(calls('POST')).toHaveLength(1));
        const { wrapKey } = await deriveKeys('a-new-master-pw', KDF);
        const sent = JSON.parse(calls('POST')[0][1].body);
        expect(await exportVaultKey(await unwrapVaultKey(sent.newWrappedVaultKey, wrapKey))).toBe(await exportVaultKey(vaultKey));
        expect(sessionStorage.getItem('passdrop.vaultKey')).toBeNull();
    });

    it('a wrong current password in a locked tab says so and changes nothing', async () => {
        sessionStorage.removeItem('passdrop.vaultKey');
        const user = userEvent.setup();
        await change(user, 'not-it', 'a-new-master-pw');
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('That is not your master password.'));
        expect(calls('POST')).toHaveLength(0);
        expect(localStorage.getItem('passdrop.token')).toBe('tok-123');
    });

    it('refuses a new master password shorter than 12 characters and sends nothing', async () => {
        const user = userEvent.setup();
        await change(user, MASTER, 'short-pw-11');
        expect(await screen.findByText('Use at least 12 characters')).toBeTruthy();
        expect(calls('POST')).toHaveLength(0);
    });

    it("shows the server's message when the current password is refused, and keeps the token", async () => {
        answers.POST = { success: false, error: 'Current master password is incorrect' };
        const user = userEvent.setup();
        await change(user, 'not-it', 'a-new-master-pw');
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Current master password is incorrect'));
        expect(localStorage.getItem('passdrop.token')).toBe('tok-123');
    });
});

describe('exporting from the Account page', () => {
    const HEADER = 'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp'.split(',');
    const items = [
        { title: 'GitHub', url: 'https://github.com', username: 'octo', password: 'p4ss,word', notes: '', isFavorite: true },
        { title: 'Bank', url: 'https://bank.example', username: 'me', password: '=secret', notes: 'two\nlines', isFavorite: false }
    ];
    let saved, downloads;
    beforeEach(async () => {
        answers.LIST = await Promise.all(items.map(async (item, i) => ({ _id: `id-${i}`, blob: await encryptItem(vaultKey, item, 'user-1') })));
        saved = [];
        downloads = [];
        URL.createObjectURL = vi.fn((blob) => { saved.push(blob); return 'blob:test'; });
        URL.revokeObjectURL = vi.fn();
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { downloads.push(this.download); });
    });
    afterEach(() => {
        vi.restoreAllMocks();
        delete URL.createObjectURL;
        delete URL.revokeObjectURL;
    });

    const exportWith = async (user, password) => {
        await user.type(await openDialog(user, 'Export logins'), password);
        await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    };
    const csvRows = () => new Promise((resolve) => { // jsdom's Blob is not Node's, so Response cannot read it
        const reader = new FileReader();
        reader.onload = () => resolve(parseCsv(reader.result));
        reader.readAsText(saved[0]);
    });
    const listCalls = () => fetch.mock.calls.filter(([url, options]) => url.endsWith('/api/passwords') && options.method === 'GET');
    const dialogGone = () => waitFor(() => expect(screen.queryByPlaceholderText(/Enter your master password/)).toBeNull());

    it("asks for the master password, then downloads every login as passdrop-logins.csv in Bitwarden's columns", async () => {
        const user = userEvent.setup();
        await exportWith(user, MASTER);

        await waitFor(() => expect(downloads).toEqual(['passdrop-logins.csv']));
        expect(await csvRows()).toEqual([
            HEADER,
            ['', '1', 'login', 'GitHub', '', '', '0', 'https://github.com', 'octo', 'p4ss,word', ''],
            ['', '', 'login', 'Bank', 'two\nlines', '', '0', 'https://bank.example', 'me', '=secret', '']
        ]);
        expect(toast.success).toHaveBeenCalledWith('Downloaded 2 logins');
        await dialogGone();
    });

    it('the dialog warns about plain text and is not worded like a deletion', async () => {
        const user = userEvent.setup();
        await openDialog(user, 'Export logins');
        expect(screen.getByRole('dialog', { name: 'Export logins' })).toBeTruthy();
        const message = screen.getByText(/plain text/).textContent;
        expect(message).not.toMatch(/delete|remove|clear|log out/i); // ConfirmationModal would style it as a deletion
        expect(screen.getByRole('button', { name: 'Download CSV' })).toBeTruthy();
    });

    it('says so when the master password is wrong, and fetches and downloads nothing', async () => {
        const user = userEvent.setup();
        await exportWith(user, 'not-the-password');

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('That is not your master password.'));
        expect(listCalls()).toHaveLength(0);
        expect(saved).toHaveLength(0);
        expect(downloads).toHaveLength(0);
    });

    it('in a locked tab the typed password opens the vault for the export, and the tab stays locked', async () => {
        sessionStorage.removeItem('passdrop.vaultKey');
        const user = userEvent.setup();
        await exportWith(user, MASTER);

        await waitFor(() => expect(downloads).toHaveLength(1));
        expect(await csvRows()).toHaveLength(3);
        expect(sessionStorage.getItem('passdrop.vaultKey')).toBeNull();
    });

    it('leaves out a login that cannot be decrypted, and says how many', async () => {
        answers.LIST = [...answers.LIST, { _id: 'bad', blob: 'not-a-blob' }];
        const user = userEvent.setup();
        await exportWith(user, MASTER);

        await waitFor(() => expect(downloads).toHaveLength(1));
        expect(await csvRows()).toHaveLength(3);
        expect(toast.success).toHaveBeenCalledWith('Downloaded 2 logins. 1 could not be decrypted and was left out.');
    });

    it('says "were" when more than one login was left out', async () => {
        answers.LIST = [answers.LIST[0], { _id: 'bad-1', blob: 'x' }, { _id: 'bad-2', blob: 'y' }];
        const user = userEvent.setup();
        await exportWith(user, MASTER);

        await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Downloaded 1 login. 2 could not be decrypted and were left out.'));
    });

    it('downloads no file when the list does not load', async () => {
        answers.listFails = true;
        const user = userEvent.setup();
        await exportWith(user, MASTER);

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('We could not load your logins. Try again.'));
        expect(saved).toHaveLength(0);
        expect(downloads).toHaveLength(0);
    });

    it('an empty vault downloads no file and says so', async () => {
        answers.LIST = [];
        const user = userEvent.setup();
        await exportWith(user, MASTER);

        await waitFor(() => expect(toast).toHaveBeenCalledWith('You have no logins to export.'));
        expect(downloads).toHaveLength(0);
        await dialogGone();
    });

    it('when no login can be decrypted it downloads no file and says so', async () => {
        answers.LIST = [{ _id: 'bad', blob: 'not-a-blob' }];
        const user = userEvent.setup();
        await exportWith(user, MASTER);

        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('None of your logins could be decrypted, so nothing was downloaded.'));
        expect(downloads).toHaveLength(0);
        await dialogGone();
    });
});

// the page is: who you are in one line; the password form with the recovery key and export beside it; then one danger bar
describe('the Account page layout', () => {
    const region = (name) => screen.getByRole('region', { name });
    // the smallest element that holds both: the column or row they share
    const sharedParent = (a, b) => {
        let node = a;
        while (!node.contains(b)) node = node.parentElement;
        return node;
    };
    const before = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

    it('shows who you are in one line, with no personal-information card', async () => {
        show();
        expect(await screen.findByText('tester')).toBeTruthy();
        expect(screen.getByText('t@example.com')).toBeTruthy();
        expect(screen.getByText(/Member since/)).toBeTruthy();
        expect(screen.queryByText(/Last Login/i)).toBeNull();
        expect(screen.queryByText(/Personal Information/i)).toBeNull();
    });

    it('puts the recovery key and export cards together, in a column beside the password form', () => {
        show();
        const form = region('Change Master Password');
        const column = sharedParent(region('Recovery key'), region('Export logins'));
        expect(column.contains(form)).toBe(false);
        expect(before(form, column)).toBe(true);
    });

    it('has one Danger Zone that holds both delete buttons and comes after everything else', () => {
        show();
        const danger = region('Danger Zone');
        expect(within(danger).getByRole('button', { name: /Delete All Passwords/ })).toBeTruthy();
        expect(within(danger).getByRole('button', { name: /Delete PassDrop Account/ })).toBeTruthy();
        for (const name of ['Change Master Password', 'Recovery key', 'Export logins']) expect(before(region(name), danger)).toBe(true);
    });
});
