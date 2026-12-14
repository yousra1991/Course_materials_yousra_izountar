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
  G3: 'https://script.google.com/macros/s/AKfycbyj2E2ZborSm5n5QX2XD6q2fSgGUJT_8yGZVDwI5tJONlL_cyrOjJkqGG_Tojt0FrzR/exec',
  G4: 'https://script.google.com/macros/s/AKfycbwx3184bPRUTFHjOIwPVotv5qLMWyBl7rpTnKI15PCNLfWfF9dtDUgFP_-dpeILDaDoeA/exec',
  G5: 'https://script.google.com/macros/s/AKfycbxR7wNbkn0Sj3tbu7E_W_A7MKFuPI-DSUORwOuvJ9RL-yyn-aaheKENMJPyhr-YfWYAXg/exec',
  G6: 'https://script.google.com/macros/s/AKfycbyNW8qZBZ-3L2Q716GMCSzLmITV5yUPHk1VSNJ0bTmV8bZSDpqdqOhIh8UBMsKwzc9I/exec',
  G7: 'https://script.google.com/macros/s/AKfycbzDTHTcF6tw_NSNoSSU9A7GjAk-wGezkZauCfsl9zNqrcGx3vl4_RD5YkOidcdmzOoN/exec'
};
/* Word shown before the key: "Group G2" (use 'Session' for keys 1, 2, 3) */
window.TP_SERVER_WORD = 'Group';

/* Groups the student can choose in the form when the Sheet (Settings > Groups) gives none */
window.TP_GROUPS = ['G1', 'G2', 'G3', 'G4', 'G5'];
