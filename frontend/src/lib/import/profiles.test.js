import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv.js';
import { rowsToLogins } from './logins.js';
import { fits, PROFILES } from './profiles.js';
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

const profile = (id) => PROFILES.find((p) => p.id === id);
const tableOf = (text) => {
    const [headers, ...cells] = parseCsv(text);
    return { headers, rows: cells.map((c) => Object.fromEntries(headers.map((h, i) => [h, c[i] ?? '']))) };
};
const run = (p, rows) => rowsToLogins(rows, p.map, { keep: p.keep });
const tuples = (logins) => logins.map((l) => [l.title, l.url, l.username, l.password, l.notes]);

const GITHUB = ['GitHub', 'https://github.com/login', 'octo', 'p,a"ss', ''];
const MAIL = ['Mail', 'https://mail.example.com', 'me@example.com', ' spaced pw ', 'line one\nline two'];
const NO_URL = ['NoUrl', '', 'bob', 'pw3', ''];
const NO_USER = ['NoUser', 'https://nouser.example', '', 'pw4', ''];
const ALL = [GITHUB, MAIL, NO_URL, NO_USER];

describe('the provider list the dialog shows', () => {
    it('gives every provider a unique id, a name and export steps, with the generic CSV last', () => {
        expect(new Set(PROFILES.map((p) => p.id)).size).toBe(PROFILES.length);
        for (const p of PROFILES) {
            expect(p.label, p.id).toBeTruthy();
            expect(p.howTo, p.id).toBeTruthy();
        }
        expect(PROFILES.at(-1).id).toBe('other');
    });

    it('tells Dashlane users about the zip and the file to choose', () => {
        expect(profile('dashlane').howTo).toMatch(/zip/i);
        expect(profile('dashlane').howTo).toMatch(/credentials\.csv/);
    });
});

describe('each provider reads its own export exactly', () => {
    // [provider id, file, expected logins, rows skipped as not-a-login]
    it.each([
        ['chrome', chrome, ALL, 0],
        ['safari', safari, ALL, 0],
        ['bitwarden', bitwardenCsv, ALL, 1],
        ['lastpass', lastpass, ALL, 1],
        ['dashlane', dashlane, ALL, 0],
        ['protonpass', proton, ALL, 1],
        ['onepassword', onepassword, ALL, 1],
        ['other', generic, ALL, 0],
        // Firefox has no title column (the site name stands in) and no notes
        ['firefox', firefox, [
            ['github.com', 'https://github.com', 'octo', 'p,a"ss', ''],
            ['mail.example.com', 'https://mail.example.com', 'me@example.com', ' spaced pw ', ''],
            ['nouser.example', 'https://nouser.example', '', 'pw4', '']
        ], 0]
    ])('%s', (id, text, expected, notLogins) => {
        const { headers, rows } = tableOf(text);
        expect(fits(profile(id), headers)).toBe(true);
        const { logins, skipped } = run(profile(id), rows);
        expect(tuples(logins)).toEqual(expected);
        expect(skipped.filter((s) => s.reason === 'not-a-login')).toHaveLength(notLogins);
        expect(skipped.filter((s) => s.reason === 'empty')).toHaveLength(0);
    });

    it('1Password: favorites are kept and an archived item is left out', () => {
        const { logins } = run(profile('onepassword'), tableOf(onepassword).rows);
        expect(logins.map((l) => l.isFavorite)).toEqual([true, false, false, false]);
        expect(logins.map((l) => l.title)).not.toContain('Old');
    });

    it('Proton Pass uses the email when there is no username', () => {
        const { logins } = run(profile('protonpass'), tableOf(proton).rows);
        expect(logins.map((l) => l.username)).toEqual(['octo', 'me@example.com', 'bob', '']);
    });

    it('LastPass reads the extra column as notes and fav as the favorite flag', () => {
        const { logins } = run(profile('lastpass'), tableOf(lastpass).rows);
        expect(logins[1].notes).toBe('line one\nline two');
        expect(logins.map((l) => l.isFavorite)).toEqual([true, false, false, false]);
    });
});

describe('Bitwarden JSON', () => {
    const rows = profile('bitwarden').fromJson(JSON.parse(bitwardenJson));

    it('gives the same logins as the CSV; notes and cards are skipped', () => {
        const { logins, skipped } = run(profile('bitwarden'), rows);
        expect(tuples(logins)).toEqual(ALL);
        expect(skipped).toEqual([{ row: 5, reason: 'not-a-login' }, { row: 6, reason: 'not-a-login' }]);
    });

    it('keeps the favorite flag, from the CSV and from the JSON', () => {
        const fromCsv = run(profile('bitwarden'), tableOf(bitwardenCsv).rows).logins.map((l) => l.isFavorite);
        const fromJson = run(profile('bitwarden'), rows).logins.map((l) => l.isFavorite);
        expect(fromCsv).toEqual([true, false, false, false]);
        expect(fromJson).toEqual(fromCsv);
    });

    it('does not claim JSON it does not know, and only Bitwarden reads JSON', () => {
        expect(profile('bitwarden').fromJson({ hello: 'world' })).toBeNull();
        expect(profile('bitwarden').fromJson([1, 2])).toBeNull();
        expect(profile('bitwarden').fromJson(null)).toBeNull();
        expect(PROFILES.filter((p) => p.fromJson).map((p) => p.id)).toEqual(['bitwarden']);
    });
});

describe('fits', () => {
    it('still fits a header row that starts with a BOM, in any case', () => {
        expect(fits(profile('chrome'), ['\uFEFFName', 'URL', 'Username', 'Password'])).toBe(true);
    });

    it('does not fit a file from another provider whose columns are named differently', () => {
        expect(fits(profile('firefox'), tableOf(bitwardenCsv).headers)).toBe(false);
        expect(fits(profile('bitwarden'), tableOf(chrome).headers)).toBe(false);
        expect(fits(profile('chrome'), ['foo', 'bar'])).toBe(false);
        expect(fits(profile('chrome'), [])).toBe(false);
    });

    it('needs a password column and something to name the login by', () => {
        expect(fits(profile('other'), ['url', 'username'])).toBe(false); // no password column
        expect(fits(profile('other'), ['password', 'notes'])).toBe(false); // nothing to name it by
        expect(fits(profile('other'), ['Website', 'Login', 'Password'])).toBe(true);
    });
});
