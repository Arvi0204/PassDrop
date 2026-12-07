// The vault as a CSV file in Bitwarden's import layout: Bitwarden reads it as "Bitwarden (csv)", and Dashlane's help page lists Bitwarden
// as an import source (untried). Proton Pass's Bitwarden source reads .json, so it may refuse this CSV. The header must match
// Bitwarden's exactly (it is case-sensitive), so there is no byte order mark in front of it.
// toCsv is pure; downloadCsv is the one part that touches the page.
// shortcut: cells are not guarded against spreadsheet formulas (a leading = + - @), because a quote added in front would change a
// password on its way back in; the file is the user's own, and the export dialog warns that it holds every password in plain text.
import displayTitle from './displayTitle.js';

const HEADER = ['folder', 'favorite', 'type', 'name', 'notes', 'fields', 'reprompt', 'login_uri', 'login_username', 'login_password', 'login_totp'];
// quoted when a parser could misread it: a comma, a quote, a line break, or a space at either end (a strict reader may trim it)
const cell = (value) => (/[",\r\n]|^ | $/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

/** decrypted logins -> CSV text, one row per login. A login with no title is named by its site, so the name is never blank. */
export function toCsv(logins) {
    const rows = logins.map((l) => ['', l.isFavorite ? '1' : '', 'login', displayTitle(l), l.notes, '', '0', l.url, l.username, l.password, '']);
    return `${[HEADER, ...rows].map((row) => row.map((v) => cell(v ?? '')).join(',')).join('\r\n')}\r\n`;
}

/** Saves text as a file through the browser's download, the way a link with a download name does. */
export function downloadCsv(text, filename) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: filename }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); // not at once: some browsers have not started the download yet
}
