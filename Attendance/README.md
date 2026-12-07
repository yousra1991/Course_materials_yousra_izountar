# Attendance with a session code

Prof. Izountar Yousra

You open a session from your dashboard. The server makes a short code (for example `QUCG`).
You show the code on the datashow. Each student opens the page on their phone, types their
**full name**, chooses their **group** and types the **code**. You see the list fill up live.

| File | What it is |
| --- | --- |
| `attendance.html` | the page for the students |
| `attendance-prof.html` | your dashboard (teacher key needed) |
| `attendance-config.js` | the address of the server |
| `backend/Code.gs` | the code to paste into Apps Script |

Links once GitHub Pages is on:

- Students: `https://yousra1991.github.io/Course_materials_yousra_izountar/Attendance/attendance.html`
- You: `https://yousra1991.github.io/Course_materials_yousra_izountar/Attendance/attendance-prof.html`

The pages are on GitHub. The list of students, the codes and the teacher key stay in the Google Sheet.
The student page never receives the code: it only sends what the student typed, and the server checks it.

## In class

1. Open the dashboard and type your teacher key.
2. **Open a session**: give it a name (`HCI Lab 5 - G1`), tick the groups allowed (none ticked = any group),
   choose how many minutes it stays open (15 by default). Leave the code empty for a random one.
3. The code opens on full screen, in light colours, with the address of the student page,
   a QR code to open it, the time left and the number of students present. **Esc** closes it.
4. Students type their name, group and code. They see a green "You are marked present" with the time.
5. From the dashboard:
   - **New code**: the old code stops working (useful if someone sends it outside the room). Students already marked stay marked.
   - **+5 min**, or **Reopen 5 min** after closing.
   - **Close**: nobody can mark after that.
   - **Add a student by hand** (no phone, flat battery…), or remove a line with ✕.
   - **Export CSV**: the list of the session, ready for Excel.
   - **Sessions**: choose an old session to see or export its list.

## What stops cheating

- The code is only valid while the session is open, and only for the groups you ticked.
- **One device marks one student per session.** If a student tries to mark a friend from the same phone,
  the page refuses and the attempt is written in the **Log** tab.
- A student who marks twice is not counted twice (capitals and extra spaces do not matter).
- After 8 wrong codes, a device must wait 10 minutes. Every wrong code is in the **Log** tab.
- The codes use letters and digits that cannot be confused on a projector (no 0/O, no 1/I/L).

This stops ordinary attempts. It does not stop a student who gives the code to a friend outside the room
with the friend's own phone: use **New code** near the end of the session, and count the room if in doubt.

## Setting it up (once, about 5 minutes)

1. Create a new Google Sheet, for example **Attendance - Prof. Izountar**.
2. **Extensions → Apps Script**. Delete the example code, paste everything from `backend/Code.gs`, save.
3. At the top of the code, replace `CHANGE-THIS-KEY` with your own key. Never put this key on GitHub.
4. Choose the function `setupSheets` in the list and click **Run**. Accept the authorisation
   (Advanced → Go to the project). The tabs **Settings, Sessions, Attendance, Log** appear.
5. **Deploy → New deployment → Web app**. Execute as: **Me**. Who has access: **Anyone**. Deploy and copy the `/exec` link.
6. Paste the link in `attendance-config.js` (`window.ATT_API = '...';`), commit, push.

In the **Settings** tab (or in the dashboard, under Settings) you can change the title, the list of groups,
the length of the code and the default minutes.

**After changing `Code.gs`:** Deploy → Manage deployments → the pencil → Version: **New version** → Deploy.
Without this, the old code keeps running.

## The Sheet

| Tab | Columns |
| --- | --- |
| Settings | Key, Value, What it is |
| Sessions | Id, Label, Groups, Code, Opened, ClosesAt, Status |
| Attendance | Time, SessionId, Session, Name, Group, Device |
| Log | Time, Device, Event (wrong codes, refused devices) |

You can sort or filter the **Attendance** tab directly, or copy it into your attendance sheet.
