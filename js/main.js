// Lines 1-5
import { guardPlotListing, verifySessionWithServer, clearAuthSession } from './auth-guard.js';
const API_URL = 'https://script.google.com/macros/s/AKfycby-4hQYp1jtnwyiD59pqIIKHGFKLb6iF98_U3Vd1Jc_UAAq1Xm8Nc2WgbV46atMGQXv/exec';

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
