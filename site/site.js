// Everything on the site works without this file. It adds copy buttons and a search box for the long list of steps.
/** Says a change that shows elsewhere to those who do not see it. */
const status = document.createElement('p');
status.className = 'said';
status.role = 'status';
document.body.append(status);

for (const block of document.querySelectorAll('.code')) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Copy';
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(block.querySelector('code').textContent);
      button.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren(block.querySelector('code'));
      button.textContent = 'Selected';
    }
    status.textContent = button.textContent;
    setTimeout(() => {
      button.textContent = 'Copy';
      status.textContent = '';
    }, 2000);
  });
  block.append(button);
}

const steps = document.querySelector('.steps');
if (steps) {
  const rows = [...steps.querySelectorAll('tbody tr')];
  const search = document.createElement('div');
  search.className = 'find';
  search.role = 'search';
  search.innerHTML = '<label for="find">Find a step</label><input id="find" type="search" autocomplete="off" placeholder="tap, upload, dark mode"><output for="find"></output>';
  const count = search.querySelector('output');
  search.querySelector('input').addEventListener('input', (event) => {
    const words = event.target.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const row of rows) {
      row.hidden = !words.every((word) => row.textContent.toLowerCase().includes(word));
      if (!row.hidden) shown++;
    }
    count.textContent = !words.length ? '' : shown ? `${shown} of ${rows.length} steps` : 'No step mentions this. Try another word.';
  });
  steps.before(search);
}
