// Package watch finds a plugged-in Garmin watch and copies a .prg into GARMIN/APPS: over MTP
// on newer watches (Forerunner 265, fēnix 7…), or as a file on older ones that mount as a drive.
package watch

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/pabloberm1/dialed/helper/internal/devices"
	"github.com/pabloberm1/dialed/helper/internal/job"
	"github.com/pabloberm1/dialed/helper/internal/mtp"
)

// USBDevice is a Garmin seen on USB, from its descriptors alone (nothing opened).
type USBDevice struct {
	Key       string // stable while plugged in: bus/address
	ProductID uint16
	Product   string // USB product string, when the backend can read it cheaply
}

// Backend is the platform's USB access.
type Backend interface {
	// List returns Garmin devices on USB without opening them.
	List() ([]USBDevice, error)
	// Open claims the watch's MTP interface. ErrBusy when another app holds it.
	Open(d USBDevice) (mtp.Transport, error)
}

// Copier is a backend that copies by itself instead of handing out an MTP transport
// (Windows, where the system's own MTP driver owns the watch).
type Copier interface {
	Describe(d USBDevice) (model string, free uint64, err error)
	Copy(d USBDevice, name string, prg []byte) error
}

// ErrBusy: another app (Garmin Express, Android File Transfer, OpenMTP) has the watch.
var ErrBusy = errors.New("another app is using the watch")

// Info is what Dialed shows about the plugged-in watch.
type Info struct {
	Connected bool         `json:"connected"`
	ID        string       `json:"id,omitempty"`    // Connect IQ product id, when Dialed supports it
	Name      string       `json:"name,omitempty"`  // "Forerunner 265"
	Short     string       `json:"short,omitempty"` // "FR 265"
	Model     string       `json:"model,omitempty"` // what the watch calls itself
	Supported bool         `json:"supported"`
	FreeBytes uint64       `json:"freeBytes,omitempty"`
	Via       string       `json:"via,omitempty"` // mtp, drive
	Problem   *job.Problem `json:"problem,omitempty"`
}

// Manager caches what it learned about the plugged-in watch, so /status stays cheap.
type Manager struct {
	backend Backend
	volumes func() []string // GARMIN/APPS folders of watches mounted as drives

	mu     sync.Mutex
	key    string
	cached Info
	at     time.Time
	busy   bool // an install is running: don't open the watch for status
}

func NewManager(b Backend) *Manager {
	return &Manager{backend: b, volumes: mountedApps}
}

// SetVolumes replaces how mounted watches are found (tests).
func (m *Manager) SetVolumes(f func() []string) { m.volumes = f }

// Info returns the plugged-in watch, opening it over MTP only when it's new.
func (m *Manager) Info() Info {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.busy {
		return m.cached
	}
	if time.Since(m.at) < 1500*time.Millisecond && m.at != (time.Time{}) {
		return m.cached
	}
	m.at = time.Now()
	m.cached = m.look()
	return m.cached
}

// Forget drops the cache so the next Info looks again (after an install, or Check again).
func (m *Manager) Forget() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.key, m.at = "", time.Time{}
}

func (m *Manager) look() Info {
	for _, apps := range m.volumes() {
		return driveInfo(apps)
	}
	if m.backend == nil {
		m.key = ""
		return Info{}
	}
	list, err := m.backend.List()
	if err != nil || len(list) == 0 {
		m.key = ""
		return Info{}
	}
	d := list[0]
	if d.Key == m.key && m.cached.Connected && m.cached.Problem == nil {
		return m.cached // same watch, already read
	}
	info := Info{Connected: true, Via: "mtp"}
	if dev, ok := devices.ByUSB(d.ProductID); ok {
		info.ID, info.Name, info.Short, info.Supported = dev.ID, dev.Name, dev.Short, true
	}
	if cp, ok := m.backend.(Copier); ok {
		model, free, err := cp.Describe(d)
		info.Model, info.FreeBytes = model, free
		if err != nil {
			info.Problem = openProblem(err)
		}
		fillName(&info)
		m.key = d.Key
		return info
	}
	t, err := m.backend.Open(d)
	if err != nil {
		info.Problem = openProblem(err)
		m.key = d.Key
		return info
	}
	defer t.Close()
	c, err := mtp.Open(t)
	if err != nil {
		info.Problem = openProblem(err)
		return info
	}
	defer c.Close()
	if di, err := c.DeviceInfo(); err == nil {
		info.Model = di.Model
		if !info.Supported {
			if dev, ok := devices.ByModel(di.Model); ok {
				info.ID, info.Name, info.Short, info.Supported = dev.ID, dev.Name, dev.Short, true
			}
		}
	}
	fillName(&info)
	if sid, si, err := storage(c); err == nil && sid != 0 {
		info.FreeBytes = si.FreeBytes
	} else if err != nil {
		info.Problem = locked()
	}
	m.key = d.Key
	return info
}

func fillName(info *Info) {
	if !info.Supported {
		if dev, ok := devices.ByModel(info.Model); ok {
			info.ID, info.Name, info.Short, info.Supported = dev.ID, dev.Name, dev.Short, true
		}
	}
	if info.Name == "" {
		info.Name = info.Model
		if info.Name == "" {
			info.Name = "Garmin watch"
		}
		info.Short = info.Name
	}
}

func storage(c *mtp.Conn) (uint32, mtp.StorageInfo, error) {
	ids, err := c.StorageIDs()
	if err != nil {
		return 0, mtp.StorageInfo{}, err
	}
	if len(ids) == 0 {
		return 0, mtp.StorageInfo{}, errLocked
	}
	si, err := c.StorageInfo(ids[0])
	return ids[0], si, err
}

var errLocked = errors.New("no storage available")

func driveInfo(apps string) Info {
	info := Info{Connected: true, Via: "drive", Name: "Garmin watch", Short: "Garmin watch"}
	if free, ok := freeSpace(apps); ok {
		info.FreeBytes = free
	}
	// Older watches mounted as drives keep their model in GARMIN/GarminDevice.xml.
	if b, err := os.ReadFile(filepath.Join(filepath.Dir(apps), "GarminDevice.xml")); err == nil {
		s := string(b)
		if i := strings.Index(s, "<Description>"); i >= 0 {
			if j := strings.Index(s[i:], "</Description>"); j > 0 {
				info.Model = strings.TrimSpace(s[i+len("<Description>") : i+j])
			}
		}
	}
	if dev, ok := devices.ByModel(info.Model); ok {
		info.ID, info.Name, info.Short, info.Supported = dev.ID, dev.Name, dev.Short, true
	} else if info.Model != "" {
		info.Name, info.Short = info.Model, info.Model
	}
	return info
}

// ---------- problems, each with one fix ----------

// Holders are apps known to hold on to a Garmin over USB.
var Holders = []string{"Garmin Express", "Android File Transfer", "OpenMTP", "MacDroid"}

func openProblem(err error) *job.Problem {
	if errors.Is(err, ErrBusy) {
		holder := runningHolder()
		if holder == "" {
			return &job.Problem{Code: "watch_busy", Title: "Another app is using your watch", Fix: "Quit Garmin Express, Android File Transfer or OpenMTP if one is open, then unplug the watch and plug it back in.", Action: "retry"}
		}
		return &job.Problem{Code: "watch_busy", Title: holder + " is using your watch", Fix: "Quit " + holder + " (in the menu bar, or right-click it in the Dock › Quit), then try again. Only one app can talk to the watch at a time.", Action: "retry", Data: map[string]string{"app": holder}}
	}
	if mtp.IsCode(err, mtp.RespStoreNotAvailable) || errors.Is(err, errLocked) {
		return locked()
	}
	return &job.Problem{Code: "watch_unreachable", Title: "Couldn't talk to your watch", Fix: "Unplug the watch, wait a few seconds, plug it back in and try again.", Action: "retry", Log: err.Error()}
}

func locked() *job.Problem {
	return &job.Problem{Code: "watch_locked", Title: "Your watch isn't letting the computer in yet", Fix: "Wake the watch (press any button) and unlock it if it asks for its PIN, then try again.", Action: "retry"}
}

// NotFound is the problem when no watch is plugged in.
func NotFound() *job.Problem {
	return &job.Problem{Code: "watch_not_found", Title: "No watch found", Fix: "Plug your watch in with its Garmin charging cable, straight into the computer. A charge-only cable or some USB hubs hide it.", Action: "retry"}
}

// ---------- install ----------

// Install copies prg into GARMIN/APPS as name (replacing an older version of the same face)
// and returns the watch it went to. It never touches the active face: the person picks it.
func (m *Manager) Install(prg []byte, name string) (Info, *job.Problem) {
	if !validPrgName(name) {
		return Info{}, &job.Problem{Code: "bad_project", Title: "That face's file name isn't valid", Fix: "Export again from Dialed.", Action: "retry"}
	}
	m.mu.Lock()
	m.busy = true
	m.mu.Unlock()
	defer func() {
		m.mu.Lock()
		m.busy = false
		m.key, m.at = "", time.Time{}
		m.mu.Unlock()
	}()
	for _, apps := range m.volumes() {
		info := driveInfo(apps)
		if free, ok := freeSpace(apps); ok && free < uint64(len(prg))+64<<10 {
			return info, noSpace(info, len(prg))
		}
		if err := os.WriteFile(filepath.Join(apps, name), prg, 0o644); err != nil {
			return info, &job.Problem{Code: "copy_failed", Title: "Couldn't copy the face to your watch", Fix: "Unplug the watch, plug it back in and try again.", Action: "retry", Log: err.Error()}
		}
		return info, nil
	}
	if m.backend == nil {
		return Info{}, NotFound()
	}
	list, err := m.backend.List()
	if err != nil || len(list) == 0 {
		return Info{}, NotFound()
	}
	d := list[0]
	info := Info{Connected: true, Via: "mtp"}
	if dev, ok := devices.ByUSB(d.ProductID); ok {
		info.ID, info.Name, info.Short, info.Supported = dev.ID, dev.Name, dev.Short, true
	}
	if cp, ok := m.backend.(Copier); ok {
		model, free, err := cp.Describe(d)
		info.Model, info.FreeBytes = model, free
		fillName(&info)
		if err != nil {
			return info, openProblem(err)
		}
		if free > 0 && free < uint64(len(prg))+64<<10 {
			return info, noSpace(info, len(prg))
		}
		if err := cp.Copy(d, name, prg); err != nil {
			return info, copyProblem(err)
		}
		return info, nil
	}
	t, err := m.backend.Open(d)
	if err != nil {
		return info, openProblem(err)
	}
	defer t.Close()
	c, err := mtp.Open(t)
	if err != nil {
		return info, openProblem(err)
	}
	defer c.Close()
	if di, err := c.DeviceInfo(); err == nil {
		info.Model = di.Model
	}
	sid, si, err := storage(c)
	if err != nil {
		return info, openProblem(err)
	}
	info.FreeBytes = si.FreeBytes
	apps, err := findApps(c, sid)
	if err != nil {
		return info, &job.Problem{Code: "no_apps_folder", Title: "Couldn't find GARMIN/APPS on your watch", Fix: "Unplug the watch, restart it (hold LIGHT), plug it back in and try again.", Action: "retry", Log: err.Error()}
	}
	var old uint32
	var oldSize uint32
	if o, ok, err := c.Find(sid, apps, name); err == nil && ok && !o.IsFolder() {
		old, oldSize = o.Handle, o.Size
	}
	if si.FreeBytes+uint64(oldSize) < uint64(len(prg))+64<<10 {
		return info, noSpace(info, len(prg))
	}
	if old != 0 {
		// MTP can't overwrite: remove the older version of this same face first.
		if err := c.Delete(old); err != nil {
			return info, copyProblem(err)
		}
	}
	if _, err := c.Send(sid, apps, name, prg); err != nil {
		if mtp.IsCode(err, mtp.RespStoreFull) {
			return info, noSpace(info, len(prg))
		}
		return info, copyProblem(err)
	}
	return info, nil
}

func findApps(c *mtp.Conn, sid uint32) (uint32, error) {
	g, ok, err := c.Find(sid, mtp.Root, "GARMIN")
	if err != nil {
		return 0, err
	}
	if !ok || !g.IsFolder() {
		return 0, errors.New("no GARMIN folder")
	}
	a, ok, err := c.Find(sid, g.Handle, "APPS")
	if err != nil {
		return 0, err
	}
	if !ok || !a.IsFolder() {
		return 0, errors.New("no GARMIN/APPS folder")
	}
	return a.Handle, nil
}

func copyProblem(err error) *job.Problem {
	if mtp.IsCode(err, mtp.RespStoreNotAvailable) {
		return locked()
	}
	return &job.Problem{Code: "copy_failed", Title: "The copy to your watch didn't finish", Fix: "Keep the watch plugged in and awake, then try again. If it keeps failing, unplug it and plug it back in.", Action: "retry", Log: err.Error()}
}

func noSpace(info Info, need int) *job.Problem {
	return &job.Problem{Code: "no_space", Title: "Your watch is out of space", Fix: fmt.Sprintf("This face needs %d KB. Remove music or apps you don't use (in Garmin Connect, or delete .prg files you don't need from GARMIN/APPS), then try again.", need/1024+1), Action: "retry"}
}

func validPrgName(n string) bool {
	if len(n) < 5 || len(n) > 80 || !strings.HasSuffix(n, ".prg") {
		return false
	}
	for _, r := range n {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-' || r == '_' || r == '.') {
			return false
		}
	}
	return !strings.Contains(n, "..")
}

// mountedApps finds GARMIN/APPS on watches that mount as a drive.
func mountedApps() []string {
	var roots []string
	switch runtime.GOOS {
	case "darwin":
		roots, _ = filepath.Glob("/Volumes/*")
	case "windows":
		for c := 'D'; c <= 'Z'; c++ {
			roots = append(roots, string(c)+`:\`)
		}
	default:
		u := os.Getenv("USER")
		a, _ := filepath.Glob("/media/" + u + "/*")
		b, _ := filepath.Glob("/run/media/" + u + "/*")
		roots = append(a, b...)
	}
	var out []string
	for _, r := range roots {
		for _, apps := range []string{filepath.Join(r, "GARMIN", "APPS"), filepath.Join(r, "GARMIN", "Apps")} {
			if st, err := os.Stat(apps); err == nil && st.IsDir() {
				out = append(out, apps)
				break
			}
		}
	}
	return out
}
