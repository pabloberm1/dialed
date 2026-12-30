//go:build windows

// Package winmtp reaches a Garmin watch on Windows through the Windows Shell, which already
// talks MTP to it (This PC › Forerunner 265 › Internal Storage). No driver changes needed.
//
// UNTESTED on a real Windows machine and watch: see docs/helper.md.
package winmtp

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/pabloberm1/dialed/helper/internal/mtp"
	"github.com/pabloberm1/dialed/helper/internal/toolchain"
	"github.com/pabloberm1/dialed/helper/internal/watch"
)

type Backend struct{}

func New() *Backend { return &Backend{} }

func ps(script string, args ...string) ([]byte, error) {
	full := append([]string{"-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script}, args...)
	cmd := exec.Command("powershell.exe", full...)
	toolchain.HideWindow(cmd)
	out, err := cmd.Output()
	if err != nil {
		var ee *exec.ExitError
		if errors.As(err, &ee) {
			return out, fmt.Errorf("%s", strings.TrimSpace(string(ee.Stderr)))
		}
	}
	return out, err
}

var pidRE = regexp.MustCompile(`(?i)VID_091E&PID_([0-9A-F]{4})`)

func (b *Backend) List() ([]watch.USBDevice, error) {
	out, err := ps(`Get-PnpDevice -PresentOnly -Class WPD -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -match 'VID_091E' } | ForEach-Object { $_.InstanceId }`)
	if err != nil {
		return nil, err
	}
	var list []watch.USBDevice
	for _, line := range strings.Split(string(out), "\n") {
		line = strings.TrimSpace(line)
		if m := pidRE.FindStringSubmatch(line); m != nil {
			pid, _ := strconv.ParseUint(m[1], 16, 16)
			list = append(list, watch.USBDevice{Key: line, ProductID: uint16(pid)})
		}
	}
	return list, nil
}

func (b *Backend) Open(watch.USBDevice) (mtp.Transport, error) {
	return nil, errors.New("not used on Windows")
}

// findScript finds the watch under This PC and its GARMIN\APPS folder.
const findScript = `
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject Shell.Application
$pc = $shell.Namespace(17)
$dev = $pc.Items() | Where-Object { $_.Path -match 'vid_091e' } | Select-Object -First 1
if (-not $dev) { throw 'NOTFOUND' }
$storage = $dev.GetFolder.Items() | Select-Object -First 1
if (-not $storage) { throw 'LOCKED' }
$garmin = $storage.GetFolder.Items() | Where-Object { $_.Name -eq 'GARMIN' } | Select-Object -First 1
if (-not $garmin) { throw 'NOGARMIN' }
$apps = $garmin.GetFolder.Items() | Where-Object { $_.Name -eq 'APPS' -or $_.Name -eq 'Apps' } | Select-Object -First 1
if (-not $apps) { throw 'NOAPPS' }
`

func (b *Backend) Describe(watch.USBDevice) (string, uint64, error) {
	out, err := ps(findScript + `
$free = $storage.ExtendedProperty('System.FreeSpace')
@{ model = $dev.Name; free = [string]$free } | ConvertTo-Json -Compress`)
	if err != nil {
		return "", 0, mapErr(err)
	}
	var r struct {
		Model string `json:"model"`
		Free  string `json:"free"`
	}
	_ = json.Unmarshal(out, &r)
	free, _ := strconv.ParseUint(strings.TrimSpace(r.Free), 10, 64)
	return r.Model, free, nil
}

func (b *Backend) Copy(_ watch.USBDevice, name string, prg []byte) error {
	dir, err := os.MkdirTemp("", "dialed-copy-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	local := filepath.Join(dir, name)
	if err := os.WriteFile(local, prg, 0o644); err != nil {
		return err
	}
	// CopyHere is asynchronous: wait until the file shows up at its full size.
	_, err = ps(findScript+`
$src = $args[0]; $name = $args[1]; $size = [int64]$args[2]
$apps.GetFolder.CopyHere($src, 4 + 16 + 1024)
$deadline = (Get-Date).AddSeconds(90)
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Milliseconds 500
  $f = $apps.GetFolder.Items() | Where-Object { $_.Name -eq $name -or $_.Name -eq [IO.Path]::GetFileNameWithoutExtension($name) } | Select-Object -First 1
  if ($f -and $f.Size -ge $size) { 'OK'; exit 0 }
}
throw 'TIMEOUT'`, local, name, strconv.Itoa(len(prg)))
	time.Sleep(500 * time.Millisecond)
	return mapErr(err)
}

func mapErr(err error) error {
	if err == nil {
		return nil
	}
	s := err.Error()
	switch {
	case strings.Contains(s, "LOCKED"):
		return &mtp.RespError{Code: mtp.RespStoreNotAvailable}
	case strings.Contains(s, "NOTFOUND"):
		return errors.New("the watch was unplugged")
	}
	return err
}
