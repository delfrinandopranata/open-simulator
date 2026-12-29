/**
 * Runs in the page: the fields that are harder to fill in than they need to be. `isPhone` is for a small screen with a keyboard
 * of its own, and `zooms` for a page that an iPhone enlarges when somebody taps a field with small letters.
 * Goes by the name of a field only where the whole name says what belongs into it, so "Email template" is no address.
 */
export function awkwardFields({ isPhone, zooms }) {
  const KINDS = [
    { kind: 'email', is: /^((your|work|business|contact|user|login|customer|billing) ?)?(e ?mail)( ?(address|id))?$|^(alamat|adresse|correo|indirizzo|endereco de) (e ?mail|electronico|surel)$|^(courriel|surel)$/ },
    { kind: 'phone', is: /^((your|work|contact|customer|billing) ?)?((mobile|cell|tele)? ?phone|mobile|telephone|tel)( ?(number|no|nr))?$|^(nomor|no) (hp|telepon|ponsel)$|^telefon(nummer|o)?$|^handynummer$|^(numero de )?telephone$|^(numero di |numero de )?(telefono|telefone|celular)$/ },
    { kind: 'code', is: /^(otp|totp|mfa|2fa|sms|one ?time|verification|authentication|security|login|two factor)( ?(code|pin|password|passcode))$|^(otp|one ?time ?code|kode (otp|verifikasi)|bestatigungscode|codigo de verificacion|code de verification)$/ },
    { kind: 'card', is: /^((credit|debit|payment) )?card ?(number|no)$|^cc ?(number|num)$|^(nomor kartu|kartennummer|numero de (tarjeta|carte|cartao))$/ },
  ];
  const TEXT = ['text', 'email', 'tel', 'number', 'password', 'search', 'url'];
  const KEYS = {
    email: { types: ['email'], modes: ['email'], say: 'has no @ on its first page. Use type="email"' },
    phone: { types: ['tel', 'number'], modes: ['tel', 'numeric'], say: 'shows letters first. Use type="tel"' },
    code: { types: ['tel', 'number'], modes: ['tel', 'numeric'], say: 'shows letters first. Use inputmode="numeric"' },
    card: { types: ['tel', 'number'], modes: ['tel', 'numeric'], say: 'shows letters first. Use inputmode="numeric"' },
  };

  const above = (el) => el.assignedSlot ?? el.parentElement ?? el.getRootNode().host;
  const words = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  /** "eMail_address *" and "E-mail address:" are "e mail address". */
  const plain = (text) => words((text ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').normalize('NFD').replace(/\p{M}/gu, '').replace(/\((required|optional|wajib)\)|[^\p{L}\p{N}]+/giu, ' ')).toLowerCase();
  const isAway = (el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })) return true;
    const box = el.getBoundingClientRect();
    // A field that only programs find is a trap for them.
    if (box.width <= 1 || box.height <= 1 || box.right + scrollX <= 0 || box.bottom + scrollY <= 0) return true;
    for (let at = el; at; at = above(at)) if (at.matches('[inert], [aria-hidden=true]')) return true;
    return false;
  };

  const all = [];
  const collect = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.matches('input, select, textarea') && !el.matches(':disabled, [readonly]') && (el.localName !== 'input' || TEXT.includes(el.type)) && !isAway(el)) all.push(el);
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(document);

  const namesOf = (el) => [...[...(el.labels ?? [])].map((label) => label.innerText), el.ariaLabel, el.placeholder, el.name, el.id];
  const tokens = (el) => (el.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const kindOf = (el) => {
    if (el.localName !== 'input' || ['password', 'search', 'url'].includes(el.type)) return undefined;
    if (tokens(el).includes('one-time-code')) return 'code';
    if (el.type === 'email') return 'email';
    return KINDS.find(({ is }) => namesOf(el).some((name) => is.test(plain(name))))?.kind;
  };

  /** Whether the page refuses what somebody pastes. It gets an empty paste, so nothing is written into the field. */
  const refusesPaste = (el) => {
    const before = el.value;
    const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData: new DataTransfer() });
    return !el.dispatchEvent(paste) && el.value === before;
  };

  return all.flatMap((el) => {
    const kind = kindOf(el);
    const box = el.getBoundingClientRect();
    const mark = el.id ? `#${el.id}` : el.name ? `[name=${el.name}]` : el.classList[0] ? `.${el.classList[0]}` : '';
    const one = { text: namesOf(el).slice(0, -2).map(words).find(Boolean) ?? '', tag: `<${el.localName}${mark}>`, at: { x: box.left + box.width / 2, y: box.top + box.height / 2 } };
    const why = [];
    const size = Number.parseFloat(getComputedStyle(el).fontSize);
    if (isPhone && zooms && size < 16) why.push(`an iPhone zooms in when it is tapped, because its letters are ${Math.round(size * 10) / 10} pixels large. Use 16 or more`);
    const keys = KEYS[kind];
    if (keys && el.type === 'number') why.push('type="number" drops zeros at the front, and is for amounts. Use inputmode="numeric"');
    else if (isPhone && keys && !keys.types.includes(el.type) && !keys.modes.includes(el.inputMode)) why.push(`the keyboard of a phone ${keys.say}`);
    const fills = tokens(el);
    if (kind === 'code' && !fills.includes('one-time-code')) why.push('a phone cannot offer the code from the message. Use autocomplete="one-time-code"');
    if (el.type === 'password' && !fills.some((token) => /^(current-password|new-password|one-time-code|cc-csc)$/.test(token))) why.push('password managers have to guess. Use autocomplete="current-password" to sign in, or "new-password" to choose one');
    const signsIn = kind === 'email' && (el.form ? [...el.form.elements] : all.filter((other) => !other.form)).some((other) => other.type === 'password');
    if (signsIn && !fills.some((token) => /^(email|username|webauthn)$/.test(token))) why.push('password managers have to guess. Use autocomplete="username"');
    if ((el.type === 'password' || kind === 'email') && refusesPaste(el)) why.push('it refuses what somebody pastes, also from a password manager');
    return why.map((reason) => ({ ...one, why: reason }));
  });
}
