import java.awt.Window;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.PrintStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.io.Writer;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.net.URL;
import java.net.URLClassLoader;
import java.security.Permission;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Compiles the student's files and, if they compile, runs them.
 *
 *   ExamRunner <id> <log file> <output folder> <main class | - | ?> <file.java>...
 *
 *   main class  the class to run; if it is not found, any class with a main method is run
 *   -           compile only
 *   ?           find the class with a main method by itself
 *
 * After this first job, Java stays alive and waits for the next one (waitJob, written in
 * JavaScript), so the compiler is already loaded and warm: the next compilations are fast.
 * Each job uses a new output folder and a new class loader, so no class of an earlier run
 * is ever used again, and the windows of the earlier run are closed.
 *
 * What happens goes to the page through report() (also JavaScript):
 *   compiled  "<id>\n<javac exit code>\n<messages>"
 *   running   "<id>\n<class>"
 *   crash     "<id>\n<stack trace>"
 *   nomain    "<id>\n<message>"
 *   ended     "<id>\n<message>"         the program called System.exit
 *   out       what the program prints
 * The log file holds the messages too and ends with "@@exit <code>", for the page to read
 * if report() is not available; in that case there is no second job.
 */
public class ExamRunner {

    /** Written in JavaScript by the runner page. */
    public static native void report(String kind, String text);
    /** Written in JavaScript: waits for the next job, "id\nlog\nout\nmain\nfile1\nfile2...". */
    public static native String waitJob();

    private static boolean useNative = true;
    private static final PrintStream ORIG = System.out;
    /** for a test without a browser: jobs come from stdin, reports go to stdout */
    private static final boolean STDIN = Boolean.getBoolean("examrunner.stdin");
    private static BufferedReader stdin;
    private static volatile String current = "0";

    static void send(String kind, String text) {
        if (STDIN) { ORIG.println("@@" + kind + "|" + text.replace("\n", "\\n")); ORIG.flush(); return; }
        if (!useNative) return;
        try { report(kind, text); }
        catch (Throwable t) { useNative = false; }
    }

    static String nextJob() throws Exception {
        if (STDIN) {
            if (stdin == null) stdin = new BufferedReader(new InputStreamReader(System.in, "UTF-8"));
            String l = stdin.readLine();
            return l == null ? null : l.replace("|", "\n");
        }
        return waitJob();
    }

    public static void main(String[] a) throws Exception {
        if (a.length < 5) {
            System.err.println("usage: ExamRunner <id> <log> <out dir> <main|-|?> <file.java>...");
            return;
        }
        blockExit();
        send("start", a[0]);                 /* also finds out whether report() works */
        if (useNative && !STDIN) {
            PrintStream fwd = new PrintStream(new Forward(), true, "UTF-8");
            System.setOut(fwd);
            System.setErr(fwd);
        }
        job(a[0], a[1], a[2], a[3], Arrays.asList(a).subList(4, a.length));
        while (useNative || STDIN) {
            String j;
            try { j = nextJob(); } catch (Throwable t) { break; }
            if (j == null) break;
            String[] p = j.split("\n");
            if (p.length < 5) continue;
            try { job(p[0], p[1], p[2], p[3], Arrays.asList(p).subList(4, p.length)); }
            catch (Throwable t) { send("crash", p[0] + "\n" + stack(t)); }
        }
    }

    static void job(String id, String log, String outDir, String main, List<String> files) throws Exception {
        current = id;
        File out = new File(outDir);
        out.mkdirs();
        List<String> args = new ArrayList<String>(Arrays.asList(
            "-encoding", "UTF-8", "-nowarn", "-Xmaxerrs", "100", "-d", outDir));
        args.addAll(files);

        StringWriter sw = new StringWriter();
        PrintWriter pw = new PrintWriter(sw);
        int rc;
        try { rc = com.sun.tools.javac.Main.compile(args.toArray(new String[0]), pw); }
        catch (Throwable t) { t.printStackTrace(pw); rc = -1; }
        pw.flush();
        String text = sw.toString();

        Writer w = null;
        try {
            w = new OutputStreamWriter(new FileOutputStream(log), "UTF-8");
            w.write(text);
            w.write("\n@@exit " + rc + "\n");
        } catch (Throwable t) {
            /* the page still gets report() */
        } finally {
            if (w != null) try { w.close(); } catch (Throwable t) { }
        }
        send("compiled", id + "\n" + rc + "\n" + text);
        if (rc != 0 || "-".equals(main)) return;

        closeWindows();
        URLClassLoader cl = new URLClassLoader(new URL[] { out.toURI().toURL() },
                                               ExamRunner.class.getClassLoader());
        Method m = "?".equals(main) ? null : mainOf(main, cl);
        if (m == null) m = findMain(out, out, cl);
        if (m == null) {
            String msg = "No class has a method  public static void main(String[] args)";
            System.out.println(msg);
            send("nomain", id + "\n" + msg);
            return;
        }
        final Method run = m;
        final String jid = id;
        Thread t = new Thread(new Runnable() {
            public void run() {
                try {
                    run.invoke(null, (Object) new String[0]);
                } catch (InvocationTargetException e) {
                    Throwable c = e.getCause() == null ? e : e.getCause();
                    if (c instanceof ExitBlocked) return;
                    String st = stack(c);
                    System.out.print(st);
                    send("crash", jid + "\n" + st);
                } catch (Throwable e) {
                    send("crash", jid + "\n" + stack(e));
                }
            }
        }, "main");
        t.setContextClassLoader(cl);
        send("running", id + "\n" + m.getDeclaringClass().getName());
        t.start();
    }

    /* ---- the windows of the earlier run ---- */
    static void closeWindows() {
        try {
            for (Window w : Window.getWindows()) w.dispose();
        } catch (Throwable t) { }
    }

    /* ---- System.exit closes the windows of the program, but Java stays alive ---- */
    static class ExitBlocked extends SecurityException {
        ExitBlocked() { super("System.exit"); }
    }

    static void blockExit() {
        try {
            System.setSecurityManager(new SecurityManager() {
                @Override public void checkPermission(Permission p) { }
                @Override public void checkPermission(Permission p, Object c) { }
                @Override public void checkExit(int status) {
                    /* JFrame.setDefaultCloseOperation(EXIT_ON_CLOSE) asks first: say yes */
                    for (StackTraceElement e : new Throwable().getStackTrace())
                        if ("setDefaultCloseOperation".equals(e.getMethodName())) return;
                    closeWindows();
                    send("ended", current + "\nThe program called System.exit(" + status + ").");
                    throw new ExitBlocked();
                }
            });
            final Thread.UncaughtExceptionHandler old = Thread.getDefaultUncaughtExceptionHandler();
            Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() {
                public void uncaughtException(Thread th, Throwable e) {
                    if (e instanceof ExitBlocked) return;
                    if (old != null) old.uncaughtException(th, e);
                    else e.printStackTrace();
                }
            });
        } catch (Throwable t) {
            /* then System.exit stops Java, and the page starts a new one */
        }
    }

    static Method mainOf(String name, ClassLoader cl) {
        try {
            Method m = Class.forName(name, false, cl).getMethod("main", String[].class);
            int mod = m.getModifiers();
            return (Modifier.isStatic(mod) && Modifier.isPublic(mod)) ? m : null;
        } catch (Throwable t) {
            return null;
        }
    }

    static Method findMain(File root, File dir, ClassLoader cl) {
        File[] list = dir.listFiles();
        if (list == null) return null;
        Arrays.sort(list);
        for (File f : list) {
            if (f.isDirectory()) {
                Method m = findMain(root, f, cl);
                if (m != null) return m;
            } else if (f.getName().endsWith(".class")) {
                String rel = f.getPath().substring(root.getPath().length() + 1);
                String name = rel.substring(0, rel.length() - 6).replace(File.separatorChar, '.');
                Method m = mainOf(name, cl);
                if (m != null) return m;
            }
        }
        return null;
    }

    /** The stack trace without the lines of ExamRunner and of the reflection under it. */
    static String stack(Throwable t) {
        StringWriter s = new StringWriter();
        t.printStackTrace(new PrintWriter(s));
        StringBuilder b = new StringBuilder();
        for (String line : s.toString().split("\\r?\\n")) {
            if (line.contains("sun.reflect.") || line.contains("java.lang.reflect.Method.invoke")
                || line.contains("ExamRunner")) break;
            b.append(line).append('\n');
        }
        return b.toString();
    }

    /** Sends what the program prints to the page, line by line. */
    static class Forward extends OutputStream {
        private final ByteArrayOutputStream buf = new ByteArrayOutputStream();
        @Override public synchronized void write(int b) {
            buf.write(b);
            if (b == '\n' || buf.size() > 4000) flush();
        }
        @Override public synchronized void write(byte[] b, int off, int len) {
            for (int i = 0; i < len; i++) write(b[off + i]);
        }
        @Override public synchronized void flush() {
            if (buf.size() == 0) return;
            try { send("out", new String(buf.toByteArray(), "UTF-8")); }
            catch (Exception e) { }
            buf.reset();
        }
    }
}
