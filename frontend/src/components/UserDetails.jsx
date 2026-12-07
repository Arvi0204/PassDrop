import { useState, useEffect, useRef, useContext } from 'react';
import { Eye, EyeOff, User, Mail, Calendar, KeyRound, AlertTriangle, Trash2, ShieldAlert } from 'lucide-react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import ConfirmationModal from './ConfirmationModal';
import authFetch from '../lib/authFetch';
import Reveal from './common/Reveal';
import PasswordStrength from './Vault/PasswordStrength';
import IconSwap from './common/IconSwap';
import { ErrorLine, useShake } from './common/FormError';
import { motion, AnimatePresence } from 'framer-motion';
import { MIN_PASSWORD_LENGTH, TOO_SHORT_MESSAGE } from '../lib/passwordStrength';
import { changePassword, reauthKey, regenerateRecoveryKey, unlock } from '../lib/accountApi';
import RecoveryKey from './RecoveryKey';
import ExportSection from './ExportSection';
import passwordContext from '../context/passwordContext';
import { downloadCsv, toCsv } from '../lib/export';
import { clearPendingRecoveryKey, getPendingRecoveryKey, getToken, getUserId, getVaultKey, saveSignIn, setPendingRecoveryKey as holdRecoveryKey, signOut } from '../lib/session';

const plural = (n) => `${n} login${n === 1 ? '' : 's'}`;

function Chip({ icon: Icon, children }) {
    return (
        <span className="inline-flex items-center gap-1.5 max-w-full text-xs text-[#0c1820] bg-[#d0e4ee] border border-[#b8d6e5] rounded-full px-2.5 py-1">
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{children}</span>
        </span>
    );
}

export default function UserDetails() {
    const [user, setUser] = useState({
        username: "",
        email: "",
        createdAt: "",
        lastLogin: ""
    });
    const host = import.meta.env.VITE_BACKEND;
    const { exportLogins } = useContext(passwordContext);
    const [updatedPassword, setUpdatedPassword] = useState({ currentPassword: "", newPassword: "", confirmNewPassword: "" });
    const [showPassword, setShowPassword] = useState(false);
    const [passwordError, setPasswordError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [saveState, setSaveState] = useState('idle'); // idle | saving | done
    const confirmRef = useRef(null);
    const doneTimer = useRef(null);
    const { controls: confirmShake, shake } = useShake();
    const [modalState, setModalState] = useState({ isOpen: false, message: "", action: null, title: undefined, confirmText: "Yes, I'm sure" });
    const [confirmPassword, setConfirmPassword] = useState('');
    const token = getToken();
    const navigate = useNavigate();
    // the recovery key made at sign-up, shown here once (see lib/session.js)
    const [pendingRecoveryKey, setPendingRecoveryKey] = useState(getPendingRecoveryKey);

    useEffect(() => () => clearTimeout(doneTimer.current), []);

    useEffect(() => {
        if (!token) {
            navigate('/login');
        } else {
            fetchUserDetails();
        }
    }, [token]);

    const fetchUserDetails = async () => {
        try {
            const response = await authFetch(`${host}/api/auth/me`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                    'auth-token': token
                }
            });
            if (!response.ok) throw new Error('Failed to fetch user details');
            setUser(await response.json());
        } catch {
            toast.error("Failed to fetch user details");
        }
    };

    const onChange = (e) => {
        setUpdatedPassword({ ...updatedPassword, [e.target.name]: e.target.value });
        if (passwordError) setPasswordError('');
    };

    const handleChangePassword = async (e) => {
        e.preventDefault();
        if (updatedPassword.newPassword.length < MIN_PASSWORD_LENGTH) {
            setPasswordError(TOO_SHORT_MESSAGE);
            return;
        }
        if (updatedPassword.newPassword !== updatedPassword.confirmNewPassword) {
            setPasswordError("Passwords do not match");
            shake();
            confirmRef.current?.focus();
            return;
        } else {
            setPasswordError('');
        }

        setIsLoading(true);
        setSaveState('saving');
        try {
            // the vault key is re-wrapped, not changed. In a locked tab the current password opens it for this one step.
            let vaultKey = await getVaultKey();
            if (!vaultKey) {
                const opened = await unlock(host, token, updatedPassword.currentPassword);
                if (!opened.ok) {
                    setSaveState('idle');
                    toast.error(opened.error);
                    return;
                }
                vaultKey = opened.vaultKey;
            }
            const result = await changePassword(host, token, {
                currentPassword: updatedPassword.currentPassword,
                newPassword: updatedPassword.newPassword,
                vaultKey
            });
            if (result.ok) {
                // the button shows the success, so no toast
                // the old token stops working with the old password, so swap in the fresh one
                saveSignIn({ token: result.token, userId: getUserId() });
                setUpdatedPassword({ currentPassword: "", newPassword: "", confirmNewPassword: "" });
                setSaveState('done');
                doneTimer.current = setTimeout(() => setSaveState('idle'), 2400);
            } else {
                setSaveState('idle');
                toast.error(result.error);
            }
        } catch {
            setSaveState('idle');
            toast.error("An error occurred. Check backend connection.");
        } finally {
            setIsLoading(false);
        }
    };

    const closeModal = () => {
        setModalState(prev => ({ ...prev, isOpen: false }));
        setConfirmPassword('');
    };

    const openConfirmModal = (actionType) => {
        if (actionType === 'recovery') {
            setModalState({
                isOpen: true,
                title: 'New recovery key',
                confirmText: 'Make a new key',
                message: "Making a new recovery key replaces the current one, which will stop working. You will see the new key once. Enter your master password to continue.",
                action: (password) => handleNewRecoveryKey(password)
            });
        } else if (actionType === 'export') {
            setModalState({
                isOpen: true,
                title: 'Export logins',
                confirmText: 'Download CSV',
                message: "This saves every login in your vault as a CSV file. The file holds all your passwords in plain text, so keep it somewhere safe and erase it when you are finished. Enter your master password to continue.",
                action: (password) => handleExport(password)
            });
        } else if (actionType === 'passwords') {
            setModalState({
                isOpen: true,
                message: "Are you sure you want to delete ALL stored passwords? This cannot be undone.",
                action: (password) => handleDeleteAllPasswords(password)
            });
        } else if (actionType === 'account') {
            setModalState({
                isOpen: true,
                message: "Are you sure you want to delete your entire PassDrop account and all associated credentials? This cannot be undone.",
                action: (password) => handleDeleteAccount(password)
            });
        }
    };

    const handleNewRecoveryKey = async (password) => {
        try {
            const result = await regenerateRecoveryKey(host, token, password);
            if (result.ok) {
                closeModal();
                holdRecoveryKey(result.recoveryKey); // kept in this tab until it has been saved, so a reload does not lose it
                setPendingRecoveryKey(result.recoveryKey);
            } else {
                toast.error(result.error);
            }
        } catch {
            toast.error("An error occurred. Check backend connection.");
        }
    };

    // The master password proves it is you, and opens the vault key for this one step (so it works in a locked tab too).
    // A login that cannot be decrypted is left out and counted; a list that did not load, or one with nothing readable in it,
    // downloads no file at all (an empty file would look like a finished export).
    const handleExport = async (password) => {
        try {
            const opened = await unlock(host, token, password);
            if (!opened.ok) {
                toast.error(opened.error);
                return;
            }
            const result = await exportLogins(opened.vaultKey);
            if (!result.success) {
                toast.error(result.error);
                return;
            }
            const readable = result.items.filter((item) => !item.unreadable);
            const left = result.items.length - readable.length;
            closeModal();
            if (!readable.length) {
                if (left) toast.error('None of your logins could be decrypted, so nothing was downloaded.');
                else toast('You have no logins to export.');
                return;
            }
            downloadCsv(toCsv(readable), 'passdrop-logins.csv');
            toast.success(`Downloaded ${plural(readable.length)}${left ? `. ${left} could not be decrypted and ${left === 1 ? 'was' : 'were'} left out.` : ''}`);
        } catch {
            toast.error("An error occurred. Check backend connection.");
        }
    };

    const handleDeleteAllPasswords = async (password) => {
        try {
            const response = await authFetch(`${host}/api/passwords`, {
                method: 'DELETE',
                headers: {
                    'Content-Type': 'application/json',
                    'auth-token': token
                },
                body: JSON.stringify({ currentAuthKey: await reauthKey(host, token, password) })
            });
            const json = await response.json();
            if (json.success) {
                toast.success("All credentials deleted from vault");
                closeModal();
            } else {
                toast.error(json.error || "Failed to delete passwords");
            }
        } catch {
            toast.error("An error occurred");
        }
    };

    const handleDeleteAccount = async (password) => {
        try {
            const response = await authFetch(`${host}/api/auth/me`, {
                method: 'DELETE',
                headers: {
                    'Content-Type': 'application/json',
                    'auth-token': token
                },
                body: JSON.stringify({ currentAuthKey: await reauthKey(host, token, password) })
            });
            const json = await response.json();
            if (json.success) {
                toast.success(json.message || "Account deleted successfully");
                signOut();
                closeModal();
                navigate("/home");
            } else {
                toast.error(json.error || "Failed to delete account");
            }
        } catch {
            toast.error("An error occurred deleting account");
        }
    };

    return (
        <div className="flex-1 bg-transparent py-8 px-4 sm:px-6 lg:px-8">
            <div className="max-w-6xl mx-auto space-y-6">

                {/* the title, and who you are in one line */}
                <Reveal index={0}>
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0c1820]">
                            Account &amp; Security
                        </h1>
                        <div className="mt-2.5 flex flex-wrap gap-2">
                            <Chip icon={User}>{user.username || '—'}</Chip>
                            <Chip icon={Mail}>{user.email || '—'}</Chip>
                            <Chip icon={Calendar}>Member since {user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}</Chip>
                        </div>
                    </div>
                </Reveal>

                {/* the password form, with the recovery key and the export in a column beside it that is as tall as the form */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                    <Reveal index={1} className="lg:col-span-7">
                        <section aria-label="Change Master Password" className="h-full bg-[#e1eef5]/70 rounded-2xl border border-white/80 p-6 shadow-[0_14px_35px_-8px_rgba(22,44,58,0.18)] backdrop-blur-xl">
                            <div className="flex items-center gap-2 mb-1">
                                <div className="w-7 h-7 rounded-lg bg-[#d0e4ee] text-[#112838] flex items-center justify-center">
                                    <KeyRound className="w-4 h-4" />
                                </div>
                                <h2 className="text-base font-bold text-[#0c1820]">
                                    Change Master Password
                                </h2>
                            </div>
                            <p className="text-xs text-[#3a5566] mb-5 pl-9">
                                Ensure your new password is long and complex. You use this to decrypt your entire vault.
                            </p>

                            <form onSubmit={handleChangePassword} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-semibold text-[#0c1820] uppercase tracking-wider mb-1.5">
                                        Current Master Password
                                    </label>
                                    <input
                                        id="currentPassword"
                                        name="currentPassword"
                                        type="password"
                                        autoComplete="current-password"
                                        placeholder="Enter your current master password"
                                        required
                                        value={updatedPassword.currentPassword}
                                        onChange={onChange}
                                        className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl bg-[#f5fafc]/85 border border-white/90 text-[#0c1820] placeholder-[#5c7788] focus:outline-none focus:ring-2 focus:ring-[#112838]/20 focus:border-[#112838] shadow-xs transition-all"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-[#0c1820] uppercase tracking-wider mb-1.5">
                                        New Master Password
                                    </label>
                                    <div className="relative">
                                        <input
                                            id="newPassword"
                                            name="newPassword"
                                            type={showPassword ? "text" : "password"}
                                            autoComplete="new-password"
                                            placeholder="Enter strong new master password"
                                            required
                                            value={updatedPassword.newPassword}
                                            onChange={onChange}
                                            className="w-full px-3.5 py-2.5 pr-10 text-sm font-mono rounded-xl bg-[#f5fafc]/85 border border-white/90 text-[#0c1820] placeholder-[#5c7788] focus:outline-none focus:ring-2 focus:ring-[#112838]/20 focus:border-[#112838] shadow-xs transition-all"
                                        />
                                        <button
                                            type="button"
                                            aria-label={showPassword ? 'Hide passwords' : 'Show passwords'}
                                            className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#5c7788] hover:text-[#0c1820] cursor-pointer"
                                            onClick={() => setShowPassword(prev => !prev)}
                                        >
                                            <IconSwap swapped={showPassword} from={Eye} to={EyeOff} className="h-4 w-4" />
                                        </button>
                                    </div>
                                    <div className="mt-3">
                                        <PasswordStrength password={updatedPassword.newPassword} mode="typing" />
                                    </div>
                                </div>

                                <motion.div animate={confirmShake}>
                                    <label className="block text-xs font-semibold text-[#0c1820] uppercase tracking-wider mb-1.5">
                                        Confirm New Master Password
                                    </label>
                                    <div className="relative">
                                        <input
                                            id="confirmNewPassword"
                                        ref={confirmRef}
                                            name="confirmNewPassword"
                                            type={showPassword ? "text" : "password"}
                                            autoComplete="new-password"
                                            placeholder="Repeat new master password"
                                            required
                                            value={updatedPassword.confirmNewPassword}
                                            onChange={onChange}
                                            className={`w-full px-3.5 py-2.5 pr-10 text-sm font-mono rounded-xl bg-[#f5fafc]/85 border border-white/90 text-[#0c1820] placeholder-[#5c7788] focus:outline-none focus:ring-2 focus:ring-[#112838]/20 focus:border-[#112838] shadow-xs transition-all ${passwordError ? 'border-rose-300 ring-2 ring-rose-400/30' : ''}`}
                                        />
                                    </div>
                                </motion.div>

                                <ErrorLine>{passwordError}</ErrorLine>

                                <button
                                    type="submit"
                                    disabled={isLoading}
                                    className={`w-full py-3 px-4 text-sm font-semibold text-white rounded-xl shadow-md active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-90 cursor-pointer ${
                                        saveState === 'done'
                                            ? 'bg-gradient-to-r from-emerald-500 to-emerald-600 shadow-emerald-600/25'
                                            : 'bg-gradient-to-r from-[#0284c7] to-[#0077b6] hover:from-[#0369a1] hover:to-[#005f92] shadow-[#0284c7]/25'
                                    }`}
                                >
                                    <AnimatePresence mode="wait" initial={false}>
                                        <motion.span
                                            key={saveState}
                                            className="flex items-center gap-2"
                                            initial={{ opacity: 0, y: 6 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, y: -6 }}
                                            transition={{ duration: 0.15 }}
                                        >
                                            {saveState === 'saving' && (
                                                <span className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                                            )}
                                            {saveState === 'done' && (
                                                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                                                    <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.3, delay: 0.1 }} />
                                                </svg>
                                            )}
                                            <span>
                                                {saveState === 'saving' ? 'Updating Password...' : saveState === 'done' ? 'Master Password Updated' : 'Update Master Password'}
                                            </span>
                                        </motion.span>
                                    </AnimatePresence>
                                </button>
                            </form>
                        </section>
                    </Reveal>
                    <div className="lg:col-span-5 grid gap-6 lg:grid-rows-2">
                        <Reveal index={2} className="h-full">
                            <section aria-label="Recovery key" className="h-full flex flex-col bg-[#e1eef5]/70 rounded-2xl border border-white/80 p-6 shadow-[0_14px_35px_-8px_rgba(22,44,58,0.18)] backdrop-blur-xl">
                                <div className="flex items-center gap-2.5 mb-2">
                                    <div className="w-8 h-8 rounded-xl bg-[#d0e4ee] border border-[#b8d6e5] text-[#112838] flex items-center justify-center shadow-xs">
                                        <ShieldAlert className="w-4 h-4" />
                                    </div>
                                    <h2 className="text-base font-bold text-[#0c1820]">Recovery key</h2>
                                </div>
                                <p className="text-xs text-[#3a5566] mb-4 leading-relaxed">
                                    If you forget your master password, this key is the only way back into your vault. A new key replaces the old one, which then stops working.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => openConfirmModal('recovery')}
                                    className="mt-auto w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-[#112838] bg-white/80 hover:bg-white border border-white/90 rounded-xl shadow-xs transition-all cursor-pointer"
                                >
                                    <KeyRound className="w-3.5 h-3.5" />
                                    <span>Make a new recovery key</span>
                                </button>
                            </section>
                        </Reveal>
                        <Reveal index={3} className="h-full">
                            <ExportSection onExport={() => openConfirmModal('export')} />
                        </Reveal>
                    </div>
                </div>

                {/* one bar for the actions that cannot be undone */}
                <Reveal index={4}>
                    <section aria-label="Danger Zone" className="bg-[#e1eef5]/70 rounded-2xl border border-rose-300/80 px-6 py-4 shadow-[0_14px_35px_-8px_rgba(22,44,58,0.18)] backdrop-blur-xl flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 shrink-0 rounded-xl bg-rose-100 border border-rose-200/80 text-rose-600 flex items-center justify-center shadow-xs">
                                <AlertTriangle className="w-4 h-4" />
                            </div>
                            <div>
                                <h2 className="text-base font-bold text-rose-700">Danger Zone</h2>
                                <p className="text-xs text-[#3a5566]">These cannot be undone. Each asks for your master password.</p>
                            </div>
                        </div>
                        <div className="flex flex-col gap-2.5 sm:flex-row">
                            <button
                                type="button"
                                onClick={() => openConfirmModal('passwords')}
                                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-rose-600 bg-white/80 hover:bg-rose-50 border border-rose-200/80 rounded-xl shadow-xs transition-all cursor-pointer"
                            >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete All Passwords</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => openConfirmModal('account')}
                                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 rounded-xl shadow-md shadow-rose-600/20 active:scale-[0.99] transition-all cursor-pointer"
                            >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete PassDrop Account</span>
                            </button>
                        </div>
                    </section>
                </Reveal>
            </div>

            {/* Confirmation Modal */}
            <ConfirmationModal
                isOpen={modalState.isOpen}
                onClose={closeModal}
                onConfirm={() => modalState.action(confirmPassword)}
                message={modalState.message}
                title={modalState.title}
                confirmText={modalState.confirmText || "Yes, I'm sure"}
            >
                <input
                    type="password"
                    autoComplete="current-password"
                    placeholder="Enter your master password to confirm"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="mt-4 w-full px-3.5 py-2.5 text-sm font-mono rounded-xl bg-[#f5fafc]/85 border border-white/90 text-[#0c1820] placeholder-[#5c7788] focus:outline-none focus:ring-2 focus:ring-[#112838]/20 focus:border-[#112838] shadow-xs transition-all"
                />
            </ConfirmationModal>
            {/* after the dialog above, so it is on top of it (and of its fading backdrop) */}
            {pendingRecoveryKey && (
                <RecoveryKey
                    recoveryKey={pendingRecoveryKey}
                    onContinue={() => { clearPendingRecoveryKey(); setPendingRecoveryKey(null); }}
                />
            )}
        </div>
    );
}
