// The import pipeline's front door: the text of an export file and the provider the user chose -> the logins in it. Nothing here
// touches the network or the vault; the caller previews the result and saves it.

import { parseCsv } from './csv.js';
import { rowsToLogins } from './logins.js';
import { fits, PROFILES } from './profiles.js';

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

// code: 'too-large' | 'empty' | 'zip' | 'encrypted' | 'encoding' | 'wrong-provider' | 'unreadable'.
// Messages are safe to show: they never quote the file.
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

const wrongProvider = (profile) =>
    fail('wrong-provider', `That does not look like a ${profile.label} export. Check that you chose the right provider and the file with your passwords in it.`);

const toResult = (profile, rows) => ({ provider: { id: profile.id, label: profile.label }, rows, ...rowsToLogins(rows, profile.map, { keep: profile.keep }) });

function fromJson(text, profile) {
    let data;
    try {
        data = JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
        return fail('unreadable', 'That file is not a valid JSON export.');
    }
    if (data && data.encrypted === true) return fail('encrypted', 'That export is encrypted. Export it again without encryption (for Bitwarden, choose ".json" and not ".json (Encrypted)").');
    if (!profile.fromJson) return fail('wrong-provider', `That is a JSON file, but ${profile.label} exports are CSV files. Export a CSV file instead.`);
    const rows = profile.fromJson(data);
    return rows ? toResult(profile, rows) : wrongProvider(profile);
}

function fromCsv(text, profile) {
    const [headers, ...cells] = parseCsv(text);
    if (!headers || cells.length === 0) return fail('unreadable', 'We could not find any logins in that file.');
    if (!fits(profile, headers)) return wrongProvider(profile);
    return toResult(profile, cells.map((c) => Object.fromEntries(headers.map((h, i) => [h, c[i] ?? '']))));
}

/**
 * Reads an export as the chosen provider's (an id from PROFILES). Throws ImportError for a file it cannot use, including one
 * that does not look like that provider's export.
 */
export function parseExport(text, providerId, filename = '', size = text.length) {
    const profile = PROFILES.find((p) => p.id === providerId);
    if (!profile) fail('unreadable', 'Choose where your logins are coming from first.');
    checkSize(size);
    if (!text.trim()) fail('empty', 'That file is empty.');
    // text that was not UTF-8 (Excel's default "CSV (Comma delimited)" is Windows-1252) decodes with replacement characters,
    // which would silently change passwords, so refuse it
    if (text.includes(REPLACEMENT)) fail('encoding', 'That file is not saved as UTF-8, so some characters would come out wrong. In Excel choose Save As, then "CSV UTF-8 (Comma delimited)", and try again.');
    if (text.startsWith('PK\u0003\u0004') || text.includes('\u0000')) fail('zip', 'That looks like a zip or other binary file. If your export came as a zip, unzip it and choose the CSV file with your passwords in it (for 1Password, choose CSV and not 1PUX).');
    return /\.json$/i.test(filename) || /^\s*[[{]/.test(text) ? fromJson(text, profile) : fromCsv(text, profile);
}
