/* Address of the exam server (Apps Script web app).
   Paste here the /exec link given by Deploy > New deployment > Web app. */
window.TP_API = 'https://script.google.com/macros/s/AKfycbwNDT2NlDnclBLORGVwxhq8uw7rgcOVjMj3xOvSLz3HO-50CGvrFMhfVaBXADY98Ghl1g/exec';

/* Several groups at the same time (about 30 students each): one copy of the Sheet and its
   Apps Script per group, each deployed as a web app. Paste each /exec link below.
   Students open tp.html?s=G1 … tp.html?s=G7; the teacher chooses the group at the top.
   While only one link is filled in, the pages work as before with that single server. */
window.TP_SERVERS = {
  G1: 'https://script.google.com/macros/s/AKfycbysbuB_uquk3BUTqgtGTEhLxn-em4HB04T4-sPa-ZasCKPGZD4t4IsLDX87pXduQhU_/exec',
  G2: 'https://script.google.com/macros/s/AKfycbzDj-PQXDLchRoIhknDmn7eByjHbJOz7DATnhIFMrVQemv4Ky2t_d0eVli-X08uUcTdNQ/exec',
  G3: 'https://script.google.com/macros/s/AKfycbwSv0n5bqZcAkt5CD9pp0NhVxsB7S-B1qNnOcF_SBw62yztyZX2WHyvuk5WKGPcQCXE/exec',
  G4: 'https://script.google.com/macros/s/AKfycbyJ_6GF651Bj10Og_u6YTvmfa7Ei-TXjD8fJcdYAyyb9jz6rGFqsQwyN7Zz0URCMpO8ig/exec',
  G5: 'https://script.google.com/macros/s/AKfycbzzynGl-f5NKQj0jjD62D7ZIrxQpUL_uekUcBbhHWlV67N5T939gQOkKoIcVT4L9UUh4Q/exec',
  G6: 'https://script.google.com/macros/s/AKfycbxIyi8BsdnUSxF4Dkm1TQPDOdr-eXtz0WSQNc1Wk506gh5In6R1IrEEMuygRxa1E63S/exec',
  G7: 'https://script.google.com/macros/s/AKfycby0ATQMdGsbdYNFjyMGR6uzc7LxWvealr1GQN5f4uio-AUeeX7k-g8OhjGVp3n9_lHB/exec'
};
/* Word shown before the key: "Group G2" (use 'Session' for keys 1, 2, 3) */
window.TP_SERVER_WORD = 'Group';
