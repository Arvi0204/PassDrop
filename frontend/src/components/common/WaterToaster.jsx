import { useEffect, useState } from 'react';
import { Toaster, resolveValue } from 'react-hot-toast';

// The site's toasts: a frosted pane with a round icon chip that ripples as it lands. No countdown: the toast closes on react-hot-toast's own timer.
// Every toast.success / toast.error / toast.loading in the app comes through here, so one place sets how they look and where.

const NAVBAR = 64; // px: the sticky navbar's height (h-16), so a toast sits just under it and not over it
const WIDE = '(min-width: 640px)';

// a phone gets the toast centred at the top (its save/update buttons are at the bottom); a wider screen gets it bottom centre, below the modals
const useWide = () => {
    const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(WIDE).matches);
    useEffect(() => {
        const query = window.matchMedia(WIDE);
        const update = () => setWide(query.matches);
        query.addEventListener('change', update);
        return () => query.removeEventListener('change', update);
    }, []);
    return wide;
};

// what sits in the chip, so the kinds read apart by shape as well as colour: a tick, an exclamation mark, an "i"
const GLYPH = {
    success: <path className="wt-glyph" d="M7.5 12.5l3 3 6-6.5" />,
    error: <><path className="wt-glyph" d="M12 6.8v6" /><circle className="wt-dot" cx="12" cy="16.9" r="1.2" /></>,
    blank: <><circle className="wt-dot" cx="12" cy="7.6" r="1.2" /><path className="wt-glyph" d="M12 11v6.2" /></>,
};

function Chip({ type }) {
    const kind = type === 'error' ? 'wt-error' : type === 'loading' ? 'wt-loading' : type === 'blank' ? 'wt-neutral' : 'wt-success';
    return (
        <span className={`wt-chip ${kind}`} aria-hidden="true">
            <i className="wt-ring" />
            <svg viewBox="0 0 24 24">{GLYPH[type]}</svg>
        </span>
    );
}

function WaterToast({ t }) {
    return (
        <div {...t.ariaProps} role={t.type === 'error' ? 'alert' : 'status'} className={`wt ${t.visible ? 'wt-in' : 'wt-out'}`}>
            <Chip type={t.type} />
            <span className="wt-text">{resolveValue(t.message, t)}</span>
        </div>
    );
}

export default function WaterToaster() {
    const wide = useWide();
    return (
        <Toaster
            position={wide ? 'bottom-center' : 'top-center'}
            gutter={10}
            containerStyle={wide ? { bottom: 28 } : { top: NAVBAR + 8 }}
            toastOptions={{ duration: 4000, success: { duration: 3000 }, error: { duration: 4500 } }}
        >
            {(t) => <WaterToast t={t} />}
        </Toaster>
    );
}
