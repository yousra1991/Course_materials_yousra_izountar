# SSD Labs – semi-structured data (XML)

Online lab platform for the module **Données semi-structurées** (L3 ISIL, S6).
Every student has an account (matricule + PIN), sees their progress in the 5 labs, and marks their attendance at the course and the labs.
They write XML, DTD, XSD, XPath, XQuery and XSLT in the page, and the checks run at once in their browser.

| Page | Link |
| --- | --- |
| Students | `https://yousra1991.github.io/Course_materials_yousra_izountar/Labs/ssd/ssd-lab.html` |
| Teacher (needs the teacher key) | `https://yousra1991.github.io/Course_materials_yousra_izountar/Labs/ssd/ssd-lab-prof.html` |

## The 5 labs (one case: the university library)

| Lab | Topic | Exercises | ⭐ Challenge (bonus) | Checked by the platform |
| --- | --- | --- | --- | --- |
| TP1 | Well-formed XML: fix a document, write the library, CDATA and entities, namespaces | 5 | 1.6 a loan notice: processing instruction, mixed content, CDATA, character reference | well-formedness + structure checks (XPath) |
| TP2 | DTD: catalog, whole library (ID / IDREF), internal DTD and entities | 4 | 2.5 reviews: choice `( \| )`, mixed content, default value | the DTD must accept the valid documents and reject the wrong ones |
| TP3 | XML Schema: simple types, own types, complex types, `xs:key` / `xs:keyref` | 5 | 3.6 people: `xs:extension`, `xs:choice` | same, with typed values |
| TP4 | XPath (8 questions) and XQuery FLWOR (4 questions) on `library.xml` | 12 | 4.13 one line per member (`let`, two counts) | the result must match the expected result |
| TP5 | XSLT 1.0: from `library.xml` to a web page (table, sort, conditions, templates, statistics) | 6 | 5.7 books per category (grouping without typing the names) | checks on the produced page + live preview |

Each lab is out of 20. The last exercise of TP1, TP2 and TP3 is a short written answer, marked by the teacher in the dashboard.

**Challenge exercises.** Every lab ends with one harder ⭐ exercise (2 points), checked automatically like the others. Its points are a **bonus**: they are added to the lab mark, but the mark never goes above 20. A student can reach 20 without it. It does not count in “exercises done” and is not required to submit. Every new lab gets one too (`challenge: true` in the content file).

## Files

| File | Role |
| --- | --- |
| `ssd-lab.html` | student page: sign-up / log in, labs, editor, checks, submit |
| `ssd-lab-prof.html` | teacher dashboard: students × labs, each student's code, re-check, marks, comments, settings, CSV |
| `ssd-lab-content.js` | statements, starting code, public checks. **No model answer**: query checks only hold a hash of the expected result |
| `ssd-engine.js` | the checking engine (same code for students and teacher) |
| `ssd-lab-config.js` | address of the Apps Script web app |
| `vendor/` | libraries, served from this folder (see `vendor/README.md`) |

The server (`Code.gs`, Apps Script bound to a Google Sheet) and the model answers are **kept private** by the teacher.
They are not in this repository.

## Install (once)

1. Create a Google Sheet named **SSD Labs**.
2. Sheet → Extensions → Apps Script → paste the private `Code.gs` → change `TEACHER_KEY` at the top → Save.
3. Run `setupSheets` once and accept the authorisation. The tabs `Settings`, `Accounts`, `Roster`, `Progress`, `Codes`, `Sessions`, `Attendance`, `Reports`, `Weeks`, `Answers`, `Log` appear. (With an older version of the script, run `setupSheets` again: it adds the new columns and tabs and keeps the data.)
4. Deploy → New deployment → Web app → execute as **Me**, access **Anyone** → copy the `/exec` address.
5. Paste it in `ssd-lab-config.js` (`window.SSD_API = '…/exec';`), commit, push. When the config changes, change `?v=1` in both pages.
6. After any change of `Code.gs`: Deploy → Manage deployments → pencil → Version: **New version** → Deploy.

## During the semester

- **Open a lab**: dashboard → Settings → switch “Open for the students”, and set a deadline if you want (Algiers time). After the deadline the work is read-only.
- **Class list** (optional): paste `Matricule, Nom, Prenom, Groupe` in the `Roster` tab and switch on “Only the matricules of the Roster tab can sign up”. Names and groups then come from your list.
- **Forgotten PIN**: dashboard → *Reset PIN*. The work is kept; the student creates the account again with a new PIN.
- **Marking**: click a cell of the table (student × lab): you see every exercise, the saved code, *Run the checks* / *Re-check all*, the written answers with a box for the points, the final mark (empty = automatic + written) and a comment the student sees.
- **Re-open** a submitted lab for one student: same window, *Re-open for this student*.
- **Export**: *Export CSV* (Excel, `;` separator), filtered by group.

## Attendance (course and labs)

Students mark their presence **with their own account**, so they never type their name.

1. Dashboard → **Attendance** → choose **Course** or **Lab**, tick the group (none = every group, normal for the course), optional name → **Open and show the code**.
2. The code fills the screen with a QR code (opens the student page), the time left and the number present. **Esc** leaves the full screen.
3. Students: log in → **Attendance** box on their home page → type the code → *I am here*.
4. During the session: **New code** (the old one stops working), **+5 min**, **Close**. A closed session can be reopened for 5 minutes.

What it checks:
- the code is valid only while the session is open, and only for the ticked groups;
- **one phone marks one student per session**: a friend's account on the same phone is refused;
- a student who marks twice is counted once; 8 wrong codes = 10 minutes' wait;
- every refused attempt is written in the **Log** tab (`att-wrong-code`, `att-wrong-group`, `att-same-device`).

This stops ordinary attempts, not a student who sends the code to a friend outside the room: use **New code** near the end of the session, and count the room if in doubt.

After the session:
- the table under the form shows students × sessions: ✓ present, **E** excused, ✗ absent, · other group. **Click a cell** to change it (absent → present → excused);
- click a session to rename it, change its type, date or groups, mark students one by one, export it, or delete it;
- **Export CSV** gives the whole table; the Students tab and its CSV show the unjustified absences (course / labs);
- `ABS_LIMIT` in the Settings tab of the Sheet (default 3) colours in red the students who reach that number of unjustified absences of one type. 0 = no colour.

Students see their own list (date, course or lab, present / excused / absent) and their counts on their home page.

## Course questions (weeks 1 to 13): the answers mark the attendance

Each lecture ends with two questions. The students answer them in their space (**Course questions** box), and **sending the answers marks them present** at the course of that week. No session to open: the date does it.

**Dates.** Dashboard → **Weeks**: one line per week.
- Type the date of week 1, click **↓ Fill the next weeks** (one every 7 days), correct the weeks you want (holidays, exams), then **Save the dates**. A date can be changed at any time: the students' page and the attendance table follow, and the answers already sent are kept.
- **From / To** (Algiers time): the questions are open only between these times. Empty = the whole day.
- **Code** (optional): write it on the board. The students must type it with their answers, so only the students in the room can answer. Without a code, a student at home can answer too.

**What the students see.** Before the date: the title and the date only (the questions stay on the server). During the opening: the two questions, *Send and mark me present*; they can change their answers until the end. After: read only. They never receive the expected answers or the code.

**What the teacher sees.** *Questions and answers* on a line: the questions, the expected answers, every student's answers (filter by group), and *Change the questions*. *Export the answers (CSV)* gives all the weeks.

In **Attendance**, each week whose date has come is a column *Week N*; a click on a cell corrects it (absent → present → excused). One phone answers for one student per week. For a lecture, use the week **or** a session with a code, not both: the same course would be counted twice.

The questions and the expected answers are **not in this repository**: `setupSheets` puts them in the `Weeks` tab of the private Sheet.

## Lab reports (open 24 h after the lab)

After each lab the student writes a short report in the platform, in 4 parts: *What I did*, *Problems and how I solved them*, *What I learned*, *Challenge exercise* (optional).

**When it can be sent.** When you open a **Lab** attendance session, choose its TP in *This lab is for*. For the students of the ticked groups, the report of that TP opens **at the start of the lab** and closes **24 hours after the end of the lab** (start + `LAB_MINUTES`, default 90, + `REPORT_HOURS`, default 24). Outside this window the server refuses it. The student can send it again to correct it until the deadline; only the last version counts. Their home page shows a **Lab reports** card with the time left; a draft stays on their device until it is sent.

**Teacher.**
- In a session (Attendance → click the session): change its TP, change the deadline (*Reports accepted until*), and see how many reports were sent (`3 / 25`).
- In the Students table, 📄 in a cell = report sent. Click the cell: the report, the time it was sent, and **Give 24 h more** for this student only (a justified absence, a technical problem). *Remove extra time* cancels it.
- Settings → **Lab reports**: lab length, hours after the lab, and *Only students marked present (or excused) at the lab can send it*.
- The Students CSV has one column per TP with the date of the report.

A change of `LAB_MINUTES` or `REPORT_HOURS` applies to the sessions opened after it. For a session already opened, change its deadline in the session window.

## Security notes

- The PIN is stored as a salted SHA-256 hash; after 8 wrong PINs the account waits 15 minutes.
- The checks run in the browser; the dashboard *Re-check all* runs them again on the saved code, so a modified browser cannot fake a mark.
- XSLT previews are shown in a sandboxed frame (no script).

## Driving the course and the labs with the hand (Hand Board)

The course decks (`lectures/ssd/chapter*.html`, through `deck.js`) and `ssd-lab.html` have a **✋ Main** button (bottom left, or key H).
It starts the webcam and the hand of [Hand Board](../../interactive_projector/README.md) drives the page: the open hand moves a cursor, a short pinch clicks (◀ ▶, ▶ Run, ▶ Check, a code box), pinch and move writes on the slide, ✌️ fast sideways changes slide, ✌️ up / down scrolls, held 👎 removes the last line.
The camera picture is never shown, stored or sent. Details: Hand Board manual, chapter 15.

