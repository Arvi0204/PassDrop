import { describe, expect, it } from 'vitest';
import { checkSize, ImportError, MAX_IMPORT_BYTES, parseExport } from './index.js';
import chrome from './fixtures/chrome.csv?raw';
import firefox from './fixtures/firefox.csv?raw';
import safari from './fixtures/safari.csv?raw';
import bitwardenCsv from './fixtures/bitwarden.csv?raw';
import bitwardenJson from './fixtures/bitwarden.json?raw';
import lastpass from './fixtures/lastpass.csv?raw';
import dashlane from './fixtures/dashlane.csv?raw';
import proton from './fixtures/protonpass.csv?raw';
import onepassword from './fixtures/onepassword.csv?raw';
import generic from './fixtures/generic.csv?raw';

const refused = (fn) => { try { fn(); } catch (e) { expect(e).toBeInstanceOf(ImportError); return e; } throw new Error('did not throw'); };

describe('parseExport reads a file as the provider the user chose', () => {
    it.each([
        ['chrome', chrome, 'chrome.csv', 4], ['firefox', firefox, 'firefox.csv', 3], ['safari', safari, 'safari.csv', 4],
        ['bitwarden', bitwardenCsv, 'bitwarden.csv', 4], ['bitwarden', bitwardenJson, 'bitwarden.json', 4],
        ['lastpass', lastpass, 'lastpass.csv', 4], ['dashlane', dashlane, 'credentials.csv', 4],
        ['protonpass', proton, 'protonpass.csv', 4], ['onepassword', onepassword, '1password.csv', 4], ['other', generic, 'mine.csv', 4]
    ])('%s: %s', (id, text, name, count) => {
        const result = parseExport(text, id, name);
        expect(result.provider.id).toBe(id);
        expect(result.logins).toHaveLength(count);
    });

    it('a row shorter than the header still reads', () => {
        expect(parseExport('name,url,username,password,note\nx,https://x.com,u,p\n', 'chrome', 'a.csv').logins).toHaveLength(1);
    });

    it('says the file does not look like the chosen provider, instead of guessing', () => {
        const e = refused(() => parseExport(bitwardenCsv, 'firefox', 'a.csv'));
        expect(e.code).toBe('wrong-provider');
        expect(e.message).toMatch(/does not look like a Firefox export/);
    });

    it('a JSON file is refused for a provider that exports CSV, and read for Bitwarden', () => {
        const e = refused(() => parseExport(bitwardenJson, 'chrome', 'a.json'));
        expect(e.code).toBe('wrong-provider');
        expect(e.message).toMatch(/CSV/);
        expect(refused(() => parseExport('{"hello":"world"}', 'bitwarden', 'a.json')).code).toBe('wrong-provider');
    });

    it('refuses a provider that is not in the list', () => {
        expect(refused(() => parseExport(chrome, 'nope', 'a.csv')).code).toBe('unreadable');
    });
});

describe('files it refuses, with a plain message and no file contents', () => {
    it.each([
        ['too-large', () => parseExport('a,b\n1,2', 'chrome', 'a.csv', MAX_IMPORT_BYTES + 1)],
        ['empty', () => parseExport('  \n ', 'chrome', 'a.csv')],
        ['zip', () => parseExport('PK\u0003\u0004binary', 'dashlane', 'export.zip')],
        ['zip', () => parseExport('a,b\u0000c', 'chrome', 'a.csv')],
        ['encrypted', () => parseExport('{"encrypted":true,"data":"x"}', 'bitwarden', 'bw.json')],
        ['unreadable', () => parseExport('{', 'bitwarden', 'a.json')],
        ['unreadable', () => parseExport('name,url,username,password\n', 'chrome', 'a.csv')]
    ])('%s', (expected, fn) => {
        expect(refused(fn).code).toBe(expected);
    });

    it('the zip message tells the user to unzip and choose the CSV', () => {
        expect(refused(() => parseExport('PK\u0003\u0004binary', 'dashlane', 'export.zip')).message).toMatch(/unzip/i);
    });

    it('checkSize refuses a file over the limit, from its size alone, and accepts one at the limit', () => {
        expect(refused(() => checkSize(MAX_IMPORT_BYTES + 1)).code).toBe('too-large');
        expect(() => checkSize(MAX_IMPORT_BYTES)).not.toThrow();
    });

    it('refuses text that is not UTF-8 (a CSV saved in the Windows code page) and says how to save it', () => {
        const broken = `name,url,username,password\nx,https://x.com,u,caf${String.fromCharCode(0xFFFD)}1\n`;
        const e = refused(() => parseExport(broken, 'chrome', 'a.csv'));
        expect(e.code).toBe('encoding');
        expect(e.message).toMatch(/UTF-8/);
    });

    it('a CSV whose first column merely starts with PK is not mistaken for a zip', () => {
        const result = parseExport('PKI,url,password\nx,https://y.com,z\n', 'other', 'a.csv');
        expect(result.logins).toHaveLength(1);
    });

    it('error messages never contain the file text', () => {
        const secret = 'hunter2-marker';
        const cases = [
            [`{"encrypted":true,"x":"${secret}"`, 'bitwarden', 'a.json'],
            [`{"encrypted":true,"x":"${secret}"}`, 'bitwarden', 'a.json'],
            [`${secret}\u0000`, 'chrome', 'a.csv'],
            [`PK\u0003\u0004${secret}`, 'dashlane', 'a.zip'],
            [`unrelated,columns\n${secret},${secret}\n`, 'chrome', 'a.csv']
        ];
        for (const [text, id, name] of cases) {
            let message = '';
            try { parseExport(text, id, name); } catch (e) { message = e.message; }
            expect(message).not.toContain(secret);
        }
    });
});
