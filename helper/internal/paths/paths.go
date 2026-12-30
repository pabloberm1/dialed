// Package paths says where things live: the helper's own data folder and Garmin's Connect IQ
// folder, where the SDK Manager keeps SDKs and device files.
package paths

import (
	"os"
	"path/filepath"
	"runtime"
)

// DataDir is the helper's own folder: its Java, SDK, developer key, pairings and logs.
// DIALED_HELPER_HOME overrides it.
func DataDir() string {
	if v := os.Getenv("DIALED_HELPER_HOME"); v != "" {
		return v
	}
	home, _ := os.UserHomeDir()
	switch runtime.GOOS {
	case "darwin":
		return filepath.Join(home, "Library", "Application Support", "Dialed Helper")
	case "windows":
		if v := os.Getenv("LOCALAPPDATA"); v != "" {
			return filepath.Join(v, "Dialed Helper")
		}
		return filepath.Join(home, "AppData", "Local", "Dialed Helper")
	default:
		if v := os.Getenv("XDG_DATA_HOME"); v != "" {
			return filepath.Join(v, "dialed-helper")
		}
		return filepath.Join(home, ".local", "share", "dialed-helper")
	}
}

// GarminHome is Connect IQ's folder (SDKs, device files) as the SDK Manager and the compiler
// use it. CIQ_HOME_DIR overrides it (for tests).
func GarminHome() string {
	if v := os.Getenv("DIALED_GARMIN_HOME"); v != "" {
		return v
	}
	home, _ := os.UserHomeDir()
	switch runtime.GOOS {
	case "darwin":
		return filepath.Join(home, "Library", "Application Support", "Garmin", "ConnectIQ")
	case "windows":
		if v := os.Getenv("APPDATA"); v != "" {
			return filepath.Join(v, "Garmin", "ConnectIQ")
		}
		return filepath.Join(home, "AppData", "Roaming", "Garmin", "ConnectIQ")
	default:
		return filepath.Join(home, ".Garmin", "ConnectIQ")
	}
}
