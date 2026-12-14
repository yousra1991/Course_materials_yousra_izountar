# Exams

| Folder | What it is |
| --- | --- |
| `exam.html`, `exam-prof.html` | online QCM exam |
| `tp/` | Java Swing practical exam (`tp.html` for students, `tp-prof.html` for the teacher) |
| `swing/` | the Java compiler and the Swing runner used in the page |

The server code (`Code.gs`) and the teacher key stay in Google Apps Script. They are never in this repository.

## TP exam: a subject in parts

A subject can be built **part by part**: when the starting code of a question begins with `// CONTINUE`,
the student page copies the student's own code of the previous question into it the first time it is opened
(paste is disabled, so the code is carried over). "Starting code" then puts back the code of the previous part.
The keys typed in the earlier parts are carried too, so the code is not flagged as "added without typing".
The subjects themselves (with solutions and marking schemes) stay in the private Apps Script, never here.

## TP exam: "Swing help" tab

During the exam, the students have a **Swing help** tab next to "Question" (left panel; the code editor stays
on the right, full screen is kept, no warning). It is a memo of the Swing classes of the labs (JFrame, layouts,
text fields, buttons and events, check boxes and radio buttons, combo boxes, menus, tabs, JList, JTable,
JOptionPane, checking the input, common errors), with a search box. The examples use other subjects (a library,
a sports club): **never the answer of a question**. To change it, edit `tp/swing-help.js` (every example compiles with Java 8).

## TP exam with many students: one server per group

One Apps Script server is comfortable for about **30 students at the same time**. With more,
the server is too slow and the students see "The exam server does not answer".
For up to 7 groups at the same time, use **one copy of the Sheet per group** (G1 … G7), each with its own server.

### Set up the servers (once, about 3 minutes per group)

1. The Google Sheet of the TP exam is **G1**. Open it, **File → Make a copy**, once per other group.
   The Apps Script (`Code.gs`) is copied with the Sheet. Name the copies "TP – G2" … "TP – G7".
2. In each copy: **Extensions → Apps Script**, check that `Code.gs` is there. Run `setupSheets` if the tabs are missing.
   Then **Deploy → New deployment → Web app**, Execute as **Me**, Who has access **Anyone**. Copy the `/exec` link.
3. Paste the links in `tp/tp-config.js`:

   ```js
   window.TP_SERVERS = {
     G1: 'https://script.google.com/macros/s/…/exec',
     G2: 'https://script.google.com/macros/s/…/exec',
     …
     G7: 'https://script.google.com/macros/s/…/exec'
   };
   window.TP_SERVER_WORD = 'Group';
   ```

   A group whose link is empty ('') is not shown: fill only the groups you use.

   Change `?v=3` to `?v=4` in the two pages if the browsers keep the old file.
4. Google allows about **30 scripts running at the same time per Google account**, for all its scripts together.
   With the 5 copies on one account, the 5 groups share this limit. Three things keep the load low (see the table below):
   - in each group's dashboard, **Settings → Heartbeat = 45** ;
   - **start the groups 1 to 2 minutes apart** (G1, then G2…): the "Start" of 30 students together is the peak;
   - if possible, make one or two copies from **another Google account** (a second Gmail, a colleague).

### Load with 5 groups on one Google account (simulation)

Scripts running at the same time on the account (5 × 30 students, one Sheet per group; Google limit ≈ 30).
The durations of Apps Script are estimated, so read these numbers as orders of magnitude:

| How the groups start | Peak | Seconds above 25 |
| --- | --- | --- |
| 1 group alone (today) | 27 | 0 |
| 5 groups together, heartbeat 30 s | about 110 | about 40 |
| 5 groups together, heartbeat 45 s | about 90 | about 35 |
| **5 groups, 90 s to 2 min apart, heartbeat 45 s** | **28** | **0** |

The peaks are the "Start" of a group and the automatic hand-in at the end. **Start the groups 1 to 2 minutes
apart** (G1, then G2…): their ends are then apart too. A student whose call is refused tries again by itself.

### Student list: automatic acceptance

In the dashboard, **Student list** loads the list of the students (CSV: Matricule, Nom, Prénom, Filière, Groupe,
or columns pasted from Excel). Choose the filière (for example L3 ISIL) and tick **Accept automatically**.
A waiting student is then accepted by itself when: the student ID is in the list, the group chosen by the
student is the group of the list and of the link (G3 link → group 3), and the last name matches.
The other students stay waiting, with the reason (✘ not in the list, ✘ list: G2, ✘ name in the list: …).
The list stays **only in the teacher's browser** (localStorage): it is never on GitHub and never sent to the server.
Load it once on the computer used for the dashboard; it is the same list for the 5 groups.

**Students shared between the links (sessions G1…G7).** Add a column **Session** (G1…G7) to the list.
Then the check is: the student ID is in the list, the session of the list is the session of this link
(dashboard G4 → session G4), the group chosen in the form is the student's TP group of the list, and the last name matches.
Reasons shown otherwise: ✘ session G5 (this is G3) (wrong link), ✘ TP group in the list: G2, ✘ not in the list, ✘ name in the list: ….
The form offers the groups of the Sheet (Settings → Groups); when it is empty, the groups of `TP_GROUPS` in `tp-config.js` (G1…G5).

### On the day

- Before the exam, open each group in the dashboard and press **New session…** to start from zero.
  Each group has its own access code, its own students and its own results (in its own Sheet).
- Give each group its own link (or QR code). **Copy the links** in the dashboard copies them all:
  - G1: `https://yousra1991.github.io/Course_materials_yousra_izountar/Exam/tp/tp.html?s=G1`
  - G2 … G7: `…/Exam/tp/tp.html?s=G2` … `?s=G7`
- `?s=g3` and `?s=3` also open group G3. A student who opens `tp.html` without `?s=` chooses the group
  on the first screen. After a reload, the student stays in the same group.
- Teacher: open `tp-prof.html`, choose **Group G1 … G7** at the top. The same teacher key works
  for all the servers (the key is the same in each copy of `Code.gs`).

### Less traffic

The waiting room asks the server every 15 to 25 seconds (a random part, so that 30 phones do not call
at the same second), and every "Heartbeat" seconds during the exam (30 by default, 45 advised with 5 groups),
plus 0 to 5 seconds at random. The teacher page refreshes every 10 seconds, only for the group shown.
A student is shown "offline" after one heartbeat + 20 seconds without a signal (at least 45 seconds).
