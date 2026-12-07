import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadCsv, toCsv } from './export.js';
import { parseCsv } from './import/csv.js';
import { parseExport } from './import/index.js';
import bitwardenFixture from './import/fixtures/bitwarden.csv?raw';

const HEADER = 'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp';
const login = (over) => ({ title: 'GitHub', url: 'https://github.com/login', username: 'octo', password: 'p4ss', notes: '', isFavorite: false, ...over });

describe('toCsv', () => {
    it("writes only Bitwarden's header for an empty vault", () => {
        expect(parseCsv(toCsv([]))).toEqual([parseCsv(bitwardenFixture)[0]]);
        expect(toCsv([]).startsWith(HEADER)).toBe(true); // so there is no byte order mark in front of it
    });

    it("writes one row per login in Bitwarden's columns", () => {
        const rows = parseCsv(toCsv([login({ isFavorite: true, password: 'p,a"ss' }), login({ title: 'Mail' })]));
        expect(rows[1]).toEqual(['', '1', 'login', 'GitHub', '', '', '0', 'https://github.com/login', 'octo', 'p,a"ss', '']);
        expect(rows[2][1]).toBe('');
        expect(rows).toHaveLength(3);
    });

    it('names an untitled login by its site, and never leaves the name blank', () => {
        const name = (over) => parseCsv(toCsv([login(over)]))[1][3];
        expect(name({ title: '', url: 'https://www.example.com/login' })).toBe('example.com');
        expect(name({ title: '', url: '' })).toBe('Untitled Account');
    });

    it('writes a login with no password as a row with an empty password cell', () => {
        const rows = parseCsv(toCsv([login({ password: '' })]));
        expect(rows[1][9]).toBe('');
        expect(rows[1][3]).toBe('GitHub');
    });

    it('quotes a cell with a comma, a quote, a line break, or a space at either end', () => {
        const text = toCsv([login({ title: 'a,b', password: ' spaced ', notes: 'one\ntwo' })]);
        expect(text).toContain('"a,b"');
        expect(text).toContain('" spaced "');
        expect(text).toContain('"one\ntwo"');
    });

    it('comes back through the Bitwarden importer as the same logins', () => {
        const logins = [
            login({ title: 'Formula', password: '=SUM(1,2)' }),
            login({ title: 'Dash', password: '-dash' }),
            login({ title: 'Quote', password: '"' }),
            login({ title: 'Newline', password: 'has\nnewline' }),
            login({ title: 'Spaces', password: ' spaces kept ', notes: 'a\nb', isFavorite: true }),
            login({ title: 'Café', username: 'zoë', url: 'https://cafe.example', password: '@plus+' })
        ];
        const back = parseExport(toCsv(logins), 'bitwarden', 'passdrop-logins.csv');
        expect(back.skipped).toEqual([]);
        expect(back.logins).toEqual(logins);
    });
});

describe('downloadCsv', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        delete URL.createObjectURL;
        delete URL.revokeObjectURL;
    });

    it('saves a text/csv Blob under the given name and frees the URL after a second', () => {
        vi.useFakeTimers();
        const blobs = [], names = [];
        URL.createObjectURL = vi.fn((blob) => { blobs.push(blob); return 'blob:test'; });
        URL.revokeObjectURL = vi.fn();
        vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { names.push(this.download); });

        downloadCsv('a,b', 'passdrop-logins.csv');

        expect(names).toEqual(['passdrop-logins.csv']);
        expect(blobs[0].type).toBe('text/csv;charset=utf-8');
        expect(URL.revokeObjectURL).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1000);
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
    });
});
