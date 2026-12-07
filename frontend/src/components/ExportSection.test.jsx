import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExportSection from './ExportSection';

describe('ExportSection', () => {
    it('calls onExport once when the button is pressed', async () => {
        const onExport = vi.fn();
        render(<ExportSection onExport={onExport} />);
        await userEvent.setup().click(screen.getByRole('button', { name: 'Export logins' }));
        expect(onExport).toHaveBeenCalledTimes(1);
    });

    // the import steps were taken off the card: they were unverified and made it cluttered
    it('is just a heading, one line and the button, with no import steps', () => {
        render(<ExportSection onExport={() => {}} />);
        expect(screen.queryByRole('list')).toBeNull();
        expect(screen.getByText(/Download a CSV of all your logins/)).toBeTruthy();
    });
});
