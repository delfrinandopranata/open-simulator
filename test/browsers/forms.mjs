// A small shop that checks and keeps what its forms send, for forms.yaml. `node test/browsers/forms.mjs` starts it.
import { createServer } from 'node:http';

let contact = { city: 'Bonn', notes: 'Likes tea', version: '1' };
let teas = ['Assam', 'Green tea'];
let profile = { name: 'Ada', city: 'Bonn' };
const page = (title, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title><meta name="viewport" content="width=device-width"><h1>${title}</h1>${body}`;
const PAGES = new Map(Object.entries({
  '/profile': page('Profile', `<form><label>Name <input name="name"></label><label>City <input name="city"></label><button>Save</button></form><p id="said"></p>
    <script>
      const form = document.querySelector('form');
      fetch('/api/profile').then((answer) => answer.json()).then((data) => { for (const [name, value] of Object.entries(data)) form[name].value = value; });
      form.onsubmit = async (event) => {
        event.preventDefault();
        const answer = await fetch('/api/profile', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
        said.textContent = answer.ok ? 'Saved' : 'Not saved';
      };
    </script>`),
  '/contact': page('Contact', `<form><label>City <input name="city"></label><label>Notes <textarea name="notes"></textarea></label><input type="hidden" name="version"><button>Save</button></form><p id="said"></p>
    <script>
      const form = document.querySelector('form');
      fetch('/api/contact').then((answer) => answer.json()).then((data) => { for (const [name, value] of Object.entries(data)) form[name].value = value; });
      form.onsubmit = async (event) => {
        event.preventDefault();
        const answer = await fetch('/api/contact', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
        said.textContent = answer.ok ? 'Saved' : 'Somebody else changed this';
      };
    </script>`),
  '/teas': page('Teas', `<ul></ul>
    <script>
      const list = document.querySelector('ul');
      fetch('/api/teas').then((answer) => answer.json()).then((teas) => {
        for (const [i, name] of teas.entries()) {
          const row = document.createElement('li');
          row.innerHTML = '<span></span> <button>Delete</button>';
          row.firstChild.textContent = name;
          row.lastChild.onclick = async () => {
            if (!confirm('Delete it?')) return;
            await fetch('/api/teas?nth=' + i, { method: 'DELETE' });
            row.remove();
          };
          list.append(row);
        }
      });
    </script>`),
  '/order': page('Order', `<form method="post" action="/order" enctype="multipart/form-data" onsubmit="setTimeout(() => { send.disabled = true; })"><p><label>Name <input name="name" required></label><p><label>Pieces <input name="pieces" type="number" min="1" max="9" value="2"></label>
    <p><label>Picture <input name="picture" type="file" accept="image/*"></label><p><button id="send">Order</button></form>`),
  '/thanks': page('Thank you', '<p>Your order is on its way'),
}));

createServer(async (req, res) => {
  const parts = [];
  for await (const part of req) parts.push(part);
  const body = Buffer.concat(parts);
  if (req.url.startsWith('/api/teas')) {
    if (req.method === 'DELETE') teas = teas.filter((_, i) => i !== Number(req.url.split('nth=')[1]));
    return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(teas));
  }
  if (req.url === '/api/contact') {
    if (req.method === 'GET') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(contact));
    const sent = JSON.parse(body);
    if (sent.version !== contact.version) return res.writeHead(409).end();
    contact = { ...sent, version: String(Number(sent.version) + 1) };
    return res.writeHead(204).end();
  }
  if (req.method === 'PUT') {
    profile = JSON.parse(body);
    return res.writeHead(204).end();
  }
  if (req.url === '/api/profile') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(profile));
  if (req.method === 'POST') {
    const text = body.toString('latin1');
    const valueOf = (name) => new RegExp(`name="${name}"\r\n\r\n([^\r]*)`).exec(text)?.[1];
    // A picture that arrives without what is in it is none.
    const isPicture = /filename="[^"]+\.png"/.test(text) && text.includes('PNG') && text.includes('IEND');
    const isRight = valueOf('name') && Number(valueOf('pieces')) >= 1 && Number(valueOf('pieces')) <= 9 && isPicture;
    return isRight ? res.writeHead(303, { location: '/thanks' }).end() : res.writeHead(422, { 'content-type': 'text/html' }).end(page('Order', '<p>Something is wrong'));
  }
  const show = PAGES.get(req.url);
  return res.writeHead(show ? 200 : 404, { 'content-type': 'text/html' }).end(show);
}).listen(4173, '127.0.0.1');
