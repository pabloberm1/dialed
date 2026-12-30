// Package toolchain finds or sets up what Garmin's compiler needs: Java, the Connect IQ SDK,
// a developer key and the watch's device files. It never ships Garmin's files: the SDK comes
// from Garmin's own public download, on the person's machine, after they accept Garmin's license.
package toolchain

import (
	"bufio"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/pabloberm1/dialed/helper/internal/devices"
)

// Config says where to look and what to skip.
type Config struct {
	DataDir    string // the helper's own folder
	GarminHome string // Connect IQ's folder (SDK Manager's SDKs and device files)
	// NoDetect ignores Java, SDKs and keys already on the machine and uses only what the
	// helper installed itself (for testing the first-run setup).
	NoDetect bool
}

type Part struct {
	OK      bool   `json:"ok"`
	Version string `json:"version,omitempty"`
	Path    string `json:"path,omitempty"`
	Source  string `json:"source,omitempty"` // helper, sdkmanager, system, env
}

// Status is everything setup needs to know, cheap enough to compute on every /status.
type Status struct {
	Java       Part     `json:"java"`
	SDK        Part     `json:"sdk"`
	Key        Part     `json:"key"`
	Devices    []string `json:"devices"` // supported watches whose device files are installed
	SDKManager Part     `json:"sdkManager"`
	Ready      bool     `json:"ready"` // Java, SDK and key are in place (device files are per watch)
	License    bool     `json:"licenseAccepted"`
}

// T is the toolchain for one data folder.
type T struct {
	cfg Config

	mu       sync.Mutex
	javaMemo struct {
		path, version string
		at            time.Time
	}
}

func New(cfg Config) *T { return &T{cfg: cfg} }

func (t *T) Config() Config { return t.cfg }

func exe(name string) string {
	if runtime.GOOS == "windows" {
		return name + ".exe"
	}
	return name
}

// ---------- Java ----------

var javaVersionRE = regexp.MustCompile(`version "([^"]+)"`)

// javaMajor reads 21 from "21.0.5", 8 from "1.8.0_402".
func javaMajor(v string) int {
	v = strings.TrimPrefix(v, "1.")
	n := 0
	for _, c := range v {
		if c < '0' || c > '9' {
			break
		}
		n = n*10 + int(c-'0')
	}
	return n
}

// probeJava runs `java -version` and returns its version when it's usable (11 or newer).
func probeJava(path string) (string, bool) {
	if st, err := os.Stat(path); err != nil || st.IsDir() {
		return "", false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, path, "-version")
	hideWindow(cmd)
	out, err := cmd.CombinedOutput()
	if err != nil {
		return "", false // macOS's /usr/bin/java stub fails when no Java is installed
	}
	m := javaVersionRE.FindSubmatch(out)
	if m == nil {
		return "", false
	}
	v := string(m[1])
	return v, javaMajor(v) >= 11
}

func (t *T) ownJavaDir() string { return filepath.Join(t.cfg.DataDir, "java") }

// ownJava finds the JRE the helper downloaded: java/<release>/(Contents/Home/)bin/java.
func (t *T) ownJava() string {
	entries, _ := os.ReadDir(t.ownJavaDir())
	for i := len(entries) - 1; i >= 0; i-- {
		e := entries[i]
		if !e.IsDir() {
			continue
		}
		for _, p := range []string{
			filepath.Join(t.ownJavaDir(), e.Name(), "Contents", "Home", "bin", exe("java")),
			filepath.Join(t.ownJavaDir(), e.Name(), "bin", exe("java")),
		} {
			if _, err := os.Stat(p); err == nil {
				return p
			}
		}
	}
	return ""
}

func (t *T) systemJavaCandidates() []string {
	var c []string
	if v := os.Getenv("JAVA_HOME"); v != "" {
		c = append(c, filepath.Join(v, "bin", exe("java")))
	}
	switch runtime.GOOS {
	case "darwin":
		if out, err := exec.Command("/usr/libexec/java_home").Output(); err == nil {
			c = append(c, filepath.Join(strings.TrimSpace(string(out)), "bin", "java"))
		}
		c = append(c, "/opt/homebrew/opt/openjdk/bin/java", "/usr/local/opt/openjdk/bin/java",
			"/opt/homebrew/opt/openjdk@21/bin/java", "/opt/homebrew/opt/openjdk@17/bin/java")
	case "windows":
		for _, base := range []string{os.Getenv("ProgramFiles"), os.Getenv("ProgramFiles(x86)")} {
			if base == "" {
				continue
			}
			for _, vendor := range []string{"Eclipse Adoptium", "Java", "Microsoft", "Zulu", "Amazon Corretto"} {
				matches, _ := filepath.Glob(filepath.Join(base, vendor, "*", "bin", "java.exe"))
				sort.Sort(sort.Reverse(sort.StringSlice(matches)))
				c = append(c, matches...)
			}
		}
	}
	if p, err := exec.LookPath(exe("java")); err == nil {
		c = append(c, p)
	}
	return c
}

// Java returns a usable java binary, preferring the helper's own.
func (t *T) Java() Part {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.javaMemo.path != "" && time.Since(t.javaMemo.at) < time.Minute {
		if _, err := os.Stat(t.javaMemo.path); err == nil {
			return Part{OK: true, Path: t.javaMemo.path, Version: t.javaMemo.version, Source: t.javaSource(t.javaMemo.path)}
		}
	}
	cands := []string{}
	if own := t.ownJava(); own != "" {
		cands = append(cands, own)
	}
	if !t.cfg.NoDetect {
		cands = append(cands, t.systemJavaCandidates()...)
	}
	for _, p := range cands {
		if v, ok := probeJava(p); ok {
			t.javaMemo.path, t.javaMemo.version, t.javaMemo.at = p, v, time.Now()
			return Part{OK: true, Path: p, Version: v, Source: t.javaSource(p)}
		}
	}
	return Part{}
}

func (t *T) javaSource(p string) string {
	if strings.HasPrefix(p, t.ownJavaDir()) {
		return "helper"
	}
	return "system"
}

// adoptiumAsset asks Adoptium (Eclipse Temurin, free and open) for the latest Java 21 runtime.
type adoptiumAsset struct {
	Binary struct {
		Package struct {
			Link     string `json:"link"`
			Checksum string `json:"checksum"`
			Name     string `json:"name"`
			Size     int64  `json:"size"`
		} `json:"package"`
	} `json:"binary"`
	ReleaseName string `json:"release_name"`
}

func adoptiumOS() (string, string) {
	osName := map[string]string{"darwin": "mac", "windows": "windows", "linux": "linux"}[runtime.GOOS]
	arch := map[string]string{"arm64": "aarch64", "amd64": "x64"}[runtime.GOARCH]
	return osName, arch
}

// InstallJava downloads Temurin 21 (JRE) into the helper's folder.
func (t *T) InstallJava(ctx context.Context, progress func(float64)) error {
	osName, arch := adoptiumOS()
	if osName == "" || arch == "" {
		return fmt.Errorf("no Java download for %s/%s: install Java 17 or newer from adoptium.net", runtime.GOOS, runtime.GOARCH)
	}
	api := fmt.Sprintf("https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=%s&image_type=jre&os=%s&vendor=eclipse", arch, osName)
	var assets []adoptiumAsset
	if err := getJSON(ctx, api, &assets); err != nil {
		return err
	}
	if len(assets) == 0 || assets[0].Binary.Package.Link == "" {
		return errors.New("Adoptium has no Java 21 runtime for this computer")
	}
	a := assets[0]
	dl := filepath.Join(t.cfg.DataDir, "downloads", filepath.Base(a.Binary.Package.Name))
	if err := download(ctx, a.Binary.Package.Link, dl, a.Binary.Package.Checksum, progress); err != nil {
		return err
	}
	defer os.Remove(dl)
	tmp := filepath.Join(t.ownJavaDir(), ".unpack")
	_ = os.RemoveAll(tmp)
	var err error
	if strings.HasSuffix(dl, ".zip") {
		err = extractZip(dl, tmp)
	} else {
		err = extractTarGz(dl, tmp)
	}
	if err != nil {
		return err
	}
	entries, _ := os.ReadDir(tmp)
	if len(entries) != 1 {
		return errors.New("the Java download wasn't laid out as expected")
	}
	final := filepath.Join(t.ownJavaDir(), entries[0].Name())
	_ = os.RemoveAll(final)
	if err := os.Rename(filepath.Join(tmp, entries[0].Name()), final); err != nil {
		return err
	}
	_ = os.RemoveAll(tmp)
	if runtime.GOOS == "darwin" {
		// Downloaded by us, not a browser, so there's no quarantine flag; clear it anyway.
		_ = exec.Command("xattr", "-dr", "com.apple.quarantine", final).Run()
	}
	t.mu.Lock()
	t.javaMemo.path = ""
	t.mu.Unlock()
	if !t.Java().OK {
		return errors.New("Java was downloaded but doesn't run")
	}
	return nil
}

func getJSON(ctx context.Context, url string, v any) error {
	req, err := newRequest(ctx, url)
	if err != nil {
		return err
	}
	resp, err := httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("couldn't reach %s: %w", hostOf(url), err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return fmt.Errorf("%s answered %s", hostOf(url), resp.Status)
	}
	return json.NewDecoder(resp.Body).Decode(v)
}

// ---------- Connect IQ SDK ----------

func sdkVersion(dir string) string {
	if b, err := os.ReadFile(filepath.Join(dir, "bin", "version.txt")); err == nil {
		return strings.TrimSpace(string(b))
	}
	if m := regexp.MustCompile(`(\d+\.\d+\.\d+)`).FindString(filepath.Base(dir)); m != "" {
		return m
	}
	return ""
}

// IsSDK: a Connect IQ SDK folder has the compiler jar.
func IsSDK(dir string) bool {
	if dir == "" {
		return false
	}
	_, err := os.Stat(filepath.Join(dir, "bin", "monkeybrains.jar"))
	return err == nil
}

func (t *T) ownSDKDir() string { return filepath.Join(t.cfg.DataDir, "sdk") }

func newestSDK(parent string) string {
	entries, _ := os.ReadDir(parent)
	best, bestV := "", []int(nil)
	for _, e := range entries {
		p := filepath.Join(parent, e.Name())
		if !e.IsDir() || !IsSDK(p) {
			continue
		}
		v := parseVersion(sdkVersion(p))
		if best == "" || versionLess(bestV, v) {
			best, bestV = p, v
		}
	}
	return best
}

// SDK returns the Connect IQ SDK to build with: CIQ_SDK, then the SDK Manager's current SDK,
// then its newest, then the helper's own.
func (t *T) SDK() Part {
	if !t.cfg.NoDetect {
		for _, env := range []string{"CIQ_SDK", "CIQ_HOME"} {
			if v := os.Getenv(env); IsSDK(v) {
				return Part{OK: true, Path: v, Version: sdkVersion(v), Source: "env"}
			}
		}
		if b, err := os.ReadFile(filepath.Join(t.cfg.GarminHome, "current-sdk.cfg")); err == nil {
			p := strings.TrimRight(strings.TrimSpace(strings.SplitN(string(b), "\n", 2)[0]), `/\`)
			if IsSDK(p) {
				return Part{OK: true, Path: p, Version: sdkVersion(p), Source: "sdkmanager"}
			}
		}
		if p := newestSDK(filepath.Join(t.cfg.GarminHome, "Sdks")); p != "" {
			return Part{OK: true, Path: p, Version: sdkVersion(p), Source: "sdkmanager"}
		}
	}
	if p := newestSDK(t.ownSDKDir()); p != "" {
		return Part{OK: true, Path: p, Version: sdkVersion(p), Source: "helper"}
	}
	return Part{}
}

// SDKRelease is one entry of Garmin's public list of SDK downloads.
type SDKRelease struct {
	Version string `json:"version"`
	Mac     string `json:"mac"`
	Windows string `json:"windows"`
	Linux   string `json:"linux"`
}

const SDKList = "https://developer.garmin.com/downloads/connect-iq/sdks/sdks.json"
const SDKBase = "https://developer.garmin.com/downloads/connect-iq/sdks/"
const SDKManagerList = "https://developer.garmin.com/downloads/connect-iq/sdk-manager/sdk-manager.json"
const SDKManagerBase = "https://developer.garmin.com/downloads/connect-iq/sdk-manager/"
const LicenseURL = "https://developer.garmin.com/connect-iq/sdk/"

func parseVersion(s string) []int {
	var v []int
	for _, p := range strings.Split(s, ".") {
		n, err := strconv.Atoi(p)
		if err != nil {
			break
		}
		v = append(v, n)
	}
	return v
}

func versionLess(a, b []int) bool {
	for i := 0; i < len(a) || i < len(b); i++ {
		x, y := 0, 0
		if i < len(a) {
			x = a[i]
		}
		if i < len(b) {
			y = b[i]
		}
		if x != y {
			return x < y
		}
	}
	return false
}

var sdkFileRE = regexp.MustCompile(`^connectiq-sdk-[a-z]+-[0-9][0-9A-Za-z.\-]*\.(zip|dmg)$`)

// LatestSDK reads Garmin's public SDK list and picks the newest release.
func LatestSDK(ctx context.Context) (SDKRelease, error) {
	var list []SDKRelease
	if err := getJSON(ctx, SDKList, &list); err != nil {
		return SDKRelease{}, err
	}
	var best SDKRelease
	for _, r := range list {
		if best.Version == "" || versionLess(parseVersion(best.Version), parseVersion(r.Version)) {
			best = r
		}
	}
	if best.Version == "" {
		return best, errors.New("Garmin's SDK list is empty")
	}
	return best, nil
}

// LicenseFile records that the person accepted Garmin's Connect IQ license in the helper.
func (t *T) licenseFile() string { return filepath.Join(t.cfg.DataDir, "garmin-license-accepted") }

func (t *T) LicenseAccepted() bool {
	if _, err := os.Stat(t.licenseFile()); err == nil {
		return true
	}
	// Someone who installed an SDK through Garmin's SDK Manager already accepted it there.
	return !t.cfg.NoDetect && t.SDK().Source == "sdkmanager"
}

func (t *T) AcceptLicense() error {
	if err := os.MkdirAll(t.cfg.DataDir, 0o755); err != nil {
		return err
	}
	return os.WriteFile(t.licenseFile(), []byte("Accepted "+LicenseURL+" on "+time.Now().Format(time.RFC3339)+"\n"), 0o644)
}

// InstallSDK downloads the newest Connect IQ SDK from Garmin into the helper's folder.
func (t *T) InstallSDK(ctx context.Context, progress func(float64)) (string, error) {
	if !t.LicenseAccepted() {
		return "", ErrLicense
	}
	rel, err := LatestSDK(ctx)
	if err != nil {
		return "", err
	}
	file := map[string]string{"darwin": rel.Mac, "windows": rel.Windows, "linux": rel.Linux}[runtime.GOOS]
	if !sdkFileRE.MatchString(file) {
		return "", fmt.Errorf("Garmin's SDK list has no download for this computer")
	}
	dl := filepath.Join(t.cfg.DataDir, "downloads", file)
	if err := download(ctx, SDKBase+file, dl, "", progress); err != nil {
		return "", err
	}
	defer os.Remove(dl)
	name := strings.TrimSuffix(strings.TrimSuffix(file, ".zip"), ".dmg")
	final := filepath.Join(t.ownSDKDir(), name)
	tmp := final + ".unpack"
	_ = os.RemoveAll(tmp)
	if strings.HasSuffix(file, ".dmg") {
		err = copyFromDMG(ctx, dl, tmp)
	} else {
		err = extractZip(dl, tmp)
	}
	if err != nil {
		return "", err
	}
	// Some archives wrap the SDK in one folder; use whichever level has bin/monkeybrains.jar.
	root := tmp
	if !IsSDK(root) {
		entries, _ := os.ReadDir(tmp)
		for _, e := range entries {
			if IsSDK(filepath.Join(tmp, e.Name())) {
				root = filepath.Join(tmp, e.Name())
			}
		}
	}
	if !IsSDK(root) {
		return "", errors.New("the SDK download didn't contain Garmin's compiler")
	}
	_ = os.RemoveAll(final)
	if err := os.Rename(root, final); err != nil {
		return "", err
	}
	_ = os.RemoveAll(tmp)
	return rel.Version, nil
}

var ErrLicense = errors.New("Garmin's Connect IQ license hasn't been accepted")

// copyFromDMG mounts a Mac disk image read-only and copies its one folder out.
func copyFromDMG(ctx context.Context, dmg, dst string) error {
	if runtime.GOOS != "darwin" {
		return errors.New("disk images open only on a Mac")
	}
	mnt, err := os.MkdirTemp("", "dialed-dmg-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(mnt)
	if out, err := exec.CommandContext(ctx, "hdiutil", "attach", "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", mnt, dmg).CombinedOutput(); err != nil {
		return fmt.Errorf("couldn't open the SDK disk image: %s", strings.TrimSpace(string(out)))
	}
	defer exec.Command("hdiutil", "detach", "-force", mnt).Run()
	entries, err := os.ReadDir(mnt)
	if err != nil {
		return err
	}
	for _, e := range entries {
		if e.IsDir() && !strings.HasPrefix(e.Name(), ".") {
			if out, err := exec.CommandContext(ctx, "ditto", filepath.Join(mnt, e.Name()), filepath.Join(dst, e.Name())).CombinedOutput(); err != nil {
				return fmt.Errorf("couldn't copy the SDK: %s", strings.TrimSpace(string(out)))
			}
		}
	}
	return nil
}

// ---------- developer key ----------

func (t *T) KeyPath() string {
	if v := os.Getenv("DIALED_KEY"); v != "" && !t.cfg.NoDetect {
		return v
	}
	return filepath.Join(t.cfg.DataDir, "developer_key.der")
}

func (t *T) Key() Part {
	p := t.KeyPath()
	if st, err := os.Stat(p); err == nil && st.Size() > 0 {
		return Part{OK: true, Path: p, Source: "helper"}
	}
	return Part{}
}

// MakeKey makes a 4096-bit RSA developer key (PKCS#8 DER, as Garmin's compiler wants), once.
// Updates to a face must be signed with the same key, so it's never replaced.
func (t *T) MakeKey() error {
	if t.Key().OK {
		return nil
	}
	k, err := rsa.GenerateKey(rand.Reader, 4096)
	if err != nil {
		return err
	}
	der, err := x509.MarshalPKCS8PrivateKey(k)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(t.KeyPath()), 0o700); err != nil {
		return err
	}
	f, err := os.OpenFile(t.KeyPath(), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	if _, err := f.Write(der); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}

// ---------- device files ----------

// DevicesDir is where the SDK Manager puts device files and where the compiler reads them.
func (t *T) DevicesDir() string { return filepath.Join(t.cfg.GarminHome, "Devices") }

// HasDevice: the SDK has this watch's device files.
func (t *T) HasDevice(id string) bool {
	if !devices.ValidID(id) {
		return false
	}
	_, err := os.Stat(filepath.Join(t.DevicesDir(), id, "compiler.json"))
	return err == nil
}

// InstalledDevices lists supported watches whose device files are present.
func (t *T) InstalledDevices() []string {
	var out []string
	for _, d := range devices.Supported {
		if t.HasDevice(d.ID) {
			out = append(out, d.ID)
		}
	}
	return out
}

// ---------- Garmin's SDK Manager ----------

// SDKManager finds Garmin's SDK Manager app, the one place a Garmin sign-in is needed (for
// device files).
func (t *T) SDKManager() Part {
	var cands []string
	if b, err := os.ReadFile(filepath.Join(t.cfg.GarminHome, "sdkmanager-location.cfg")); err == nil && !t.cfg.NoDetect {
		sc := bufio.NewScanner(strings.NewReader(string(b)))
		for sc.Scan() {
			line := strings.TrimSpace(sc.Text())
			if line == "" || strings.HasPrefix(line, "[") {
				continue
			}
			// "/Users/x/Applications/SdkManager.app/compiler.json" or the app itself
			if i := strings.Index(line, ".app"); i >= 0 {
				line = line[:i+4]
			}
			cands = append(cands, line)
		}
	}
	home, _ := os.UserHomeDir()
	switch runtime.GOOS {
	case "darwin":
		cands = append(cands, filepath.Join(t.cfg.DataDir, "SdkManager.app"))
		if !t.cfg.NoDetect {
			cands = append(cands, filepath.Join(home, "Applications", "SdkManager.app"), "/Applications/SdkManager.app")
		}
	case "windows":
		cands = append(cands, filepath.Join(t.cfg.DataDir, "sdkmanager", "sdkmanager.exe"))
	default:
		cands = append(cands, filepath.Join(t.cfg.DataDir, "sdkmanager", "bin", "sdkmanager"))
	}
	for _, c := range cands {
		if _, err := os.Stat(c); err == nil {
			return Part{OK: true, Path: c}
		}
	}
	return Part{}
}

// InstallSDKManager downloads Garmin's SDK Manager (public) into the helper's folder.
func (t *T) InstallSDKManager(ctx context.Context, progress func(float64)) (string, error) {
	var rel struct {
		Version string `json:"version"`
		Mac     string `json:"mac"`
		Windows string `json:"windows"`
		Linux   string `json:"linux"`
	}
	if err := getJSON(ctx, SDKManagerList, &rel); err != nil {
		return "", err
	}
	file := map[string]string{"darwin": rel.Mac, "windows": rel.Windows, "linux": rel.Linux}[runtime.GOOS]
	if !regexp.MustCompile(`^connectiq-sdk-manager[a-z\-]*\.(dmg|zip)$`).MatchString(file) {
		return "", errors.New("Garmin's SDK Manager has no download for this computer")
	}
	dl := filepath.Join(t.cfg.DataDir, "downloads", file)
	if err := download(ctx, SDKManagerBase+file, dl, "", progress); err != nil {
		return "", err
	}
	defer os.Remove(dl)
	if runtime.GOOS == "darwin" {
		tmp := filepath.Join(t.cfg.DataDir, ".sdkmanager-unpack")
		_ = os.RemoveAll(tmp)
		if err := copyAppFromDMG(ctx, dl, tmp); err != nil {
			return "", err
		}
		defer os.RemoveAll(tmp)
		matches, _ := filepath.Glob(filepath.Join(tmp, "*.app"))
		if len(matches) == 0 {
			return "", errors.New("the SDK Manager download had no app in it")
		}
		final := filepath.Join(t.cfg.DataDir, "SdkManager.app")
		_ = os.RemoveAll(final)
		if err := os.Rename(matches[0], final); err != nil {
			return "", err
		}
		return final, nil
	}
	dst := filepath.Join(t.cfg.DataDir, "sdkmanager")
	_ = os.RemoveAll(dst)
	if err := extractZip(dl, dst); err != nil {
		return "", err
	}
	if p := t.SDKManager(); p.OK {
		return p.Path, nil
	}
	return "", errors.New("the SDK Manager download wasn't laid out as expected")
}

func copyAppFromDMG(ctx context.Context, dmg, dst string) error {
	mnt, err := os.MkdirTemp("", "dialed-dmg-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(mnt)
	if out, err := exec.CommandContext(ctx, "hdiutil", "attach", "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", mnt, dmg).CombinedOutput(); err != nil {
		return fmt.Errorf("couldn't open the disk image: %s", strings.TrimSpace(string(out)))
	}
	defer exec.Command("hdiutil", "detach", "-force", mnt).Run()
	matches, _ := filepath.Glob(filepath.Join(mnt, "*.app"))
	if len(matches) == 0 {
		return errors.New("no app in the disk image")
	}
	if err := os.MkdirAll(dst, 0o755); err != nil {
		return err
	}
	for _, m := range matches {
		if out, err := exec.CommandContext(ctx, "ditto", m, filepath.Join(dst, filepath.Base(m))).CombinedOutput(); err != nil {
			return fmt.Errorf("couldn't copy the app: %s", strings.TrimSpace(string(out)))
		}
	}
	return nil
}

// OpenSDKManager opens Garmin's SDK Manager so the person can sign in and download their watch.
func (t *T) OpenSDKManager() error {
	p := t.SDKManager()
	if !p.OK {
		return errors.New("Garmin's SDK Manager isn't installed")
	}
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", p.Path)
	default:
		cmd = exec.Command(p.Path)
		cmd.Dir = filepath.Dir(p.Path)
	}
	return cmd.Start()
}

// ---------- status ----------

func (t *T) Status() Status {
	s := Status{Java: t.Java(), SDK: t.SDK(), Key: t.Key(), Devices: t.InstalledDevices(), SDKManager: t.SDKManager(), License: t.LicenseAccepted()}
	if s.Devices == nil {
		s.Devices = []string{}
	}
	s.Ready = s.Java.OK && s.SDK.OK && s.Key.OK
	return s
}
