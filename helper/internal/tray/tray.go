//go:build darwin || windows

// Package tray is the helper's menu-bar (Mac) or notification-area (Windows) icon.
package tray

import (
	_ "embed"
	"time"

	"fyne.io/systray"
)

//go:embed icon.png
var icon []byte

//go:embed icon.ico
var iconICO []byte

type Menu struct {
	Summary     func() string
	OpenPage    func()
	OpenDialed  func()
	AutoStartOn func() bool
	SetAuto     func(bool)
	Quit        func()
}

// Run shows the icon and blocks (it must run on the main thread).
func Run(m Menu, ready func()) {
	systray.Run(func() {
		if isWindows {
			systray.SetIcon(iconICO)
		} else {
			systray.SetTemplateIcon(icon, icon)
		}
		systray.SetTooltip("Dialed Helper")
		status := systray.AddMenuItem("Dialed Helper", "")
		status.Disable()
		systray.AddSeparator()
		page := systray.AddMenuItem("Setup and status…", "Open Dialed Helper's page")
		dialed := systray.AddMenuItem("Open Dialed", "Open the Dialed editor")
		systray.AddSeparator()
		auto := systray.AddMenuItemCheckbox("Open at login", "", m.AutoStartOn())
		systray.AddSeparator()
		quit := systray.AddMenuItem("Quit Dialed Helper", "")
		go func() {
			t := time.NewTicker(2 * time.Second)
			last := ""
			for {
				if s := m.Summary(); s != last {
					status.SetTitle(s)
					last = s
				}
				select {
				case <-t.C:
				case <-page.ClickedCh:
					m.OpenPage()
				case <-dialed.ClickedCh:
					m.OpenDialed()
				case <-auto.ClickedCh:
					m.SetAuto(!auto.Checked())
					if m.AutoStartOn() {
						auto.Check()
					} else {
						auto.Uncheck()
					}
				case <-quit.ClickedCh:
					m.Quit()
					systray.Quit()
					return
				}
			}
		}()
		if ready != nil {
			ready()
		}
	}, func() {})
}
