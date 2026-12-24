window.PMAuth = (() => {
  const KEY = 'pm_session';

  const session = () => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      return s && s.exp > Date.now() ? s : null;
    } catch { return null; }
  };

  // Matches the existing backend: register, login and verify are GET requests.
  async function api(action, data) {
    const res = await fetch(PM_CONFIG.API_URL + '?' + new URLSearchParams({ action, ...data }));
    const out = await res.json();
    if (!out.ok) throw Object.assign(new Error(out.error || 'Please log in again.'), { code: out.code });
    return out;
  }

  function logout() { localStorage.removeItem(KEY); render(); }

  function open(tab = 'login', then = null) {
    const field = (label, name, attrs) => `<label>${label}<input name="${name}" ${attrs} required></label>`;
    const foot = text => `<p class="pm-error" role="alert"></p><button type="submit" class="pm-primary">${text}</button>`;
    const email = field('Email', 'email', 'type="email" autocomplete="email"');
    const d = document.createElement('dialog');
    d.className = 'pm-modal';
    d.innerHTML = `<button type="button" class="pm-close" aria-label="Close">×</button>
      <div class="pm-tabs">
        <button type="button" data-tab="login">Log in</button>
        <button type="button" data-tab="register">Create account</button>
      </div>
      <form data-form="login">${email}
        ${field('Password', 'password', 'type="password" autocomplete="current-password"')}${foot('Log in')}</form>
      <form data-form="register">${field('Name', 'name', 'maxlength="80"')}${email}
        ${field('Password (8+ characters)', 'password', 'type="password" minlength="8" autocomplete="new-password"')}${foot('Create account')}</form>`;
    document.body.append(d);
    d.querySelector('.pm-close').onclick = () => d.close();
    d.addEventListener('close', () => d.remove());

    // Plot submit hone par login token apne aap jodta hai
const realFetch = window.fetch;
window.fetch = (url, options) => {
  try {
    const data = JSON.parse(options.body);
    if (data.kind === 'plot') {
      data.authToken = PMAuth.session()?.token;
      options = { ...options, body: JSON.stringify(data) };
    }
  } catch {}
  return realFetch(url, options);
};
    const show = t => {
      d.querySelectorAll('[data-form]').forEach(f => f.hidden = f.dataset.form !== t);
      d.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === t));
    };
    d.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => show(b.dataset.tab));
    d.querySelectorAll('form').forEach(f => f.onsubmit = async e => {
      e.preventDefault();
      const btn = f.querySelector('[type=submit]'), msg = f.querySelector('.pm-error');
      btn.disabled = true; msg.textContent = '';
      try {
        const out = await api(f.dataset.form, Object.fromEntries(new FormData(f)));
        if (f.dataset.form === 'register') {
          const p = document.createElement('p');
          p.textContent = out.message;
          f.replaceChildren(p);
        } else {
          localStorage.setItem(KEY, JSON.stringify({ user: out.user, token: out.user.token, exp: Date.now() + 864e5 }));
          render();
          d.close();
          if (then) then();
        }
      } catch (err) {
        msg.textContent = err instanceof TypeError ? 'Could not reach the server.' : err.message;
      }
      btn.disabled = false;
    });
    show(tab);
    d.showModal();
  }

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
    box.lastChild.onclick = logout;
    anchor.after(box);
  }

  document.addEventListener('click', e => {
    const el = e.target.closest('a,button');
    if (!el || el.closest('.pm-modal,.pm-user')) return;
    const k = kind(el);
    // Logged-in users fall through to your existing listing form.
    if (k !== 'login' && !(k === 'list' && !session())) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    open('login', k === 'list' ? () => el.click() : null);
  }, true);

  render();
  const s = session();
  if (s) api('verify', { token: s.token }).catch(err => {
    if (err.code === 'NOT_APPROVED_OR_EXPIRED') logout();
  });

  return { session, open, logout };
})();
