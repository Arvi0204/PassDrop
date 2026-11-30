import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv.js';
import { rowsToLogins } from './logins.js';
import { detectProfile, jsonProfile } from './profiles.js';
import chrome from './fixtures/chrome.csv?raw';
import firefox from './fixtures/firefox.csv?raw';
import safari from './fixtures/safari.csv?raw';
import bitwardenCsv from './fixtures/bitwarden.csv?raw';
import bitwardenJson from './fixtures/bitwarden.json?raw';
import lastpass from './fixtures/lastpass.csv?raw';
import dashlane from './fixtures/dashlane.csv?raw';
import proton from './fixtures/protonpass.csv?raw';
import generic from './fixtures/generic.csv?raw';

const tableOf = (text) => {
    const [headers, ...cells] = parseCsv(text);
    return { headers, rows: cells.map((c) => Object.fromEntries(headers.map((h, i) => [h, c[i] ?? '']))) };
};
const run = (profile, rows) => rowsToLogins(rows, profile.map, { keep: profile.keep });
const tuples = (logins) => logins.map((l) => [l.title, l.url, l.username, l.password, l.notes]);

const GITHUB = ['GitHub', 'https://github.com/login', 'octo', 'p,a"ss', ''];
const MAIL = ['Mail', 'https://mail.example.com', 'me@example.com', ' spaced pw ', 'line one\nline two'];
const NO_URL = ['NoUrl', '', 'bob', 'pw3', ''];
const NO_USER = ['NoUser', 'https://nouser.example', '', 'pw4', ''];
const ALL = [GITHUB, MAIL, NO_URL, NO_USER];

const CSV_CASES = [
    ['chrome', chrome, ALL, 0],
    ['safari', safari, ALL, 0],
    ['bitwarden', bitwardenCsv, ALL, 1],
    ['lastpass', lastpass, ALL, 1],
    ['dashlane', dashlane, ALL, 0],
    ['protonpass', proton, ALL, 1],
    ['generic', generic, ALL, 0],
    // Firefox has no title column (the site name stands in) and no notes
    ['firefox', firefox, [
        ['github.com', 'https://github.com', 'octo', 'p,a"ss', ''],
        ['mail.example.com', 'https://mail.example.com', 'me@example.com', ' spaced pw ', ''],
        ['nouser.example', 'https://nouser.example', '', 'pw4', '']
    ], 0]
];

describe('every provider file is detected and read exactly', () => {
    it.each(CSV_CASES)('%s', (id, text, expected, notLogins) => {
        const { headers, rows } = tableOf(text);
        const profile = detectProfile(headers);
        expect(profile?.id).toBe(id);
        const { logins, skipped } = run(profile, rows);
        expect(tuples(logins)).toEqual(expected);
        expect(skipped.filter((s) => s.reason === 'not-a-login')).toHaveLength(notLogins);
        expect(skipped.filter((s) => s.reason === 'empty')).toHaveLength(0);
    });
});

describe('Bitwarden JSON', () => {
    const found = jsonProfile(JSON.parse(bitwardenJson));

    it('is recognised as Bitwarden and gives the same logins as the CSV; notes and cards are skipped', () => {
        expect(found.profile.id).toBe('bitwarden');
        const { logins, skipped } = run(found.profile, found.rows);
        expect(tuples(logins)).toEqual(ALL);
        expect(skipped).toEqual([{ row: 5, reason: 'not-a-login' }, { row: 6, reason: 'not-a-login' }]);
    });

    it('keeps the favorite flag, from the CSV and from the JSON', () => {
        const csv = tableOf(bitwardenCsv);
        const fromCsv = run(detectProfile(csv.headers), csv.rows).logins.map((l) => l.isFavorite);
        const fromJson = run(found.profile, found.rows).logins.map((l) => l.isFavorite);
        expect(fromCsv).toEqual([true, false, false, false]);
        expect(fromJson).toEqual(fromCsv);
    });

    it('is not claimed for JSON it does not know', () => {
        expect(jsonProfile({ hello: 'world' })).toBeNull();
        expect(jsonProfile([1, 2])).toBeNull();
        expect(jsonProfile(null)).toBeNull();
    });
});

describe('detectProfile', () => {
    it('still detects a header row that starts with a BOM, in any case', () => {
        expect(detectProfile(['\uFEFFName', 'URL', 'Username', 'Password'])?.id).toBe('chrome');
    });

    it('a more specific profile beats a broader one', () => {
        expect(detectProfile(tableOf(proton).headers).id).toBe('protonpass');
        expect(detectProfile(tableOf(chrome).headers).id).toBe('chrome');
        expect(detectProfile(tableOf(generic).headers).id).toBe('generic');
    });

    it('Proton Pass uses the email when there is no username', () => {
        const { rows } = tableOf(proton);
        const { logins } = run(detectProfile(tableOf(proton).headers), rows);
        expect(logins.map((l) => l.username)).toEqual(['octo', 'me@example.com', 'bob', '']);
    });

    it('unknown headers detect nothing', () => {
        expect(detectProfile(['foo', 'bar'])).toBeNull();
        expect(detectProfile([])).toBeNull();
        expect(detectProfile(['url', 'username'])).toBeNull(); // no password column
    });
});
