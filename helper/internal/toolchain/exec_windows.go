package toolchain

import (
	"os/exec"
	"syscall"
)

// hideWindow keeps a console from flashing up when the helper runs java.exe.
func hideWindow(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
}

// HideWindow is hideWindow for other packages.
func HideWindow(cmd *exec.Cmd) { hideWindow(cmd) }
