// Dialed Helper: builds a face exported by Dialed with Garmin's compiler and copies it to the
// plugged-in watch, so installing is one click in the browser. See docs/helper.md.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/pabloberm1/dialed/helper/internal/desktop"
	"github.com/pabloberm1/dialed/helper/internal/mtp"
	"github.com/pabloberm1/dialed/helper/internal/paths"
	"github.com/pabloberm1/dialed/helper/internal/server"
	"github.com/pabloberm1/dialed/helper/internal/toolchain"
	"github.com/pabloberm1/dialed/helper/internal/tray"
	"github.com/pabloberm1/dialed/helper/internal/watch"
)

// Version is set at build time (-ldflags "-X main.Version=0.1.0").
var Version = "dev"

func main() {
	dataDir := flag.String("data-dir", paths.DataDir(), "the helper's own folder (Java, SDK, key, pairings)")
	garminHome := flag.String("garmin-home", paths.GarminHome(), "Connect IQ's folder (SDK Manager's SDKs and device files)")
	port := flag.Int("port", server.FirstPort, "first port to try on 127.0.0.1")
	noDetect := flag.Bool("no-detect", false, "ignore Java and SDKs already on this computer (test first-run setup)")
	noTray := flag.Bool("no-tray", false, "no menu-bar icon (run in a terminal)")
	noOpen := flag.Bool("no-open", false, "don't open the setup page at start")
	background := flag.Bool("background", false, "started at login: don't open the setup page")
	fakeWatch := flag.String("fake-watch", "", "development: pretend this watch model is plugged in (\"Forerunner 265\")")
	origins := flag.String("allow-origin", "", "comma-separated extra sites allowed to pair (forks of Dialed)")
	flag.Parse()

	toolchain.UserAgent = "DialedHelper/" + Version + " (+https://github.com/pabloberm1/dialed)"
	if err := os.MkdirAll(*dataDir, 0o755); err != nil {
		log.Fatalf("can't make %s: %v", *dataDir, err)
	}
	logTo(*dataDir)

	// Already running? Show its page instead of starting a second one.
	if other := running(*port); other != "" {
		if !*background {
			_ = desktop.Open(other)
		}
		fmt.Println("Dialed Helper is already running at", other)
		return
	}

	tc := toolchain.New(toolchain.Config{DataDir: *dataDir, GarminHome: *garminHome, NoDetect: *noDetect})
	// The key needs no download or consent: make it now, so someone who already has Garmin's
	// SDK has nothing to set up.
	go func() {
		if err := tc.MakeKey(); err != nil {
			log.Printf("developer key: %v", err)
		}
	}()
	var backend watch.Backend
	if *fakeWatch != "" {
		// "Forerunner 265", or with a problem to try: "Forerunner 265:locked", ":full", ":busy".
		model, mode, _ := strings.Cut(*fakeWatch, ":")
		dev := mtp.NewFake(model)
		dev.Locked = mode == "locked"
		if mode == "full" {
			dev.Free = 20 << 10
		}
		backend = &fakeBackend{dev: dev, busy: mode == "busy"}
	} else {
		backend = platformBackend()
	}
	wm := watch.NewManager(backend)
	if *fakeWatch != "" {
		wm.SetVolumes(func() []string { return nil })
	}
	exe, _ := os.Executable()
	auto := desktop.AutoStart{Exe: exe}
	cfg := server.Config{Version: Version, Approve: desktop.Approve, AutoStart: auto, OpenURL: desktop.Open}
	for _, o := range strings.Split(*origins, ",") {
		if o = strings.TrimSpace(o); o != "" {
			cfg.ExtraOrigins = append(cfg.ExtraOrigins, strings.TrimRight(o, "/"))
		}
	}
	srv := server.New(cfg, tc, wm)
	l, err := srv.Listen(*port)
	if err != nil {
		log.Fatal(err)
	}
	page := fmt.Sprintf("http://127.0.0.1:%d/", srv.Port())
	log.Printf("Dialed Helper %s on %s (data: %s)", Version, page, *dataDir)
	go func() { log.Fatal(srv.Serve(l)) }()

	if !*noOpen && !*background && !tc.Status().Ready {
		_ = desktop.Open(page)
	}
	if *noTray {
		select {}
	}
	tray.Run(tray.Menu{
		Summary:     srv.Summary,
		OpenPage:    func() { _ = desktop.Open(page) },
		OpenDialed:  func() { _ = desktop.Open("https://pabloberm1.github.io/dialed/") },
		AutoStartOn: auto.Enabled,
		SetAuto:     func(on bool) { _ = auto.Set(on) },
		Quit:        func() { os.Exit(0) },
	}, nil)
}

// running returns the page of a Dialed Helper already listening, if any.
func running(first int) string {
	c := &http.Client{Timeout: 400 * time.Millisecond}
	for p := first; p < first+server.PortCount; p++ {
		u := fmt.Sprintf("http://127.0.0.1:%d/", p)
		r, err := c.Get(u + "api/status")
		if err != nil {
			continue
		}
		var b struct {
			Helper string `json:"helper"`
		}
		_ = json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&b)
		r.Body.Close()
		if b.Helper == "dialed-helper" {
			return u
		}
	}
	return ""
}

func logTo(dir string) {
	f, err := os.OpenFile(filepath.Join(dir, "helper.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return
	}
	if st, _ := f.Stat(); st != nil && st.Size() > 2<<20 {
		_ = f.Truncate(0)
	}
	log.SetOutput(io.MultiWriter(os.Stderr, f))
}

// fakeBackend serves a pretend watch (development and screenshots).
type fakeBackend struct {
	dev  *mtp.Fake
	busy bool
}

func (f *fakeBackend) List() ([]watch.USBDevice, error) {
	return []watch.USBDevice{{Key: "fake", ProductID: 0}}, nil
}
func (f *fakeBackend) Open(watch.USBDevice) (mtp.Transport, error) {
	if f.busy {
		return nil, watch.ErrBusy
	}
	return f.dev, nil
}
