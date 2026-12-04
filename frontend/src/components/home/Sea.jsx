import { useEffect, useRef } from 'react';

/**
 * The sea along the bottom of the landing page's hero: three layers of waves, a swell that follows the pointer, and rings
 * on the surface. `seaRef.current` gets `{ ring(clientX), surfaceY() }`: start a ring at a point on the screen, and where the
 * surface is on the screen. It sleeps while the hero is off screen or the tab is hidden, and draws one still frame with
 * reduced motion.
 */
export default function Sea({ surface = 0.35, seaRef }) {
    const ref = useRef(null);

    useEffect(() => {
        const canvas = ref.current, host = canvas?.parentElement;
        if (!canvas || !host || typeof Path2D === 'undefined') return; // a test browser has no canvas to draw on
        const g = canvas.getContext('2d');
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const rings = [], pointer = { x: -1e4, k: 0 };
        let raf = 0, shown = true, w = 0, h = 0;
        const t0 = performance.now();

        const size = () => {
            const r = Math.min(window.devicePixelRatio || 1, 2);
            w = canvas.clientWidth; h = canvas.clientHeight;
            canvas.width = Math.round(w * r); canvas.height = Math.round(h * r);
            g.setTransform(r, 0, 0, r, 0, 0);
        };
        const layer = (t, y0, A, f, sp, ph, lift, fill) => {
            g.beginPath(); g.moveTo(0, h);
            for (let x = 0; x <= w + 16; x += 16) {
                const d = (x - pointer.x) / 160;
                let y = y0 + A * Math.sin(x * f + t * sp + ph) + A * 0.4 * Math.sin(x * f * 2.7 - t * sp * 1.3) - lift * pointer.k * Math.exp(-d * d);
                for (const r of rings) {
                    const age = (t - r.born) / 1000, off = Math.abs(x - r.x) - age * 260;
                    if (age > 0 && Math.abs(off) < 60) y -= Math.cos((off / 60) * Math.PI / 2) * 9 * Math.exp(-age * 1.4);
                }
                g.lineTo(x, y);
            }
            g.lineTo(w, h); g.closePath(); g.fillStyle = fill; g.fill();
        };
        const grad = (y, stops) => { const gr = g.createLinearGradient(0, y, 0, h); stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c)); return gr; };
        const draw = (now) => {
            const t = now - t0, sea = h * surface;
            pointer.k += ((pointer.x > -1e3 ? 1 : 0) - pointer.k) * 0.06;
            g.clearRect(0, 0, w, h);
            layer(t, sea - 22, 5, 0.004, 0.0006, 0, 4, grad(sea - 30, ['rgba(124,201,236,.75)', 'rgba(124,201,236,.2)']));
            layer(t, sea, 7, 0.0032, 0.0009, 2, 8, grad(sea, ['rgba(56,189,248,.8)', 'rgba(2,132,199,.85)']));
            layer(t, sea + 34, 9, 0.0026, 0.0012, 4, 12, grad(sea + 30, ['#0ea5e9', '#0369a1', '#0c4a6e']));
            for (const r of rings) { // the same ring seen at a low angle, on the surface
                const age = (t - r.born) / 1000, a = Math.max(0, 1 - age / 2.2), rad = age * 260;
                if (age < 0 || a <= 0) continue;
                g.beginPath(); g.ellipse(r.x, sea + 4, rad, rad * 0.16, 0, 0, Math.PI * 2);
                g.strokeStyle = `rgba(255,255,255,${a * 0.85})`; g.lineWidth = 2.5 * a + 0.5; g.stroke();
            }
            while (rings.length && t - rings[0].born > 2400) rings.shift();
        };
        const frame = (now) => { raf = 0; draw(now); if (shown && !document.hidden) raf = requestAnimationFrame(frame); };
        const wake = () => { if (still) draw(performance.now()); else if (!raf && shown && !document.hidden) raf = requestAnimationFrame(frame); };
        const local = (e) => e.clientX - canvas.getBoundingClientRect().left;
        const onMove = (e) => { pointer.x = local(e); wake(); };
        const onLeave = () => { pointer.x = -1e4; };
        if (seaRef) seaRef.current = {
            ring: (x) => { rings.push({ x: x - canvas.getBoundingClientRect().left, born: performance.now() - t0 }); wake(); },
            surfaceY: () => canvas.getBoundingClientRect().top + h * surface
        };

        size(); draw(t0);
        const resize = new ResizeObserver(() => { size(); draw(performance.now()); });
        resize.observe(canvas);
        const seen = new IntersectionObserver(([entry]) => { shown = entry.isIntersecting; wake(); });
        seen.observe(host);
        document.addEventListener('visibilitychange', wake);
        host.addEventListener('pointermove', onMove);
        host.addEventListener('pointerleave', onLeave);
        wake();
        return () => {
            cancelAnimationFrame(raf); shown = false;
            resize.disconnect(); seen.disconnect();
            document.removeEventListener('visibilitychange', wake);
            host.removeEventListener('pointermove', onMove);
            host.removeEventListener('pointerleave', onLeave);
            if (seaRef) seaRef.current = null;
        };
    }, [surface, seaRef]);

    return <canvas ref={ref} aria-hidden="true" className="absolute inset-x-0 bottom-0 w-full h-[240px] pointer-events-none" />;
}
