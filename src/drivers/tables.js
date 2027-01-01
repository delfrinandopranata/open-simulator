/** Runs in the page, for `assertExports`, so it brings all that it needs: the tables that show, whether there are more rows, and how many the page says. */
export function tablesShown() {
  const words = (text) => (text ?? '').replace(/[^\S\n]+/g, ' ').trim();
  const within = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? within(el.shadowRoot) : [])]);
  const all = within(document);
  const shows = (el) => el.getBoundingClientRect().height > 1 && el.checkVisibility({ visibilityProperty: true });
  const CELLS = 'td, th, [role=cell], [role=gridcell], [role=rowheader], [role=columnheader]';
  const tables = all.filter((el) => el.matches('table, [role=grid], [role=table], [role=treegrid]') && shows(el)).map((table) => {
    const head = [];
    const rows = [];
    for (const row of table.querySelectorAll('tr, [role=row]')) {
      if (row.closest('table, [role=grid], [role=table], [role=treegrid]') !== table || !shows(row) || row.closest('tfoot')) continue;
      const cells = [...row.querySelectorAll(CELLS)].filter((cell) => cell.closest('tr, [role=row]') === row);
      const isHead = row.closest('thead') || cells.every((cell) => cell.matches('th:not([scope=row]), [role=columnheader]'));
      // A line for a group and one that opens below another span the columns.
      if (!cells.length || cells.some((cell) => cell.colSpan > 1)) continue;
      const texts = cells.map((cell) => words(cell.innerText));
      if (!isHead) rows.push(texts);
      else if (!head.length) head.push(...texts.map((text) => text.split('\n')[0]));
    }
    return { head, rows };
  }).filter(({ rows }) => rows.length);
  const isOn = (el) => !el.matches(':disabled, [aria-disabled=true]') && !el.closest('[aria-disabled=true], .disabled, [inert]');
  const NEXT = /^(go to )?(next( page)?|load more|show more|view more|more results|weiter|nächste( seite)?|mehr (laden|anzeigen)|suivante?|page suivante|siguiente|próxim[ao]|berikutnya|selanjutnya|volgende|次へ|下一页|다음)[\s›»→>]*$/i;
  const hasMore = all.some((el) => el.matches('button, a[href], [role=button]') && shows(el) && isOn(el) && NEXT.test(words(el.ariaLabel || el.innerText || el.title)) && !el.closest('[aria-roledescription=carousel]'));
  // Such as "1–10 of 53".
  const said = document.body.innerText.match(/\b\d[\d.,]{0,9}\s?[-–]\s?\d[\d.,]{0,9}\s(?:of|von|dari|de|sur|di|van)\s(\d[\d.,]{0,9})/i);
  return { tables, hasMore, total: said ? Number(said[1].replace(/\D/g, '')) : undefined, language: document.documentElement.lang || navigator.language };
}
