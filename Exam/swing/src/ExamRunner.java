import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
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
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Compiles the student's files and, if they compile, runs them, in the same Java.
 *
 *   ExamRunner <log file> <output folder> <main class | - | ?> <file.java>...
 *
 *   main class  the class to run; if it is not found, any class with a main method is run
 *   -           compile only
 *   ?           find the class with a main method by itself
 *
 * The compiler messages go to the page through report() (a method written in
 * JavaScript, see swing-runner.html), and into the log file as well, which ends with
 * the line "@@exit <code>", so the page can read it if report() is not available.
 * Each run uses a new output folder, so no class of an earlier run is ever loaded.
 */
public class ExamRunner {

    /** Written in JavaScript by the runner page. */
    public static native void report(String kind, String text);

    private static boolean useNative = true;

    static void send(String kind, String text) {
        if (!useNative) return;
        try { report(kind, text); }
        catch (Throwable t) { useNative = false; }
    }

    public static void main(String[] a) throws Exception {
        if (a.length < 4) {
            System.err.println("usage: ExamRunner <log> <out dir> <main|-|?> <file.java>...");
            return;
        }
        String log = a[0], outDir = a[1], main = a[2];
        File out = new File(outDir);
        out.mkdirs();

        List<String> args = new ArrayList<String>(Arrays.asList(
            "-encoding", "UTF-8", "-nowarn", "-Xmaxerrs", "100", "-d", outDir));
        args.addAll(Arrays.asList(a).subList(3, a.length));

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
        send("compiled", rc + "\n" + text);
        if (rc != 0 || "-".equals(main)) return;

        if (useNative) {
            PrintStream fwd = new PrintStream(new Forward(), true, "UTF-8");
            System.setOut(fwd);
            System.setErr(fwd);
        }

        URLClassLoader cl = new URLClassLoader(new URL[] { out.toURI().toURL() },
                                               ExamRunner.class.getClassLoader());
        Thread.currentThread().setContextClassLoader(cl);

        Method m = "?".equals(main) ? null : mainOf(main, cl);
        if (m == null) m = findMain(out, out, cl);
        if (m == null) {
            String msg = "No class has a method  public static void main(String[] args)";
            System.out.println(msg);
            send("nomain", msg);
            return;
        }
        send("running", m.getDeclaringClass().getName());
        try {
            m.invoke(null, (Object) new String[0]);
        } catch (InvocationTargetException e) {
            Throwable c = e.getCause() == null ? e : e.getCause();
            String st = stack(c);
            System.out.print(st);
            send("crash", st);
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
                || line.contains("ExamRunner.")) break;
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
