// PlotMarket: plot submit + the user's own listing status. Uses config.js and auth.js.
const API = window.PM_CONFIG.API_URL;
const TYPES = ['Residential', 'Commercial', 'Agricultural'];

function el(tag, text, css) {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (css) n.style.cssText = css;
  return n;
}

// Resize a photo so it stays under the backend's 800 KB limit.
async function shrink(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return { name: file.name.replace(/\.\w+$/, '') + '.jpg', data: c.toDataURL('image/jpeg', 0.75) };
}

async function post(body) {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...body, authToken: window.PMAuth.session()?.token })
  });
  const out = await res.json();
  if (!out.ok) throw new Error(out.error);
  return out;
}

const FEE_LABEL = '₹100';

function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = el('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = resolve;
    s.onerror = () => { s.remove(); reject(new Error('Payment page load nahi hua.')); };
    document.head.append(s);
  });
}

// Call only when no <dialog> is open, or the payment window stays hidden behind it.
async function payFlow(plotId, trackingId) {
  try {
    const order = await post({ kind: 'payListing', plotId });
    if (!order.paid) {
      await loadCheckout();
      const user = window.PMAuth.session()?.user;
      const result = await new Promise((resolve, reject) => {
        new window.Razorpay({
          key: order.keyId, order_id: order.orderId, amount: order.amount, currency: 'INR',
          name: 'PlotMarket', description: 'Listing fee ' + trackingId,
          prefill: { name: user?.name, email: user?.email },
          handler: resolve,
          modal: { ondismiss: () => reject(new Error('Payment poora nahi hua.')) }
        }).open();
      });
      await post({ kind: 'verifyPayment', plotId, paymentId: result.razorpay_payment_id, signature: result.razorpay_signature });
    }
    notice(trackingId, 'Payment mil gaya. Listing admin approval ke liye Pending hai.');
  } catch (err) {
    notice(trackingId, err.message + ' Listing save hai. My listings mein "Pay ' + FEE_LABEL + '" dabayein.');
  }
  refresh();
}

function notice(trackingId, text) {
  const d = el('dialog', '', 'width:min(420px,92vw);text-align:center');
  d.className = 'pm-modal';
  const close = el('button', '×');
  close.type = 'button';
  close.className = 'pm-close';
  close.onclick = () => d.close();
  d.append(close, el('p', 'Aapka Plot ID'), el('strong', trackingId, 'display:block;font-size:26px;letter-spacing:2px;user-select:all'), el('p', text));
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}

// openForm() adds a listing; openForm(plot) edits one.
function openForm(plot) {
  const s = window.PMAuth.session();
  if (!s) return window.PMAuth.open('login', openForm);
  const input = (label, name, attrs) => `<label>${label}<input name="${name}" ${attrs}></label>`;
  const d = el('dialog');
  d.className = 'pm-modal';
  d.innerHTML = `<button type="button" class="pm-close" aria-label="Close">×</button>
    <h2>Submit a plot listing</h2><form>
    ${input('Listing title', 'title', 'required maxlength="120"')}
    <label>Plot type<select name="type">${TYPES.map(t => `<option>${t}</option>`).join('')}</select></label>
    ${input('Location', 'location', 'required')}
    ${input('Area in डिसमिल (decimal)', 'areaDecimal', 'type="number" step="any" min="0.01" required')}
    ${input('Rate per डिसमिल (₹)', 'ratePerDecimal', 'type="number" step="any" min="1" required')}
    ${input('Area (sq.ft.), auto', 'area', 'readonly')}
    ${input('Expected price (₹), auto', 'price', 'readonly')}
    ${input('Road width / access', 'road', 'required')}
    <label>Description<textarea name="description" required rows="3" maxlength="1000"></textarea></label>
    ${input('Instagram / Facebook link (optional)', 'socialUrl', 'type="url" placeholder="https://www.instagram.com/…" pattern="https://(www\\.|m\\.|web\\.)?(instagram\\.com|facebook\\.com|fb\\.watch|fb\\.com)/.*"')}
    <div class="pm-media">
      ${input('Photos (kam se kam 2, jyada se jyada 4)', 'photos', 'type="file" required multiple accept="image/*"')}
    </div>
    <p class="pm-error" role="alert"></p>
    <button type="submit" class="pm-primary">Submit listing</button></form>`;
  document.body.append(d);
  d.querySelector('.pm-close').onclick = () => d.close();
  d.addEventListener('close', () => d.remove());

  const form = d.querySelector('form');
  if (!plot) form.querySelector('[type=submit]').textContent = 'Submit & pay ' + FEE_LABEL;
  if (plot) {
    d.querySelector('h2').textContent = 'Edit listing';
    d.querySelector('.pm-media').remove();
    ['title', 'type', 'location', 'areaDecimal', 'ratePerDecimal', 'area', 'price', 'road', 'description', 'socialUrl']
      .forEach(n => form.elements[n].value = String(plot[n] ?? '').replace(/^'/, ''));
    form.querySelector('[type=submit]').textContent = 'Save changes';
  }
  // Red star on every field; Submit stays off until everything is filled.
  form.querySelectorAll('label').forEach(label => {
    if (label.querySelector('[name=socialUrl]')) return;
    const title = el('span', label.firstChild.textContent);
    title.append(el('span', ' *', 'color:#c62828'));
    label.firstChild.replaceWith(title);
  });
  const submit = form.querySelector('[type=submit]');
  const check = () => {
    if (submit.dataset.busy) return;
    const decimal = Number(form.elements.areaDecimal.value), rate = Number(form.elements.ratePerDecimal.value);
    if (decimal > 0 && rate > 0) {
      form.elements.area.value = Math.round(decimal * 435.6 * 100) / 100;
      form.elements.price.value = Math.round(decimal * rate);
    }
    const count = form.elements.photos?.files.length || 0;
    const mediaOk = !!plot || (count >= 2 && count <= 4);
    const link = form.elements.socialUrl;
    form.querySelector('.pm-error').textContent =
      !plot && count && !mediaOk ? '2 se 4 photos ek saath chunein.' :
      link.value && !link.checkValidity() ? 'Instagram ya Facebook ka poora link (https://…) paste karein.' : '';
    const filled = [...form.querySelectorAll('input:not([type=file]):not([name=socialUrl]), textarea')].every(f => f.value.trim());
    submit.disabled = !(filled && form.checkValidity() && mediaOk);
    submit.style.cursor = submit.disabled ? 'not-allowed' : 'pointer';
  };
  form.addEventListener('input', check);
  form.addEventListener('change', check);
  check();

  form.onsubmit = async e => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]'), msg = form.querySelector('.pm-error');
    const files = plot ? [] : [...form.elements.photos.files];
    const blank = ['title', 'location', 'road', 'description'].some(n => !form.elements[n].value.trim());
    if (blank) { msg.textContent = 'Saari fields bharna zaroori hai.'; return; }
    btn.disabled = true;
    btn.dataset.busy = '1';
    msg.textContent = 'Submitting…';
    try {
      const data = Object.fromEntries(new FormData(form));
      delete data.photos;
      if (plot) {
        await post({ ...data, kind: 'update', plotId: plot.id });
      } else {
        var saved = await post({ ...data, kind: 'plot',
          images: await Promise.all(files.map(shrink)) });
      }
      if (!plot) {
        d.close();
        payFlow(saved.id, saved.trackingId);
        return;
      }
      form.replaceWith(el('p', plot ? 'Edit request bhej di gayi. Admin approval ke baad changes dikhenge.' : 'Listing submit ho gayi. Status "My listings" mein dekhein.'));
      if (saved?.trackingId) {
        const box = el('div', '', 'margin-top:12px;padding:14px;border:2px dashed #1b7249;border-radius:10px;text-align:center');
        const copy = el('button', 'Copy ID', 'padding:8px 16px;border:1px solid #1b7249;border-radius:8px;background:#fff;color:#1b7249;font-weight:700;cursor:pointer');
        copy.type = 'button';
        copy.onclick = () => navigator.clipboard.writeText(saved.trackingId).then(() => copy.textContent = 'Copied ✔');
        box.append(
          el('div', 'Aapka Plot ID'),
          el('strong', saved.trackingId, 'display:block;margin:6px 0 10px;font-size:26px;letter-spacing:2px'),
          copy,
          el('p', 'Ise note kar lein. Status janne ke liye PlotMarket customer care ko ye ID batayein.', 'margin:10px 0 0;font-size:13px'));
        d.append(box);
      }
      refresh();
    } catch (err) {
      msg.textContent = err.message;
      delete btn.dataset.busy;
      btn.disabled = false;
    }
  };
  d.showModal();
}

// auth.js blocks guests before this runs.
document.addEventListener('click', e => {
  const b = e.target.closest('a,button');
  if (!b || b.closest('.pm-modal,.pm-user')) return;
  const text = b.textContent.toLowerCase().replace(/[^a-z ]/g, '').trim();
  if (b.dataset.auth !== 'list' && text !== 'list your plot' && text !== 'list your property') return;
  e.preventDefault();
  e.stopImmediatePropagation();
  openForm();
}, true);

// "My listings": visible only to the logged-in user, with approval status.
let shownFor = null;

async function showMine() {
  const token = window.PMAuth.session()?.token || null;
  shownFor = token;
  const out = token ? await (await fetch(API + '?' + new URLSearchParams({ action: 'myPlots', token }))).json() : null;
  if (token !== shownFor) return; // logged out or switched while loading
  document.getElementById('pm-mine')?.remove();
  if (!out?.ok) return;

  const section = el('section', '', 'max-width:1160px;margin:32px auto;padding:0 16px');
  section.id = 'pm-mine';
  const grid = el('div', '', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:20px');
  section.append(el('h2', 'My listings', 'margin-bottom:16px'), grid);
  if (!out.plots.length) grid.append(el('p', 'Aapne abhi koi plot list nahi kiya hai.'));

  for (const p of out.plots) {
    const status = String(p.status).trim().toLowerCase();
    const [label, bg, color] =
      status === 'sold' ? ['SOLD', '#b3261e', '#fff'] :
      status === 'payment pending' ? ['₹ Payment pending', '#fde8e6', '#a4261d'] :
      status === 'approved' ? ['✔ Approved', '#e3f1e9', '#14623c'] :
      status === 'rejected' ? ['✖ Not approved', '#fde8e6', '#a4261d'] :
      ['⏳ Pending approval', '#fff3d6', '#7a5200'];
    const card = el('article', '', 'border:1px solid #dce8e1;border-radius:14px;overflow:hidden;background:#fff');
    const id = String(p.image || '').match(/[?&]id=([\w-]+)/);
    if (id) {
      const img = el('img', '', 'width:100%;height:180px;object-fit:cover;display:block');
      img.src = `https://drive.google.com/thumbnail?id=${id[1]}&sz=w800`;
      img.alt = p.title;
      card.append(img);
      const ids = (p.imageUrls || []).map(u => String(u).match(/[?&]id=([\w-]+)/)?.[1]).filter(Boolean);
      if (ids.length > 1) {
        let n = 0;
        const timer = setInterval(() => {
          if (!img.isConnected) return clearInterval(timer);
          n = (n + 1) % ids.length;
          img.src = `https://drive.google.com/thumbnail?id=${ids[n]}&sz=w800`;
        }, 3000);
      }
    }
    const body = el('div', '', 'padding:16px');
    body.append(
      el('span', label, `display:inline-block;padding:6px 12px;border-radius:99px;font-weight:700;background:${bg};color:${color}`),
      el('h3', p.title, 'margin:10px 0 6px'),
      el('p', p.trackingId ? 'Plot ID: ' + p.trackingId : '', 'font-weight:700;user-select:all'),
      el('p', `${p.location} · ${p.areaDecimal ? p.areaDecimal + ' डिसमिल · ' : ''}${p.area} sq.ft.`),
      el('strong', '₹' + Number(p.price).toLocaleString('en-IN')));
    const edit = String(p.editStatus || '').toLowerCase();
    if (edit === 'pending' || edit === 'rejected') {
      body.append(el('p', edit === 'pending' ? '⏳ Edit request pending hai' : '✖ Edit request reject ho gayi',
        'margin:10px 0 0;font-size:13px;font-weight:700;color:' + (edit === 'pending' ? '#7a5200' : '#a4261d')));
    }
    if (status !== 'sold') {
      const actions = el('div', '', 'display:flex;gap:8px;margin-top:12px');
      const button = (text, run) => {
        const b = el('button', text, 'padding:8px 14px;border:1px solid #1b7249;border-radius:8px;background:#fff;color:#1b7249;font-weight:700;cursor:pointer');
        b.type = 'button';
        b.onclick = run;
        actions.append(b);
      };
      if (status === 'payment pending') button('Pay ' + FEE_LABEL, () => payFlow(p.id, p.trackingId));
      button('Edit', () => openForm(p));
      // Visible but locked: only the admin can mark a plot sold, in the sheet.
      const sold = el('button', 'Mark as sold', 'padding:8px 14px;border:1px solid #999;border-radius:8px;background:#eee;color:#555;font-weight:700;filter:blur(1.5px);opacity:.6;cursor:not-allowed');
      sold.type = 'button';
      sold.disabled = true;
      actions.append(sold);
      body.append(actions);
    }
    if (/^https:\/\//i.test(p.socialUrl || '')) {
      const a = el('a', /instagram/i.test(p.socialUrl) ? 'Instagram par dekhein ↗' : 'Facebook par dekhein ↗',
        'display:block;margin-top:8px;color:#1b7249;font-weight:700');
      a.href = p.socialUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      body.append(a);
    }
    card.append(body);
    if (String(p.videoUrl).startsWith('https://drive.google.com/file/d/')) {
      const video = el('iframe', '', 'width:100%;height:180px;border:0;display:block');
      video.src = p.videoUrl;
      video.title = 'Plot video';
      video.allowFullscreen = true;
      card.append(video);
    }
    grid.append(card);
  }
  const heading = [...document.querySelectorAll('h2')].find(h => h.textContent.includes('Plots you may like'));
  const anchor = heading?.closest('section');
  anchor ? anchor.before(section) : document.body.append(section);
}

const refresh = () => showMine().catch(err => console.error(err));

// auth.js changes the header on login and logout; reload when the user changes.
new MutationObserver(() => {
  if ((window.PMAuth.session()?.token || null) !== shownFor) refresh();
}).observe(document.body, { childList: true, subtree: true });
refresh();

// Hero wallpaper slideshow
(() => {
  const slides = document.querySelectorAll('#heroSlider .slide');
  const dotsBox = document.getElementById('sliderDots');
  if (slides.length < 2) return;
  let current = 0, timer;
  dotsBox?.replaceChildren();
  const dots = [...slides].map((_, i) => {
    const dot = el('button', '', 'width:10px;height:10px;margin:0 4px;padding:0;border:0;border-radius:50%;cursor:pointer');
    dot.type = 'button';
    dot.setAttribute('aria-label', 'Photo ' + (i + 1));
    dot.onclick = () => show(i);
    dotsBox?.append(dot);
    return dot;
  });
  function show(n) {
    current = n;
    slides.forEach((s, i) => s.classList.toggle('active', i === n));
    dots.forEach((d, i) => d.style.background = i === n ? '#fff' : 'rgba(255,255,255,.5)');
    clearInterval(timer);
    timer = setInterval(() => show((current + 1) % slides.length), 4000);
  }
  show(0);
})();

// Footer and "Submit a plot listing" buttons -> login / listing form
(() => {
  const clean = n => n.textContent.toLowerCase().replace(/[^a-z ]/g, '').trim();
  document.querySelectorAll('footer a, footer button').forEach(n => {
    if (clean(n) === 'login coming soon') n.textContent = 'Log in';
  });
  window.addEventListener('click', e => {
    const b = e.target.closest('a,button');
    if (!b || b.closest('.pm-modal,.pm-user')) return;
    const text = clean(b);
    const inFooter = !!b.closest('footer');
    const isList = text === 'submit a plot listing' || (inFooter && (text === 'submit listing' || text === 'list a plot'));
    const isLogin = inFooter && text === 'log in';
    if (!isList && !isLogin) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (isList) openForm();
    else if (!window.PMAuth.session()) window.PMAuth.open('login');
  }, true);
})();

// Public "Details" popup with every listing field and a photo slideshow
(() => {
  let plots = [];
  fetch(API + '?action=list').then(r => r.json()).then(out => {
    plots = out.plots || [];
    if (out.ok) showOnlyDatabasePlots();
  }).catch(err => console.error(err));

  // Hides the demo cards that are not in the database, also after a filter or search redraws the list.
  function showOnlyDatabasePlots() {
    const grid = document.getElementById('listingGrid');
    if (!grid) return;
    const apply = () => {
      let visible = 0;
      [...grid.children].forEach(card => {
        const text = card.textContent;
        const real = plots.some(p => text.includes(clean(p.title)) && text.includes(clean(p.location)));
        card.style.display = real ? '' : 'none';
        if (real) visible++;
      });
      const line = document.getElementById('resultLine');
      if (line) line.textContent = `Showing ${visible} listings`;
    };
    new MutationObserver(apply).observe(grid, { childList: true });
    apply();
  }
  const sub = document.querySelector('#plots .sub');
  if (sub) sub.textContent = 'Browse listings or use the filters to narrow your search.';

  const clean = v => String(v ?? '').replace(/^'/, '');
  const rupees = v => '₹' + Number(v).toLocaleString('en-IN');

  const buyer = () => {
    try { return JSON.parse(localStorage.getItem('pm_buyer')); } catch { return null; }
  };

  // Buyer login is separate from the seller login in the header.
  function buyerAuth(then) {
    const input = (label, name, attrs) => `<label>${label}<input name="${name}" ${attrs}></label>`;
    const foot = text => `<p class="pm-error" role="alert"></p><button type="submit" class="pm-primary">${text}</button>`;
    const phone = input('Mobile number *', 'phone', 'type="tel" required autocomplete="tel"');
    const d = el('dialog', '', 'width:min(420px,92vw)');
    d.className = 'pm-modal';
    d.innerHTML = `<button type="button" class="pm-close" aria-label="Close">×</button>
      <h2>Buyer login</h2><p>Visit book karne ke liye pehle login karein.</p>
      <div class="pm-tabs"><button type="button" data-tab="buyerLogin">Log in</button><button type="button" data-tab="buyerRegister">New buyer</button></div>
      <form data-form="buyerLogin">${phone}
        ${input('Password *', 'password', 'type="password" required autocomplete="current-password"')}${foot('Log in')}</form>
      <form data-form="buyerRegister">
        ${input('Name *', 'name', 'required maxlength="80" autocomplete="name"')}${phone}
        ${input('Email', 'email', 'type="email" autocomplete="email"')}
        ${input('City / Village *', 'city', 'required maxlength="100"')}
        ${input('Aapka budget (₹) *', 'budget', 'type="number" required min="1" step="any"')}
        ${input('Password (8+ characters) *', 'password', 'type="password" required minlength="8" autocomplete="new-password"')}
        ${foot('Create buyer account')}</form>`;
    d.querySelector('.pm-close').onclick = () => d.close();
    d.addEventListener('close', () => d.remove());
    const tab = name => {
      d.querySelectorAll('[data-form]').forEach(f => f.hidden = f.dataset.form !== name);
      d.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === name));
    };
    d.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => tab(b.dataset.tab));
    d.querySelectorAll('form').forEach(form => form.onsubmit = async e => {
      e.preventDefault();
      const send = form.querySelector('[type=submit]'), msg = form.querySelector('.pm-error');
      send.disabled = true;
      msg.textContent = 'Please wait…';
      try {
        const out = await post({ ...Object.fromEntries(new FormData(form)), kind: form.dataset.form });
        localStorage.setItem('pm_buyer', JSON.stringify(out.buyer));
        d.close();
        then();
      } catch (err) {
        msg.textContent = err.message;
        send.disabled = false;
      }
    });
    tab('buyerLogin');
    document.body.append(d);
    d.showModal();
  }

  function visit(p) {
    const who = buyer();
    if (!who) return buyerAuth(() => visit(p));
    const day = offset => new Date(Date.now() + offset * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const d = el('dialog', '', 'width:min(420px,92vw)');
    d.className = 'pm-modal';
    d.innerHTML = `<button type="button" class="pm-close" aria-label="Close">×</button>
      <h2>Visit plot</h2><p></p><form>
      <label>Visit date *<input name="date" type="date" required min="${day(1)}" max="${day(14)}"></label>
      <label>Available slot *<select name="slot" required disabled><option value="">Pehle date chunein</option></select></label>
      <p class="pm-error" role="alert"></p>
      <button type="submit" class="pm-primary">Confirm visit</button></form>`;
    d.querySelector('p').textContent = `${clean(p.title)} · ${p.trackingId || ''}`;
    const form = d.querySelector('form'), slot = form.elements.slot, date = form.elements.date;
    const msg = form.querySelector('.pm-error');
    const account = el('p', `Buyer: ${who.name} · ${who.phone} `, 'font-size:13px');
    const out = el('button', 'Log out', 'border:0;background:none;color:#1b7249;text-decoration:underline;cursor:pointer');
    out.type = 'button';
    out.onclick = () => { localStorage.removeItem('pm_buyer'); d.close(); };
    account.append(out);
    form.before(account);
    d.querySelector('.pm-close').onclick = () => d.close();
    d.addEventListener('close', () => d.remove());

    async function loadSlots() {
      const chosen = date.value;
      slot.disabled = true;
      slot.replaceChildren(new Option('Loading…', ''));
      msg.textContent = '';
      try {
        const out = await (await fetch(API + '?' + new URLSearchParams({ action: 'slots', plotId: p.id, date: chosen }))).json();
        if (chosen !== date.value) return; // date changed while loading
        if (!out.ok) throw new Error(out.error);
        slot.replaceChildren(new Option(out.slots.length ? 'Slot chunein' : 'Is din koi slot khaali nahi', ''), ...out.slots.map(s => new Option(s, s)));
        slot.disabled = !out.slots.length;
      } catch (err) {
        slot.replaceChildren(new Option('Slot load nahi hua', ''));
        msg.textContent = err.message;
      }
    }
    date.onchange = loadSlots;

    form.onsubmit = async e => {
      e.preventDefault();
      const send = form.querySelector('[type=submit]');
      const data = Object.fromEntries(new FormData(form));
      send.disabled = true;
      msg.textContent = 'Booking…';
      try {
        await post({ ...data, kind: 'visit', plotId: p.id, buyerToken: who.token });
        const when = new Date(data.date + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
        form.replaceWith(el('p', `Visit confirmed: ${when}, ${data.slot}. Plot ID ${p.trackingId || ''}. Ise note kar lein.`));
      } catch (err) {
        if (err.message === 'Please log in again.') {
          localStorage.removeItem('pm_buyer');
          d.close();
          return buyerAuth(() => visit(p));
        }
        await loadSlots();
        msg.textContent = err.message;
        send.disabled = false;
      }
    };
    document.body.append(d);
    d.showModal();
  }

  function show(p) {
    const d = el('dialog', '', 'width:min(540px,92vw);padding:18px');
    d.className = 'pm-modal';
    const close = el('button', '×');
    close.type = 'button';
    close.className = 'pm-close';
    close.setAttribute('aria-label', 'Close');
    close.onclick = () => d.close();
    d.append(close, el('h2', clean(p.title), 'font-size:21px;margin:0 0 10px'));

    const ids = (p.imageUrls || []).map(u => String(u).match(/[?&]id=([\w-]+)/)?.[1]).filter(Boolean);
    let timer;
    if (ids.length) {
      const img = el('img', '', 'width:100%;height:min(230px,32vh);object-fit:contain;background:#10251b;border-radius:10px;display:block');
      const count = el('span', '', 'font-weight:700');
      let n = 0;
      const go = step => {
        n = (n + step + ids.length) % ids.length;
        img.src = `https://drive.google.com/thumbnail?id=${ids[n]}&sz=w1200`;
        img.alt = `Plot photo ${n + 1}`;
        count.textContent = `${n + 1} / ${ids.length}`;
        clearInterval(timer);
        if (ids.length > 1) timer = setInterval(() => go(1), 3500);
      };
      d.append(img);
      if (ids.length > 1) {
        const bar = el('div', '', 'display:flex;justify-content:center;align-items:center;gap:16px;margin-top:10px');
        const arrow = (text, step, label) => {
          const b = el('button', text, 'width:38px;height:38px;border-radius:50%;border:1px solid #1b7249;background:#fff;color:#1b7249;font-size:20px;cursor:pointer');
          b.type = 'button';
          b.setAttribute('aria-label', label);
          b.onclick = () => go(step);
          return b;
        };
        bar.append(arrow('‹', -1, 'Previous photo'), count, arrow('›', 1, 'Next photo'));
        d.append(bar);
      }
      go(0);
    }

    if (String(p.videoUrl).startsWith('https://drive.google.com/file/d/')) {
      const video = el('iframe', '', 'width:100%;height:320px;border:0;margin-top:10px');
      video.src = p.videoUrl;
      video.title = 'Plot video';
      video.allowFullscreen = true;
      d.append(video);
    }

    const grid = el('div', '', 'display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:6px;margin-top:10px;font-size:13px');
    const add = (label, value, wide) => {
      if (value === '' || value === undefined) return;
      const box = el('div', '', 'border:1px solid #dce8e1;border-radius:8px;padding:5px 9px' + (wide ? ';grid-column:1/-1' : ''));
      box.append(el('small', label, 'display:block;color:#566a5e'), el('strong', clean(value), 'white-space:pre-wrap;overflow-wrap:anywhere'));
      grid.append(box);
    };
    add('Plot ID', p.trackingId);
    add('Plot type', p.type);
    add('Location', p.location);
    add('Area (डिसमिल)', p.areaDecimal);
    add('Rate per डिसमिल', p.ratePerDecimal ? rupees(p.ratePerDecimal) : '');
    add('Area (sq.ft.)', p.area);
    add('Expected price', rupees(p.price));
    add('Road width / access', p.road);
    add('Description', p.description, true);
    d.append(grid);
    // Stays at the bottom of the popup, so it is visible without scrolling.
    const actions = el('div', '', 'position:sticky;bottom:-18px;display:flex;gap:8px;margin:10px -18px -18px;padding:10px 18px;background:#fff');
    [['Visit plot', visit, 'flex:1']].forEach(([text, run, css]) => {
      const b = el('button', text, css + ';padding:10px');
      b.type = 'button';
      b.className = 'pm-primary';
      b.onclick = () => run(p);
      actions.append(b);
    });
    d.append(actions);

    if (/^https:\/\//i.test(p.socialUrl || '')) {
      const a = el('a', /instagram/i.test(p.socialUrl) ? 'Instagram par dekhein ↗' : 'Facebook par dekhein ↗', 'display:block;margin-top:14px;color:#1b7249;font-weight:700');
      a.href = p.socialUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      d.append(a);
    }

    d.addEventListener('close', () => { clearInterval(timer); d.remove(); });
    document.body.append(d);
    d.showModal();
  }

  window.addEventListener('click', e => {
    const button = e.target.closest('#listingGrid button, #listingGrid a');
    if (!button || button.textContent.trim().toLowerCase() !== 'details') return;
    let card = button;
    while (card.parentElement && card.parentElement.id !== 'listingGrid') card = card.parentElement;
    const text = card.textContent;
    const plot = plots.find(p => text.includes(clean(p.title)) && text.includes(clean(p.location)) && text.includes(rupees(p.price)));
    if (!plot) return; // sample listings keep their old popup
    e.preventDefault();
    e.stopImmediatePropagation();
    show(plot);
  }, true);
})();
