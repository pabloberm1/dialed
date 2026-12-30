//go:build !windows

package toolchain

import "os/exec"

func hideWindow(cmd *exec.Cmd) {}

// HideWindow is hideWindow for other packages.
func HideWindow(cmd *exec.Cmd) {}
