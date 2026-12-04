import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Home from './Home';
import DropDemo from './home/DropDemo';
import AutofillDemo from './home/AutofillDemo';
import { GONE } from '../lib/dropApi';

describe('Home copy', () => {
    const text = () => {
        render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Home /></MemoryRouter>);
        return document.body.textContent;
    };

    it('names the real encryption and key derivation', () => {
        const page = text();
        expect(page).toContain('AES-256-GCM');
        expect(page).toContain('PBKDF2');
    });

    it('says what happens if the master password and the recovery key are both lost', () => {
        expect(text()).toMatch(/forget it and lose your\s+recovery key, nobody, including PassDrop, can recover your vault/);
    });
});

describe('the drop demo on the landing page', () => {
    const reveal = () => fireEvent.click(screen.getByRole('button', { name: /Reveal login/ }));

    it('uses one view on each Reveal and is gone after the last one', async () => {
        render(<DropDemo />);
        fireEvent.click(screen.getByRole('button', { name: '2 views' }));
        expect(screen.getByText('2 of 2 views left')).toBeTruthy();
        reveal();
        expect(screen.getByText('1 of 2 views left')).toBeTruthy();
        reveal();
        expect(await screen.findByText(GONE)).toBeTruthy();
        expect(screen.queryByRole('button', { name: /Reveal login/ })).toBeNull();
    });

    it('is gone at once when revoked, and a new drop starts full', async () => {
        render(<DropDemo />);
        fireEvent.click(screen.getByRole('button', { name: /Revoke/ }));
        expect(await screen.findByText(GONE)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /Make a new drop/ }));
        expect(screen.getByText('3 of 3 views left')).toBeTruthy();
    });
});

describe('the autofill demo on the landing page', () => {
    it('offers the logins for the exact site and fills only after a row is clicked', async () => {
        render(<AutofillDemo />);
        fireEvent.click(screen.getByLabelText('Email'));
        const rows = screen.getAllByRole('menuitem');
        expect(rows).toHaveLength(2); // the two Example Mail logins; the bank login is for another site
        expect(rows[0].textContent).toContain('ada@example.com');
        expect(rows[1].textContent).toContain('ada.work@example.com');
        expect(screen.getByLabelText('Email').value).toBe('');
        fireEvent.click(rows[0]);
        expect(screen.getByLabelText('Email').value).toBe('ada@example.com');
        await waitFor(() => expect(screen.queryByRole('menu')).toBeNull()); // once it has faded out
    });

    it.each(['mail.example.com.evil.com', 'login.mail.example.com', 'mail.example.com:8443'])('offers nothing on %s', (host) => {
        render(<AutofillDemo />);
        fireEvent.click(screen.getByText(host).closest('button'));
        fireEvent.click(screen.getByLabelText('Email'));
        expect(screen.queryByRole('menu')).toBeNull();
        expect(screen.getByText(/this is not that exact site/)).toBeTruthy();
    });
});
