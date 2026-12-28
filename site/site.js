// Everything on the site works without this file. It adds copy buttons and a search box for the long list of steps.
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
    setTimeout(() => (button.textContent = 'Copy'), 2000);
  });
  block.append(button);
}

const steps = document.querySelector('.steps');
if (steps) {
  const rows = [...steps.querySelectorAll('tbody tr')];
  const label = document.createElement('label');
  label.className = 'find';
  label.innerHTML = '<span>Find a step</span><input type="search" autocomplete="off" placeholder="tap, upload, dark mode"><output></output>';
  const count = label.querySelector('output');
  label.querySelector('input').addEventListener('input', (event) => {
    const words = event.target.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const row of rows) {
      row.hidden = !words.every((word) => row.textContent.toLowerCase().includes(word));
      if (!row.hidden) shown++;
    }
    count.textContent = !words.length ? '' : shown ? `${shown} of ${rows.length} steps` : 'No step mentions this. Try another word.';
  });
  steps.before(label);
}
