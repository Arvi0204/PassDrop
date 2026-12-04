import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Lock } from 'lucide-react';
import PassDropLogo from '../common/PassDropLogo';
import { matchesSite } from '../../../../web_extension/src/match.js'; // the extension's own rule, not a copy of it
import { duration, ease } from '../../lib/motion';

const SAVED = [
    { title: 'Example Mail', url: 'https://mail.example.com', username: 'ada@example.com', password: 'tide-Harbor-41-glass' },
    { title: 'Example Mail (work)', url: 'mail.example.com', username: 'ada.work@example.com', password: 'Reef-7-lantern-quay' },
    { title: 'Harbour Bank', url: 'https://bank.example', username: 'ada.lovelace', password: 'never-offered-here' }
];
const PAGES = [
    { host: 'mail.example.com', note: 'the real site' },
    { host: 'mail.example.com.evil.com', note: 'a lookalike' },
    { host: 'login.mail.example.com', note: 'a subdomain' },
    { host: 'mail.example.com:8443', note: 'another port' }
];

/**
 * The extension's menu, played out on a pretend sign-in page: click a field and the logins saved for that exact site
 * appear under it; nothing is filled until a row is clicked. The same page at a lookalike address, a subdomain or
 * another port gets no menu at all. Nothing is sent anywhere.
 */
export default function AutofillDemo() {
    const [page, setPage] = useState(PAGES[0].host);
    const [open, setOpen] = useState(null); // the field whose menu is open: 'user' | 'pass' | null
    const [filled, setFilled] = useState(null); // the login filled in
    const [tried, setTried] = useState(false); // a field was clicked at this address
    const offered = SAVED.filter((login) => matchesSite(login.url, `https://${page}`));

    const go = (host) => { setPage(host); setOpen(null); setFilled(null); setTried(false); };
    const onField = (which) => { setTried(true); setOpen(offered.length ? which : null); };

    const field = (which, label, type, value) => (
        <div className="relative">
            <label htmlFor={`autofill-${which}`} className="block text-xs font-semibold text-[#3a5566] mb-1.5">{label}</label>
            <input
                key={`${which}-${value}`} // a new fill plays the wave again
                id={`autofill-${which}`}
                readOnly
                type={type}
                value={value}
                placeholder={which === 'user' ? 'you@example.com' : '••••••••'}
                onFocus={() => onField(which)}
                onClick={() => onField(which)}
                className={`autofill-field w-full rounded-xl border border-[#b8d6e5] bg-white px-3 py-2.5 text-sm text-[#0c1820] outline-none cursor-pointer focus:border-[#0284c7] focus:ring-4 focus:ring-[#48cae4]/25${value ? ' is-filled' : ''}`}
            />
            <AnimatePresence>
                {open === which && (
                    <motion.div
                        role="menu"
                        aria-label="PassDrop logins for this site"
                        initial={{ opacity: 0, y: -6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: duration.base, ease: ease.out }}
                        className="autofill-menu absolute left-0 right-0 top-full mt-2 z-20 p-2.5 rounded-[18px] origin-top"
                    >
                        <p className="flex items-center gap-2 px-2.5 pt-1.5 pb-2.5 text-sm font-extrabold tracking-tight">
                            <PassDropLogo size={22} /> <span>Pass<b className="text-[#0284c7]">Drop</b></span>
                        </p>
                        <div className="grid gap-1">
                            {offered.map((login) => (
                                <button
                                    key={login.username}
                                    type="button"
                                    role="menuitem"
                                    onClick={() => { setFilled(login); setOpen(null); }}
                                    className="flex items-center gap-3 w-full px-3 py-2.5 rounded-[13px] text-left transition-colors hover:bg-white/60 outline-none focus-visible:bg-white/75 focus-visible:ring-2 focus-visible:ring-[#0284c7]"
                                >
                                    <span className="w-9 h-9 shrink-0 rounded-xl grid place-items-center bg-[#e0f2fe] text-[#0369a1] text-sm font-extrabold">{login.title[0]}</span>
                                    <span className="min-w-0">
                                        <strong className="block text-sm font-bold truncate">{login.title}</strong>
                                        <span className="block text-[12.5px] text-[#3a5566] truncate">{login.username}</span>
                                    </span>
                                </button>
                            ))}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );

    const status = filled
        ? <><Check className="inline w-4 h-4 text-emerald-600 -mt-0.5" /> Filled, because you clicked a row: <b className="text-[#0c1820]">{filled.username}</b>.</>
        : !offered.length && tried
            ? <>No menu, so nothing to fill. The Example Mail logins are saved for <b className="text-[#0c1820]">mail.example.com</b>, and this is not that exact site.</>
            : offered.length
                ? 'Click the email or the password field.'
                : 'Same page, another address. Click a field: does PassDrop offer anything?';

    return (
        <div>
            <div className="home-glass rounded-3xl overflow-hidden">
                {/* the browser */}
                <div className="flex items-center gap-3 px-4 py-3 bg-white/70 border-b border-white/90">
                    <span className="flex gap-1.5" aria-hidden="true">
                        {['#ace0f9', '#48cae4', '#0284c7'].map((c) => <span key={c} className="w-2.5 h-2.5 rounded-full" style={{ background: c }} />)}
                    </span>
                    <p className="flex-1 min-w-0 flex items-center gap-2 rounded-full bg-white border border-[#d0e4ee] px-3 py-1.5 text-[13px]">
                        <Lock className="w-3.5 h-3.5 shrink-0 text-[#5c7788]" aria-hidden="true" />
                        <span className="truncate">
                            <span className="text-[#5c7788]">https://</span><b className="font-semibold text-[#0c1820]">{page}</b>
                        </span>
                    </p>
                    <PassDropLogo size={20} className="opacity-90" />
                </div>

                {/* the page; a click outside the fields and the menu closes the menu, as on a real page */}
                <div
                    onClick={(e) => { if (!e.target.closest('input, [role="menu"]')) setOpen(null); }}
                    onKeyDown={(e) => { if (e.key === 'Escape') setOpen(null); }}
                    className="relative p-6 sm:p-7 min-h-[340px]"
                >
                    <p className="text-lg font-extrabold text-[#0c1820]">Sign in to Example Mail</p>
                    <div className="mt-5 grid gap-4">
                        {field('user', 'Email', 'text', filled?.username ?? '')}
                        {field('pass', 'Password', 'password', filled?.password ?? '')}
                        <span aria-hidden="true" className={`mt-1 rounded-xl py-2.5 text-center text-sm font-semibold text-white bg-gradient-to-r from-[#0284c7] to-[#0077b6] transition-opacity ${filled ? '' : 'opacity-50'}`}>
                            Sign in
                        </span>
                    </div>
                </div>
            </div>

            <p className="mt-4 text-xs font-semibold text-[#3a5566]">Try the same page at another address</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
                {PAGES.map((p) => (
                    <button
                        key={p.host}
                        type="button"
                        aria-pressed={page === p.host}
                        onClick={() => go(p.host)}
                        className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${page === p.host ? 'bg-[#0284c7] border-[#0284c7] text-white' : 'bg-white/70 border-[#d0e4ee] text-[#3a5566] hover:border-[#48cae4]'}`}
                    >
                        <span className="font-mono font-semibold">{p.host}</span> <span className="opacity-75">· {p.note}</span>
                    </button>
                ))}
            </div>
            <p className="mt-3 min-h-[40px] text-sm text-[#3a5566]" aria-live="polite">{status}</p>
            <p className="mt-1 text-xs text-[#5c7788]">Demo, nothing is sent. The address check is the extension&apos;s own.</p>
        </div>
    );
}
