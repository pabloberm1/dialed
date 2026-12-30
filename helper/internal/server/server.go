// Package server is the helper's local web server on 127.0.0.1: the API Dialed calls, and the
// helper's own setup page. See docs/helper.md for the API and the threat model.
package server

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/pabloberm1/dialed/helper/internal/devices"
	"github.com/pabloberm1/dialed/helper/internal/job"
	"github.com/pabloberm1/dialed/helper/internal/project"
	"github.com/pabloberm1/dialed/helper/internal/toolchain"
	"github.com/pabloberm1/dialed/helper/internal/watch"
)

// Ports: the first free one is used. Dialed tries them in order.
const FirstPort = 47265
const PortCount = 8

//go:embed web
var webFS embed.FS

type Config struct {
	Version      string
	ExtraOrigins []string
	// Approve asks the person, outside the browser, whether a site may pair (a native dialog).
	// It returns once they answer; nil means only the helper's page can approve.
	Approve func(site, code string) (bool, error)
	// OnChange is called when something the menu bar shows may have changed.
	OnChange func()
	// AutoStart reads and sets "open at login".
	AutoStart interface {
		Enabled() bool
		Set(bool) error
	}
	// OpenURL opens a page in the default browser.
	OpenURL func(string) error
}

type Server struct {
	cfg   Config
	tc    *toolchain.T
	watch *watch.Manager
	pairs *Pairs
	jobs  *job.Store
	port  int

	installMu sync.Mutex
	setupMu   sync.Mutex
	lastSetup string
}

func New(cfg Config, tc *toolchain.T, w *watch.Manager) *Server {
	return &Server{cfg: cfg, tc: tc, watch: w, pairs: NewPairs(tc.Config().DataDir), jobs: job.NewStore()}
}

func (s *Server) Port() int { return s.port }

// Listen binds the first free port in FirstPort…FirstPort+PortCount-1, on 127.0.0.1 only.
func (s *Server) Listen(first int) (net.Listener, error) {
	var lastErr error
	for p := first; p < first+PortCount; p++ {
		l, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", p))
		if err == nil {
			s.port = p
			return l, nil
		}
		lastErr = err
	}
	return nil, fmt.Errorf("no free port from %d: %w", first, lastErr)
}

// SetPort is for tests that serve the handler without Listen.
func (s *Server) SetPort(p int) { s.port = p }

func (s *Server) Serve(l net.Listener) error {
	srv := &http.Server{Handler: s.Handler(), ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 60 * time.Second}
	return srv.Serve(l)
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	static, _ := fs.Sub(webFS, "web")
	files := http.FileServer(http.FS(static))
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" || r.URL.Path == "/index.html" || r.URL.Path == "/handoff" {
			b, _ := fs.ReadFile(static, "index.html")
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write(b)
			return
		}
		files.ServeHTTP(w, r)
	})
	mux.HandleFunc("GET /api/status", s.status)
	mux.HandleFunc("POST /api/pair", s.pair)
	mux.HandleFunc("GET /api/pair/{id}", s.pairState)
	mux.HandleFunc("POST /api/pair/{id}/{decision}", s.pairDecide)
	mux.HandleFunc("POST /api/sites/forget", s.forgetSite)
	mux.HandleFunc("POST /api/setup", s.setup)
	mux.HandleFunc("POST /api/sdkmanager/open", s.openSDKManager)
	mux.HandleFunc("POST /api/install", s.install)
	mux.HandleFunc("GET /api/jobs/{id}", s.jobState)
	mux.HandleFunc("GET /api/watch", s.watchInfo)
	mux.HandleFunc("POST /api/watch/refresh", s.watchRefresh)
	mux.HandleFunc("POST /api/autostart", s.autostart)
	mux.HandleFunc("POST /api/open", s.open)
	return s.guard(mux)
}

// guard checks Host and Origin on every request, answers CORS preflights for allowed
// origins, and sets headers that keep the helper's page out of frames.
func (s *Server) guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Frame-Options", "DENY")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cache-Control", "no-store")
		h.Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
		if !s.validHost(r.Host) {
			http.Error(w, "wrong host", http.StatusMisdirectedRequest)
			return
		}
		origin := r.Header.Get("Origin")
		if origin != "" && origin != "null" && !s.selfOrigin(origin) {
			if !AllowedOrigin(origin, s.cfg.ExtraOrigins) {
				writeJSON(w, http.StatusForbidden, map[string]string{"error": "origin_not_allowed", "message": "This site isn't allowed to use Dialed Helper."})
				return
			}
			h.Set("Access-Control-Allow-Origin", origin)
			h.Set("Vary", "Origin")
			h.Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
			h.Set("Access-Control-Allow-Methods", "GET, POST")
			h.Set("Access-Control-Max-Age", "600")
			// Chrome's Private/Local Network Access preflight for public sites calling localhost.
			if r.Header.Get("Access-Control-Request-Private-Network") == "true" {
				h.Set("Access-Control-Allow-Private-Network", "true")
			}
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func refuse(w http.ResponseWriter, who Who) {
	switch who {
	case Site:
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "not_paired", "message": "Connect this site to Dialed Helper first."})
	default:
		writeJSON(w, http.StatusForbidden, map[string]string{"error": "forbidden", "message": "Not allowed."})
	}
}

// need returns the caller when it's at least Paired (or the helper's own page).
func (s *Server) need(w http.ResponseWriter, r *http.Request) (Who, string, bool) {
	who, origin := s.who(r)
	if who == Paired || who == Local {
		return who, origin, true
	}
	refuse(w, who)
	return who, origin, false
}

func (s *Server) changed() {
	if s.cfg.OnChange != nil {
		go s.cfg.OnChange()
	}
}

// ---------- status ----------

type statusBody struct {
	Helper     string            `json:"helper"` // always "dialed-helper"
	Version    string            `json:"version"`
	Port       int               `json:"port"`
	Paired     bool              `json:"paired"`
	Setup      *toolchain.Status `json:"setup,omitempty"`
	Watch      *watch.Info       `json:"watch,omitempty"`
	SetupJob   string            `json:"setupJob,omitempty"`
	Sites      []string          `json:"sites,omitempty"`   // local page only
	Pending    []pendingView     `json:"pending,omitempty"` // local page only
	AutoStart  *bool             `json:"autoStart,omitempty"`
	Origins    []string          `json:"origins,omitempty"` // local page only: who may hand off
	Supported  []deviceView      `json:"supported,omitempty"`
	DataDir    string            `json:"dataDir,omitempty"`
	LicenseURL string            `json:"licenseUrl,omitempty"`
}

type pendingView struct {
	ID   string `json:"id"`
	Site string `json:"site"`
	Code string `json:"code"`
}

type deviceView struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

func (s *Server) status(w http.ResponseWriter, r *http.Request) {
	who, _ := s.who(r)
	b := statusBody{Helper: "dialed-helper", Version: s.cfg.Version, Port: s.port}
	switch who {
	case Nobody:
		refuse(w, who)
		return
	case Anonymous, Site:
		writeJSON(w, http.StatusOK, b)
		return
	}
	b.Paired = true
	st := s.tc.Status()
	b.Setup = &st
	info := s.watch.Info()
	b.Watch = &info
	b.LicenseURL = toolchain.LicenseURL
	if j := s.jobs.Running("setup"); j != nil {
		b.SetupJob = j.ID()
	} else {
		b.SetupJob = s.lastSetup
	}
	if who == Local {
		b.Sites = s.pairs.Sites()
		for _, p := range s.pairs.Pending() {
			b.Pending = append(b.Pending, pendingView{ID: p.ID, Site: SiteName(p.Origin), Code: p.Code})
		}
		if s.cfg.AutoStart != nil {
			on := s.cfg.AutoStart.Enabled()
			b.AutoStart = &on
		}
		b.Origins = append(append([]string{}, DefaultOrigins...), s.cfg.ExtraOrigins...)
		for _, d := range devices.Supported {
			b.Supported = append(b.Supported, deviceView{d.ID, d.Name})
		}
		b.DataDir = s.tc.Config().DataDir
	}
	writeJSON(w, http.StatusOK, b)
}

// ---------- pairing ----------

func (s *Server) pair(w http.ResponseWriter, r *http.Request) {
	who, origin := s.who(r)
	switch who {
	case Paired:
		writeJSON(w, http.StatusOK, map[string]string{"state": "paired"})
		return
	case Site:
	default:
		refuse(w, who)
		return
	}
	p, fresh := s.pairs.Request(origin)
	if fresh {
		s.changed()
		if s.cfg.Approve != nil {
			go func(id, site, code string) {
				ok, err := s.cfg.Approve(site, code)
				if err != nil {
					log.Printf("pairing prompt: %v", err)
					return // the helper's page can still approve it
				}
				_ = s.pairs.Decide(id, ok)
				s.changed()
			}(p.ID, SiteName(origin), p.Code)
		}
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"id": p.ID, "code": p.Code, "state": "pending"})
}

func (s *Server) pairState(w http.ResponseWriter, r *http.Request) {
	who, origin := s.who(r)
	if who != Site && who != Paired {
		refuse(w, who)
		return
	}
	state, token, ok := s.pairs.Get(r.PathValue("id"), origin)
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no_request", "message": "That request expired. Try connecting again."})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"state": state, "token": token})
}

func (s *Server) pairDecide(w http.ResponseWriter, r *http.Request) {
	who, _ := s.who(r)
	if who != Local {
		refuse(w, Nobody) // only the person, in the helper's own page, can approve
		return
	}
	d := r.PathValue("decision")
	if d != "approve" && d != "deny" {
		http.NotFound(w, r)
		return
	}
	if err := s.pairs.Decide(r.PathValue("id"), d == "approve"); err != nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no_request", "message": err.Error()})
		return
	}
	s.changed()
	writeJSON(w, http.StatusOK, map[string]string{"state": map[bool]string{true: "approved", false: "denied"}[d == "approve"]})
}

func (s *Server) forgetSite(w http.ResponseWriter, r *http.Request) {
	if who, _ := s.who(r); who != Local {
		refuse(w, Nobody)
		return
	}
	var body struct {
		Origin string `json:"origin"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&body); err != nil || body.Origin == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request"})
		return
	}
	_ = s.pairs.Forget(body.Origin)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// ---------- setup ----------

func (s *Server) setup(w http.ResponseWriter, r *http.Request) {
	if _, _, ok := s.need(w, r); !ok {
		return
	}
	var body struct {
		Device        string `json:"device"`
		AcceptLicense bool   `json:"acceptLicense"`
	}
	if r.ContentLength != 0 {
		if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&body); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request"})
			return
		}
	}
	if body.Device != "" && !devices.ValidID(body.Device) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_device"})
		return
	}
	if body.Device == "" {
		if info := s.watch.Info(); info.Supported {
			body.Device = info.ID
		}
	}
	s.setupMu.Lock()
	defer s.setupMu.Unlock()
	if j := s.jobs.Running("setup"); j != nil {
		writeJSON(w, http.StatusAccepted, map[string]string{"job": j.ID()})
		return
	}
	if body.AcceptLicense {
		if err := s.tc.AcceptLicense(); err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "license", "message": err.Error()})
			return
		}
	}
	j := job.New("setup", toolchain.SetupSteps()...)
	s.jobs.Add(j)
	s.lastSetup = j.ID()
	go func() {
		s.tc.Setup(context.Background(), j, body.Device)
		s.changed()
	}()
	writeJSON(w, http.StatusAccepted, map[string]string{"job": j.ID()})
}

func (s *Server) openSDKManager(w http.ResponseWriter, r *http.Request) {
	if _, _, ok := s.need(w, r); !ok {
		return
	}
	if !s.tc.SDKManager().OK {
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Minute)
		defer cancel()
		if _, err := s.tc.InstallSDKManager(ctx, nil); err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": "sdkmanager_download", "message": err.Error()})
			return
		}
	}
	if err := s.tc.OpenSDKManager(); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "sdkmanager_open", "message": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// ---------- install ----------

// InstallSteps are the steps of an install, in order.
func InstallSteps() []job.Step {
	return []job.Step{
		{ID: "check", Title: "Checking the face"},
		{ID: "build", Title: "Building"},
		{ID: "copy", Title: "Copying to your watch"},
	}
}

func (s *Server) install(w http.ResponseWriter, r *http.Request) {
	if _, _, ok := s.need(w, r); !ok {
		return
	}
	q := r.URL.Query()
	device := q.Get("device")
	copyToWatch := q.Get("copy") != "0"
	if device != "" && !devices.ValidID(device) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_device"})
		return
	}
	if !copyToWatch && device == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request", "message": "Building without a watch needs ?device="})
		return
	}
	if ct := r.Header.Get("Content-Type"); ct != "application/zip" && ct != "application/octet-stream" {
		writeJSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "bad_type", "message": "Send the project as application/zip."})
		return
	}
	data, err := io.ReadAll(io.LimitReader(r.Body, project.MaxZipBytes+1))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request"})
		return
	}
	if len(data) > project.MaxZipBytes {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "too_large"})
		return
	}
	if !s.installMu.TryLock() {
		writeJSON(w, http.StatusConflict, map[string]string{"error": "busy", "message": "Another install is running. Wait for it to finish."})
		return
	}
	j := job.New("install", InstallSteps()...)
	s.jobs.Add(j)
	go func() {
		defer s.installMu.Unlock()
		s.runInstall(j, data, device, copyToWatch)
		s.changed()
	}()
	writeJSON(w, http.StatusAccepted, map[string]string{"job": j.ID()})
}

func (s *Server) runInstall(j *job.Job, data []byte, device string, copyToWatch bool) {
	fail := func(p *job.Problem) { j.Finish(job.Failed, p, nil) }
	j.Update("check", job.Running, "", 0)

	// Which watch: the one plugged in (asked-for device must match it).
	var info watch.Info
	if copyToWatch {
		s.watch.Forget()
		info = s.watch.Info()
		switch {
		case !info.Connected:
			fail(watch.NotFound())
			return
		case info.Problem != nil:
			fail(info.Problem)
			return
		case !info.Supported:
			fail(&job.Problem{Code: "watch_unsupported", Title: "Dialed doesn't support the " + info.Name + " yet", Fix: "Dialed builds for the Forerunner 165/255/265/955/965, fēnix 7, epix 2, Venu 3, vívoactive 5, MARQ 2 and D2 Mach. Ask for yours on GitHub: https://github.com/pabloberm1/dialed/issues", Data: map[string]string{"model": info.Name}})
			return
		}
		if device != "" && device != info.ID {
			fail(mismatch(info))
			return
		}
		device = info.ID
	}

	dir, err := os.MkdirTemp(filepath.Join(s.tc.Config().DataDir), "build-")
	if err != nil {
		if mkErr := os.MkdirAll(s.tc.Config().DataDir, 0o755); mkErr == nil {
			dir, err = os.MkdirTemp(s.tc.Config().DataDir, "build-")
		}
		if err != nil {
			fail(&job.Problem{Code: "build_failed", Title: "Couldn't make a folder to build in", Fix: err.Error(), Action: "retry"})
			return
		}
	}
	defer os.RemoveAll(dir)
	proj, err := project.Unpack(data, dir)
	if err != nil {
		var p *job.Problem
		if errors.As(err, &p) {
			fail(p)
		} else {
			fail(&job.Problem{Code: "bad_project", Title: "Couldn't read the face", Fix: err.Error() + ". Export again from Dialed.", Action: "retry"})
		}
		return
	}
	if !proj.HasProduct(device) {
		if copyToWatch {
			fail(mismatch(info))
		} else {
			fail(project.Bad("The face wasn't exported for %s", device))
		}
		return
	}
	j.Update("check", job.Done, proj.Name, 0)

	d, _ := devices.ByID(device)
	j.Update("build", job.Running, "Building for the "+d.Name+"…", 0)
	start := time.Now()
	prgPath, p := project.Build(context.Background(), s.tc, proj, device)
	if p != nil {
		fail(p)
		return
	}
	prg, err := os.ReadFile(prgPath)
	if err != nil {
		fail(&job.Problem{Code: "build_failed", Title: "The build didn't produce a face", Fix: err.Error(), Action: "retry"})
		return
	}
	j.Update("build", job.Done, fmt.Sprintf("%s, %d KB in %.0f s", proj.PrgName(device), len(prg)/1024+1, time.Since(start).Seconds()), 0)
	result := map[string]string{"name": proj.Name, "file": proj.PrgName(device), "device": device, "deviceName": d.Name, "bytes": fmt.Sprint(len(prg))}

	if !copyToWatch {
		// Keep the last build where the person can find it.
		out := filepath.Join(s.tc.Config().DataDir, "last-build", proj.PrgName(device))
		if err := os.MkdirAll(filepath.Dir(out), 0o755); err == nil {
			if os.WriteFile(out, prg, 0o644) == nil {
				result["path"] = out
			}
		}
		j.Update("copy", job.Skipped, "Not copied (build only)", 0)
		j.Finish(job.Done, nil, result)
		return
	}
	j.Update("copy", job.Running, "Copying to your "+info.Short+"…", 0)
	got, p := s.watch.Install(prg, proj.PrgName(device))
	if p != nil {
		fail(p)
		return
	}
	j.Update("copy", job.Done, "In GARMIN/APPS on your "+got.Short, 0)
	j.Finish(job.Done, nil, result)
}

func mismatch(info watch.Info) *job.Problem {
	return &job.Problem{Code: "model_mismatch", Title: "Your " + info.Name + " is plugged in", Fix: "This face was exported for a different watch. Install it for the " + info.Name + " instead: Dialed fits the design to its screen.", Action: "install_for", Data: map[string]string{"device": info.ID, "deviceName": info.Name}}
}

func (s *Server) jobState(w http.ResponseWriter, r *http.Request) {
	if _, _, ok := s.need(w, r); !ok {
		return
	}
	j := s.jobs.Get(r.PathValue("id"))
	if j == nil {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "no_job"})
		return
	}
	writeJSON(w, http.StatusOK, j.Snapshot())
}

// ---------- watch ----------

func (s *Server) watchInfo(w http.ResponseWriter, r *http.Request) {
	if _, _, ok := s.need(w, r); !ok {
		return
	}
	writeJSON(w, http.StatusOK, s.watch.Info())
}

func (s *Server) watchRefresh(w http.ResponseWriter, r *http.Request) {
	if _, _, ok := s.need(w, r); !ok {
		return
	}
	s.watch.Forget()
	writeJSON(w, http.StatusOK, s.watch.Info())
}

// ---------- local page only ----------

func (s *Server) autostart(w http.ResponseWriter, r *http.Request) {
	if who, _ := s.who(r); who != Local || s.cfg.AutoStart == nil {
		refuse(w, Nobody)
		return
	}
	var body struct {
		Enabled bool `json:"enabled"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1024)).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request"})
		return
	}
	if err := s.cfg.AutoStart.Set(body.Enabled); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "autostart", "message": err.Error()})
		return
	}
	s.changed()
	writeJSON(w, http.StatusOK, map[string]bool{"enabled": s.cfg.AutoStart.Enabled()})
}

// open opens one of a few known pages (never an arbitrary URL).
func (s *Server) open(w http.ResponseWriter, r *http.Request) {
	if who, _ := s.who(r); who != Local || s.cfg.OpenURL == nil {
		refuse(w, Nobody)
		return
	}
	var body struct {
		What string `json:"what"`
	}
	_ = json.NewDecoder(io.LimitReader(r.Body, 1024)).Decode(&body)
	target := map[string]string{
		"license": toolchain.LicenseURL,
		"dialed":  "https://pabloberm1.github.io/dialed/",
		"data":    s.tc.Config().DataDir,
	}[body.What]
	if target == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "bad_request"})
		return
	}
	_ = s.cfg.OpenURL(target)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// Summary is a one-line status for the menu bar.
func (s *Server) Summary() string {
	st := s.tc.Status()
	if j := s.jobs.Running("install"); j != nil {
		return "Installing a face…"
	}
	if !st.Ready {
		return "Setup needed"
	}
	info := s.watch.Info()
	switch {
	case info.Connected && info.Problem != nil:
		return info.Short + ": " + strings.ToLower(info.Problem.Title[:1]) + info.Problem.Title[1:]
	case info.Connected:
		return info.Short + " connected"
	}
	return "Ready · plug in your watch"
}
