# Exams

| Folder | What it is |
| --- | --- |
| `exam.html`, `exam-prof.html` | online QCM exam |
| `tp/` | Java Swing practical exam (`tp.html` for students, `tp-prof.html` for the teacher) |
| `swing/` | the Java compiler and the Swing runner used in the page |

The server code (`Code.gs`) and the teacher key stay in Google Apps Script. They are never in this repository.

## TP exam with many students: one server per session

One Apps Script server is comfortable for about **30 students at the same time**. With more,
the server is too slow and the students see "The exam server does not answer".
For 90 students, use **3 sessions of 30**, each with its own server.

### Set up the 3 servers (once, about 10 minutes)

1. Open the Google Sheet of the TP exam. **File → Make a copy**, two times. The Apps Script is copied with the Sheet.
   Name them "TP – Session 1", "TP – Session 2", "TP – Session 3".
2. In each copy: **Extensions → Apps Script**. Run `setupSheets` if the tabs are missing.
   Then **Deploy → New deployment → Web app**, Execute as **Me**, Who has access **Anyone**. Copy the `/exec` link.
3. Better: make at least one copy from **another Google account** (a second Gmail, a colleague).
   Google allows about 30 scripts running at the same time **per account**, for all its scripts together.
4. Paste the 3 links in `tp/tp-config.js`:

   ```js
   window.TP_SERVERS = {
     '1': 'https://script.google.com/macros/s/…/exec',
     '2': 'https://script.google.com/macros/s/…/exec',
     '3': 'https://script.google.com/macros/s/…/exec'
   };
   ```

   Change `?v=2` to `?v=3` in the two pages if the browsers keep the old file.

### On the day

- Give each group its own link (or QR code):
  - Session 1: `https://yousra1991.github.io/Course_materials_yousra_izountar/Exam/tp/tp.html?s=1`
  - Session 2: `…/Exam/tp/tp.html?s=2`
  - Session 3: `…/Exam/tp/tp.html?s=3`
- A student who opens `tp.html` without `?s=` chooses the session on the first screen.
  After a reload, the student stays on the same session.
- Teacher: open `tp-prof.html`, choose **Session 1 / 2 / 3** at the top. The same teacher key works
  for the 3 servers (the key is the same in each copy of `Code.gs`).
- Each session has its own access code, its own students and its own results (in its own Sheet).

### Less traffic

The waiting room asks the server every 15 to 25 seconds (a random part, so that 30 phones do not call
at the same second), and every 30 seconds during the exam. The teacher page refreshes every 10 seconds.
A student is shown "offline" after 45 seconds without a signal.
