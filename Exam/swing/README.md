# Java Swing in the browser

A module to put in any HTML page: the students write Java Swing code, compile it with the
real Java 8 compiler, and see their window run, all inside the page. Nothing is installed on
the students' machines and nothing is sent to a server.

Try it: open `demo.html` on GitHub Pages (`…/Exam/swing/demo.html`).

| File | What it is |
| --- | --- |
| `swing-ide.js` | the module: editor, Compile / Compile and run buttons, window, compiler messages, console |
| `swing-runner.html` | the page that runs Java, inside a frame made by the module |
| `javac8.jar` | the Java 8 compiler (2 MB, taken from OpenJDK 8) and `ExamRunner` |
| `src/ExamRunner.java` | compiles the student's file, then runs its `main` |
| `build-jar.sh` | rebuilds `javac8.jar` (only if you change `ExamRunner.java`) |
| `demo.html` | a page to try the module |

## Put it in a page

```html
<script src="swing/swing-ide.js"></script>
<div id="ide"></div>
<script>
  var ide = SwingIDE.create(document.getElementById('ide'), {
    code: 'import javax.swing.*;\n\npublic class Library extends JFrame {\n}\n',
    onCompile: function (r) {
      // r.ok, r.errorCount, r.errors = [{line, message, detail}], r.code
    }
  });
</script>
```

- `ide.getCode()` / `ide.setCode(text)`
- `ide.run()`: compile, and run if it compiles. `ide.compile()`: compile only.
  Both give back a Promise with the result.
- `ide.result`: the last result.
- Options: `height`, `windowHeight`, `readOnly`, `fileName`, `mainClass`, `onChange`, `onStatus`.

The file name comes from `public class X` (so `X.java`). The class to run is the one that has
`public static void main`; if it cannot be found, any class with a `main` method is run.
The student can also press **Ctrl+Enter** to compile and run.

## How it works

1. When the page opens, the module loads `swing-runner.html` in a frame, and that page starts
   Java in the browser with **CheerpJ** (from `cjrtnc.leaningtech.com`). The status says
   *Preparing Java…*, then *Ready*. The student can already write.
2. Java runs `ExamRunner`. It compiles a small class to load the compiler, then **stays alive**
   and waits for the next job.
3. Each click hands the code to that Java: it compiles it with `javac` into a new folder, sends
   the messages of the compiler back, closes the windows of the earlier run, and calls `main`.
   The Swing windows are drawn in the frame.
4. `System.exit` (for example a window with `EXIT_ON_CLOSE` that is closed) closes the windows
   of the program, but Java stays alive for the next run. If Java stops anyway, the frame is
   loaded again at the next click.

Only the first start is slow (Java is downloaded and the compiler is loaded). After that, a
compilation takes a few seconds or less.

## Things to know

- **The page must be on a web server** (GitHub Pages is fine). Opened as a file, it does not work.
  To try it on your computer: `npx http-server` in the repository folder, then
  `http://localhost:8080/Exam/swing/demo.html`.
- **Internet is needed** on every student machine: CheerpJ is downloaded from
  `cjrtnc.leaningtech.com`. The first run takes longer (Java is downloaded into the browser,
  then kept in its cache). Try it on a lab machine and on the lab network before the exam.
- **The licence of CheerpJ.** CheerpJ belongs to Leaning Technologies. Read their licence page
  and check that your use (a university exam) is allowed for free, or ask them.
  The compiler in `javac8.jar` comes from OpenJDK 8 (GPL v2 with the Classpath Exception).
- **Java 8.** The students write Java 8: lambdas are fine; `var`, records and text blocks are not.
- Only one file per question for now. Several classes can be written in that file
  (one `public` class, the others without `public`).

## What was tested, and what was not

Tested here with the real Java 8: the compiler in `javac8.jar` and `ExamRunner` (errors, compile
only, a Swing window that opens with the right title and size, a program that crashes, a wrong
class name for `main`, several jobs in the same Java, `System.exit` that does not stop Java).
The module and the runner page were tested in Chromium, with the Java calls going to the real
Java 8 instead of CheerpJ: one Java for every click, the window area given to Java at its real
size, and the slower mode used when Java cannot wait for jobs.

**Not tested yet: CheerpJ itself**, because its address was blocked where this was built.
Open `demo.html` on GitHub Pages and press **Compile and run** to check it on a real machine.

## Before using it in `exam.html`

The exam page records a warning when the window loses the focus. A click in the Swing window
(the frame) does that too. `SwingIDE.ownsFocus()` tells when it is the case, so the exam page
can ignore it. That change, and saving the code and the compile result with the copy, are the
next step.
