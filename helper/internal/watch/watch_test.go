package watch

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"

	"github.com/pabloberm1/dialed/helper/internal/mtp"
)

type fakeBackend struct {
	dev  *mtp.Fake
	busy bool
	none bool
	pid  uint16
}

func (f *fakeBackend) List() ([]USBDevice, error) {
	if f.none {
		return nil, nil
	}
	return []USBDevice{{Key: "1/2", ProductID: f.pid}}, nil
}
func (f *fakeBackend) Open(USBDevice) (mtp.Transport, error) {
	if f.busy {
		return nil, ErrBusy
	}
	return f.dev, nil
}

func manager(b Backend) *Manager {
	m := NewManager(b)
	m.SetVolumes(func() []string { return nil })
	return m
}

func TestInfoAndInstall(t *testing.T) {
	dev := mtp.NewFake("Forerunner 265")
	m := manager(&fakeBackend{dev: dev, pid: 0x4000 + 4257})
	info := m.Info()
	if !info.Connected || info.ID != "fr265" || info.Short != "FR 265" || info.FreeBytes != 2<<30 || info.Problem != nil {
		t.Fatalf("%+v", info)
	}
	prg := bytes.Repeat([]byte{7}, 70000) // not a multiple of the packet size
	if _, p := m.Install(prg, "Tempo-fr265.prg"); p != nil {
		t.Fatalf("%+v", p)
	}
	got, ok := dev.FindPath("GARMIN/Apps/Tempo-fr265.prg")
	if !ok || !bytes.Equal(got, prg) {
		t.Fatal("not copied")
	}
	// Installing again replaces the old version instead of adding a second file.
	prg2 := bytes.Repeat([]byte{8}, 512*100) // exactly on a packet boundary: needs a ZLP
	if _, p := m.Install(prg2, "Tempo-fr265.prg"); p != nil {
		t.Fatalf("%+v", p)
	}
	got, _ = dev.FindPath("GARMIN/Apps/Tempo-fr265.prg")
	if !bytes.Equal(got, prg2) {
		t.Fatal("not replaced")
	}
	n := 0
	for _, o := range dev.Objects {
		if o.Name == "Tempo-fr265.prg" {
			n++
		}
	}
	if n != 1 {
		t.Fatalf("%d copies", n)
	}
	// The other face is untouched.
	if _, ok := dev.FindPath("GARMIN/Apps/Crystal.prg"); !ok {
		t.Fatal("touched another face")
	}
}

func TestModelFromMTPWhenUSBUnknown(t *testing.T) {
	m := manager(&fakeBackend{dev: mtp.NewFake("Forerunner 255S Music"), pid: 0x1234})
	if info := m.Info(); info.ID != "fr255sm" || !info.Supported {
		t.Fatalf("%+v", info)
	}
	m = manager(&fakeBackend{dev: mtp.NewFake("Venu Sq 2"), pid: 0x1234})
	if info := m.Info(); info.Supported || info.Name != "Venu Sq 2" {
		t.Fatalf("%+v", info)
	}
}

func TestProblems(t *testing.T) {
	if p := manager(&fakeBackend{none: true}).Info(); p.Connected {
		t.Fatal("nothing plugged in")
	}
	if _, p := manager(&fakeBackend{none: true}).Install([]byte("x"), "A-fr265.prg"); p == nil || p.Code != "watch_not_found" {
		t.Fatalf("%+v", p)
	}
	if info := manager(&fakeBackend{busy: true, pid: 0x4000 + 4257}).Info(); info.Problem == nil || info.Problem.Code != "watch_busy" {
		t.Fatalf("%+v", info)
	}
	locked := mtp.NewFake("Forerunner 265")
	locked.Locked = true
	if info := manager(&fakeBackend{dev: locked}).Info(); info.Problem == nil || info.Problem.Code != "watch_locked" {
		t.Fatalf("%+v", info)
	}
	full := mtp.NewFake("Forerunner 265")
	full.Free = 10 << 10
	if _, p := manager(&fakeBackend{dev: full}).Install(make([]byte, 100<<10), "A-fr265.prg"); p == nil || p.Code != "no_space" {
		t.Fatalf("%+v", p)
	}
	if _, p := manager(&fakeBackend{dev: mtp.NewFake("x")}).Install([]byte("x"), "../evil.prg"); p == nil || p.Code != "bad_project" {
		t.Fatalf("%+v", p)
	}
}

func TestHolderNames(t *testing.T) {
	if holderIn("/Applications/Garmin Express.app/Contents/MacOS/Garmin Express\n/sbin/launchd") != "Garmin Express" {
		t.Fatal("Garmin Express")
	}
	if holderIn("/usr/libexec/ptpcamerad") != "" {
		t.Fatal("false positive")
	}
}

func TestDriveWatch(t *testing.T) {
	root := t.TempDir()
	apps := filepath.Join(root, "GARMIN", "APPS")
	os.MkdirAll(apps, 0o755)
	os.WriteFile(filepath.Join(root, "GARMIN", "GarminDevice.xml"), []byte("<Device><Model><Description>Forerunner 255</Description></Model></Device>"), 0o644)
	m := NewManager(nil)
	m.SetVolumes(func() []string { return []string{apps} })
	if info := m.Info(); info.Via != "drive" || info.ID != "fr255" {
		t.Fatalf("%+v", info)
	}
	if _, p := m.Install([]byte("PRG"), "Tempo-fr255.prg"); p != nil {
		t.Fatalf("%+v", p)
	}
	if b, _ := os.ReadFile(filepath.Join(apps, "Tempo-fr255.prg")); string(b) != "PRG" {
		t.Fatal("not copied")
	}
}
