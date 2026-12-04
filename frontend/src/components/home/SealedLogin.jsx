import { useEffect, useRef, useState } from 'react';
import { useInView } from 'framer-motion';
import { RefreshCw } from 'lucide-react';
import { encryptItem, newVaultKey } from '../../lib/vaultCrypto';

const DEMO_LOGIN = { title: 'Example Mail', url: 'https://mail.example.com', username: 'ada@example.com', password: 'tide-Harbor-41-glass', notes: '' };
const clamp = (v) => Math.max(6, Math.min(94, v)); // keeps the grip inside the card

/**
 * One login, sealed for real in this browser with AES-256-GCM. Above the waterline it is as you see it; below it is the
 * blob the server would store. Drag the line (or use the arrow keys on it) to move between the two.
 */
export default function SealedLogin() {
    const box = useRef(null);
    const inView = useInView(box, { once: true, margin: '-120px' });
    const [blob, setBlob] = useState('');
    const [level, setLevel] = useState(100); // where the waterline is, in % from the top: 100 shows only the login
    const [dragging, setDragging] = useState(false);
    const [seal, setSeal] = useState(0);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            const sealed = await encryptItem(await newVaultKey(), DEMO_LOGIN);
            if (!cancelled) setBlob(sealed);
        })().catch(() => {});
        return () => { cancelled = true; };
    }, [seal]);

    useEffect(() => { if (inView) setLevel(46); }, [inView]); // the tide comes in once, to show the line can move

    const moveTo = (clientY) => {
        const r = box.current.getBoundingClientRect();
        setLevel(clamp(((clientY - r.top) / r.height) * 100));
    };
    const onKey = (e) => {
        const step = { ArrowUp: -5, ArrowDown: 5, PageUp: -20, PageDown: 20 }[e.key];
        if (step) { e.preventDefault(); setLevel((v) => clamp(v + step)); }
        if (e.key === 'Home') { e.preventDefault(); setLevel(clamp(0)); }
        if (e.key === 'End') { e.preventDefault(); setLevel(clamp(100)); }
    };

    const [, iv = '', ct = ''] = blob.split('.');
    const glide = dragging ? 'none' : 'clip-path 1.1s cubic-bezier(.22,1,.36,1), top 1.1s cubic-bezier(.22,1,.36,1)';

    return (
        <div className="w-full max-w-2xl mx-auto">
            <div
                ref={box}
                onClick={(e) => moveTo(e.clientY)}
                className="sealed-box relative h-[340px] sm:h-[320px] rounded-3xl overflow-hidden cursor-row-resize select-none"
            >
                {/* what you see */}
                <div className="absolute inset-0 bg-white/90 p-6 sm:p-8 text-[#0c1820]">
                    <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#0284c7]">What you see</p>
                    <div className="mt-4 flex items-center gap-3">
                        <span className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#0284c7] to-[#00b4d8] text-white font-bold grid place-items-center">E</span>
                        <div className="min-w-0">
                            <p className="font-bold">{DEMO_LOGIN.title}</p>
                            <p className="text-sm text-[#3a5566]">mail.example.com</p>
                        </div>
                    </div>
                    <dl className="mt-5 grid gap-2.5 text-sm">
                        <div className="flex justify-between gap-4 border-b border-[#d0e4ee] pb-2"><dt className="text-[#5c7788]">Username</dt><dd className="min-w-0 font-semibold truncate">{DEMO_LOGIN.username}</dd></div>
                        <div className="flex justify-between gap-4 border-b border-[#d0e4ee] pb-2"><dt className="text-[#5c7788]">Password</dt><dd className="min-w-0 font-mono font-semibold truncate">{DEMO_LOGIN.password}</dd></div>
                    </dl>
                </div>

                {/* what the server stores: the same card, sealed, shown below the line */}
                <div className="sealed-deep absolute inset-0 p-6 sm:p-8 flex flex-col justify-end" style={{ clipPath: `inset(${level}% 0 0 0)`, transition: glide }}>
                    <p className="font-mono text-[12.5px] sm:text-[13px] leading-relaxed break-all text-[#9fdcf5]">
                        {blob ? (
                            <>
                                <span className="text-white font-bold">v1</span>.<span className="text-[#48cae4]">{iv}</span>.<span>{ct}</span>
                            </>
                        ) : 'Sealing…'}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#48cae4]">What our server stores</p>
                        <p className="flex gap-3 text-[11px] font-semibold text-[#9fdcf5]/80">
                            <span><b className="text-white">v1</b> format</span>
                            <span><b className="text-[#48cae4]">IV</b> 96-bit, fresh</span>
                            <span>ciphertext + tag</span>
                        </p>
                    </div>
                </div>

                {/* the waterline */}
                <div className="absolute inset-x-0 h-0 pointer-events-none" style={{ top: `${level}%`, transition: glide }}>
                    <svg className="waterline-wave absolute left-0 -top-[7px] h-[14px]" viewBox="0 0 400 14" preserveAspectRatio="none" aria-hidden="true">
                        <path d="M0 7 Q 25 0 50 7 T 100 7 T 150 7 T 200 7 T 250 7 T 300 7 T 350 7 T 400 7" fill="none" stroke="#48cae4" strokeWidth="2.5" />
                    </svg>
                    <div
                        role="slider"
                        tabIndex={0}
                        aria-label="Waterline: what you see above it, what the server stores below it"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(level)}
                        aria-valuetext={`${Math.round(100 - level)}% sealed`}
                        onKeyDown={onKey}
                        onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setDragging(true); }}
                        onPointerMove={(e) => { if (dragging) moveTo(e.clientY); }}
                        onPointerUp={() => setDragging(false)}
                        onPointerCancel={() => setDragging(false)}
                        onClick={(e) => e.stopPropagation()}
                        className="waterline-grip pointer-events-auto absolute left-1/2 -translate-x-1/2 -translate-y-1/2 touch-none cursor-grab active:cursor-grabbing px-3.5 py-1.5 rounded-full bg-white text-[#0077b6] text-xs font-bold shadow-lg shadow-[#04131d]/30 border border-[#ace0f9] outline-none focus-visible:ring-4 focus-visible:ring-[#48cae4]/60 whitespace-nowrap"
                    >
                        ⇅ Drag the waterline
                    </div>
                </div>
            </div>

            <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-sm text-[#ace0f9]/90">
                <p>Demo, nothing is sent. Sealed just now, in this tab, with a new key.</p>
                <button
                    type="button"
                    onClick={() => { setSeal((n) => n + 1); setLevel((v) => Math.min(v, 46)); }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#48cae4]/40 bg-white/5 hover:bg-white/10 text-white font-semibold transition-colors"
                >
                    <RefreshCw className="w-4 h-4" /> Seal it again
                </button>
            </div>
        </div>
    );
}
