/** All run in the page, for `assertSorts`, so each brings all that it needs. */

/** The head of a column at a place, or nothing if there is none. */
export function headAt([x, y]) {
  let hit = document.elementFromPoint(x, y);
  for (let inner; (inner = hit?.shadowRoot?.elementFromPoint(x, y)) && inner !== hit; ) hit = inner;
  const head = hit?.closest('th, [role=columnheader], thead td');
  return { head, name: head?.innerText.trim() };
}

/** What the column of this head shows from top to bottom, what the head says about the order, and where to tap it. */
export function columnNow(state) {
  const HEAD = 'th, [role=columnheader], thead td';
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  // Some draw the head anew after each tap.
  if (!state.head?.isConnected) {
    const heads = within(document).filter((el) => el.matches(HEAD));
    const lines = (text) => text.split('\n').map((line) => line.trim());
    // A sorted one can have more to say, such as the number of its order.
    state.head = heads.find((el) => el.innerText.trim() === state.name) ?? heads.find((el) => state.name && lines(el.innerText).includes(state.name));
  }
  const { head } = state;
  if (!head) return undefined;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const shows = (el) => el.getBoundingClientRect().height > 1 && el.checkVisibility({ visibilityProperty: true });
  /** Where a cell begins, counted in columns. */
  const placeOf = (cell, cells) => {
    if (cell.ariaColIndex) return Number(cell.ariaColIndex);
    let at = 1;
    for (const other of cells) {
      if (other === cell) return at;
      at += other.colSpan || 1;
    }
    return at;
  };
  const cellsOf = (row) => [...row.querySelectorAll('td, th, [role=cell], [role=gridcell], [role=rowheader], [role=columnheader]')].filter((cell) => cell.closest('tr, [role=row]') === row);
  const headRow = head.closest('tr, [role=row]') ?? head.parentElement;
  const place = placeOf(head, cellsOf(headRow));
  const rowsIn = (box) => [...box.querySelectorAll('tr, [role=row]')].filter((row) => row !== headRow && shows(row) && !row.closest('thead, tfoot') && !row.querySelector('[role=columnheader]'));
  // The rows can stand in a table of their own, below one that holds only the head.
  let box = head.closest('table, [role=grid], [role=table], [role=treegrid]') ?? headRow.parentElement;
  while (box && !rowsIn(box).length) box = box.parentElement;
  const cells = (box ? rowsIn(box) : []).flatMap((row) => {
    const all = cellsOf(row);
    // A row that opens below another, or a line for a group, spans the columns.
    return all.filter((cell) => placeOf(cell, all) === place && (cell.colSpan || 1) === (head.colSpan || 1));
  });
  const valueOf = (cell) => {
    const field = cell.querySelector('input:not([type=checkbox], [type=radio]), select');
    const shown = words(cell.innerText) || words(field?.value) || words(cell.querySelector('[aria-label], [title], img[alt]')?.getAttribute('aria-label') ?? cell.querySelector('img')?.alt);
    // What the table is told to sort by, as in DataTables.
    const by = cell.dataset.sort ?? cell.dataset.order ?? cell.dataset.sortValue;
    return { shown, by: by === undefined ? shown : words(by) };
  };
  // Tables that draw only what shows keep their rows in any order and move them into place.
  const sorted = cells.map((cell) => ({ ...valueOf(cell), top: cell.getBoundingClientRect().top })).sort((a, b) => a.top - b.top);
  const { left, top, width, height } = head.getBoundingClientRect();
  const isSaid = head.getAttribute('aria-sort') ?? head.querySelector('[aria-sort]')?.getAttribute('aria-sort') ?? '';
  return { values: sorted.map(({ shown, by }) => ({ shown, by })), says: isSaid === 'none' ? '' : isSaid, language: document.documentElement.lang || navigator.language, place: [left + width / 2, top + height / 2] };
}
