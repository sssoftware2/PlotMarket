// PlotMarket: plot submit + approved listing cards. Uses config.js and auth.js.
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

function openForm() {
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
    ${input('Area (sq.ft.)', 'area', 'type="number" required min="1"')}
    ${input('Expected price (₹)', 'price', 'type="number" required min="1"')}
    ${input('Road width / access', 'road', '')}
    <label>Description<textarea name="description" rows="3" maxlength="1000"></textarea></label>
    ${input('Plot photos (up to 3)', 'photos', 'type="file" multiple accept="image/jpeg,image/png,image/webp"')}
    <p class="pm-error" role="alert"></p>
    <button type="submit" class="pm-primary">Submit listing</button></form>`;
  document.body.append(d);
  d.querySelector('.pm-close').onclick = () => d.close();
  d.addEventListener('close', () => d.remove());

  const form = d.querySelector('form');
  form.onsubmit = async e => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]'), msg = form.querySelector('.pm-error');
    const files = [...form.elements.photos.files];
    if (files.length > 3) { msg.textContent = 'Sirf 3 photos chunein.'; return; }
    btn.disabled = true;
    msg.textContent = 'Submitting…';
    try {
      const data = Object.fromEntries(new FormData(form));
      delete data.photos;
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          ...data, kind: 'plot', authToken: window.PMAuth.session()?.token,
          images: await Promise.all(files.map(shrink))
        })
      });
      const out = await res.json();
      if (!out.ok) throw new Error(out.error);
      form.replaceWith(el('p', 'Listing submit ho gayi. Admin approval ke baad dikhegi.'));
    } catch (err) {
      msg.textContent = err.message;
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

async function showApproved() {
  const out = await (await fetch(API + '?action=list')).json();
  if (!out.ok || !out.plots.length) return;
  const section = el('section', '', 'max-width:1160px;margin:32px auto;padding:0 16px');
  const grid = el('div', '', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:20px');
  section.append(el('h2', 'New approved listings', 'margin-bottom:16px'), grid);
  section.id = 'pm-approved';
  document.head.append(el('style', 'body:not(:has(.pm-user)) #pm-approved{display:none}'));
  for (const p of out.plots) {
    const card = el('article', '', 'border:1px solid #dce8e1;border-radius:14px;overflow:hidden;background:#fff');
    const id = String(p.image || '').match(/[?&]id=([\w-]+)/);
    if (id) {
      const img = el('img', '', 'width:100%;height:180px;object-fit:cover;display:block');
      img.src = `https://drive.google.com/thumbnail?id=${id[1]}&sz=w800`;
      img.alt = p.title;
      card.append(img);
    }
    const body = el('div', '', 'padding:16px');
    body.append(
      el('small', p.type, 'color:#1b7249;font-weight:700'),
      el('h3', p.title, 'margin:6px 0'),
      el('p', `${p.location} · ${p.area} sq.ft.`),
      el('strong', '₹' + Number(p.price).toLocaleString('en-IN')));
    card.append(body);
    grid.append(card);
  }
  const heading = [...document.querySelectorAll('h2')].find(h => h.textContent.includes('Plots you may like'));
  const anchor = heading?.closest('section');
  anchor ? anchor.before(section) : document.body.append(section);
}
showApproved().catch(err => console.error(err));
