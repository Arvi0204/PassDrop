import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ImportModal from './ImportModal';
import chrome from '../../lib/import/fixtures/chrome.csv?raw';
import bitwardenJson from '../../lib/import/fixtures/bitwarden.json?raw';

const file = (text, name = 'export.csv', type = 'text/csv') => new File([text], name, { type });
const github = { title: 'GitHub', url: 'https://github.com/login', username: 'octo', password: 'p,a"ss', notes: '', isFavorite: false };

function setup({
    existing = [],
    importLogins = vi.fn(async (list) => ({ success: true, saved: list.length, tooLarge: 0 })),
    reload = vi.fn(async () => true),
    onClose = vi.fn()
} = {}) {
    const user = userEvent.setup();
    render(<ImportModal existing={existing} importLogins={importLogins} reload={reload} onClose={onClose} />);
    const picker = () => screen.getByLabelText(/export file/i);
    // the file picker opens once the vault list has been reloaded
    const upload = async (f) => {
        await waitFor(() => expect(picker().disabled).toBe(false));
        await user.upload(picker(), f);
    };
    return { user, upload, picker, importLogins, reload, onClose };
}

describe('ImportModal', () => {
    it('is a dialog named Import logins, with focus inside it and Tab kept there', async () => {
        const { user } = setup();
        const dialog = screen.getByRole('dialog', { name: 'Import logins' });
        expect(dialog.getAttribute('aria-modal')).toBe('true');
        expect(dialog.contains(document.activeElement)).toBe(true);
        for (let i = 0; i < 10; i++) {
            await user.tab();
            expect(dialog.contains(document.activeElement), `Tab ${i + 1}`).toBe(true);
        }
    });

    it('warns that the export file holds passwords in plain text, before a file is chosen', () => {
        setup();
        expect(screen.getByText(/plain text/i)).toBeTruthy();
        expect(screen.getByText(/delete it/i)).toBeTruthy();
    });

    it('previews a Chrome file, then imports the logins it found', async () => {
        const { upload, user, importLogins } = setup();
        await upload(file(chrome));
        expect(await screen.findByText('Detected: Chrome / Edge / Brave')).toBeTruthy();
        expect(screen.getByText('4 logins to import')).toBeTruthy();
        await user.click(screen.getByRole('button', { name: 'Import 4 logins' }));
        expect(await screen.findByText('Imported 4 logins')).toBeTruthy();
        expect(importLogins).toHaveBeenCalledTimes(1);
        const sent = importLogins.mock.calls[0][0];
        expect(sent).toHaveLength(4);
        expect(sent[0]).toEqual(github);
    });

    it('reads a Bitwarden JSON file and counts the note and the card as skipped', async () => {
        const { upload } = setup();
        await upload(file(bitwardenJson, 'bitwarden.json', 'application/json'));
        expect(await screen.findByText('Detected: Bitwarden')).toBeTruthy();
        expect(screen.getByText('2 rows skipped (not logins, or no password)')).toBeTruthy();
    });

    it('does not send logins that are already in the vault, and says how many', async () => {
        const { upload, user, importLogins } = setup({ existing: [github] });
        await upload(file(chrome));
        expect(await screen.findByText('3 logins to import')).toBeTruthy();
        expect(screen.getByText('1 already in your vault')).toBeTruthy();
        await user.click(screen.getByRole('button', { name: 'Import 3 logins' }));
        await screen.findByText('Imported 3 logins');
        expect(importLogins.mock.calls[0][0].map((l) => l.title)).toEqual(['Mail', 'NoUrl', 'NoUser']);
    });

    it('offers to pick the columns for a file it does not recognise', async () => {
        const { upload, user } = setup();
        await upload(file('Site,Login,Secret\nexample.com,me,hunter2\n'));
        const next = await screen.findByRole('button', { name: 'Continue' });
        expect(next.disabled).toBe(true);
        await user.selectOptions(screen.getByLabelText('Password'), 'Secret');
        expect(next.disabled).toBe(true); // a password alone is not enough: it needs an address or a title
        await user.selectOptions(screen.getByLabelText('Address (URL)'), 'Site');
        await user.selectOptions(screen.getByLabelText('Username'), 'Login');
        expect(next.disabled).toBe(false);
        await user.click(next);
        expect(await screen.findByText('1 login to import')).toBeTruthy();
    });

    it.each([
        ['a zip file', 'PK\u0003\u0004binary', 'export.csv', /compressed or binary/],
        ['an encrypted Bitwarden export', '{"encrypted":true,"data":"x"}', 'bw.json', /encrypted/i],
        ['an empty file', '  ', 'empty.csv', /empty/]
    ])('shows a message for %s and lets the user choose another file', async (_, text, name, message) => {
        const { upload } = setup();
        await upload(file(text, name, name.endsWith('json') ? 'application/json' : 'text/csv'));
        expect((await screen.findByRole('alert')).textContent).toMatch(message);
        expect(screen.getByLabelText(/export file/i)).toBeTruthy();
    });

    it('shows progress and cannot be closed while the import runs', async () => {
        let finish;
        const importLogins = vi.fn((list, onProgress) => new Promise((resolve) => {
            onProgress(1, list.length);
            finish = () => resolve({ success: true, saved: list.length, tooLarge: 0 });
        }));
        const { upload, user, onClose } = setup({ importLogins });
        await upload(file(chrome));
        await user.click(await screen.findByRole('button', { name: 'Import 4 logins' }));
        expect((await screen.findByRole('status')).textContent).toBe('Importing 1 of 4…');
        await user.keyboard('{Escape}');
        expect(onClose).not.toHaveBeenCalled();
        await act(async () => finish());
        expect(await screen.findByText('Imported 4 logins')).toBeTruthy();
        await user.keyboard('{Escape}');
        expect(onClose).toHaveBeenCalled();
    });

    it('reports logins that were too large to import', async () => {
        const { upload, user } = setup({ importLogins: vi.fn(async () => ({ success: true, saved: 3, tooLarge: 1 })) });
        await upload(file(chrome));
        await user.click(await screen.findByRole('button', { name: 'Import 4 logins' }));
        expect(await screen.findByText('1 login was too large to import')).toBeTruthy();
    });

    it('says what was saved when the import fails part-way, and that running it again finishes the rest', async () => {
        const { upload, user } = setup({ importLogins: vi.fn(async () => ({ success: false, saved: 1, tooLarge: 0, error: 'boom' })) });
        await upload(file(chrome));
        await user.click(await screen.findByRole('button', { name: 'Import 4 logins' }));
        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toMatch(/boom/);
        expect(screen.getByText('Imported 1 login')).toBeTruthy();
        expect(screen.getByText(/run the import again/i)).toBeTruthy();
    });

    it('keeps the file picker closed until the vault list has been reloaded, so duplicates are checked against all of it', async () => {
        let release;
        const reload = vi.fn(() => new Promise((resolve) => { release = () => resolve(true); }));
        const { picker } = setup({ reload });
        expect(picker().disabled).toBe(true);
        expect(reload).toHaveBeenCalledTimes(1);
        await act(async () => release());
        await waitFor(() => expect(picker().disabled).toBe(false));
    });

    it('says so, and takes no file, when the vault list cannot be loaded', async () => {
        const { picker } = setup({ reload: vi.fn(async () => false) });
        expect((await screen.findByRole('alert')).textContent).toMatch(/could not load your vault/i);
        expect(picker().disabled).toBe(true);
    });

    it('refuses a file over the size limit from its size alone, without reading it', async () => {
        const { upload } = setup();
        const huge = file('x');
        Object.defineProperty(huge, 'size', { value: 5 * 1024 * 1024 + 1 });
        const read = vi.spyOn(huge, 'text');
        await upload(huge);
        expect((await screen.findByRole('alert')).textContent).toMatch(/too large/);
        expect(read).not.toHaveBeenCalled();
    });

    it('refuses a CSV that was not saved as UTF-8 and says how to save it', async () => {
        const { upload } = setup();
        await upload(file(`name,url,username,password\nx,https://x.com,u,caf${String.fromCharCode(0xFFFD)}1\n`));
        expect((await screen.findByRole('alert')).textContent).toMatch(/UTF-8/);
    });

    it('reloads the vault list after a failed import, so a retry does not save the same logins twice', async () => {
        const importLogins = vi.fn(async () => ({ success: false, saved: 1, tooLarge: 0, error: 'boom' }));
        const { upload, user, reload } = setup({ importLogins });
        await upload(file(chrome));
        await user.click(await screen.findByRole('button', { name: 'Import 4 logins' }));
        await screen.findByRole('alert');
        expect(reload).toHaveBeenCalledTimes(2); // once on opening, once after the failure
    });

    it('ends the import with a message, and can be closed, when saving throws', async () => {
        const importLogins = vi.fn(async () => { throw new Error('encryption failed'); });
        const { upload, user, onClose } = setup({ importLogins });
        await upload(file(chrome));
        await user.click(await screen.findByRole('button', { name: 'Import 4 logins' }));
        expect((await screen.findByRole('alert')).textContent).toMatch(/something went wrong/i);
        expect(document.body.textContent).not.toMatch(/encryption failed/); // the error text is never shown
        await user.click(screen.getByRole('button', { name: 'Done' }));
        expect(onClose).toHaveBeenCalled();
    });

    it('never shows a password, in the preview or afterwards', async () => {
        const { upload, user } = setup();
        await upload(file(chrome));
        await screen.findByText('4 logins to import');
        expect(document.body.textContent).not.toMatch(/p,a"ss|pw3|pw4|spaced pw/);
        await user.click(screen.getByRole('button', { name: 'Import 4 logins' }));
        await waitFor(() => expect(screen.getByText('Imported 4 logins')).toBeTruthy());
        expect(document.body.textContent).not.toMatch(/p,a"ss|pw3|pw4|spaced pw/);
    });
});
