// A small CSV reader for password exports: quoted cells may hold commas, quotes ("") and line breaks. Cells are never
// trimmed (spaces are part of a password), and it never throws: bad input gives odd rows, not an error.

/** text -> rows of cells. Blank lines are dropped; a leading BOM is removed. */
export function parseCsv(text) {
    const src = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
    const rows = [];
    let row = [], cell = '', quoted = false, started = false;

    const endCell = () => { row.push(cell); cell = ''; started = true; };
    const endRow = () => {
        if (started || cell !== '') { endCell(); if (!(row.length === 1 && row[0] === '')) rows.push(row); }
        row = []; cell = ''; started = false;
    };

    for (let i = 0; i < src.length; i++) {
        const c = src[i];
        if (quoted) {
            if (c !== '"') cell += c;
            else if (src[i + 1] === '"') { cell += '"'; i++; }
            else quoted = false;
        } else if (c === '"' && cell === '') quoted = true;
        else if (c === ',') endCell();
        else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; endRow(); }
        else cell += c;
    }
    endRow();
    return rows;
}
