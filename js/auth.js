window.PMAuth = (() => {
  const KEY = 'pm_session';
  let pending = null;

  const session = () => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      return s && s.exp > Date.now() ? s : null;
    } catch { return null; }
  };

  async function api(action, data = {}) {
    // text/plain and no custom headers = no CORS preflight (Apps Script can't answer OPTIONS).
    const res = await fetch(PM_CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, ...data })
    });
    const out = await res.json();
    if (!out.ok) {
      if (out.code === 'AUTH') logout();
      throw new Error(out.error);
    }
    return out;
  }

  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  const hash = async (pw, salt) =>
    hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pw)));

  function save(out) {
    localStorage.setItem(KEY, JSON.stringify({ token: out.token, exp: out.exp, user: out.user }));
    render();
  }
  async function register({ name, email, phone, password }) {
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    save(await api('register', { name, email, phone, salt, hash: await hash(password, salt) }));
  }
  async function login({ email, password }) {
    const { salt } = await api('getSalt', { email });
    save(await api('login', { email, hash: await hash(password, salt) }));
  }
  function logout() { localStorage.removeItem(KEY); render(); }

  /** Builds a <dialog>. onSubmit receives the form values; a thrown error is shown inline. */
  function modal(html, onSubmit) {
    const d = document.createElement('dialog');
    d.className = 'pm-modal';
    d.innerHTML = '<button type="button" class="pm-close" aria-label="Close">×</button>' + html;
    document.body.append(d);
    d.querySelector('.pm-close').onclick = () => d.close();
    d.addEventListener('close', () => d.remove());
    d.querySelectorAll('form').forEach(f => f.onsubmit = async e => {
      e.preventDefault();
      const btn = f.querySelector('[type=submit]'), msg = f.querySelector('.pm-error');
      btn.disabled = true; msg.textContent = '';
      try { await onSubmit(Object.fromEntries(new FormData(f)), f, d); }
      catch (err) {
        msg.textContent = err instanceof TypeError ? 'Could not reach the server. Check your connection.' : err.message;
      }
      btn.disabled = false;
    });
    d.showModal();
    return d;
  }

  const field = (label, name, attrs) => `<label>${label}<input name="${name}" ${attrs}></label>`;
  const foot = text => `<p class="pm-error" role="alert"></p><button type="submit" class="pm-primary">${text}</button>`;

  function open(tab = 'login', then = null) {
    pending = then;
    const email = field('Email', 'email', 'type="email" required autocomplete="email"');
    const d = modal(`
      <div class="pm-tabs">
        <button type="button" data-tab="login">Log in</button>
        <button type="button" data-tab="register">Create account</button>
      </div>
      <form data-form="login">${email}
        ${field('Password', 'password', 'type="password" required autocomplete="current-password"')}
        ${foot('Log in')}</form>
      <form data-form="register">
        ${field('Name', 'name', 'required maxlength="80" autocomplete="name"')}${email}
        ${field('Phone (optional)', 'phone', 'type="tel" autocomplete="tel"')}
        ${field('Password (8+ characters)', 'password', 'type="password" required minlength="8" autocomplete="new-password"')}
        ${foot('Create account')}</form>`,
      async (values, form, dlg) => {
        await (form.dataset.form === 'login' ? login : register)(values);
        dlg.close();
        const next = pending; pending = null;
        if (next) next();
      });
    const show = t => {
      d.querySelectorAll('[data-form]').forEach(f => f.hidden = f.dataset.form !== t);
      d.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === t));
    };
    d.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => show(b.dataset.tab));
    show(tab);
  }

  const requireAuth = then => session() ? then() : open('login', then);

  /** Matches header/hero buttons by data-auth, or by their current text. */
  function kind(el) {
    if (el.dataset.auth) return el.dataset.auth;
    const t = el.textContent.toLowerCase().replace(/[^a-z ]/g, '').trim();
    if (t === 'log in') return 'login';
    if (t === 'list your plot' || t === 'list your property') return 'list';
  }

  function render() {
    const s = session();
    document.querySelectorAll('a,button').forEach(el => {
      if (!el.closest('.pm-modal,.pm-user') && kind(el) === 'login') {
        el.dataset.auth = 'login';
        el.hidden = !!s;
        el.classList.toggle('pm-hidden', !!s);
      }
    });
    document.querySelector('.pm-user')?.remove();
    const anchor = document.querySelector('[data-auth="login"]');
    if (!s || !anchor) return;
    const box = document.createElement('span');
    box.className = 'pm-user';
    box.innerHTML = '<span class="pm-badge"></span><button type="button">Log out</button>';
    box.firstChild.textContent = s.user.name;
    box.firstChild.title = s.user.email;
    box.lastChild.onclick = logout;
    anchor.after(box);
  }

  // Capture phase runs before your old handlers, so the placeholder toast never fires.
  document.addEventListener('click', e => {
    const el = e.target.closest('a,button');
    if (!el || el.closest('.pm-modal,.pm-user')) return;
    const k = kind(el);
    if (k !== 'login' && k !== 'list') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (k === 'login') open('login');
    else requireAuth(() => window.PMListings.openForm());
  }, true);

  render();
  const s = session();
  if (s) api('me', { token: s.token, email: s.user.email }).catch(() => {});

  return { session, api, open, modal, field, foot, requireAuth, logout };
})();
