package server

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/pabloberm1/dialed/helper/internal/mtp"
	"github.com/pabloberm1/dialed/helper/internal/testutil"
	"github.com/pabloberm1/dialed/helper/internal/toolchain"
	"github.com/pabloberm1/dialed/helper/internal/watch"
)

const dialed = "https://pabloberm1.github.io"

type fakeBackend struct{ dev *mtp.Fake }

func (f *fakeBackend) List() ([]watch.USBDevice, error) {
	if f.dev == nil {
		return nil, nil
	}
	return []watch.USBDevice{{Key: "k", ProductID: 0x4000 + 4257}}, nil
}
func (f *fakeBackend) Open(watch.USBDevice) (mtp.Transport, error) { return f.dev, nil }

type harness struct {
	t     *testing.T
	s     *Server
	h     http.Handler
	dev   *mtp.Fake
	asked chan string
	allow atomic.Bool
}

func newHarness(t *testing.T, plugged bool) *harness {
	env := testutil.NewEnv(t, "fr265")
	tc := toolchain.New(toolchain.Config{DataDir: env.DataDir, GarminHome: env.GarminHome, NoDetect: true})
	if err := tc.MakeKey(); err != nil {
		t.Fatal(err)
	}
	hs := &harness{t: t, asked: make(chan string, 4)}
	hs.allow.Store(true)
	b := &fakeBackend{}
	if plugged {
		hs.dev = mtp.NewFake("Forerunner 265")
		b.dev = hs.dev
	}
	wm := watch.NewManager(b)
	wm.SetVolumes(func() []string { return nil })
	hs.s = New(Config{Version: "test", Approve: func(site, code string) (bool, error) {
		hs.asked <- site + " " + code
		return hs.allow.Load(), nil
	}}, tc, wm)
	hs.s.SetPort(FirstPort)
	hs.h = hs.s.Handler()
	return hs
}

func (h *harness) do(method, path, origin, token string, body []byte, ctype string) (*httptest.ResponseRecorder, map[string]any) {
	r := httptest.NewRequest(method, path, bytes.NewReader(body))
	r.Host = "127.0.0.1:47265"
	if origin != "" {
		r.Header.Set("Origin", origin)
	}
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	if ctype != "" {
		r.Header.Set("Content-Type", ctype)
	}
	w := httptest.NewRecorder()
	h.h.ServeHTTP(w, r)
	var m map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &m)
	return w, m
}

// pair runs the whole pairing as Dialed does it and returns the token.
func (h *harness) pair(origin string) string {
	w, m := h.do("POST", "/api/pair", origin, "", nil, "")
	if w.Code != http.StatusAccepted {
		h.t.Fatalf("pair: %d %s", w.Code, w.Body)
	}
	select {
	case <-h.asked:
	case <-time.After(2 * time.Second):
		h.t.Fatal("no prompt")
	}
	for i := 0; i < 50; i++ {
		_, st := h.do("GET", "/api/pair/"+m["id"].(string), origin, "", nil, "")
		if st["state"] == "approved" {
			return st["token"].(string)
		}
		if st["state"] == "denied" {
			return ""
		}
		time.Sleep(20 * time.Millisecond)
	}
	h.t.Fatal("pairing never finished")
	return ""
}

func (h *harness) wait(id, origin, token string) map[string]any {
	for i := 0; i < 200; i++ {
		_, j := h.do("GET", "/api/jobs/"+id, origin, token, nil, "")
		if j["finished"] != nil {
			return j
		}
		time.Sleep(20 * time.Millisecond)
	}
	h.t.Fatal("job never finished")
	return nil
}

func TestOriginsAndHosts(t *testing.T) {
	h := newHarness(t, false)
	w, _ := h.do("GET", "/api/status", "https://evil.example", "", nil, "")
	if w.Code != http.StatusForbidden || w.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatalf("evil origin: %d %v", w.Code, w.Header())
	}
	w, _ = h.do("POST", "/api/install", "https://pabloberm1.github.io.evil.example", "", []byte("x"), "application/zip")
	if w.Code != http.StatusForbidden {
		t.Fatalf("lookalike origin: %d", w.Code)
	}
	// DNS rebinding: right port, wrong Host.
	r := httptest.NewRequest("GET", "/api/status", nil)
	r.Host = "evil.example:47265"
	rec := httptest.NewRecorder()
	h.h.ServeHTTP(rec, r)
	if rec.Code != http.StatusMisdirectedRequest {
		t.Fatalf("rebinding: %d", rec.Code)
	}
	// Allowed origin gets CORS and the private-network preflight answer.
	r = httptest.NewRequest("OPTIONS", "/api/install", nil)
	r.Host = "127.0.0.1:47265"
	r.Header.Set("Origin", dialed)
	r.Header.Set("Access-Control-Request-Private-Network", "true")
	rec = httptest.NewRecorder()
	h.h.ServeHTTP(rec, r)
	if rec.Code != 204 || rec.Header().Get("Access-Control-Allow-Origin") != dialed || rec.Header().Get("Access-Control-Allow-Private-Network") != "true" {
		t.Fatalf("preflight: %d %v", rec.Code, rec.Header())
	}
	if !AllowedOrigin("http://localhost:5199", nil) || AllowedOrigin("http://localhost.evil.example:5199", nil) || AllowedOrigin("http://pabloberm1.github.io", nil) {
		t.Fatal("AllowedOrigin")
	}
	// Cross-site POST without Origin (a form) is refused.
	w, _ = h.do("POST", "/api/setup", "", "", nil, "")
	if w.Code != http.StatusForbidden {
		t.Fatalf("no origin POST: %d", w.Code)
	}
}

func TestUnpairedSiteMustPair(t *testing.T) {
	h := newHarness(t, true)
	_, st := h.do("GET", "/api/status", dialed, "", nil, "")
	if st["helper"] != "dialed-helper" || st["paired"] != false || st["watch"] != nil || st["setup"] != nil {
		t.Fatalf("unpaired status leaks: %v", st)
	}
	w, m := h.do("POST", "/api/install", dialed, "", testutil.Zip(t, testutil.ProjectFiles()), "application/zip")
	if w.Code != http.StatusUnauthorized || m["error"] != "not_paired" {
		t.Fatalf("install unpaired: %d %v", w.Code, m)
	}
	w, _ = h.do("POST", "/api/install", dialed, "made-up-token", testutil.Zip(t, testutil.ProjectFiles()), "application/zip")
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("bad token: %d", w.Code)
	}
	// Approving is the person's: a site can't approve its own request.
	_, req := h.do("POST", "/api/pair", "http://localhost:5199", "", nil, "")
	<-h.asked
	w, _ = h.do("POST", "/api/pair/"+req["id"].(string)+"/approve", "http://localhost:5199", "", nil, "")
	if w.Code != http.StatusForbidden {
		t.Fatalf("self-approve: %d", w.Code)
	}
	// Denied: no token.
	h.allow.Store(false)
	if tok := h.pair("http://localhost:3000"); tok != "" {
		t.Fatal("denied pairing gave a token")
	}
	h.allow.Store(true)
	tok := h.pair(dialed)
	if tok == "" {
		t.Fatal("no token")
	}
	_, st = h.do("GET", "/api/status", dialed, tok, nil, "")
	if st["paired"] != true || st["watch"] == nil {
		t.Fatalf("paired status: %v", st)
	}
	// A token is bound to its origin.
	_, st = h.do("GET", "/api/status", "http://localhost:5199", tok, nil, "")
	if st["paired"] != false {
		t.Fatal("token worked for another origin")
	}
	// The local page (same origin) lists sites and may forget them.
	_, st = h.do("GET", "/api/status", "http://127.0.0.1:47265", "", nil, "")
	// (localhost:5199 is in too: the stub prompt above approved it, as a person would.)
	if sites, _ := st["sites"].([]any); len(sites) != 2 {
		t.Fatalf("sites: %v", st["sites"])
	}
	w, _ = h.do("POST", "/api/sites/forget", "http://127.0.0.1:47265", "", []byte(`{"origin":"`+dialed+`"}`), "application/json")
	if w.Code != 200 {
		t.Fatal(w.Code)
	}
	_, st = h.do("GET", "/api/status", dialed, tok, nil, "")
	if st["paired"] != false {
		t.Fatal("forgotten site still paired")
	}
}

func TestInstallEndToEnd(t *testing.T) {
	h := newHarness(t, true)
	tok := h.pair(dialed)
	w, m := h.do("POST", "/api/install?device=fr265", dialed, tok, testutil.Zip(t, testutil.ProjectFiles("fr265", "fr255")), "application/zip")
	if w.Code != http.StatusAccepted {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	j := h.wait(m["job"].(string), dialed, tok)
	if j["state"] != "done" {
		t.Fatalf("%v", j)
	}
	res := j["result"].(map[string]any)
	if res["name"] != "Tempo" || res["file"] != "Tempo-fr265.prg" {
		t.Fatalf("%v", res)
	}
	if b, ok := h.dev.FindPath("GARMIN/Apps/Tempo-fr265.prg"); !ok || string(b) != "PRG-fr265" {
		t.Fatal("not on the watch")
	}
}

func TestInstallProblems(t *testing.T) {
	h := newHarness(t, true)
	tok := h.pair(dialed)
	run := func(q string, body []byte) map[string]any {
		w, m := h.do("POST", "/api/install"+q, dialed, tok, body, "application/zip")
		if w.Code != http.StatusAccepted {
			t.Fatalf("%d %s", w.Code, w.Body)
		}
		return h.wait(m["job"].(string), dialed, tok)
	}
	code := func(j map[string]any) string { return j["problem"].(map[string]any)["code"].(string) }
	if j := run("", []byte("garbage")); code(j) != "bad_project" {
		t.Fatalf("%v", j)
	}
	// Exported for a 255 but a 265 is plugged in: offer to install for the 265.
	j := run("", testutil.Zip(t, testutil.ProjectFiles("fr255")))
	p := j["problem"].(map[string]any)
	if p["code"] != "model_mismatch" || p["action"] != "install_for" || p["data"].(map[string]any)["device"] != "fr265" {
		t.Fatalf("%v", p)
	}
	if j := run("?device=fr965", testutil.Zip(t, testutil.ProjectFiles("fr965"))); code(j) != "model_mismatch" {
		t.Fatalf("%v", j)
	}
	w, _ := h.do("POST", "/api/install", dialed, tok, []byte("x"), "text/plain")
	if w.Code != http.StatusUnsupportedMediaType {
		t.Fatal(w.Code)
	}
	w, _ = h.do("POST", "/api/install?device=../../x", dialed, tok, []byte("x"), "application/zip")
	if w.Code != http.StatusBadRequest {
		t.Fatal(w.Code)
	}
}

func TestNoWatch(t *testing.T) {
	h := newHarness(t, false)
	tok := h.pair(dialed)
	_, m := h.do("POST", "/api/install", dialed, tok, testutil.Zip(t, testutil.ProjectFiles()), "application/zip")
	j := h.wait(m["job"].(string), dialed, tok)
	if j["problem"].(map[string]any)["code"] != "watch_not_found" {
		t.Fatalf("%v", j)
	}
	// Build only (no watch) still works when a device is named.
	_, m = h.do("POST", "/api/install?device=fr265&copy=0", dialed, tok, testutil.Zip(t, testutil.ProjectFiles()), "application/zip")
	j = h.wait(m["job"].(string), dialed, tok)
	if j["state"] != "done" || j["result"].(map[string]any)["path"] == "" {
		t.Fatalf("%v", j)
	}
}
