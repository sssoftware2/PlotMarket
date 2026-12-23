// Lines 1-5
import { guardPlotListing, verifySessionWithServer, clearAuthSession } from './auth-guard.js';
const API_URL = 'YOUR_GOOGLE_APPS_SCRIPT_WEB_APP_URL';

// Init ke andar
verifySessionWithServer(API_URL).catch(() => {});

// Button click ke andar
btn.addEventListener('click', async (e) => {
  e.preventDefault();
  const validUser = await verifySessionWithServer(API_URL).catch(() => null);
  if (!validUser) {
    openAuthGate('Pehle approved account se Login karein, uske baad hi naya plot list kar payenge.');
    return;
  }
  // existing modal/form open line
});

// Form submit ke andar
plotForm.addEventListener('submit', async (e) => {
  const session = guardPlotListing(e, null, openAuthGate); // Line 1
  if (!session) return;                                    // Line 2
  e.preventDefault();

  const payload = {
    // ... aapke existing fields ...
    authToken: session.token,
  };
  // fetch POST ...
});
