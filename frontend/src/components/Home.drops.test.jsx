import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// jsdom cannot draw, so the sea and the drop animation are stand-ins that record what the page asks of them
const plays = [];
vi.mock('../lib/dropFx', () => ({
    canPlayDrop: () => true,
    playDrop: (options) => {
        const play = { options, stop: vi.fn() };
        plays.push(play);
        return play;
    }
}));
vi.mock('./home/Sea', () => ({
    default: ({ seaRef }) => {
        seaRef.current = { ring: () => {}, surfaceY: () => 600 };
        return null;
    }
}));

const { default: Home } = await import('./Home');

describe('drops on the landing page', () => {
    it('gives every tap its own drop, at most four at once, and takes each canvas away when its drop ends', () => {
        const { container } = render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Home /></MemoryRouter>);
        const sky = screen.getByRole('heading', { level: 1 });
        const canvases = () => container.querySelectorAll('canvas').length;

        for (let i = 0; i < 5; i++) fireEvent.click(sky, { clientX: 100 + i * 20, clientY: 200 });
        expect(plays).toHaveLength(5); // no tap is turned into a ring just because a drop is still falling
        expect(canvases()).toBe(4);
        expect(plays[0].stop).toHaveBeenCalled(); // the oldest gave way

        plays[4].options.onEnd(false);
        expect(canvases()).toBe(3);
    });
});
