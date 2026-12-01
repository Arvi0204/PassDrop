// What each password manager's export looks like, and how to make one. The user picks the provider in the dialog, and its
// profile says which column holds what. Adding a provider means adding an entry here and a fixture file for it. The column
// names come from the providers' help pages and sample files where we found them, and from memory otherwise; so far real
// exports from Dashlane, Bitwarden, Proton Pass and Brave (the Chrome / Edge / Brave profile) have been tried, and the
// others have not. Several names are tried for each field, so a small difference in a column name still reads.
//
// Profile = {
//   id, label,
//   howTo: string                       the export steps shown to the user
//   map: { title, url, username, password, notes, isFavorite }   column names to try for each field, in order
//   keep?: (row) => bool                false for a row that is not a login (row keys are lowercase)
//   fromJson?: (data) => Row[] | null   for a JSON export: rows shaped like this provider's CSV, or null if not its JSON
// }

const isLogin = (row) => !row.type || row.type === 'login';
const BITWARDEN_TYPES = { 1: 'login', 2: 'note', 3: 'card', 4: 'identity' };

export const PROFILES = [
    {
        id: 'onepassword', label: '1Password',
        howTo: 'Export your logins from the 1Password app as a CSV file (not 1PUX).',
        map: { title: ['title'], url: ['url', 'website'], username: ['username'], password: ['password'], notes: ['notes'], isFavorite: ['favorite'] },
        keep: (row) => !['true', '1', 'yes'].includes(String(row.archived ?? '').toLowerCase()) // archived items stay out
    },
    {
        id: 'bitwarden', label: 'Bitwarden',
        howTo: 'In the Bitwarden web vault choose Tools, then Export vault, pick .csv (or .json, not the encrypted kind) and save the file.',
        map: { title: ['name'], url: ['login_uri'], username: ['login_username'], password: ['login_password'], notes: ['notes'], isFavorite: ['favorite'] },
        keep: isLogin,
        // the JSON export lists items with a type and a nested login: flatten each into a row shaped like the CSV
        fromJson: (data) => {
            if (!data || !Array.isArray(data.items)) return null;
            return data.items.map((item) => ({
                type: BITWARDEN_TYPES[item?.type] || 'other',
                name: item?.name ?? '',
                notes: item?.notes ?? '',
                favorite: item?.favorite ? '1' : '',
                login_uri: item?.login?.uris?.[0]?.uri ?? '',
                login_username: item?.login?.username ?? '',
                login_password: item?.login?.password ?? ''
            }));
        }
    },
    {
        id: 'chrome', label: 'Chrome / Edge / Brave',
        howTo: 'Open your browser\'s password manager settings, choose Export passwords and save the CSV file.',
        map: { title: ['name'], url: ['url'], username: ['username'], password: ['password'], notes: ['note'] }
    },
    {
        id: 'dashlane', label: 'Dashlane',
        howTo: 'In the Dashlane web app choose Settings, then Export data, then Export to CSV. You get a zip file: unzip it and choose the file called credentials.csv.',
        map: { title: ['title'], url: ['url'], username: ['username', 'username2', 'username3'], password: ['password'], notes: ['note'] }
    },
    {
        id: 'firefox', label: 'Firefox',
        howTo: 'Open about:logins, click the menu (three dots) at the top right, choose Export Logins and save the CSV file.',
        map: { url: ['url'], username: ['username'], password: ['password'] } // no title: the site name stands in
    },
    {
        id: 'lastpass', label: 'LastPass',
        howTo: 'In the LastPass browser extension open the Account tab, then Fix a problem yourself, then Export vault items, then Export data for use anywhere.',
        map: { title: ['name'], url: ['url'], username: ['username'], password: ['password'], notes: ['extra'], isFavorite: ['fav'] },
        keep: (row) => row.url !== 'http://sn' // LastPass writes its secure notes with this placeholder address
    },
    {
        id: 'protonpass', label: 'Proton Pass',
        howTo: 'In Proton Pass open Settings, then Export, choose CSV and confirm with your password.',
        map: { title: ['name'], url: ['url'], username: ['username', 'email'], password: ['password'], notes: ['note'] },
        keep: isLogin
    },
    {
        id: 'safari', label: 'Safari / Passwords app',
        howTo: 'In the Passwords app on a Mac use the File menu and choose Export All Passwords, then save the CSV file.',
        map: { title: ['title'], url: ['url'], username: ['username'], password: ['password'], notes: ['notes'] }
    },
    {
        // any other export with recognisable column names (KeePass, a spreadsheet of your own)
        id: 'other', label: 'Another CSV file',
        howTo: 'Use a CSV file with a header row and columns named like title, url (or website), username and password.',
        map: {
            title: ['title', 'name'], url: ['url', 'login_uri', 'website', 'web site', 'site'],
            username: ['username', 'login', 'email', 'user', 'login_username'], password: ['password', 'login_password'],
            notes: ['notes', 'note', 'extra', 'comments'], isFavorite: ['favorite', 'fav']
        }
    }
];

const normalise = (h) => String(h).replace(/^\uFEFF/, '').trim().toLowerCase();

/** Does a file with these column names look like an export for this profile? It needs a password column and a column to name the login by. */
export function fits(profile, headers) {
    const have = new Set(headers.map(normalise));
    const has = (field) => (profile.map[field] || []).some((name) => have.has(name));
    return has('password') && (has('url') || has('title') || has('username'));
}
