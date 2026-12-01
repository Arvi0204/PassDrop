// Turns the rows of an export (objects keyed by the file's column names) into PassHaven logins. Pure functions, no I/O.

const key = (s) => String(s ?? '').trim().toLowerCase();

// first non-empty value among the named columns (names compared without case or surrounding spaces)
const pick = (lower, names = []) => {
    for (const name of names) if (lower[key(name)]) return lower[key(name)];
    return '';
};

const hostnameOf = (url) => {
    try {
        return new URL(url.includes('://') ? url : `https://${url}`).hostname.replace(/^www\./, '');
    } catch {
        return '';
    }
};

const TRUE = new Set(['1', 'true', 'yes']);

/**
 * rows + column map -> { logins, skipped }. A row is skipped as 'not-a-login' when opts.keep rejects it (a card, a note),
 * and as 'empty' when it has no password (nothing to store). `row` in a skip is the 1-based data-row number.
 */
export function rowsToLogins(rows, map, opts = {}) {
    const logins = [], skipped = [];
    rows.forEach((row, i) => {
        const lower = Object.fromEntries(Object.entries(row).map(([k, v]) => [key(k), v ?? '']));
        if (opts.keep && !opts.keep(lower)) return skipped.push({ row: i + 1, reason: 'not-a-login' }); // keep() sees lowercase column names
        const url = pick(lower, map.url).trim();
        const password = pick(lower, map.password); // never trimmed: spaces are part of a password
        if (!password) return skipped.push({ row: i + 1, reason: 'empty' });
        logins.push({
            title: pick(lower, map.title).trim() || hostnameOf(url) || url,
            url,
            username: pick(lower, map.username).trim(),
            password,
            notes: pick(lower, map.notes).replace(/\r\n?/g, '\n').replace(/^(?:[ \t]*\n)+/, '').replace(/(?:\n[ \t]*)+$/, ''),
            isFavorite: TRUE.has(key(pick(lower, map.isFavorite)))
        });
    });
    return { logins, skipped };
}

/**
 * Two logins are the same when site, username and password match (the site ignoring case and trailing slashes). The three
 * are serialised as a JSON array, so a line break inside a username or password cannot blur where one ends and the next begins.
 */
export const loginKey = (l) => JSON.stringify([l.url.trim().toLowerCase().replace(/\/+$/, ''), l.username, l.password]);

/** Drops logins already in `existing` or repeated earlier in `logins`. */
export function dedupe(logins, existing) {
    const seen = new Set(existing.map(loginKey));
    const fresh = [];
    for (const l of logins) {
        const k = loginKey(l);
        if (!seen.has(k)) { seen.add(k); fresh.push(l); }
    }
    return { fresh, duplicates: logins.length - fresh.length };
}
