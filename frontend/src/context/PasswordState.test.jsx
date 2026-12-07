import { useContext } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import toast from 'react-hot-toast';
import PasswordState from './PasswordState';
import passwordContext from './passwordContext';
import { lock, saveSignIn, saveVaultKey } from '../lib/session';
import { decryptItem, encryptItem, newVaultKey } from '../lib/vaultCrypto';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const USER = 'user-1';
let vaultKey, ctx, server;

// the vault state, as the components see it
function Probe() {
    ctx = useContext(passwordContext);
    return (
        <ul>
            {ctx.passwordArray.map((p) => <li key={p._id}>{p.unreadable ? 'unreadable' : `${p.title}|${p.password}`}</li>)}
            <li>{ctx.locked ? 'LOCKED' : 'OPEN'}</li>
        </ul>
    );
}
const mount = () => render(<PasswordState><Probe /></PasswordState>);
const blobOf = (item) => encryptItem(vaultKey, item, USER);
const github = { title: 'GitHub', url: 'github.com', username: 'me', password: 'pw-1', notes: '', isFavorite: false };

beforeEach(async () => {
    vi.stubEnv('VITE_BACKEND', 'http://api.test');
    vaultKey = await newVaultKey();
    saveSignIn({ token: 'tok', userId: USER });
    await saveVaultKey(vaultKey);
    server = { records: [], saved: [] };
    vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
        const method = options.method || 'GET';
        const body = options.body ? JSON.parse(options.body) : null;
        server.saved.push({ method, url, body });
        const reply = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });
        if (method === 'GET') return reply(server.records);
        if (method === 'POST' && url.endsWith('/bulk')) {
            server.bulks = (server.bulks || 0) + 1;
            if (server.failBulk === server.bulks) return reply({ success: false, error: 'boom' }, 500);
            return reply({ items: body.blobs.map((blob, i) => ({ _id: `b${server.bulks}-${i}`, blob, createdAt: 'c', updatedAt: 'u' })) }, 201);
        }
        if (method === 'POST') return reply({ _id: 'new-1', blob: body.blob, createdAt: 'c', updatedAt: 'u' }, 201);
        if (method === 'PUT') return reply({ _id: url.split('/').pop(), blob: body.blob, createdAt: 'c', updatedAt: 'u2' });
        return reply({ success: true });
    }));
});

describe('PasswordState', () => {
    it('getPasswords decrypts every blob; one corrupt blob becomes unreadable and the rest still load', async () => {
        server.records = [
            { _id: 'a', blob: await blobOf(github), createdAt: 'c', updatedAt: 'u' },
            { _id: 'b', blob: 'v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' }, // not encrypted with this key
            { _id: 'c', blob: 'garbage' },
            { _id: 'd', blob: await blobOf({ ...github, title: 'Mail', password: 'pw-2' }) }
        ];
        mount();
        await act(() => ctx.getPasswords());
        expect(ctx.passwordArray).toEqual([
            { ...github, _id: 'a', createdAt: 'c', updatedAt: 'u' },
            { _id: 'b', unreadable: true },
            { _id: 'c', unreadable: true },
            expect.objectContaining({ _id: 'd', title: 'Mail', password: 'pw-2' })
        ]);
        expect(screen.getAllByText('unreadable')).toHaveLength(2);
    });

    it('getPasswords says whether the list loaded, and a failed fetch is false', async () => {
        server.records = [{ _id: 'a', blob: await blobOf(github) }];
        mount();
        let ok;
        await act(async () => { ok = await ctx.getPasswords(); });
        expect(ok).toBe(true);
        fetch.mockImplementationOnce(async () => ({ ok: false, status: 500, json: async () => ({}) }));
        await act(async () => { ok = await ctx.getPasswords(); });
        expect(ok).toBe(false);
        expect(ctx.passwordArray).toHaveLength(1); // a failed refresh keeps what was shown
    });

    it('getPasswords does not bring the logins back when the vault is locked while it loads', async () => {
        server.records = [{ _id: 'a', blob: await blobOf(github) }];
        mount();
        let ok;
        fetch.mockImplementationOnce(async () => { lock(); return { ok: true, status: 200, json: async () => server.records }; });
        await act(async () => { ok = await ctx.getPasswords(); });
        expect(ok).toBe(false);
        expect(ctx.passwordArray).toEqual([]);
    });

    it('a blob made for another user is unreadable (the user id is part of what is signed)', async () => {
        server.records = [{ _id: 'a', blob: await encryptItem(vaultKey, github, 'someone-else') }];
        mount();
        await act(() => ctx.getPasswords());
        expect(ctx.passwordArray).toEqual([{ _id: 'a', unreadable: true }]);
    });

    it('addPass sends only { blob } that opens to the login, and lists the decrypted item', async () => {
        mount();
        let result;
        await act(async () => { result = await ctx.addPass({ ...github, _id: 'ignored', extra: 'x' }); });
        const sent = server.saved.at(-1);
        expect(sent).toMatchObject({ method: 'POST', url: 'http://api.test/api/passwords' });
        expect(Object.keys(sent.body)).toEqual(['blob']);
        expect(JSON.stringify(sent)).not.toMatch(/GitHub|pw-1|github\.com/);
        expect(await decryptItem(vaultKey, sent.body.blob, USER)).toEqual(github);
        expect(result.success).toBe(true);
        expect(screen.getByText('GitHub|pw-1')).toBeTruthy();
    });

    it('editPass merges a partial update into the saved login, sends only { blob } and updates the list', async () => {
        server.records = [{ _id: 'a', blob: await blobOf(github), createdAt: 'c', updatedAt: 'u' }];
        mount();
        await act(() => ctx.getPasswords());
        await act(() => ctx.editPass('a', { isFavorite: true }));
        const sent = server.saved.at(-1);
        expect(sent).toMatchObject({ method: 'PUT', url: 'http://api.test/api/passwords/a' });
        expect(Object.keys(sent.body)).toEqual(['blob']);
        expect(await decryptItem(vaultKey, sent.body.blob, USER)).toEqual({ ...github, isFavorite: true });
        expect(ctx.passwordArray[0]).toMatchObject({ _id: 'a', title: 'GitHub', isFavorite: true, updatedAt: 'u2' });
    });

    it('deletePass removes the item', async () => {
        server.records = [{ _id: 'a', blob: await blobOf(github) }, { _id: 'b', blob: 'garbage' }];
        mount();
        await act(() => ctx.getPasswords());
        await act(() => ctx.deletePass('b'));
        expect(ctx.passwordArray.map((p) => p._id)).toEqual(['a']);
    });

    it('with no vault key the state is locked and nothing is fetched or shown', async () => {
        lock();
        server.records = [{ _id: 'a', blob: await blobOf(github) }];
        mount();
        expect(screen.getByText('LOCKED')).toBeTruthy();
        await act(() => ctx.getPasswords());
        expect(fetch).not.toHaveBeenCalled();
        expect(ctx.passwordArray).toEqual([]);
        let result;
        await act(async () => { result = await ctx.addPass(github); });
        expect(result.success).toBe(false);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('saving with the vault key missing says so, sends nothing and reports failure for both add and edit', async () => {
        server.records = [{ _id: 'a', blob: await blobOf(github) }];
        mount();
        await act(() => ctx.getPasswords());
        fetch.mockClear();
        toast.error.mockClear();
        lock();
        let added, edited;
        await act(async () => { added = await ctx.addPass(github); });
        await act(async () => { edited = await ctx.editPass('a', { title: 'x' }); });
        expect(added.success).toBe(false);
        expect(edited.success).toBe(false);
        expect(toast.error).toHaveBeenCalledTimes(2);
        expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/locked/));
        expect(fetch).not.toHaveBeenCalled();
    });

    it('locking clears what is shown; unlocking again allows loading', async () => {
        server.records = [{ _id: 'a', blob: await blobOf(github) }];
        mount();
        await act(() => ctx.getPasswords());
        expect(screen.getByText('GitHub|pw-1')).toBeTruthy();
        act(() => lock());
        await waitFor(() => expect(screen.getByText('LOCKED')).toBeTruthy());
        expect(screen.queryByText('GitHub|pw-1')).toBeNull();
        await act(() => saveVaultKey(vaultKey));
        expect(screen.getByText('OPEN')).toBeTruthy();
    });
});

describe('importLogins', () => {
    const logins = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ ...github, title: `Site ${i}`, url: `https://s${i}.example`, password: `pw-${i}`, ...extra }));
    const bulkRequests = () => server.saved.filter((s) => s.url.endsWith('/api/passwords/bulk'));
    const run = async (list, onProgress) => {
        mount();
        let result;
        await act(async () => { result = await ctx.importLogins(list, onProgress); });
        return result;
    };

    it('encrypts every login, posts them to /bulk, and the vault shows them', async () => {
        const result = await run([github, { ...github, title: 'Mail', password: 'pw-2' }]);
        expect(result).toEqual({ success: true, saved: 2, tooLarge: 0 });
        const [sent] = bulkRequests();
        expect(Object.keys(sent.body)).toEqual(['blobs']);
        expect(await Promise.all(sent.body.blobs.map((b) => decryptItem(vaultKey, b, USER)))).toEqual([github, { ...github, title: 'Mail', password: 'pw-2' }]);
        expect(ctx.passwordArray).toHaveLength(2);
        expect(screen.getByText('Mail|pw-2')).toBeTruthy();
    });

    it('sends no plaintext', async () => {
        await run(logins(3));
        expect(JSON.stringify(bulkRequests())).not.toMatch(/Site \d|pw-\d|example/);
    });

    it('splits 250 logins into batches of at most 100', async () => {
        const result = await run(logins(250));
        expect(result.saved).toBe(250);
        expect(bulkRequests().map((r) => r.body.blobs.length)).toEqual([100, 100, 50]);
    });

    it('also splits by size, so a request stays small even when the notes are long', async () => {
        await run(logins(40, { notes: 'n'.repeat(20000) }));
        const batches = bulkRequests().map((r) => r.body.blobs);
        expect(batches.length).toBeGreaterThan(2);
        for (const b of batches) expect(b.reduce((sum, blob) => sum + blob.length, 0)).toBeLessThanOrEqual(500000);
        expect(batches.flat()).toHaveLength(40);
    });

    it('skips a login too large to store, counts it, and saves the rest', async () => {
        const result = await run([github, { ...github, title: 'Huge', notes: 'n'.repeat(30000) }, { ...github, title: 'Mail' }]);
        expect(result).toEqual({ success: true, saved: 2, tooLarge: 1 });
        expect(screen.queryByText(/Huge/)).toBeNull();
    });

    it('a failing second batch keeps the first and reports what was saved', async () => {
        server.failBulk = 2;
        const result = await run(logins(150));
        expect(result).toEqual({ success: false, saved: 100, tooLarge: 0, error: 'boom' });
        expect(ctx.passwordArray).toHaveLength(100);
    });

    it('with the vault locked it sends nothing and says so', async () => {
        mount();
        act(() => lock());
        let result;
        await act(async () => { result = await ctx.importLogins([github]); });
        expect(result).toMatchObject({ success: false, saved: 0 });
        expect(result.error).toMatch(/locked/);
        expect(bulkRequests()).toHaveLength(0);
    });

    // a batch's answer, as the stub gives it, after running `before` (the moment something changes while it is being saved)
    const answerAfter = (before) => async (url, options) => {
        before();
        const { blobs } = JSON.parse(options.body);
        return { ok: true, status: 201, json: async () => ({ items: blobs.map((blob, i) => ({ _id: `late-${i}`, blob, createdAt: 'c', updatedAt: 'u' })) }) };
    };

    it('does not bring the logins back when the vault is locked while a batch is being saved', async () => {
        mount();
        fetch.mockImplementationOnce(answerAfter(() => lock()));
        let result;
        await act(async () => { result = await ctx.importLogins(logins(3)); });
        expect(result.success).toBe(false);
        expect(result.error).toMatch(/locked|account/);
        expect(ctx.passwordArray).toEqual([]);
    });

    it('stops before the next batch, and shows nothing, when the account changes during the import', async () => {
        mount();
        fetch.mockImplementationOnce(answerAfter(() => saveSignIn({ token: 'tok-2', userId: 'user-2' })));
        let result;
        await act(async () => { result = await ctx.importLogins(logins(150)); });
        // (counted on fetch itself: the one-off answer above does not go through the stub's request log)
        expect(fetch.mock.calls.filter(([url]) => url.endsWith('/api/passwords/bulk'))).toHaveLength(1); // the second batch is never sent under the other account
        expect(result).toMatchObject({ success: false, saved: 100 });
        expect(result.error).toMatch(/account/);
        expect(ctx.passwordArray).toEqual([]);
    });

    it('does not show the logins when the vault is locked while the saved ones are being decrypted', async () => {
        mount();
        const real = crypto.subtle.decrypt.bind(crypto.subtle);
        const spy = vi.spyOn(crypto.subtle, 'decrypt').mockImplementationOnce(async (...args) => { lock(); return real(...args); });
        let result;
        await act(async () => { result = await ctx.importLogins(logins(2)); });
        spy.mockRestore();
        expect(result).toMatchObject({ success: false, saved: 2 });
        expect(ctx.passwordArray).toEqual([]);
    });

    it('ends the import when the account changes while the vault key is still being loaded', async () => {
        mount();
        const real = crypto.subtle.importKey.bind(crypto.subtle);
        const spy = vi.spyOn(crypto.subtle, 'importKey').mockImplementationOnce(async (...args) => {
            saveSignIn({ token: 'tok-2', userId: 'user-2' });
            return real(...args);
        });
        let result;
        await act(async () => { result = await ctx.importLogins(logins(2)); });
        spy.mockRestore();
        expect(result).toMatchObject({ success: false, saved: 0 });
        expect(fetch.mock.calls.filter(([url]) => url.endsWith('/api/passwords/bulk'))).toHaveLength(0); // nothing was sent
    });

    it('reports progress after each batch', async () => {
        const seen = [];
        await run(logins(250), (done, total) => seen.push([done, total]));
        expect(seen).toEqual([[100, 250], [200, 250], [250, 250]]);
    });
});

describe('exportLogins', () => {
    const run = async () => {
        let result;
        await act(async () => { result = await ctx.exportLogins(vaultKey); });
        return result;
    };
    const two = async () => [
        { _id: 'a', blob: await blobOf(github) },
        { _id: 'b', blob: await blobOf({ ...github, title: 'Mail', password: 'pw-2' }) }
    ];

    it('returns every login decrypted with the key it is given, and leaves the shown list alone', async () => {
        server.records = await two();
        mount();
        const result = await run();
        expect(result.success).toBe(true);
        expect(result.items.map((i) => [i.title, i.password])).toEqual([['GitHub', 'pw-1'], ['Mail', 'pw-2']]);
        expect(ctx.passwordArray).toEqual([]);
    });

    it('works with the vault locked, and leaves it locked', async () => {
        server.records = await two();
        lock();
        mount();
        const result = await run();
        expect(result.items).toHaveLength(2);
        expect(screen.getByText('LOCKED')).toBeTruthy();
    });

    it('a record that cannot be opened comes back as unreadable, and the rest still come', async () => {
        server.records = [{ _id: 'a', blob: await blobOf(github) }, { _id: 'bad', blob: 'garbage' }];
        mount();
        const result = await run();
        expect(result.items[0].title).toBe('GitHub');
        expect(result.items[1]).toEqual({ _id: 'bad', unreadable: true });
    });

    it('a failed fetch is an error with no items', async () => {
        mount();
        fetch.mockImplementationOnce(async () => ({ ok: false, status: 500, json: async () => ({}) }));
        expect(await run()).toEqual({ success: false, error: 'We could not load your logins. Try again.' });
    });
});
