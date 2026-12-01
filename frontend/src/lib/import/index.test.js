import { describe, expect, it } from 'vitest';
import { applyColumnMap, checkSize, ImportError, MAX_IMPORT_BYTES, parseExport } from './index.js';
import chrome from './fixtures/chrome.csv?raw';
import firefox from './fixtures/firefox.csv?raw';
import safari from './fixtures/safari.csv?raw';
import bitwardenCsv from './fixtures/bitwarden.csv?raw';
import bitwardenJson from './fixtures/bitwarden.json?raw';
import lastpass from './fixtures/lastpass.csv?raw';
import dashlane from './fixtures/dashlane.csv?raw';
import proton from './fixtures/protonpass.csv?raw';
import generic from './fixtures/generic.csv?raw';

const FILES = [
    ['chrome.csv', chrome, 'chrome', 4], ['firefox.csv', firefox, 'firefox', 3], ['safari.csv', safari, 'safari', 4],
    ['bitwarden.csv', bitwardenCsv, 'bitwarden', 4], ['bitwarden.json', bitwardenJson, 'bitwarden', 4],
    ['lastpass.csv', lastpass, 'lastpass', 4], ['dashlane.csv', dashlane, 'dashlane', 4],
    ['protonpass.csv', proton, 'protonpass', 4], ['generic.csv', generic, 'generic', 4]
];

describe('parseExport', () => {
    it.each(FILES)('%s is read as %s with %i logins', (name, text, id, count) => {
        const result = parseExport(text, name);
        expect(result.provider.id).toBe(id);
        expect(result.logins).toHaveLength(count);
    });

    it('an unknown CSV comes back with no provider, its headers and rows, so the user can pick the columns', () => {
        const result = parseExport('Site,Login,Secret\nexample.com,me,hunter2\n', 'mine.csv');
        expect(result.provider).toBeNull();
        expect(result.headers).toEqual(['Site', 'Login', 'Secret']);
        expect(result.rows).toEqual([{ Site: 'example.com', Login: 'me', Secret: 'hunter2' }]);
        expect(result.logins).toEqual([]);
    });

    it('a row shorter than the header still reads', () => {
        expect(parseExport('name,url,username,password,note\nx,https://x.com,u,p\n', 'a.csv').logins).toHaveLength(1);
    });
});

describe('applyColumnMap', () => {
    it('turns the picked columns into logins', () => {
        const { rows } = parseExport('Site,Login,Secret\nexample.com,me,hunter2\n', 'mine.csv');
        const { logins } = applyColumnMap(rows, { url: ['Site'], username: ['Login'], password: ['Secret'] });
        expect(logins).toEqual([{ title: 'example.com', url: 'example.com', username: 'me', password: 'hunter2', notes: '', isFavorite: false }]);
    });
});

describe('files it refuses, with a plain message and no file contents', () => {
    const code = (fn) => { try { fn(); } catch (e) { expect(e).toBeInstanceOf(ImportError); return e; } throw new Error('did not throw'); };

    it.each([
        ['too-large', () => parseExport('a,b\n1,2', 'a.csv', MAX_IMPORT_BYTES + 1)],
        ['empty', () => parseExport('  \n ', 'a.csv')],
        ['zip', () => parseExport('PK\u0003\u0004binary', 'export.1pux')],
        ['zip', () => parseExport('a,b\u0000c', 'a.csv')],
        ['encrypted', () => parseExport('{"encrypted":true,"data":"x"}', 'bw.json')],
        ['unreadable', () => parseExport('{', 'a.json')],
        ['unreadable', () => parseExport('{"hello":"world"}', 'a.json')],
        ['unreadable', () => parseExport('name,url,username,password\n', 'a.csv')]
    ])('%s', (expected, fn) => {
        expect(code(fn).code).toBe(expected);
    });

    it('checkSize refuses a file over the limit, from its size alone, and accepts one at the limit', () => {
        expect(code(() => checkSize(MAX_IMPORT_BYTES + 1)).code).toBe('too-large');
        expect(() => checkSize(MAX_IMPORT_BYTES)).not.toThrow();
    });

    it('refuses text that is not UTF-8 (a CSV saved in the Windows code page) and says how to save it', () => {
        const broken = `name,url,username,password\nx,https://x.com,u,caf${String.fromCharCode(0xFFFD)}1\n`;
        const e = code(() => parseExport(broken, 'a.csv'));
        expect(e.code).toBe('encoding');
        expect(e.message).toMatch(/UTF-8/);
    });

    it('a CSV whose first column merely starts with PK is not mistaken for a zip', () => {
        expect(parseExport('PKI,url,password\nx,y,z\n', 'a.csv').rows).toHaveLength(1);
    });

    it('error messages never contain the file text', () => {
        const secret = 'hunter2-marker';
        for (const text of [`{"encrypted":true,"x":"${secret}"`, `{"encrypted":true,"x":"${secret}"}`, `${secret}\u0000`, `PK\u0003\u0004${secret}`]) {
            let message = '';
            try { parseExport(text, 'a.json'); } catch (e) { message = e.message; }
            expect(message).not.toContain(secret);
        }
    });
});
