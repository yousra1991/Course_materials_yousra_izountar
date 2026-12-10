/* Address of the exam server (Apps Script web app).
   Paste here the /exec link given by Deploy > New deployment > Web app. */
window.TP_API = 'https://script.google.com/macros/s/AKfycbwNDT2NlDnclBLORGVwxhq8uw7rgcOVjMj3xOvSLz3HO-50CGvrFMhfVaBXADY98Ghl1g/exec';

/* Several sessions at the same time (about 30 students each): one copy of the Sheet and its
   Apps Script per session, each deployed as a web app. Paste each /exec link below.
   Students open tp.html?s=1, tp.html?s=2 or tp.html?s=3; the teacher chooses the session at the top.
   While only one link is filled in, the pages work as before with that single server. */
window.TP_SERVERS = {
  '1': window.TP_API,
  '2': '',
  '3': ''
};
