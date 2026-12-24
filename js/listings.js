window.PMListings = (() => {
  function openForm() {
    const A = window.PMAuth;
    if (!A.session()) return A.open('login', openForm);
    const { field, foot } = A;
    A.modal(`<h2>List your plot</h2><form>
      ${field('Title', 'title', 'required maxlength="120"')}
      ${field('Location', 'location', 'required maxlength="160" placeholder="City, area or district"')}
      <label>Plot type<select name="type">
        <option>Residential</option><option>Commercial</option><option>Agricultural</option></select></label>
      ${field('Price (₹)', 'price', 'type="number" required min="1"')}
      ${field('Area (sq.ft.)', 'area_sqft', 'type="number" required min="1"')}
      ${foot('Submit plot')}</form>`,
      async (plot, form) => {
        const s = A.session();
        if (!s) {
          A.open('login'); // the listing form stays open underneath, so nothing typed is lost
          throw new Error('Your session ended. Log in, then submit again.');
        }
        const out = await A.api('createPlot', { token: s.token, email: s.user.email, plot });
        const p = document.createElement('p');
        p.textContent = `Thanks, ${out.owner_name}. Your plot was submitted and is pending review.`;
        form.replaceWith(p);
      });
  }
  return { openForm };
})();
