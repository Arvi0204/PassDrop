import { useEffect, useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Upload, X } from 'lucide-react';
import useEscapeKey from '../../lib/useEscapeKey';
import useDialogFocus from '../../lib/useDialogFocus';
import { checkSize, ImportError, parseExport } from '../../lib/import/index.js';
import { dedupe } from '../../lib/import/logins.js';
import { PROFILES } from '../../lib/import/profiles.js';

// Import logins from another password manager or a browser. The user says where they come from, exports there (the steps are
// shown), and chooses the file. Reading, matching and encrypting all happen in this browser; `importLogins` (the vault state)
// encrypts and saves. Steps: choose provider and file -> preview -> importing -> done. Only counts are ever shown, never a password.

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

const button = 'px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl transition-all cursor-pointer';
const secondary = `${button} flex-1 border border-white/80 bg-white/70 hover:bg-white text-[#3a5566] hover:text-[#0c1820] shadow-xs`;
const primary = `${button} flex-1 text-white shadow-md bg-gradient-to-r from-[#0284c7] to-[#0077b6] hover:from-[#0369a1] hover:to-[#005f92] shadow-[#0284c7]/25 disabled:opacity-50 disabled:cursor-not-allowed`;

// `reload` loads the vault list again and resolves true when it worked. The duplicate check compares with that list, so no
// file is accepted until it has loaded, and it is loaded again after a failed import (the server may have saved logins
// whose answer never came back).
export default function ImportModal({ existing, importLogins, reload, onClose }) {
    const [step, setStep] = useState('choose'); // choose | preview | importing | done
    const [error, setError] = useState('');
    const [providerId, setProviderId] = useState('');
    const [ready, setReady] = useState(false); // the vault list is loaded
    const [reading, setReading] = useState(false); // a chosen file is being read
    const reloadRef = useRef(reload);
    reloadRef.current = reload;
    useEffect(() => {
        let open = true;
        reloadRef.current().then((ok) => {
            if (!open) return;
            if (ok) setReady(true);
            else setError('We could not load your vault, so we cannot tell which logins you already have. Close this and try again.');
        });
        return () => { open = false; };
    }, []);

    const provider = PROFILES.find((p) => p.id === providerId);
    const [plan, setPlan] = useState(null); // { label, fresh, duplicates, skipped }
    const [progress, setProgress] = useState([0, 0]);
    const [outcome, setOutcome] = useState(null); // { saved, tooLarge, error? }

    const importing = step === 'importing';
    useEscapeKey(!importing, onClose);
    const dialogRef = useRef(null);
    const titleId = useId();
    const providerLabelId = useId();
    useDialogFocus(true, dialogRef);

    // each step replaces the last one's controls, so keep keyboard focus inside the dialog
    const firstStep = useRef(true);
    useEffect(() => {
        if (firstStep.current) { firstStep.current = false; return; }
        dialogRef.current?.focus();
    }, [step]);

    const onFile = async (event) => {
        const input = event.target;
        const chosen = input.files?.[0];
        if (!chosen) return;
        setError('');
        setReading(true); // the picker stays closed until this read ends, so two reads can never race
        try {
            checkSize(chosen.size); // before reading it: a huge file must not be loaded into memory first
            const result = parseExport(await chosen.text(), providerId, chosen.name, chosen.size);
            const { fresh, duplicates } = dedupe(result.logins, existing);
            setPlan({ label: result.provider.label, fresh, duplicates, skipped: result.skipped.length });
            setStep('preview');
        } catch (e) {
            setError(e instanceof ImportError ? e.message : 'We could not read that file.');
        } finally {
            input.value = ''; // so the same file can be chosen again
            setReading(false);
        }
    };

    const start = async () => {
        setStep('importing');
        setProgress([0, plan.fresh.length]);
        let saved = 0, result;
        try {
            result = await importLogins(plan.fresh, (done, total) => { saved = done; setProgress([done, total]); });
        } catch {
            result = { success: false, saved, tooLarge: 0, error: 'saving stopped unexpectedly' }; // never show the error's own text
        }
        setOutcome(result);
        setStep('done');
        if (!result.success) await Promise.resolve(reloadRef.current()).catch(() => {}); // so a retry compares with what was really saved
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                onClick={importing ? undefined : onClose}
                className="fixed inset-0 bg-[#0c1820]/50 backdrop-blur-sm"
            />
            <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
                className="relative w-full max-w-md bg-[#e1eef5]/95 backdrop-blur-2xl border border-white/80 rounded-2xl shadow-2xl p-6 max-h-[90vh] overflow-y-auto z-10 focus:outline-none"
                onClick={(e) => e.stopPropagation()}
            >
                {!importing && (
                    <button
                        type="button"
                        onClick={onClose}
                        className="absolute top-4 right-4 p-1.5 rounded-lg text-[#5c7788] hover:text-[#0c1820] hover:bg-white/60 transition-colors cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                        <span className="sr-only">Close</span>
                    </button>
                )}

                <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-[#d0e4ee] border border-[#b8d6e5] text-[#112838] shrink-0">
                        <Upload className="w-5 h-5" />
                    </div>
                    <h3 id={titleId} className="text-lg font-bold text-[#0c1820]">Import logins</h3>
                </div>

                {step === 'choose' && (
                    <div className="space-y-4">
                        <p className="text-sm text-[#3a5566] leading-relaxed">
                            Bring your logins over from another password manager or your browser. It is read and encrypted in this
                            browser; nothing readable is sent anywhere. Notes, folders, cards and one-time codes are not imported.
                        </p>

                        <div className="space-y-1.5">
                            <label id={providerLabelId} htmlFor={`${providerLabelId}-select`} className="text-xs font-semibold text-[#0c1820]">
                                Where are your logins coming from?
                            </label>
                            <select
                                id={`${providerLabelId}-select`}
                                data-autofocus
                                disabled={reading}
                                value={providerId}
                                onChange={(e) => { setProviderId(e.target.value); setError(''); }}
                                className="w-full px-3 py-2 text-sm bg-[#f5fafc]/85 border border-white/90 text-[#0c1820] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#112838]/20"
                            >
                                <option value="">Choose…</option>
                                {PROFILES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                            </select>
                        </div>

                        {provider && (
                            <p className="text-xs text-[#3a5566] leading-relaxed">
                                <span className="font-semibold text-[#0c1820]">How to export: </span>{provider.howTo}
                            </p>
                        )}

                        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
                            The file you export holds all your passwords in plain text. Delete it as soon as the import is done.
                        </p>

                        <input
                            type="file"
                            accept={provider?.fromJson ? '.csv,.json,text/csv,application/json' : '.csv,text/csv'}
                            aria-label="Export file (CSV or JSON)"
                            disabled={!ready || !provider || reading}
                            onChange={onFile}
                            className="block w-full text-sm text-[#3a5566] file:mr-3 file:px-4 file:py-2 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:text-white file:bg-[#0284c7] hover:file:bg-[#0369a1] file:cursor-pointer disabled:opacity-50"
                        />
                        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
                    </div>
                )}

                {step === 'preview' && (
                    <div className="space-y-4">
                        <div className="text-sm text-[#3a5566] space-y-1">
                            <p className="font-semibold text-[#0c1820]">Importing from {plan.label}</p>
                            <p>{plural(plan.fresh.length, 'login')} to import</p>
                            {plan.duplicates > 0 && (
                                <p>{plan.duplicates} skipped as {plan.duplicates === 1 ? 'a duplicate' : 'duplicates'} (already in your vault, or repeated in the file)</p>
                            )}
                            {plan.skipped > 0 && <p>{plural(plan.skipped, 'row')} skipped (not logins, or no password)</p>}
                        </div>
                        <div className="flex gap-3">
                            <button type="button" onClick={() => setStep('choose')} className={secondary}>Back</button>
                            <button type="button" disabled={plan.fresh.length === 0} onClick={start} className={primary}>
                                Import {plural(plan.fresh.length, 'login')}
                            </button>
                        </div>
                    </div>
                )}

                {importing && (
                    <p role="status" className="text-sm text-[#3a5566] py-4">Importing {progress[0]} of {progress[1]}…</p>
                )}

                {step === 'done' && (
                    <div className="space-y-4">
                        <div className="text-sm text-[#3a5566] space-y-1">
                            <p className="font-semibold text-[#0c1820]">Imported {plural(outcome.saved, 'login')}</p>
                            {outcome.tooLarge > 0 && (
                                <p>{outcome.tooLarge} {outcome.tooLarge === 1 ? 'login was' : 'logins were'} too large to import</p>
                            )}
                        </div>
                        {outcome.error && (
                            <>
                                <p role="alert" className="text-sm text-rose-700">Something went wrong: {outcome.error}</p>
                                <p className="text-xs text-[#3a5566]">
                                    You can run the import again with the same file. Logins already saved are skipped.
                                </p>
                            </>
                        )}
                        {!outcome.error && (
                            <p className="text-xs text-[#3a5566]">
                                {outcome.tooLarge > 0
                                    ? `Keep the exported file: ${plural(outcome.tooLarge, 'login')} in it ${outcome.tooLarge === 1 ? 'was' : 'were'} not imported.`
                                    : 'You can delete the exported file now.'}
                            </p>
                        )}
                        <button type="button" onClick={onClose} className={`${primary} w-full`}>Done</button>
                    </div>
                )}
            </motion.div>
        </div>
    );
}
