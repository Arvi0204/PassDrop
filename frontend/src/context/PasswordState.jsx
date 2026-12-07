import { useEffect, useState } from 'react';
import PasswordContext from "./passwordContext";
import toast from "react-hot-toast";
import authFetch from "../lib/authFetch";
import { getToken, getUserId, getVaultKey, hasVaultKey, subscribe } from "../lib/session";
import { decryptItem, encryptItem } from "../lib/vaultCrypto";

// What goes inside an encrypted login; the server only ever sees the encrypted blob
const FIELDS = ['title', 'url', 'username', 'password', 'notes', 'isFavorite'];
const plainOf = (item) => Object.fromEntries(FIELDS.filter((f) => item[f] !== undefined).map((f) => [f, item[f]]));
const NO_KEY = 'Your vault is locked. Unlock it and try again.';
// Import limits: a blob over MAX_BLOB is refused by the server (backend/utils/vaultFields.js); a request holds at most 100
// blobs (the server's cap) and about 500 KB, well inside the host's request limit.
const MAX_BLOB = 32768;
const BATCH_ITEMS = 100;
const BATCH_CHARS = 500000;

// A login from the server: decrypted, or { _id, unreadable } when its blob cannot be opened (so one bad item never hides the rest)
async function openItem(vaultKey, userId, record) {
    try {
        const { _id, createdAt, updatedAt } = record;
        return { ...(await decryptItem(vaultKey, record.blob, userId)), _id, createdAt, updatedAt };
    } catch {
        return { _id: record._id, unreadable: true };
    }
}

const PasswordState = (props) => {
    const host = import.meta.env.VITE_BACKEND;
    const [passwordArray, setPasswordArray] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    // locked = no vault key in this tab (a reopened tab, or after Lock). Nothing is fetched or shown until it is unlocked.
    const [locked, setLocked] = useState(!hasVaultKey());
    useEffect(() => subscribe(() => {
        const nowLocked = !hasVaultKey();
        setLocked(nowLocked);
        if (nowLocked) setPasswordArray([]);
    }), []);

    const headers = () => ({ 'Content-Type': 'application/json', 'auth-token': getToken() });

    // Every login from the server, decrypted with the given key
    const fetchItems = async (vaultKey, userId) => {
        const response = await authFetch(`${host}/api/passwords`, { method: 'GET', headers: headers() });

        if (!response.ok) {
            throw new Error('Failed to fetch passwords');
        }

        const json = await response.json();
        return Array.isArray(json) ? Promise.all(json.map((record) => openItem(vaultKey, userId, record))) : [];
    };

    // Fetch all credentials from backend and decrypt them. Resolves true only when the list was loaded and shown.
    const getPasswords = async () => {
        const vaultKey = await getVaultKey();
        if (!getToken() || !vaultKey) return false;
        const userId = getUserId();

        setIsLoading(true);
        try {
            const items = await fetchItems(vaultKey, userId);
            if (!hasVaultKey() || getUserId() !== userId) return false; // locked or signed out while it loaded: do not bring the logins back
            setPasswordArray(items);
            return true;
        } catch (error) {
            console.error("Fetch passwords error:", error.message);
            toast.error(error.message);
            return false;
        } finally {
            setIsLoading(false);
        }
    };

    // Add a credential (supports either individual args or a data object)
    const addPass = async (urlOrItem, username, password, title = '', notes = '', isFavorite = false) => {
        const payload = typeof urlOrItem === 'object'
            ? urlOrItem
            : { url: urlOrItem, username, password, title, notes, isFavorite };

        try {
            const vaultKey = await getVaultKey();
            if (!vaultKey) {
                toast.error(NO_KEY);
                return { success: false, error: NO_KEY };
            }
            const item = { title: '', url: '', username: '', password: '', notes: '', isFavorite: false, ...plainOf(payload) };
            const response = await authFetch(`${host}/api/passwords`, {
                method: 'POST',
                headers: headers(),
                body: JSON.stringify({ blob: await encryptItem(vaultKey, item, getUserId()) })
            });

            const saved = await response.json();
            if (response.ok && saved._id) {
                const savedItem = await openItem(vaultKey, getUserId(), saved);
                setPasswordArray(prevArray => [savedItem, ...prevArray]);
                return { success: true, item: savedItem };
            } else {
                const errorMsg = saved.error || saved.errors?.[0]?.msg || 'Failed to save password';
                toast.error(errorMsg);
                return { success: false, error: errorMsg };
            }
        } catch (error) {
            console.error("Add password error:", error.message);
            toast.error("Failed to connect to server");
            return { success: false, error: error.message };
        }
    };

    // Import: encrypt many logins here and save them in batches. A login whose blob would pass the server's size limit is
    // skipped and counted; a failed batch stops the import and the earlier batches stay saved (a retry skips them as
    // duplicates, see lib/import). Nothing about the logins ever goes into a message or a toast.
    const importLogins = async (logins, onProgress) => {
        // The account and the sign-in are noted before the key is loaded, so a change while it loads is noticed too.
        const userId = getUserId(), token = getToken();
        const vaultKey = await getVaultKey();
        if (!vaultKey) return { success: false, saved: 0, tooLarge: 0, error: NO_KEY };
        // The key, the account and the sign-in must stay the ones the import began with: a lock or a sign-in as someone else
        // in another tab ends it, so later batches are never sent under another account and nothing decrypted is shown
        // after the vault locked.
        const unchanged = () => hasVaultKey() && getUserId() === userId && getToken() === token;
        const CHANGED = 'the vault was locked or the account changed during the import';

        const batches = [];
        let batch = [], chars = 0, tooLarge = 0, total = 0;
        for (const login of logins) {
            const item = { title: '', url: '', username: '', password: '', notes: '', isFavorite: false, ...plainOf(login) };
            const blob = await encryptItem(vaultKey, item, userId);
            if (blob.length > MAX_BLOB) { tooLarge += 1; continue; }
            if (batch.length && (batch.length >= BATCH_ITEMS || chars + blob.length > BATCH_CHARS)) { batches.push(batch); batch = []; chars = 0; }
            batch.push(blob);
            chars += blob.length;
            total += 1;
        }
        if (batch.length) batches.push(batch);

        let saved = 0;
        for (const blobs of batches) {
            if (!unchanged()) return { success: false, saved, tooLarge, error: CHANGED };
            try {
                const response = await authFetch(`${host}/api/passwords/bulk`, { method: 'POST', headers: headers(), body: JSON.stringify({ blobs }) });
                const json = await response.json();
                if (!response.ok || !Array.isArray(json.items)) {
                    return { success: false, saved, tooLarge, error: json.error || json.errors?.[0]?.msg || 'Failed to import logins' };
                }
                const opened = await Promise.all(json.items.map((record) => openItem(vaultKey, userId, record)));
                // checked after decrypting, right before showing: this batch was saved for the account that started the
                // import, but a lock or a change of account while it was decrypted must not bring the logins back
                if (!unchanged()) return { success: false, saved: saved + blobs.length, tooLarge, error: CHANGED };
                setPasswordArray((prev) => [...opened, ...prev]);
                saved += blobs.length;
                onProgress?.(saved, total);
            } catch (error) {
                console.error('Import error:', error.message);
                return { success: false, saved, tooLarge, error: 'Failed to connect to server' };
            }
        }
        return { success: true, saved, tooLarge };
    };

    // Export: every login, decrypted with a key the caller already holds (the master password just opened it, so this works in
    // a locked tab too). Nothing is kept in state, and a list that did not load is an error, never an empty file.
    const exportLogins = async (vaultKey) => {
        try {
            return { success: true, items: await fetchItems(vaultKey, getUserId()) };
        } catch (error) {
            console.error('Export error:', error.message);
            return { success: false, error: 'We could not load your logins. Try again.' };
        }
    };

    // Edit an existing credential
    const editPass = async (id, urlOrUpdates, username, password, title, notes, isFavorite) => {
        let payload = {};
        if (typeof urlOrUpdates === 'object') {
            payload = urlOrUpdates;
        } else {
            payload = { url: urlOrUpdates, username, password };
            if (title !== undefined) payload.title = title;
            if (notes !== undefined) payload.notes = notes;
            if (isFavorite !== undefined) payload.isFavorite = isFavorite;
        }

        try {
            const vaultKey = await getVaultKey();
            const existing = passwordArray.find(pass => pass._id === id);
            if (!vaultKey || !existing || existing.unreadable) {
                toast.error(NO_KEY);
                return { success: false, error: NO_KEY };
            }
            // the whole login is encrypted again, so a partial update (like the favorite star) is merged into what is saved
            const merged = plainOf({ ...existing, ...plainOf(payload) });
            const response = await authFetch(`${host}/api/passwords/${id}`, {
                method: 'PUT',
                headers: headers(),
                body: JSON.stringify({ blob: await encryptItem(vaultKey, merged, getUserId()) })
            });

            const updated = await response.json();
            if (response.ok && updated._id) {
                const updatedItem = await openItem(vaultKey, getUserId(), updated);
                setPasswordArray(prevArray =>
                    prevArray.map(pass => (pass._id === id ? updatedItem : pass))
                );
                return { success: true, item: updatedItem };
            } else {
                const errorMsg = updated.error || updated.errors?.[0]?.msg || 'Failed to update credential';
                toast.error(errorMsg);
                return { success: false, error: errorMsg };
            }
        } catch (error) {
            console.error("Edit password error:", error.message);
            toast.error("Failed to connect to server");
            return { success: false, error: error.message };
        }
    };

    // Delete a single credential
    const deletePass = async (id) => {
        try {
            const response = await authFetch(`${host}/api/passwords/${id}`, {
                method: 'DELETE',
                headers: headers()
            });

            const json = await response.json();
            if (response.ok && json.success) {
                setPasswordArray(prevArray => prevArray.filter(pass => pass._id !== id));
                return { success: true };
            } else {
                toast.error(json.error || "Failed to delete item");
                return { success: false };
            }
        } catch (error) {
            console.error("Delete password error:", error.message);
            toast.error("Failed to connect to server");
            return { success: false };
        }
    };

    // Delete all credentials (the server wants the proof of the master password: see accountApi.reauthKey)
    const deleteAllPasswords = async (currentAuthKey) => {
        try {
            const response = await authFetch(`${host}/api/passwords`, {
                method: 'DELETE',
                headers: headers(),
                body: JSON.stringify({ currentAuthKey })
            });

            const json = await response.json();
            if (response.ok && json.success) {
                setPasswordArray([]);
                return { success: true, message: json.message };
            } else {
                toast.error(json.error || "Failed to delete passwords");
                return { success: false };
            }
        } catch (error) {
            console.error("Delete all passwords error:", error.message);
            toast.error("Failed to connect to server");
            return { success: false };
        }
    };

    return (
        <PasswordContext.Provider value={{
            passwordArray,
            setPasswordArray,
            isLoading,
            locked,
            getPasswords,
            addPass,
            importLogins,
            exportLogins,
            editPass,
            deletePass,
            deleteAllPasswords
        }}>
            {props.children}
        </PasswordContext.Provider>
    );
};

export default PasswordState;
