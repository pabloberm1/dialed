//go:build !darwin && !windows

package tray

type Menu struct {
	Summary     func() string
	OpenPage    func()
	OpenDialed  func()
	AutoStartOn func() bool
	SetAuto     func(bool)
	Quit        func()
}

// Run has no icon on other systems; it just blocks.
func Run(m Menu, ready func()) {
	if ready != nil {
		ready()
	}
	select {}
}
