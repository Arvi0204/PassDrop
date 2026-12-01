// The import pipeline's front door: the text of an export file -> what was found in it. Nothing here touches the network
// or the vault; the caller previews the result and saves it.

import { parseCsv } from './csv.js';
import { rowsToLogins } from './logins.js';
import { detectProfile, jsonProfile } from './profiles.js';

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

// code: 'too-large' | 'empty' | 'zip' | 'encrypted' | 'encoding' | 'unreadable'. Messages are safe to show: they never quote the file.
export class ImportError extends Error {
    constructor(code, message) {
        super(message);
        this.name = 'ImportError';
        this.code = code;
    }
}

const fail = (code, message) => { throw new ImportError(code, message); };

const REPLACEMENT = String.fromCharCode(0xFFFD);

/** Refuses a file over the size limit. Call it with the file's size before reading the file into memory. */
export function checkSize(size) {
    if (size > MAX_IMPORT_BYTES) fail('too-large', 'That file is too large to import (the limit is 5 MB).');
}

const toResult = (profile, headers, rows) => {
    const base = { provider: profile ? { id: profile.id, label: profile.label } : null, headers, rows };
    return profile ? { ...base, ...rowsToLogins(rows, profile.map, { keep: profile.keep }) } : { ...base, logins: [], skipped: [] };
};

function fromJson(text) {
    let data;
    try {
        data = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
        return fail('unreadable', 'That file is not a valid JSON export.');
    }
    if (data && data.encrypted === true) return fail('encrypted', 'That export is encrypted. Export it again without encryption (for Bitwarden, choose ".json" and not ".json (Encrypted)").');
    const found = jsonProfile(data);
    if (!found) return fail('unreadable', 'We do not recognise that JSON export. Try exporting a CSV file instead.');
    return toResult(found.profile, Object.keys(found.rows[0] || {}), found.rows);
}

function fromCsv(text) {
    const [headers, ...cells] = parseCsv(text);
    if (!headers || cells.length === 0) return fail('unreadable', 'We could not find any logins in that file.');
    const rows = cells.map((c) => Object.fromEntries(headers.map((h, i) => [h, c[i] ?? ''])));
    return toResult(detectProfile(headers), headers, rows);
}

/**
 * Reads an export. `provider` is null when the columns are not recognised: `headers` and `rows` are then filled in so the
 * user can pick the columns (see applyColumnMap). Throws ImportError for a file it cannot use.
 */
export function parseExport(text, filename = '', size = text.length) {
    checkSize(size);
    if (!text.trim()) fail('empty', 'That file is empty.');
    // text that was not UTF-8 (Excel's default "CSV (Comma delimited)" is Windows-1252) decodes with replacement characters,
    // which would silently change passwords, so refuse it
    if (text.includes(REPLACEMENT)) fail('encoding', 'That file is not saved as UTF-8, so some characters would come out wrong. In Excel choose Save As, then "CSV UTF-8 (Comma delimited)", and try again.');
    if (text.startsWith('PK\u0003\u0004') || text.includes('\u0000')) fail('zip', 'That looks like a compressed or binary file. Export your logins as CSV instead (for 1Password, choose CSV and not 1PUX).');
    return /\.json$/i.test(filename) || /^\s*[[{]/.test(text) ? fromJson(text) : fromCsv(text);
}

/** The manual route: rows plus the columns the user picked -> logins. */
export const applyColumnMap = (rows, map) => rowsToLogins(rows, map);
