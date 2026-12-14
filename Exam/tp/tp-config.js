/* Address of the exam server (Apps Script web app).
   Paste here the /exec link given by Deploy > New deployment > Web app. */
window.TP_API = 'https://script.google.com/macros/s/AKfycbwNDT2NlDnclBLORGVwxhq8uw7rgcOVjMj3xOvSLz3HO-50CGvrFMhfVaBXADY98Ghl1g/exec';

/* Several groups at the same time (about 30 students each): one copy of the Sheet and its
   Apps Script per group, each deployed as a web app. Paste each /exec link below.
   Students open tp.html?s=G1 … tp.html?s=G7; the teacher chooses the group at the top.
   While only one link is filled in, the pages work as before with that single server. */
window.TP_SERVERS = {
  G1: 'https://script.google.com/macros/s/AKfycbysbuB_uquk3BUTqgtGTEhLxn-em4HB04T4-sPa-ZasCKPGZD4t4IsLDX87pXduQhU_/exec',
  G2: 'https://script.google.com/macros/s/AKfycbyAn0Pnpzrsfnu12tVQ-mP2bPXIHRVl4qPPDompRZPN41AaK3Rc2ANQy90fO2enqlGD4g/exec',
  G3: 'https://script.google.com/macros/s/AKfycbxO1apbY8ZXRT2T29JgvWYQrimlrqOKG_RJLa3zngi8kEaIeE4FCPeS_sRZnZfHmpF5/exec',
  G4: 'https://script.google.com/macros/s/AKfycbwfi5LO5-r5MToFqwW7uu72gMZJOI0My_eKL8QuCfc0oKkK5obiNS7mtrxUlqFAUx1d/exec',
  G5: 'https://script.google.com/macros/s/AKfycbyBLAPWzA_a8UVUSF8zPHfPLtYugCi1t3Ir774YS-9w1cH3hewl4_RzHcjAzmkSwq1laQ/exec',
  G6: 'https://script.google.com/macros/s/AKfycbxIyi8BsdnUSxF4Dkm1TQPDOdr-eXtz0WSQNc1Wk506gh5In6R1IrEEMuygRxa1E63S/exec',
  G7: 'https://script.google.com/macros/s/AKfycby0ATQMdGsbdYNFjyMGR6uzc7LxWvealr1GQN5f4uio-AUeeX7k-g8OhjGVp3n9_lHB/exec'
};
/* Word shown before the key: "Group G2" (use 'Session' for keys 1, 2, 3) */
window.TP_SERVER_WORD = 'Group';
