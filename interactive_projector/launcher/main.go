// HandBoard launcher: serves the Hand Board web app (the "app" folder next to this program) on
// http://localhost:8765 and opens it in Edge or Chrome as an app window. When the program sits in
// the downloaded course repository, the courses (lectures/, Labs/, ...) are served under /cours/.
//
// Why a local server: browsers give the webcam only to secure pages, and http://localhost is one.
// Everything stays on this PC: the server listens on 127.0.0.1 only and sends nothing anywhere.
//
// Build (from this folder):  GOOS=windows GOARCH=amd64 go build -trimpath -buildvcs=false -ldflags "-s -w" -o ../HandBoard.exe
// (or "npm run build:exe" from the project folder)
package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

const ping = "/handboard-ping"

// Explicit types: on some Windows PCs the registry says text/plain for .js, which breaks modules.
var types = map[string]string{
	".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json",
	".wasm": "application/wasm", ".task": "application/octet-stream", ".svg": "image/svg+xml", ".png": "image/png",
	".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".ico": "image/x-icon", ".pdf": "application/pdf", ".txt": "text/plain; charset=utf-8",
	".webp": "image/webp", ".gif": "image/gif", ".woff2": "font/woff2", ".xml": "application/xml", ".xsl": "application/xml",
}

// The teacher's course folder: the folder that holds "interactive_projector" and "lectures"
// (the downloaded repository). Served under /cours/ so the course pages can use the hand too.
func findCourses(app string) string {
	c := filepath.Dir(filepath.Dir(app))
	if st, err := os.Stat(filepath.Join(c, "lectures")); err == nil && st.IsDir() {
		return c
	}
	return ""
}

func findApp(start string) string {
	dir := start
	for i := 0; i < 4; i++ {
		for _, c := range []string{filepath.Join(dir, "app"), filepath.Join(dir, "interactive_projector", "app")} {
			if _, err := os.Stat(filepath.Join(c, "index.html")); err == nil {
				return c
			}
		}
		dir = filepath.Dir(dir)
	}
	return ""
}

func handler(root, courses string) http.Handler {
	files := http.FileServer(http.Dir(root))
	var lessons http.Handler
	if courses != "" {
		lessons = http.StripPrefix("/cours", http.FileServer(http.Dir(courses)))
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == ping {
			io.WriteString(w, "handboard")
			return
		}
		p := r.URL.Path
		if p == "/cours" {
			http.Redirect(w, r, "/cours/", http.StatusMovedPermanently)
			return
		}
		inCourses := strings.HasPrefix(p, "/cours/")
		if inCourses && lessons == nil {
			http.NotFound(w, r)
			return
		}
		// no folder listings: a folder is served only through its index.html
		if strings.HasSuffix(p, "/") {
			base, rel := root, p
			if inCourses {
				base, rel = courses, strings.TrimPrefix(p, "/cours")
			}
			if _, err := os.Stat(filepath.Join(base, filepath.FromSlash(rel), "index.html")); err != nil {
				http.NotFound(w, r)
				return
			}
		}
		if strings.HasSuffix(p, "/") {
			p += "index.html"
		}
		if t, ok := types[strings.ToLower(filepath.Ext(p))]; ok {
			w.Header().Set("Content-Type", t)
		}
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if inCourses {
			lessons.ServeHTTP(w, r)
			return
		}
		files.ServeHTTP(w, r)
	})
}

// Is a Hand Board server already running on this port?
func ours(port int) bool {
	c := http.Client{Timeout: 800 * time.Millisecond}
	res, err := c.Get(fmt.Sprintf("http://127.0.0.1:%d%s", port, ping))
	if err != nil {
		return false
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return string(b) == "handboard"
}

func browsers() []string {
	if runtime.GOOS == "windows" {
		pf := os.Getenv("ProgramFiles")
		pf86 := os.Getenv("ProgramFiles(x86)")
		local := os.Getenv("LOCALAPPDATA")
		return []string{
			filepath.Join(pf86, `Microsoft\Edge\Application\msedge.exe`),
			filepath.Join(pf, `Microsoft\Edge\Application\msedge.exe`),
			filepath.Join(pf, `Google\Chrome\Application\chrome.exe`),
			filepath.Join(pf86, `Google\Chrome\Application\chrome.exe`),
			filepath.Join(local, `Google\Chrome\Application\chrome.exe`),
		}
	}
	if runtime.GOOS == "darwin" {
		return []string{
			"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
			"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
		}
	}
	return []string{"/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge"}
}

func open(url string, appWindow bool) {
	if appWindow {
		for _, b := range browsers() {
			if _, err := os.Stat(b); err == nil {
				if exec.Command(b, "--app="+url, "--start-maximized").Start() == nil {
					return
				}
			}
		}
	}
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	_ = cmd.Start()
}

func main() {
	port := flag.Int("port", 8765, "port (keep the same one: the board is saved per address)")
	dir := flag.String("dir", "", "app folder (default: the app folder next to this program)")
	noBrowser := flag.Bool("no-browser", false, "do not open the browser")
	tab := flag.Bool("tab", false, "open a normal browser tab instead of an app window")
	flag.Parse()

	root := *dir
	if root == "" {
		exe, _ := os.Executable()
		root = findApp(filepath.Dir(exe))
		if root == "" {
			wd, _ := os.Getwd()
			root = findApp(wd)
		}
	}
	if root == "" {
		fmt.Println("Hand Board : le dossier « app » est introuvable. Il doit être à côté de HandBoard.exe.")
		fmt.Println("Appuyez sur Entrée pour fermer.")
		fmt.Scanln()
		os.Exit(1)
	}

	url := fmt.Sprintf("http://localhost:%d/", *port)
	if ours(*port) {
		fmt.Println("Hand Board est déjà lancé : ouverture de", url)
		if !*noBrowser {
			open(url, !*tab)
		}
		time.Sleep(1500 * time.Millisecond)
		return
	}
	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		var ln2 net.Listener
		for p := *port + 1; p < *port+20 && ln2 == nil; p++ {
			if l, e := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", p)); e == nil {
				ln2 = l
				url = fmt.Sprintf("http://localhost:%d/", p)
				fmt.Printf("Le port %d est occupé par un autre programme : Hand Board utilise le port %d.\n", *port, p)
				fmt.Println("(Le tableau enregistré est lié au port : fermez l'autre programme pour retrouver vos pages.)")
			}
		}
		if ln2 == nil {
			fmt.Println("Hand Board n'a pas pu démarrer :", err)
			fmt.Scanln()
			os.Exit(1)
		}
		ln = ln2
	}
	courses := findCourses(root)
	srv := &http.Server{Handler: handler(root, courses), ReadHeaderTimeout: 10 * time.Second}
	go func() {
		if e := srv.Serve(ln); e != nil && !errors.Is(e, http.ErrServerClosed) {
			fmt.Println("Erreur du serveur :", e)
		}
	}()
	fmt.Println("==============================================================")
	fmt.Println("  Hand Board — tableau interactif à la main")
	fmt.Println("  Ouvert sur", url)
	if courses != "" {
		fmt.Println("  Vos cours :", url+"cours/  (ou Fichier > Mes cours)")
	}
	fmt.Println("  Laissez cette fenêtre ouverte pendant le cours.")
	fmt.Println("  Fermez-la pour arrêter Hand Board.")
	fmt.Println("==============================================================")
	if !*noBrowser {
		open(url, !*tab)
	}
	select {}
}
