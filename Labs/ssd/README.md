# SSD Labs – semi-structured data (XML)

Online lab platform for the module **Données semi-structurées** (L3 ISIL, S6).
Every student has an account (matricule + PIN) and sees their progress in the 5 labs.
They write XML, DTD, XSD, XPath, XQuery and XSLT in the page, and the checks run at once in their browser.

| Page | Link |
| --- | --- |
| Students | `https://yousra1991.github.io/Course_materials_yousra_izountar/Labs/ssd/ssd-lab.html` |
| Teacher (needs the teacher key) | `https://yousra1991.github.io/Course_materials_yousra_izountar/Labs/ssd/ssd-lab-prof.html` |

## The 5 labs (one case: the university library)

| Lab | Topic | Exercises | Checked by the platform |
| --- | --- | --- | --- |
| TP1 | Well-formed XML: fix a document, write the library, CDATA and entities, namespaces | 5 | well-formedness + structure checks (XPath) |
| TP2 | DTD: catalog, whole library (ID / IDREF), internal DTD and entities | 4 | the DTD must accept the valid documents and reject the wrong ones |
| TP3 | XML Schema: simple types, own types, complex types, `xs:key` / `xs:keyref` | 5 | same, with typed values |
| TP4 | XPath (8 questions) and XQuery FLWOR (4 questions) on `library.xml` | 12 | the result must match the expected result |
| TP5 | XSLT 1.0: from `library.xml` to a web page (table, sort, conditions, templates, statistics) | 6 | checks on the produced page + live preview |

Each lab is out of 20. The last exercise of TP1, TP2 and TP3 is a short written answer, marked by the teacher in the dashboard.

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
3. Run `setupSheets` once and accept the authorisation. The tabs `Settings`, `Accounts`, `Roster`, `Progress`, `Codes`, `Log` appear.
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

## Security notes

- The PIN is stored as a salted SHA-256 hash; after 8 wrong PINs the account waits 15 minutes.
- The checks run in the browser; the dashboard *Re-check all* runs them again on the saved code, so a modified browser cannot fake a mark.
- XSLT previews are shown in a sandboxed frame (no script).
