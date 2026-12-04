import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Eye, Ban, RotateCcw } from 'lucide-react';
import { ViewsRow } from '../DropRule';
import { VIEW_CHOICES, toLinkKey } from '../../lib/drop';
import { exportVaultKey, newVaultKey } from '../../lib/vaultCrypto';
import { GONE } from '../../lib/dropApi';
import { duration, ease } from '../../lib/motion';

const ORIGIN = 'https://pass-drop.vercel.app'; // the live site, so the demo link looks like a real one wherever the page runs
const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
const newId = () => toLinkKey(b64(crypto.getRandomValues(new Uint8Array(16)))); // the server makes drop ids the same way

/**
 * A drop, played out on the page: a real 256-bit key in the #part of a link, a number of views, and the link drying up
 * on its last Reveal or when it is revoked. Nothing is sent anywhere.
 */
export default function DropDemo() {
    const [views, setViews] = useState(3);
    const [left, setLeft] = useState(3);
    const [revoked, setRevoked] = useState(false);
    const [opened, setOpened] = useState(false);
    const [link, setLink] = useState(() => ({ id: newId(), key: '' }));
    const [round, setRound] = useState(0);
    const gone = revoked || left === 0;

    useEffect(() => {
        let cancelled = false;
        (async () => {
            const key = toLinkKey(await exportVaultKey(await newVaultKey()));
            if (!cancelled) setLink({ id: newId(), key });
        })().catch(() => {});
        return () => { cancelled = true; };
    }, [round]);

    const fresh = (n = views) => { setViews(n); setLeft(n); setRevoked(false); setOpened(false); setRound((r) => r + 1); };
    const reveal = () => { if (!gone) { setLeft((n) => n - 1); setOpened(true); } };

    return (
        <div className="home-glass rounded-3xl p-5 sm:p-7">
            <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#0284c7]">A drop of mail.example.com</p>
                <span className="text-[11px] font-semibold text-[#5c7788]">Demo, nothing is sent</span>
            </div>

            <fieldset className="mt-4">
                <legend className="text-xs font-semibold text-[#3a5566] mb-2">Ends after</legend>
                <div className="flex flex-wrap gap-1.5">
                    {VIEW_CHOICES.map((n) => (
                        <button
                            key={n}
                            type="button"
                            aria-pressed={views === n}
                            onClick={() => fresh(n)}
                            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${views === n ? 'bg-[#0284c7] border-[#0284c7] text-white' : 'bg-white/70 border-[#d0e4ee] text-[#3a5566] hover:border-[#48cae4]'}`}
                        >
                            {n} {n === 1 ? 'view' : 'views'}
                        </button>
                    ))}
                </div>
            </fieldset>

            {/* the link, taken apart */}
            <div className={`mt-5 rounded-2xl border p-4 transition-colors duration-500 ${gone ? 'border-[#d0e4ee] bg-[#f3f8fb]/70' : 'border-[#b8d6e5] bg-white/80'}`}>
                <p className={`font-mono text-[12.5px] leading-relaxed break-all transition-opacity duration-500 ${gone ? 'opacity-40 line-through decoration-[#7fa3b8]' : ''}`}>
                    <span className="text-[#3a5566]">{ORIGIN}/drop/</span>
                    <span className="text-[#0c1820] font-semibold">{link.id}</span>
                    <span className="link-key text-[#0077b6] font-semibold">#{link.key || '…'}</span>
                </p>
                <div className="mt-3 grid grid-cols-2 gap-3 text-[11.5px] leading-snug">
                    <p className="border-l-2 border-[#7fa3b8] pl-2 text-[#3a5566]"><b className="text-[#0c1820]">Sent to the server:</b> which drop to open.</p>
                    <p className="border-l-2 border-[#0284c7] pl-2 text-[#3a5566]"><b className="text-[#0077b6]">After the #:</b> the key. A browser never sends this part.</p>
                </div>
            </div>

            <div className="mt-5" aria-live="polite">
                <ViewsRow total={views} left={revoked ? 0 : left} label={gone ? 'No views left' : `${left} of ${views} ${views === 1 ? 'view' : 'views'} left`} />
                <AnimatePresence initial={false} mode="wait">
                    {gone ? (
                        <motion.p key="gone" role="status" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: duration.slow, ease: ease.out }} className="mt-3 text-sm font-semibold text-[#0c1820]">
                            {GONE}
                        </motion.p>
                    ) : opened ? (
                        <motion.p key={`open-${left}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: duration.slow, ease: ease.out }} className="mt-3 text-sm text-[#3a5566]">
                            Revealed. The receiver saw <b className="text-[#0c1820]">ada@example.com</b> and its password, decrypted in their browser.
                        </motion.p>
                    ) : (
                        <motion.p key="ready" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-3 text-sm text-[#3a5566]">
                            Send the link. Opening it uses no view, so a chat app&apos;s preview cannot use one up. Each Reveal does.
                        </motion.p>
                    )}
                </AnimatePresence>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
                {gone ? (
                    <button type="button" onClick={() => fresh()} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#0284c7] to-[#0077b6] shadow-md shadow-[#0284c7]/25">
                        <RotateCcw className="w-4 h-4" /> Make a new drop
                    </button>
                ) : (
                    <>
                        <button type="button" onClick={reveal} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#0284c7] to-[#0077b6] shadow-md shadow-[#0284c7]/25 hover:from-[#0369a1] hover:to-[#005f92] transition-colors">
                            <Eye className="w-4 h-4" /> Reveal login
                        </button>
                        <button type="button" onClick={() => setRevoked(true)} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-rose-600 bg-white/80 border border-rose-200 hover:bg-rose-50 transition-colors">
                            <Ban className="w-4 h-4" /> Revoke
                        </button>
                    </>
                )}
            </div>
        </div>
    );
}
