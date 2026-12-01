// What each password manager's export looks like. A profile is data: the column names it needs (to be recognised) and which
// column holds what. Adding a provider means adding an entry here and a fixture file for it. The header lists below were
// written from memory of each provider's export; so far only Dashlane's has been checked against a real export.

/**
 * Profile = {
 *   id, label,
 *   headers: string[]            every one must be among the file's columns (lowercase); more headers = more specific
 *   test?: (headerSet) => bool   used instead of `headers` (the generic profile)
 *   fromJson?: (data) => Row[]|null   JSON exports: turn the parsed file into rows shaped like this provider's CSV
 *   map: ColumnMap, keep?: (row) => bool
 * }
 */

const isLogin = (row) => !row.type || row.type === 'login';

const BITWARDEN_TYPES = { 1: 'login', 2: 'note', 3: 'card', 4: 'identity' };

export const PROFILES = [
    {
        id: 'protonpass', label: 'Proton Pass',
        headers: ['name', 'url', 'email', 'username', 'password', 'vault'],
        map: { title: ['name'], url: ['url'], username: ['username', 'email'], password: ['password'], notes: ['note'] },
        keep: isLogin
    },
    {
        id: 'bitwarden', label: 'Bitwarden',
        headers: ['name', 'login_uri', 'login_username', 'login_password'],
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
        id: 'lastpass', label: 'LastPass',
        headers: ['url', 'username', 'password', 'extra', 'name', 'grouping'],
        map: { title: ['name'], url: ['url'], username: ['username'], password: ['password'], notes: ['extra'], isFavorite: ['fav'] },
        keep: (row) => row.url !== 'http://sn' // LastPass writes its secure notes with this placeholder address
    },
    {
        id: 'dashlane', label: 'Dashlane',
        headers: ['title', 'username', 'password', 'url', 'category'],
        map: { title: ['title'], url: ['url'], username: ['username', 'username2', 'username3'], password: ['password'], notes: ['note'] }
    },
    {
        id: 'safari', label: 'Safari / Passwords app',
        headers: ['title', 'url', 'username', 'password', 'otpauth'],
        map: { title: ['title'], url: ['url'], username: ['username'], password: ['password'], notes: ['notes'] }
    },
    {
        id: 'firefox', label: 'Firefox',
        headers: ['url', 'username', 'password', 'httprealm', 'formactionorigin'],
        map: { url: ['url'], username: ['username'], password: ['password'] } // no title: the site name stands in
    },
    {
        id: 'chrome', label: 'Chrome / Edge / Brave',
        headers: ['name', 'url', 'username', 'password'],
        map: { title: ['name'], url: ['url'], username: ['username'], password: ['password'], notes: ['note'] }
    },
    {
        // any other export with recognisable column names (1Password's CSV, KeePass, a spreadsheet of your own)
        id: 'generic', label: 'CSV file',
        headers: [],
        test: (set) => set.has('password') && ['url', 'title', 'name', 'username', 'login_uri'].some((h) => set.has(h)),
        map: {
            title: ['title', 'name'], url: ['url', 'login_uri', 'website', 'web site', 'site'],
            username: ['username', 'login', 'email', 'user', 'login_username'], password: ['password', 'login_password'],
            notes: ['notes', 'note', 'extra', 'comments'], isFavorite: ['favorite', 'fav']
        }
    }
];

const normalise = (h) => String(h).replace(/^\uFEFF/, '').trim().toLowerCase();

/** The best profile for these column names, or null when none fits (then the user picks the columns). */
export function detectProfile(headers) {
    const set = new Set(headers.map(normalise));
    let best = null;
    for (const p of PROFILES) {
        const fits = p.test ? p.test(set) : p.headers.every((h) => set.has(h));
        if (fits && (!best || p.headers.length > best.headers.length)) best = p;
    }
    return best;
}

/** For a parsed JSON file: the profile that understands it and its rows, or null. */
export function jsonProfile(data) {
    for (const profile of PROFILES) {
        const rows = profile.fromJson?.(data);
        if (rows) return { profile, rows };
    }
    return null;
}
