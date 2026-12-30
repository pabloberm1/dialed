package project

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/pabloberm1/dialed/helper/internal/job"
	"github.com/pabloberm1/dialed/helper/internal/testutil"
	"github.com/pabloberm1/dialed/helper/internal/toolchain"
)

func problemCode(err error) string {
	var p *job.Problem
	if errors.As(err, &p) {
		return p.Code
	}
	return ""
}

func TestUnpackGood(t *testing.T) {
	dst := t.TempDir()
	p, err := Unpack(testutil.Zip(t, testutil.ProjectFiles("fr265", "fr255")), dst)
	if err != nil {
		t.Fatal(err)
	}
	if p.App != "Tempo" || p.Name != "Tempo" || !p.HasProduct("fr255") || p.HasProduct("fr965") {
		t.Fatalf("%+v", p)
	}
	if _, err := os.Stat(filepath.Join(dst, "source", "Design.mc")); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dst, "build.sh")); err == nil {
		t.Fatal("build.sh must never be unpacked")
	}
	if p.PrgName("fr265") != "Tempo-fr265.prg" {
		t.Fatal(p.PrgName("fr265"))
	}
}

func TestUnpackRejects(t *testing.T) {
	base := testutil.ProjectFiles()
	with := func(edit func(m map[string]string)) []byte {
		m := map[string]string{}
		for k, v := range base {
			m[k] = v
		}
		edit(m)
		return testutil.Zip(t, m)
	}
	cases := map[string][]byte{
		"empty":         nil,
		"not a zip":     []byte("hello, not a zip"),
		"climbs out":    with(func(m map[string]string) { m["Tempo/../evil.mc"] = "x" }),
		"absolute":      with(func(m map[string]string) { m["/etc/x.mc"] = "x" }),
		"two roots":     with(func(m map[string]string) { m["Other/manifest.xml"] = "x" }),
		"unknown file":  with(func(m map[string]string) { m["Tempo/run.command"] = "x" }),
		"script in src": with(func(m map[string]string) { m["Tempo/source/x.sh"] = "x" }),
		"jungle path":   with(func(m map[string]string) { m["Tempo/monkey.jungle"] += "base.sourcePath = /Users/me/.ssh\n" }),
		"xxe": with(func(m map[string]string) {
			m["Tempo/resources/strings/strings.xml"] = `<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><strings>&e;</strings>`
		}),
		"resource ref": with(func(m map[string]string) {
			m["Tempo/resources/drawables/drawables.xml"] = `<drawables><bitmap id="A" filename="../../../../etc/hosts.png"/></drawables>`
		}),
		"not a face": with(func(m map[string]string) {
			m["Tempo/manifest.xml"] = strings.Replace(m["Tempo/manifest.xml"], `type="watchface"`, `type="watch-app"`, 1)
		}),
		"bad product": with(func(m map[string]string) {
			m["Tempo/manifest.xml"] = strings.Replace(m["Tempo/manifest.xml"], `id="fr265"`, `id="../x"`, 1)
		}),
		"no manifest": with(func(m map[string]string) { delete(m, "Tempo/manifest.xml") }),
		"no source":   with(func(m map[string]string) { delete(m, "Tempo/source/DialedApp.mc"); delete(m, "Tempo/source/Design.mc") }),
	}
	for name, data := range cases {
		dst := t.TempDir()
		if _, err := Unpack(data, dst); problemCode(err) != "bad_project" {
			t.Errorf("%s: got %v", name, err)
		}
	}
}

func TestUnpackSymlinkAndBomb(t *testing.T) {
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	h := &zip.FileHeader{Name: "Tempo/source/link.mc"}
	h.SetMode(os.ModeSymlink | 0o777)
	w, _ := z.CreateHeader(h)
	w.Write([]byte("/etc/passwd"))
	z.Close()
	if _, err := Unpack(b.Bytes(), t.TempDir()); problemCode(err) != "bad_project" {
		t.Fatalf("symlink: %v", err)
	}
	// A 20 MB file of zeros compresses to almost nothing but is over the per-file limit.
	b.Reset()
	z = zip.NewWriter(&b)
	w, _ = z.Create("Tempo/resources-416/images/i0.png")
	w.Write(make([]byte, 20<<20))
	z.Close()
	if _, err := Unpack(b.Bytes(), t.TempDir()); problemCode(err) != "bad_project" {
		t.Fatalf("bomb: %v", err)
	}
}

func TestBuildWithFakeSDK(t *testing.T) {
	env := testutil.NewEnv(t, "fr265")
	tc := toolchain.New(toolchain.Config{DataDir: env.DataDir, GarminHome: env.GarminHome, NoDetect: true})
	if err := tc.MakeKey(); err != nil {
		t.Fatal(err)
	}
	dst := t.TempDir()
	p, err := Unpack(testutil.Zip(t, testutil.ProjectFiles("fr265", "fr255")), dst)
	if err != nil {
		t.Fatal(err)
	}
	out, prob := Build(context.Background(), tc, p, "fr265")
	if prob != nil {
		t.Fatalf("%+v", prob)
	}
	if b, _ := os.ReadFile(out); string(b) != "PRG-fr265" {
		t.Fatalf("prg %q", b)
	}
	// fr255 is in the manifest but its device files aren't installed: the sign-in step.
	if _, prob := Build(context.Background(), tc, p, "fr255"); prob == nil || prob.Code != "device_files" || prob.Action != "open_sdk_manager" {
		t.Fatalf("missing device: %+v", prob)
	}
	t.Setenv("FAKE_COMPILE_FAIL", "1")
	if _, prob := Build(context.Background(), tc, p, "fr265"); prob == nil || prob.Code != "build_failed" || !strings.Contains(prob.Log, "Undefined symbol") {
		t.Fatalf("compile failure: %+v", prob)
	}
}
