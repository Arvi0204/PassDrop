import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv.js';

describe('parseCsv', () => {
    it('splits plain rows', () => {
        expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
    });

    it('handles CRLF and a trailing newline', () => {
        expect(parseCsv('a,b\r\n1,2\r\n')).toEqual([['a', 'b'], ['1', '2']]);
    });

    it('strips a UTF-8 BOM', () => {
        expect(parseCsv('\uFEFFname,url\nx,y')[0][0]).toBe('name');
    });

    it('keeps commas, quotes and newlines inside quotes', () => {
        expect(parseCsv('n,p\nx,"a,b ""c""\nd"')).toEqual([['n', 'p'], ['x', 'a,b "c"\nd']]);
    });

    it('does not trim cells', () => {
        expect(parseCsv('a,b\n x , y ')[1]).toEqual([' x ', ' y ']);
    });

    it('keeps empty cells', () => {
        expect(parseCsv('a,b,c\n1,,3')[1]).toEqual(['1', '', '3']);
    });

    it('drops blank lines', () => {
        expect(parseCsv('a,b\n\n1,2\n\n')).toEqual([['a', 'b'], ['1', '2']]);
    });

    it('does not throw on an unterminated quote', () => {
        expect(parseCsv('a,b\n1,"oops')).toEqual([['a', 'b'], ['1', 'oops']]);
    });

    it('parses 5,000 rows quickly', () => {
        const text = 'name,url,username,password\n' + Array.from({ length: 5000 }, (_, i) => `n${i},https://x${i}.com,u,"p,${i}"`).join('\n');
        const start = performance.now();
        expect(parseCsv(text)).toHaveLength(5001);
        expect(performance.now() - start).toBeLessThan(500);
    });
});
