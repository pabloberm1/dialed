package server

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

// Who is the caller of a request.
type Who int

const (
	Nobody    Who = iota // refused
	Anonymous            // no Origin (a typed URL, curl): read-only basics
	Site                 // an allowed site (Dialed) that hasn't paired yet
	Paired               // an allowed site with a valid pairing token
	Local                // the helper's own page (same origin)
)

// DefaultOrigins may ask to pair. Anything on localhost/127.0.0.1 (any port) also may, for
// people running Dialed themselves; each origin still needs its own approval.
var DefaultOrigins = []string{"https://pabloberm1.github.io"}

var localOriginRE = regexp.MustCompile(`^https?://(localhost|127\.0\.0\.1|\[::1\]):\d{1,5}$`)

// AllowedOrigin says whether a web origin may talk to the helper at all.
func AllowedOrigin(origin string, extra []string) bool {
	if localOriginRE.MatchString(origin) {
		return true
	}
	for _, o := range append(append([]string{}, DefaultOrigins...), extra...) {
		if origin == o {
			return true
		}
	}
	return false
}

// validHost refuses DNS rebinding: a page on evil.example resolving to 127.0.0.1 still sends
// Host: evil.example.
func (s *Server) validHost(host string) bool {
	return host == fmt.Sprintf("127.0.0.1:%d", s.port) || host == fmt.Sprintf("localhost:%d", s.port)
}

func (s *Server) selfOrigin(o string) bool {
	return o == fmt.Sprintf("http://127.0.0.1:%d", s.port) || o == fmt.Sprintf("http://localhost:%d", s.port)
}

func (s *Server) who(r *http.Request) (Who, string) {
	if !s.validHost(r.Host) {
		return Nobody, ""
	}
	origin := r.Header.Get("Origin")
	if origin == "" || origin == "null" {
		if r.Method == http.MethodGet || r.Method == http.MethodHead {
			// Same-origin GETs from the helper's own page don't always carry Origin.
			if r.Header.Get("Sec-Fetch-Site") == "same-origin" {
				return Local, ""
			}
			return Anonymous, ""
		}
		return Nobody, ""
	}
	if s.selfOrigin(origin) {
		return Local, origin
	}
	if !AllowedOrigin(origin, s.cfg.ExtraOrigins) {
		return Nobody, origin
	}
	tok := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	if tok != "" && s.pairs.Valid(origin, tok) {
		return Paired, origin
	}
	return Site, origin
}

// ---------- pairings ----------

type pairing struct {
	Origin  string    `json:"origin"`
	Hash    string    `json:"hash"` // sha256 of the token; the token itself is only in the browser
	Created time.Time `json:"created"`
	Used    time.Time `json:"used"`
}

type pending struct {
	ID      string
	Origin  string
	Code    string
	State   string // pending, approved, denied
	Token   string // handed to the site once, then cleared
	Created time.Time
}

// Pairs stores approved sites (pairings.json in the data folder) and pending requests.
type Pairs struct {
	mu      sync.Mutex
	file    string
	saved   []pairing
	pending map[string]*pending
}

func NewPairs(dataDir string) *Pairs {
	p := &Pairs{file: filepath.Join(dataDir, "pairings.json"), pending: map[string]*pending{}}
	if b, err := os.ReadFile(p.file); err == nil {
		_ = json.Unmarshal(b, &p.saved)
	}
	return p
}

func hashToken(t string) string {
	h := sha256.Sum256([]byte(t))
	return hex.EncodeToString(h[:])
}

func randHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func randCode() string {
	b := make([]byte, 2)
	_, _ = rand.Read(b)
	return fmt.Sprintf("%04d", (int(b[0])<<8|int(b[1]))%10000)
}

func (p *Pairs) Valid(origin, token string) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	h := hashToken(token)
	for i := range p.saved {
		if p.saved[i].Origin == origin && subtle.ConstantTimeCompare([]byte(p.saved[i].Hash), []byte(h)) == 1 {
			if time.Since(p.saved[i].Used) > time.Hour {
				p.saved[i].Used = time.Now()
				_ = p.saveLocked()
			}
			return true
		}
	}
	return false
}

func (p *Pairs) saveLocked() error {
	if err := os.MkdirAll(filepath.Dir(p.file), 0o700); err != nil {
		return err
	}
	b, _ := json.MarshalIndent(p.saved, "", "  ")
	tmp := p.file + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, p.file)
}

// Request starts (or returns the open) pairing request for an origin.
func (p *Pairs) Request(origin string) (*pending, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for id, x := range p.pending {
		if time.Since(x.Created) > 10*time.Minute {
			delete(p.pending, id)
		}
	}
	for _, x := range p.pending {
		if x.Origin == origin && x.State == "pending" {
			c := *x
			return &c, false
		}
	}
	x := &pending{ID: randHex(12), Origin: origin, Code: randCode(), State: "pending", Created: time.Now()}
	p.pending[x.ID] = x
	c := *x
	return &c, true
}

// Get returns a pending request; for the origin that made it, an approved request hands
// over its token once.
func (p *Pairs) Get(id, origin string) (state, token string, ok bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	x, ok := p.pending[id]
	if !ok || x.Origin != origin {
		return "", "", false
	}
	if x.State == "approved" && x.Token != "" {
		token = x.Token
		x.Token = ""
		delete(p.pending, id)
	}
	return x.State, token, true
}

// Decide approves or denies a pending request (from the person, never from a site).
func (p *Pairs) Decide(id string, approve bool) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	x, ok := p.pending[id]
	if !ok || x.State != "pending" {
		return fmt.Errorf("no such request")
	}
	if !approve {
		x.State = "denied"
		return nil
	}
	tok := randHex(32)
	x.State, x.Token = "approved", tok
	p.saved = append(p.saved, pairing{Origin: x.Origin, Hash: hashToken(tok), Created: time.Now(), Used: time.Now()})
	return p.saveLocked()
}

func (p *Pairs) Pending() []pending {
	p.mu.Lock()
	defer p.mu.Unlock()
	var out []pending
	for _, x := range p.pending {
		if x.State == "pending" && time.Since(x.Created) < 10*time.Minute {
			c := *x
			c.Token = ""
			out = append(out, c)
		}
	}
	return out
}

// Sites lists approved origins (each origin once).
func (p *Pairs) Sites() []string {
	p.mu.Lock()
	defer p.mu.Unlock()
	seen := map[string]bool{}
	var out []string
	for _, x := range p.saved {
		if !seen[x.Origin] {
			seen[x.Origin] = true
			out = append(out, x.Origin)
		}
	}
	return out
}

// Forget removes every pairing for an origin.
func (p *Pairs) Forget(origin string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	var keep []pairing
	for _, x := range p.saved {
		if x.Origin != origin {
			keep = append(keep, x)
		}
	}
	p.saved = keep
	return p.saveLocked()
}

// SiteName is how an origin is shown to the person: "pabloberm1.github.io", "localhost:5199".
func SiteName(origin string) string {
	u, err := url.Parse(origin)
	if err != nil {
		return origin
	}
	return u.Host
}
