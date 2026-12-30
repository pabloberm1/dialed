// Package project checks a Connect IQ project zip exported by Dialed, unpacks it into a temp
// folder and compiles it with Garmin's compiler. Nothing from the zip is ever run: the only
// program started is the compiler, with fixed arguments, and the zip is held to the exact
// shape Dialed's exporter makes (see src/core/codegen.ts exportProject).
package project

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/pabloberm1/dialed/helper/internal/devices"
	"github.com/pabloberm1/dialed/helper/internal/job"
	"github.com/pabloberm1/dialed/helper/internal/toolchain"
)

// Limits for an uploaded project. A real Dialed export is well under 2 MB.
const (
	MaxZipBytes   = 32 << 20
	MaxTotalBytes = 64 << 20
	MaxFileBytes  = 16 << 20
	MaxFiles      = 2000
)

type Project struct {
	Dir      string   // unpacked project root (has manifest.xml)
	App      string   // file name stem, "Tempo" (from build.sh's APP=)
	Name     string   // the name the watch lists (strings.xml AppName)
	AppID    string   // manifest application id
	Products []string // watches in manifest.xml
}

// Bad is a project that doesn't pass the checks.
func Bad(format string, a ...any) *job.Problem {
	return &job.Problem{Code: "bad_project", Title: "That isn't a Dialed project the helper can build", Fix: fmt.Sprintf(format, a...) + ". Export again from Dialed.", Action: "retry"}
}

var (
	rootRE     = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_\-]{0,63}$`)
	resDirRE   = regexp.MustCompile(`^resources(-\d{2,4})?$`)
	nameRE     = regexp.MustCompile(`^[A-Za-z0-9_\-]{1,64}\.(xml|png|fnt|mc)$`)
	appRE      = regexp.MustCompile(`(?m)^APP="([A-Za-z][A-Za-z0-9]{0,63})"\s*$`)
	idRE       = regexp.MustCompile(`^[0-9a-fA-F]{32}$`)
	fileAttrRE = regexp.MustCompile(`(?i)\b(filename|file)\s*=\s*"([^"]*)"`)
	jungleRes  = regexp.MustCompile(`^([a-z0-9_]{2,40})\.resourcePath = \$\(([a-z0-9_]{2,40})\.resourcePath\);resources-(\d{2,4})$`)
)

// allowed says whether a path inside the project (root stripped) may be in the zip, and
// whether it's kept (build scripts and docs are allowed but not unpacked).
func allowed(p string) (keep bool, ok bool) {
	switch p {
	case "manifest.xml", "monkey.jungle":
		return true, true
	case "build.sh", "build.ps1", "INSTALL.md", "README.md", "design.dialed.json", ".gitignore":
		return false, true
	}
	parts := strings.Split(p, "/")
	switch {
	case len(parts) == 2 && parts[0] == "source":
		return true, strings.HasSuffix(parts[1], ".mc") && nameRE.MatchString(parts[1])
	case len(parts) == 3 && resDirRE.MatchString(parts[0]):
		ok := nameRE.MatchString(parts[2]) && !strings.HasSuffix(parts[2], ".mc") && regexp.MustCompile(`^[a-z]{1,20}$`).MatchString(parts[1])
		return true, ok
	}
	return false, false
}

// Unpack checks the zip and writes the project into dst (which must exist and be empty).
func Unpack(data []byte, dst string) (*Project, error) {
	if len(data) == 0 {
		return nil, Bad("The upload was empty")
	}
	if len(data) > MaxZipBytes {
		return nil, Bad("The project is larger than %d MB", MaxZipBytes>>20)
	}
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, Bad("The upload isn't a zip file")
	}
	if len(zr.File) > MaxFiles {
		return nil, Bad("The project has too many files")
	}
	root := ""
	var total int64
	files := map[string][]byte{}
	for _, f := range zr.File {
		name := f.Name
		if strings.ContainsAny(name, "\\\x00") || strings.HasPrefix(name, "/") || strings.Contains(name, ":") {
			return nil, Bad("The zip has an unsafe file name")
		}
		if f.Mode()&os.ModeSymlink != 0 || (f.Mode()&os.ModeType != 0 && !f.FileInfo().IsDir()) {
			return nil, Bad("The zip has a link or special file in it")
		}
		clean := path.Clean(name)
		if clean != strings.TrimSuffix(name, "/") || clean == ".." || strings.HasPrefix(clean, "../") || strings.Contains(clean, "/../") {
			return nil, Bad("The zip has an unsafe file name")
		}
		parts := strings.SplitN(clean, "/", 2)
		if !rootRE.MatchString(parts[0]) {
			return nil, Bad("The zip has an unexpected folder name")
		}
		if root == "" {
			root = parts[0]
		} else if parts[0] != root {
			return nil, Bad("The zip has more than one project in it")
		}
		if f.FileInfo().IsDir() || len(parts) == 1 {
			continue
		}
		keep, ok := allowed(parts[1])
		if !ok {
			return nil, Bad("The zip has a file Dialed doesn't make (%s)", parts[1])
		}
		if f.UncompressedSize64 > MaxFileBytes {
			return nil, Bad("A file in the project is too large")
		}
		total += int64(f.UncompressedSize64)
		if total > MaxTotalBytes {
			return nil, Bad("The project is too large unpacked")
		}
		if !keep && parts[1] != "build.sh" {
			continue
		}
		rc, err := f.Open()
		if err != nil {
			return nil, Bad("The zip is damaged")
		}
		// Read one byte past the limit so a lying header can't sneak a bigger file through.
		b, err := io.ReadAll(io.LimitReader(rc, MaxFileBytes+1))
		rc.Close()
		if err != nil || len(b) > MaxFileBytes {
			return nil, Bad("The zip is damaged")
		}
		if _, dup := files[parts[1]]; dup {
			return nil, Bad("The zip lists a file twice")
		}
		files[parts[1]] = b
	}
	man, ok := files["manifest.xml"]
	if !ok {
		return nil, Bad("The zip has no manifest.xml")
	}
	if _, ok := files["monkey.jungle"]; !ok {
		return nil, Bad("The zip has no monkey.jungle")
	}
	p := &Project{Dir: dst}
	if err := parseManifest(man, p); err != nil {
		return nil, err
	}
	if err := checkJungle(files["monkey.jungle"], p.Products); err != nil {
		return nil, err
	}
	p.App = "DialedFace"
	if m := appRE.FindSubmatch(files["build.sh"]); m != nil {
		p.App = string(m[1])
	}
	delete(files, "build.sh")
	hasSource := false
	for name, b := range files {
		if strings.HasSuffix(name, ".xml") || strings.HasSuffix(name, ".fnt") {
			if err := checkText(name, b); err != nil {
				return nil, err
			}
		}
		if strings.HasPrefix(name, "source/") {
			hasSource = true
		}
		if name == "resources/strings/strings.xml" {
			p.Name = appNameFrom(b)
		}
	}
	if !hasSource {
		return nil, Bad("The zip has no source code")
	}
	for name, b := range files {
		out := filepath.Join(dst, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(out), 0o755); err != nil {
			return nil, err
		}
		if err := os.WriteFile(out, b, 0o644); err != nil {
			return nil, err
		}
	}
	if p.Name == "" {
		p.Name = p.App
	}
	return p, nil
}

type manifest struct {
	XMLName xml.Name `xml:"manifest"`
	App     struct {
		ID       string `xml:"id,attr"`
		Type     string `xml:"type,attr"`
		Products struct {
			Product []struct {
				ID string `xml:"id,attr"`
			} `xml:"product"`
		} `xml:"products"`
	} `xml:"application"`
}

func parseManifest(b []byte, p *Project) error {
	if err := checkText("manifest.xml", b); err != nil {
		return err
	}
	var m manifest
	if err := xml.Unmarshal(b, &m); err != nil {
		return Bad("manifest.xml can't be read")
	}
	if m.App.Type != "watchface" {
		return Bad("The project isn't a watch face")
	}
	if !idRE.MatchString(m.App.ID) {
		return Bad("The app id in manifest.xml isn't valid")
	}
	p.AppID = m.App.ID
	for _, pr := range m.App.Products.Product {
		if !devices.ValidID(pr.ID) {
			return Bad("manifest.xml lists a watch with an invalid id")
		}
		p.Products = append(p.Products, pr.ID)
	}
	if len(p.Products) == 0 {
		return Bad("manifest.xml lists no watches")
	}
	return nil
}

// checkJungle holds monkey.jungle to the lines Dialed writes: a jungle can point the compiler
// at any folder on the disk, so nothing else is let through.
func checkJungle(b []byte, products []string) error {
	for _, line := range strings.Split(strings.ReplaceAll(string(b), "\r\n", "\n"), "\n") {
		line = strings.TrimSpace(line)
		switch {
		case line == "", strings.HasPrefix(line, "#"):
		case line == "project.manifest = manifest.xml", line == "base.sourcePath = source":
		default:
			m := jungleRes.FindStringSubmatch(line)
			if m == nil || m[1] != m[2] {
				return Bad("monkey.jungle has a line Dialed doesn't write")
			}
		}
	}
	return nil
}

// checkText refuses XML features that could read other files (DTDs, entities) and resource
// references that leave the project's own resource folders.
func checkText(name string, b []byte) error {
	lower := bytes.ToLower(b)
	if bytes.Contains(lower, []byte("<!doctype")) || bytes.Contains(lower, []byte("<!entity")) || bytes.Contains(lower, []byte("xinclude")) {
		return Bad("%s uses XML features Dialed doesn't", name)
	}
	for _, m := range fileAttrRE.FindAllSubmatch(b, -1) {
		ref := string(m[2])
		if !regexp.MustCompile(`^[A-Za-z0-9_\-]{1,64}\.(png|fnt)$`).MatchString(ref) {
			return Bad("%s points at a file outside the project", name)
		}
	}
	return nil
}

func appNameFrom(b []byte) string {
	var s struct {
		Strings []struct {
			ID    string `xml:"id,attr"`
			Value string `xml:",chardata"`
		} `xml:"string"`
	}
	if xml.Unmarshal(b, &s) != nil {
		return ""
	}
	for _, x := range s.Strings {
		if x.ID == "AppName" {
			return strings.TrimSpace(x.Value)
		}
	}
	return ""
}

// HasProduct says whether the project was exported for this watch.
func (p *Project) HasProduct(id string) bool {
	for _, x := range p.Products {
		if x == id {
			return true
		}
	}
	return false
}

// PrgName is the file name on the watch, the same build.sh uses, so a new version replaces
// the old one.
func (p *Project) PrgName(device string) string { return p.App + "-" + device + ".prg" }

// Build compiles the project for one watch with Garmin's compiler and returns the .prg path.
func Build(ctx context.Context, tc *toolchain.T, p *Project, device string) (string, *job.Problem) {
	if !devices.ValidID(device) {
		return "", Bad("Unknown watch %q", device)
	}
	java, sdk, key := tc.Java(), tc.SDK(), tc.Key()
	switch {
	case !java.OK:
		return "", &job.Problem{Code: "java_missing", Title: "Java isn't set up yet", Fix: "Finish setup in Dialed Helper: it installs Java for you.", Action: "open_setup"}
	case !sdk.OK:
		return "", &job.Problem{Code: "sdk_missing", Title: "Garmin's SDK isn't set up yet", Fix: "Finish setup in Dialed Helper: it downloads Garmin's SDK for you.", Action: "open_setup"}
	case !key.OK:
		if err := tc.MakeKey(); err != nil {
			return "", &job.Problem{Code: "key", Title: "Couldn't make a developer key", Fix: err.Error(), Action: "retry"}
		}
		key = tc.Key()
	}
	if !tc.HasDevice(device) {
		pr := &job.Problem{Code: "device_files", Title: "Garmin's files for this watch are missing", Fix: "Open Garmin's SDK Manager, sign in, and download this watch under Devices. Dialed Helper notices it by itself.", Action: "open_sdk_manager", Data: map[string]string{"device": device}}
		if d, ok := devices.ByID(device); ok {
			pr.Title = "Garmin's files for the " + d.Name + " are missing"
			pr.Fix = "Open Garmin's SDK Manager, sign in, and download " + d.Name + " under Devices. Dialed Helper notices it by itself."
			pr.Data["deviceName"] = d.Name
		}
		return "", pr
	}
	if err := os.MkdirAll(filepath.Join(p.Dir, "bin"), 0o755); err != nil {
		return "", &job.Problem{Code: "build_failed", Title: "Couldn't build the face", Fix: err.Error(), Action: "retry"}
	}
	out := filepath.Join(p.Dir, "bin", p.PrgName(device))
	ctx, cancel := context.WithTimeout(ctx, 4*time.Minute)
	defer cancel()
	args := []string{"-Xms1g", "-Dfile.encoding=UTF-8", "-Dapple.awt.UIElement=true",
		"-cp", filepath.Join(sdk.Path, "bin", "monkeybrains.jar"), "com.garmin.monkeybrains.Monkeybrains",
		"-d", device, "-f", filepath.Join(p.Dir, "monkey.jungle"), "-o", out, "-y", key.Path, "-r"}
	cmd := exec.CommandContext(ctx, java.Path, args...)
	cmd.Dir = p.Dir
	cmd.Env = append(os.Environ(), "JAVA_HOME="+javaHome(java.Path))
	toolchain.HideWindow(cmd)
	log, err := cmd.CombinedOutput()
	if st, serr := os.Stat(out); err == nil && serr == nil && st.Size() > 0 {
		return out, nil
	}
	if ctx.Err() == context.DeadlineExceeded {
		return "", &job.Problem{Code: "build_failed", Title: "Garmin's compiler took too long", Fix: "Try again. If it keeps happening, restart Dialed Helper.", Action: "retry", Log: tail(string(log), 30)}
	}
	return "", &job.Problem{Code: "build_failed", Title: "Garmin's compiler couldn't build this face", Fix: "Try again; if it fails the same way, please open an issue with the details: https://github.com/pabloberm1/dialed/issues", Action: "retry", Log: tail(string(log), 30)}
}

func javaHome(javaBin string) string { return filepath.Dir(filepath.Dir(javaBin)) }

func tail(s string, n int) string {
	lines := strings.Split(strings.TrimRight(s, "\n"), "\n")
	if len(lines) > n {
		lines = lines[len(lines)-n:]
	}
	return strings.Join(lines, "\n")
}

// ErrNoProduct is returned when the project wasn't exported for the connected watch.
var ErrNoProduct = errors.New("not exported for this watch")
