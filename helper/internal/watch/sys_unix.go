//go:build !windows

package watch

import (
	"os/exec"
	"strings"
	"syscall"
)

func freeSpace(dir string) (uint64, bool) {
	var s syscall.Statfs_t
	if err := syscall.Statfs(dir, &s); err != nil {
		return 0, false
	}
	return uint64(s.Bavail) * uint64(s.Bsize), true
}

// runningHolder names an app that's known to grab Garmin watches over USB, if one is running.
func runningHolder() string {
	out, err := exec.Command("ps", "-axo", "comm=").Output()
	if err != nil {
		return ""
	}
	return holderIn(string(out))
}

func holderIn(ps string) string {
	for _, line := range strings.Split(ps, "\n") {
		for _, h := range Holders {
			if strings.Contains(line, h) {
				return h
			}
		}
	}
	return ""
}
