/* Address of the exam server (Apps Script web app).
   Paste here the /exec link given by Deploy > New deployment > Web app. */
window.TP_API = 'https://script.google.com/macros/s/AKfycbwNDT2NlDnclBLORGVwxhq8uw7rgcOVjMj3xOvSLz3HO-50CGvrFMhfVaBXADY98Ghl1g/exec';

/* Several groups at the same time (about 30 students each): one copy of the Sheet and its
   Apps Script per group, each deployed as a web app. Paste each /exec link below.
   Students open tp.html?s=G1 … tp.html?s=G7; the teacher chooses the group at the top.
   While only one link is filled in, the pages work as before with that single server. */
window.TP_SERVERS = {
  G1: 'https://script.google.com/macros/s/AKfycbzf54tswoSVRFMzRhDNjCMDod1nWOsByfW84NnrnBb1k21NGIZQVOCVBpGC9XM6ejlX/exec',
  G2: 'https://script.google.com/macros/s/AKfycbyHdm5ccxPN9NBtpUsyErCQ1O5aZ37ia1IGKEkUqLOGgG-Yu7yN0ukcHq1DW0ZmxntuSg/exec',
  G3: 'https://script.google.com/macros/s/AKfycbwnHA0B5Y7kOF_mV0HUe6q_pZMF836DRMyVsG6J5tn-7QEQ7gv1N5-3K-_KRm1UVZCI/exec',
  G4: 'https://script.google.com/macros/s/AKfycbxkIgtMl6dF1SQXx_mSXOQoFnjveibvUI9zQ44uTkBauqYF68IWGBYFepz_4WAjowkrFQ/exec',
  G5: 'https://script.google.com/macros/s/AKfycbyZlk9p6D4ESjRcr3_hKIMQN3NBnAbk6dVAV-iCu8GT6L2qmgRjKCAV8QIyKYLM5KfTjg/exec',
  G6: 'https://script.google.com/macros/s/AKfycbznVBe_LdGHy83CK9UXXmhCPxtBEU7Vne-Qliv29LCg_u5Q2Nw5kHsHPGCMwbZfi5jA/exec',
  G7: 'https://script.google.com/macros/s/AKfycby0C8PZHDTITkuI4Ckn04owqeZa8wY0QLq5aaTkhT-PcAjchghbkmbDWgSzxbz5JH6j/exec'
};
/* Word shown before the key: "Group G2" (use 'Session' for keys 1, 2, 3) */
window.TP_SERVER_WORD = 'Group';

/* Groups the student can choose in the form when the Sheet (Settings > Groups) gives none */
window.TP_GROUPS = ['G1', 'G2', 'G3', 'G4', 'G5'];
