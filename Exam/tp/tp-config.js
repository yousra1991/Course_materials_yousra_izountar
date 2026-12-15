/* Address of the exam server (Apps Script web app).
   Paste here the /exec link given by Deploy > New deployment > Web app. */
window.TP_API = 'https://script.google.com/macros/s/AKfycbwNDT2NlDnclBLORGVwxhq8uw7rgcOVjMj3xOvSLz3HO-50CGvrFMhfVaBXADY98Ghl1g/exec';

/* Several groups at the same time (about 30 students each): one copy of the Sheet and its
   Apps Script per group, each deployed as a web app. Paste each /exec link below.
   Students open tp.html?s=G1 … tp.html?s=G7; the teacher chooses the group at the top.
   While only one link is filled in, the pages work as before with that single server. */
window.TP_SERVERS = {
  G1: 'https://script.google.com/macros/s/AKfycbyOqm2FaXT4PeIBG_ylQehyG5rx_ID-uJtvWsly_MVtBEiAoP5gvzSyQp3yZ6kvhqvA/exec',
  G2: 'https://script.google.com/macros/s/AKfycbxHiafv6VhlbygioTKnp5GoalSh78qjJXXfdKCrQX3pGPX_7uk5D1_JbCXjgtrCdEkziA/exec',
  G3: 'https://script.google.com/macros/s/AKfycbxR3OMz6luAlkMqQeZ3CglYAmZ6xFkYNSFbZp-g9jAu1sW4nvk4zm34nu-kZD4vDF4Q/exec',
  G4: 'https://script.google.com/macros/s/AKfycbwt93F6uD49uZ3MHrWnoTTg4E5UJmFm46onTV9obYDG62l8y_j6oXSM5sogMGlNKyUkBQ/exec',
  G5: 'https://script.google.com/macros/s/AKfycbz5MQS7p_yZP_K83mWw3FCnTEqfFf08a1w2NTsTmOCw3rE35oq5kz39mN2CRq2M5JfK/exec',
  G6: 'https://script.google.com/macros/s/AKfycbwsRV4mrrGkhbZehFgAR78WowRmR5f6xFo3MhVzqJ3D19tVEl9EZxR5MVv-81D7HIY2/exec',
  G7: 'https://script.google.com/macros/s/AKfycbzDTHTcF6tw_NSNoSSU9A7GjAk-wGezkZauCfsl9zNqrcGx3vl4_RD5YkOidcdmzOoN/exec'
};
/* Word shown before the key: "Group G2" (use 'Session' for keys 1, 2, 3) */
window.TP_SERVER_WORD = 'Group';

/* Groups the student can choose in the form when the Sheet (Settings > Groups) gives none */
window.TP_GROUPS = ['G1', 'G2', 'G3', 'G4', 'G5'];
