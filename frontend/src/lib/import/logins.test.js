import { describe, expect, it } from 'vitest';
import { dedupe, loginKey, rowsToLogins } from './logins.js';

const MAP = { title: ['name'], url: ['url'], username: ['username', 'email'], password: ['password'], notes: ['note'], isFavorite: ['fav'] };
const login = (o = {}) => ({ title: 'T', url: 'https://a.com', username: 'me', password: 'pw', notes: '', isFavorite: false, ...o });

describe('rowsToLogins', () => {
    it('maps by header name, ignoring case and spaces', () => {
        const { logins } = rowsToLogins([{ ' Name ': 'GitHub', URL: 'https://github.com', Username: 'me', PASSWORD: 'pw' }], MAP);
        expect(logins).toEqual([login({ title: 'GitHub', url: 'https://github.com' })]);
    });

    it('the first non-empty alias wins', () => {
        const { logins } = rowsToLogins([{ name: 'x', username: '', email: 'a@b.c', password: 'pw' }], MAP);
        expect(logins[0].username).toBe('a@b.c');
    });

    it('keeps a password with commas, quotes and surrounding spaces exactly', () => {
        const { logins } = rowsToLogins([{ name: 'x', username: 'u', password: '  a,"b"  ' }], MAP);
        expect(logins[0].password).toBe('  a,"b"  ');
    });

    it('title falls back to the hostname without www, then to the raw url, then to empty', () => {
        const row = (o) => rowsToLogins([{ username: 'u', password: 'p', ...o }], MAP).logins[0].title;
        expect(row({ url: 'https://www.github.com/login' })).toBe('github.com');
        expect(row({ url: 'github.com' })).toBe('github.com');
        expect(row({ url: 'My Bank' })).toBe('My Bank');
        expect(row({})).toBe('');
    });

    it('skips rows with no password as empty, and rows keep() rejects as not-a-login, with 1-based row numbers', () => {
        const rows = [{ name: 'a', username: 'u', password: 'p' }, { name: 'b', username: 'u', password: '' }, { name: 'c', password: 'p', type: 'card' }];
        const { logins, skipped } = rowsToLogins(rows, MAP, { keep: (r) => r.type !== 'card' });
        expect(logins).toHaveLength(1);
        expect(skipped).toEqual([{ row: 2, reason: 'empty' }, { row: 3, reason: 'not-a-login' }]);
    });

    it('keep() sees lowercase column names, so a file headed "Type" is filtered like one headed "type"', () => {
        const rows = [{ Type: 'note', Name: 'a', Password: 'p' }, { Type: 'login', Name: 'b', Password: 'p' }];
        const { logins, skipped } = rowsToLogins(rows, MAP, { keep: (r) => r.type === 'login' });
        expect(logins.map((l) => l.title)).toEqual(['b']);
        expect(skipped).toEqual([{ row: 1, reason: 'not-a-login' }]);
    });

    it('reads favorite flags', () => {
        const fav = (v) => rowsToLogins([{ username: 'u', password: 'p', fav: v }], MAP).logins[0].isFavorite;
        expect(['1', 'true', 'TRUE', 'yes'].map(fav)).toEqual([true, true, true, true]);
        expect(['', '0', 'false'].map(fav)).toEqual([false, false, false]);
    });

    it('trims blank lines around notes but keeps the lines inside', () => {
        const { logins } = rowsToLogins([{ username: 'u', password: 'p', note: '\n\nline 1\nline 2\n\n' }], MAP);
        expect(logins[0].notes).toBe('line 1\nline 2');
    });

    it('turns Windows line breaks in notes into plain ones', () => {
        expect(rowsToLogins([{ username: 'u', password: 'p', note: 'a\r\nb' }], MAP).logins[0].notes).toBe('a\nb');
    });
});

describe('dedupe', () => {
    it('drops matches in the vault and repeats inside the file, and counts them', () => {
        const existing = [login({ url: 'https://A.com/' })];
        const { fresh, duplicates } = dedupe([login(), login({ username: 'other' }), login({ username: 'other' })], existing);
        expect(fresh).toEqual([login({ username: 'other' })]);
        expect(duplicates).toBe(2);
    });

    it('keeps the same site and user with a different password', () => {
        expect(dedupe([login({ password: 'new' })], [login()]).fresh).toHaveLength(1);
    });

    it('does not mistake line breaks inside a username or password for the boundary between them', () => {
        const a = login({ username: 'me\nx', password: 'y' });
        const b = login({ username: 'me', password: 'x\ny' });
        expect(loginKey(a)).not.toBe(loginKey(b));
        expect(dedupe([a, b], []).fresh).toEqual([a, b]);
    });

    it('loginKey ignores url case and trailing slashes only', () => {
        expect(loginKey(login({ url: 'HTTPS://A.com//' }))).toBe(loginKey(login()));
        expect(loginKey(login({ username: 'ME' }))).not.toBe(loginKey(login()));
    });
});
