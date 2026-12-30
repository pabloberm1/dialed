package watch

import (
	"os/exec"
	"strings"

	"golang.org/x/sys/windows"
)

func freeSpace(dir string) (uint64, bool) {
	p, err := windows.UTF16PtrFromString(dir)
	if err != nil {
		return 0, false
	}
	var free, total, totalFree uint64
	if err := windows.GetDiskFreeSpaceEx(p, &free, &total, &totalFree); err != nil {
		return 0, false
	}
	return free, true
}

func runningHolder() string {
	out, err := exec.Command("tasklist", "/fo", "csv", "/nh").Output()
	if err != nil {
		return ""
	}
	return holderIn(string(out))
}

func holderIn(ps string) string {
	low := strings.ToLower(ps)
	for _, h := range Holders {
		if strings.Contains(low, strings.ToLower(strings.ReplaceAll(h, " ", ""))) || strings.Contains(low, strings.ToLower(h)) {
			return h
		}
	}
	return ""
}
