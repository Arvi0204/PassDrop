import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowDown, KeyRound, MousePointerClick, ShieldCheck, EyeOff, Globe, Droplets, Timer, Ban } from 'lucide-react';
import Reveal from './common/Reveal';
import PassDropLogo from './common/PassDropLogo';
import Sea from './home/Sea';
import SealedLogin from './home/SealedLogin';
import DropDemo from './home/DropDemo';
import AutofillDemo from './home/AutofillDemo';
import { getToken } from '../lib/session';
import { canPlayDrop, playDrop } from '../lib/dropFx';
import { TIMER_CHOICES, VIEW_CHOICES } from '../lib/drop';
import { KDF_MIN_ITERATIONS, newRecoveryKey } from '../lib/vaultCrypto';
import '../styles/home.css';

const ROUNDS = KDF_MIN_ITERATIONS.toLocaleString('en-US');
const MAX_DROPS = 4; // each drop has a full-window canvas, so only a few at once
// where the bubbles rise from, how big they are, how long they take and when they start
const BUBBLES = [[6, 8, 13, 0], [14, 5, 10, 4], [23, 11, 16, 2], [31, 6, 12, 7], [42, 9, 15, 1], [50, 5, 11, 9], [58, 12, 18, 3], [67, 7, 13, 6], [75, 5, 10, 0.5], [83, 10, 17, 5], [91, 6, 12, 8], [97, 8, 14, 2.5]];

const Bubbles = () => BUBBLES.map(([x, s, d, w]) => (
    <span key={x} aria-hidden="true" className="home-bubble" style={{ '--x': `${x}%`, '--s': `${s}px`, '--d': `${d}s`, '--w': `${w}s` }} />
));

const Eyebrow = ({ children, light }) => (
    <p className={`text-xs font-bold uppercase tracking-[0.2em] ${light ? 'text-[#48cae4]' : 'text-[#0284c7]'}`}>{children}</p>
);

export default function Home() {
    const token = getToken();
    const ctaRow = useRef(null), layer = useRef(null), sea = useRef(null), plays = useRef([]);
    const [rippling, setRippling] = useState(false);
    const [sample] = useState(() => newRecoveryKey());
    const [dropsOn] = useState(() => canPlayDrop());

    // The logo's drops into the sea under clientX, formed `lift` pixels above the surface. Each drop gets its own canvas in
    // the hero, so several can fall at once and they scroll with the sea; the canvas goes when its drop is done, so nothing
    // it drew can be left behind (the animation clears only the current window's height, which changes on a phone).
    const dropAt = (clientX, lift, then) => {
        const surface = sea.current?.surfaceY();
        if (surface == null || !layer.current) return;
        if (!dropsOn) { sea.current.ring(clientX); return; }
        if (plays.current.length >= MAX_DROPS) end(plays.current[0]); // the oldest gives way to the newest
        const box = layer.current.getBoundingClientRect(), canvas = document.createElement('canvas');
        Object.assign(canvas.style, { position: 'absolute', left: '0', top: '0', width: `${innerWidth}px`, height: `${innerHeight}px` });
        layer.current.append(canvas);
        const play = { canvas };
        play.fx = playDrop({
            canvas,
            to: { getBoundingClientRect: () => ({ left: clientX - box.left, top: surface - box.top, width: 0, height: 0 }) },
            released: Promise.resolve(true),
            lift,
            onHit: (hit) => { sea.current?.ring(hit.x + box.left); then?.(); },
            onEnd: () => end(play)
        });
        plays.current.push(play);
    };
    const end = (play) => {
        play.fx?.stop();
        play.canvas.remove();
        plays.current = plays.current.filter((p) => p !== play);
    };

    // once, as the page opens: a drop falls from under the buttons into the sea, and the main button rings
    useEffect(() => {
        const first = setTimeout(() => {
            if (window.scrollY > 80 || !ctaRow.current || !sea.current) return;
            const b = ctaRow.current.getBoundingClientRect(), surface = sea.current.surfaceY();
            dropAt(b.left + b.width / 2, Math.max(60, Math.min(170, surface - b.bottom - 24)), () => setRippling(true));
        }, 900);
        return () => { clearTimeout(first); plays.current.forEach(end); };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const tap = (e) => {
        if (e.target.closest('a, button, input')) return;
        const surface = sea.current?.surfaceY();
        if (surface == null) return;
        if (e.clientY > surface - 30) sea.current.ring(e.clientX); // in the water: just a ring
        else dropAt(e.clientX, surface - e.clientY);
    };

    const ctaTo = token ? '/' : '/signup';
    const ctaLabel = token ? 'Open my vault' : 'Create your free vault';

    return (
        <div className="text-[#0c1820]">
            {/* ---------------------------------------------------------------- the surface */}
            <section onClick={tap} className="relative overflow-hidden flex flex-col min-h-[max(620px,calc(100svh-64px))]">
                <div className="home-glow" aria-hidden="true" />
                <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-4 sm:px-6 pt-10 pb-[260px] sm:pb-[200px]">
                    <Reveal index={0}>
                        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-white/90 bg-white/70 backdrop-blur text-[#0e293a] text-xs font-semibold mb-7 shadow-xs">
                            <span className="w-2 h-2 rounded-full bg-[#0284c7] animate-pulse" />
                            <span>Zero-knowledge · AES-256-GCM · Free and open source</span>
                        </div>
                    </Reveal>
                    <Reveal index={1}>
                        <h1 className="text-[2.6rem] leading-[1.05] sm:text-7xl font-extrabold tracking-tight text-[#0c1820] max-w-4xl">
                            Seal every password.{' '}
                            <span className="block bg-gradient-to-r from-[#0077b6] via-[#0284c7] to-[#00b4d8] bg-clip-text text-transparent pb-1">
                                Share one in a drop.
                            </span>
                        </h1>
                    </Reveal>
                    <Reveal index={2}>
                        <p className="mt-6 text-base sm:text-lg text-[#1e3b4d] max-w-2xl mx-auto leading-relaxed font-medium">
                            PassDrop encrypts your logins in your browser before anything is saved, so only you can read them.
                            When someone needs one, send it in a link that dries up after the views or the time you choose.
                        </p>
                    </Reveal>
                    <Reveal index={3}>
                        <div ref={ctaRow} className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-3">
                            <Link
                                to={ctaTo}
                                onAnimationEnd={() => setRippling(false)}
                                className={`home-cta w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 text-[15px] font-bold text-white bg-gradient-to-r from-[#0284c7] to-[#0077b6] hover:from-[#0369a1] hover:to-[#005f92] rounded-2xl shadow-lg shadow-[#0284c7]/30 transition-transform hover:scale-[1.03]${rippling ? ' is-rippling' : ''}`}
                            >
                                <span>{ctaLabel}</span>
                                <ArrowRight className="w-4 h-4" />
                            </Link>
                            <a href="#below" className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 text-[15px] font-semibold text-[#0c1820] bg-white/75 hover:bg-white border border-white/90 rounded-2xl shadow-xs backdrop-blur transition-colors">
                                See it work <ArrowDown className="w-4 h-4" />
                            </a>
                        </div>
                    </Reveal>
                </div>
                <Sea seaRef={sea} />
                <div ref={layer} className="absolute inset-0 z-20 pointer-events-none" aria-hidden="true" />
                {dropsOn && (
                    <p className="absolute z-10 bottom-6 inset-x-0 text-center text-xs font-semibold text-white/80 pointer-events-none" aria-hidden="true">
                        Tap the sky to make a drop
                    </p>
                )}
            </section>

            {/* ---------------------------------------------------------------- the deep */}
            <section id="below" className="home-deep relative overflow-hidden text-white scroll-mt-16">
                <div className="home-rays" aria-hidden="true" />
                <Bubbles />
                <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 sm:pt-20 pb-16">
                    <Reveal inView className="text-center max-w-3xl mx-auto">
                        <Eyebrow light>Zero-knowledge, for real</Eyebrow>
                        <h2 className="mt-3 text-3xl sm:text-5xl font-extrabold tracking-tight">Below the surface, it&apos;s only noise.</h2>
                        <p className="mt-5 text-[#ace0f9] leading-relaxed max-w-2xl mx-auto">
                            Every login is sealed in your browser with AES-256-GCM. The key that opens your vault is locked under your master
                            password, stretched with PBKDF2 over {ROUNDS} rounds. Our server keeps the sealed copies and nothing that could open them.
                        </p>
                    </Reveal>
                    <Reveal inView index={1} className="mt-10 sm:mt-12">
                        <SealedLogin />
                    </Reveal>
                </div>
            </section>
            {/* rising back to the light; outside the deep, whose dark would show through as this fades out */}
            <div className="home-surfacing h-40 sm:h-56 -mt-px" aria-hidden="true" />

            {/* ---------------------------------------------------------------- back at the surface: drops */}
            <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-20 grid grid-cols-1 lg:grid-cols-[1fr_1.1fr] gap-10 lg:gap-14 items-center">
                <Reveal inView>
                    <Eyebrow>Drops</Eyebrow>
                    <h2 className="mt-3 text-3xl sm:text-5xl font-extrabold tracking-tight">Share a login. Watch it dry up.</h2>
                    <p className="mt-5 text-[#3a5566] leading-relaxed">
                        Pick how many views or how long, and send the link. The key rides after the # in the link, the one part a browser never
                        sends, so our server only ever holds a sealed copy. When its views or its time run out, or the moment you revoke it, the drop is gone.
                    </p>
                    <ul className="mt-6 grid gap-3 text-sm font-medium text-[#1e3b4d]">
                        <li className="flex items-center gap-3"><Droplets className="w-5 h-5 text-[#0284c7]" /> Ends after {VIEW_CHOICES[0]} to {VIEW_CHOICES.at(-1)} views</li>
                        <li className="flex items-center gap-3"><Timer className="w-5 h-5 text-[#0284c7]" /> Or after {TIMER_CHOICES[0].label} to {TIMER_CHOICES.at(-1).label}</li>
                        <li className="flex items-center gap-3"><Ban className="w-5 h-5 text-[#0284c7]" /> Revoke it any time before then</li>
                        <li className="flex items-center gap-3"><KeyRound className="w-5 h-5 text-[#0284c7]" /> The receiver needs no account</li>
                    </ul>
                </Reveal>
                <Reveal inView index={1}>
                    <DropDemo />
                </Reveal>
            </section>

            {/* ---------------------------------------------------------------- autofill */}
            <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-20 grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-10 lg:gap-14 items-center">
                <Reveal inView index={1} className="order-2 lg:order-1">
                    <AutofillDemo />
                </Reveal>
                <Reveal inView className="order-1 lg:order-2">
                    <Eyebrow>Autofill</Eyebrow>
                    <h2 className="mt-3 text-3xl sm:text-5xl font-extrabold tracking-tight">Fills in one click. Only on the real site.</h2>
                    <p className="mt-5 text-[#3a5566] leading-relaxed">
                        The PassDrop browser extension opens a small menu under the login field with the logins saved for that site. Pick one
                        and it is filled. A lookalike address, a subdomain or another port gets no menu and nothing to fill, even when the page
                        looks exactly the same. Try the addresses under the browser.
                    </p>
                    <ul className="mt-6 grid gap-3 text-sm font-medium text-[#1e3b4d]">
                        <li className="flex items-center gap-3"><MousePointerClick className="w-5 h-5 shrink-0 text-[#0284c7]" /> Nothing is filled until you click a row</li>
                        <li className="flex items-center gap-3"><ShieldCheck className="w-5 h-5 shrink-0 text-[#0284c7]" /> Only the exact host and port, and only over https</li>
                        <li className="flex items-center gap-3"><EyeOff className="w-5 h-5 shrink-0 text-[#0284c7]" /> The page&apos;s own scripts cannot read the menu or press a row</li>
                        <li className="flex items-center gap-3"><Globe className="w-5 h-5 shrink-0 text-[#0284c7]" /> Works in Chrome, Edge, Brave and Arc</li>
                    </ul>
                </Reveal>
            </section>

            {/* ---------------------------------------------------------------- the honest part */}
            <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
                <Reveal inView className="home-glass rounded-[2rem] p-6 sm:p-10 grid md:grid-cols-[1.3fr_1fr] gap-8 items-center">
                    <div>
                        <Eyebrow>The honest part</Eyebrow>
                        <h2 className="mt-3 text-2xl sm:text-3xl font-extrabold tracking-tight">We can&apos;t read your vault, so we can&apos;t reset it either.</h2>
                        <p className="mt-4 text-[#3a5566] leading-relaxed">
                            We never see your master password. That also means we cannot reset your master password for you. If you forget it and lose your
                            recovery key, nobody, including PassDrop, can recover your vault.
                        </p>
                        <p className="mt-3 text-[#3a5566] leading-relaxed">
                            So when you sign up you get a recovery key. Write it down and keep it somewhere safe, away from your devices.
                        </p>
                    </div>
                    <div className="rounded-2xl bg-[#0c1820] text-white p-5 shadow-xl">
                        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#48cae4]">A recovery key looks like this</p>
                        <p className="mt-3 font-mono text-base sm:text-lg font-semibold tracking-wide break-words">{sample}</p>
                        <p className="mt-3 text-xs text-[#ace0f9]/80">A sample, made just now. Yours is made when you sign up.</p>
                    </div>
                </Reveal>
            </section>

            {/* ---------------------------------------------------------------- dive in */}
            <section className="px-4 sm:px-6 lg:px-8 pb-20">
                <Reveal inView className="home-abyss relative overflow-hidden rounded-[2rem] max-w-6xl mx-auto text-center text-white px-6 pt-20 pb-16 sm:pt-24 sm:pb-20">
                    <div className="home-swell" aria-hidden="true" />
                    <Bubbles />
                    <div className="relative">
                        <PassDropLogo size={60} className="mx-auto drop-shadow-[0_8px_24px_rgba(72,202,228,0.45)]" />
                        <h2 className="mt-6 text-3xl sm:text-5xl font-extrabold tracking-tight">Dive in. The water&apos;s fine.</h2>
                        <p className="mt-4 text-[#ace0f9] max-w-xl mx-auto leading-relaxed">
                            Free, open source under the MIT license, and yours alone to open.
                        </p>
                        <Link to={ctaTo} className="mt-8 inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-white text-[#0077b6] text-[15px] font-bold shadow-lg shadow-black/20 transition-transform hover:scale-[1.03]">
                            {ctaLabel} <ArrowRight className="w-4 h-4" />
                        </Link>
                    </div>
                </Reveal>
            </section>
        </div>
    );
}
