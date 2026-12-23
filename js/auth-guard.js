// Line 1
import { saveAuthSession, clearAuthSession } from './auth-guard.js';

// ... aapka existing login fetch code ...
const data = await res.json();

if (!data.ok || !data.user) {
  clearAuthSession(); // <-- yahan
  showAuthMessage(data.error || 'Login failed.');
  return;
}

saveAuthSession(data.user); // <-- yahan
closeAuthModal();
updateNavbarAuthUI(data.user);

const PLOTMARKET_AUTH_KEY = 'plotmarket_user';

export function getApprovedSession() {
  try {
    const raw = localStorage.getItem(PLOTMARKET_AUTH_KEY);
    const session = raw ? JSON.parse(raw) : null;
    if (!session || !session.token) return null;
    if (String(session.status || '').toLowerCase() !== 'approved') return null;
    return session;
  } catch (_) {
    return null;
  }
}

export function saveAuthSession(user) {
  if (!user || !user.token || String(user.status || '').toLowerCase() !== 'approved') {
    localStorage.removeItem(PLOTMARKET_AUTH_KEY);
    return;
  }
  localStorage.setItem(
    PLOTMARKET_AUTH_KEY,
    JSON.stringify({
      id: user.id,
      name: user.name,
      email: user.email,
      status: user.status,
      token: user.token,
    })
  );
}

export function clearAuthSession() {
  localStorage.removeItem(PLOTMARKET_AUTH_KEY);
}

export async function verifySessionWithServer(apiUrl) {
  const session = getApprovedSession();
  if (!session) return null;

  const url = `${apiUrl}?action=verify&token=${encodeURIComponent(session.token)}`;
  const res = await fetch(url);
  const data = await res.json();

  if (!data.ok || !data.user) {
    clearAuthSession();
    return null;
  }
  saveAuthSession(data.user);
  return data.user;
}

export function guardPlotListing(event, onAllowed, onBlocked) {
  const session = getApprovedSession();
  if (!session) {
    if (event) event.preventDefault();
    if (typeof onBlocked === 'function') {
      onBlocked('Pehle approved account se Login karein, uske baad hi naya plot list kar payenge.');
    }
    return null;
  }
  if (typeof onAllowed === 'function') onAllowed(session);
  return session;
}
