// Package desktop is the helper's bits of the operating system: opening pages, the pairing
// prompt, and starting at login.
package desktop

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// Open opens a URL or a folder with the system's default app.
func Open(target string) error {
	switch runtime.GOOS {
	case "darwin":
		return exec.Command("open", target).Start()
	case "windows":
		return exec.Command("rundll32", "url.dll,FileProtocolHandler", target).Start()
	default:
		return exec.Command("xdg-open", target).Start()
	}
}

// Approve asks the person, in a native dialog, whether a site may install faces.
func Approve(site, code string) (bool, error) {
	msg := fmt.Sprintf("%s wants to install watch faces on your watch through Dialed Helper.\n\nCheck that Dialed shows the code %s, then allow it once. You can remove it later on the helper's page.", site, code)
	switch runtime.GOOS {
	case "darwin":
		script := `on run argv
set r to display dialog (item 1 of argv) with title "Dialed Helper" buttons {"Don’t Allow", "Allow"} default button "Allow" cancel button "Don’t Allow" with icon note giving up after 300
if gave up of r then error "timeout"
return button returned of r
end run`
		out, err := exec.Command("osascript", "-e", script, msg).CombinedOutput()
		s := strings.TrimSpace(string(out))
		if err != nil {
			if strings.Contains(s, "-128") {
				return false, nil // Don't Allow
			}
			return false, errors.New(s)
		}
		return s == "Allow", nil
	case "windows":
		ps := `Add-Type -AssemblyName PresentationFramework; $r = [System.Windows.MessageBox]::Show($args[0], 'Dialed Helper', 'YesNo', 'Question'); if ($r -eq 'Yes') { 'Allow' } else { 'Deny' }`
		out, err := exec.Command("powershell.exe", "-NoProfile", "-Command", ps, msg).Output()
		if err != nil {
			return false, err
		}
		return strings.TrimSpace(string(out)) == "Allow", nil
	}
	return false, errors.New("no native prompt on this system")
}

// AutoStart turns "open at login" on and off (a LaunchAgent on Mac, a Run key on Windows).
type AutoStart struct{ Exe string }

const label = "io.github.pabloberm1.dialed-helper"

func (a AutoStart) plist() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, "Library", "LaunchAgents", label+".plist")
}

func (a AutoStart) Enabled() bool {
	switch runtime.GOOS {
	case "darwin":
		_, err := os.Stat(a.plist())
		return err == nil
	case "windows":
		return exec.Command("reg", "query", `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, "/v", "DialedHelper").Run() == nil
	}
	return false
}

func (a AutoStart) Set(on bool) error {
	switch runtime.GOOS {
	case "darwin":
		if !on {
			err := os.Remove(a.plist())
			if os.IsNotExist(err) {
				return nil
			}
			return err
		}
		exe := a.Exe
		// Inside an .app, start the app (so it gets its menu-bar icon), not the bare binary.
		if i := strings.Index(exe, ".app/Contents/MacOS/"); i >= 0 {
			body := fmt.Sprintf(plistTmpl, label, "/usr/bin/open", "-a", xmlEsc(exe[:i+4]), "--args", "--background")
			return writeFile(a.plist(), body)
		}
		body := fmt.Sprintf(plistTmpl, label, xmlEsc(exe), "--background", "", "", "")
		body = strings.ReplaceAll(body, "<string></string>", "")
		return writeFile(a.plist(), body)
	case "windows":
		if !on {
			return exec.Command("reg", "delete", `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, "/v", "DialedHelper", "/f").Run()
		}
		return exec.Command("reg", "add", `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`, "/v", "DialedHelper", "/t", "REG_SZ", "/d", `"`+a.Exe+`" --background`, "/f").Run()
	}
	return errors.New("start at login isn't available on this system")
}

const plistTmpl = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>%s</string>
  <key>ProgramArguments</key>
  <array><string>%s</string><string>%s</string><string>%s</string><string>%s</string><string>%s</string></array>
  <key>RunAtLoad</key><true/>
</dict>
</plist>
`

func xmlEsc(s string) string {
	return strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;").Replace(s)
}

func writeFile(p, body string) error {
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	return os.WriteFile(p, []byte(body), 0o644)
}
