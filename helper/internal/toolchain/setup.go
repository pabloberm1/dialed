package toolchain

import (
	"context"
	"errors"
	"fmt"

	"github.com/pabloberm1/dialed/helper/internal/devices"
	"github.com/pabloberm1/dialed/helper/internal/job"
)

// SetupSteps are the steps of first-run setup, in order.
func SetupSteps() []job.Step {
	return []job.Step{
		{ID: "java", Title: "Java runtime"},
		{ID: "sdk", Title: "Garmin Connect IQ SDK"},
		{ID: "key", Title: "Developer key"},
		{ID: "device", Title: "Your watch's device files"},
	}
}

// Setup does everything it can by itself and stops where only the person can act: accepting
// Garmin's license (if they haven't) and signing in to Garmin for device files.
// device is the watch to get ready ("" when no watch is known yet).
func (t *T) Setup(ctx context.Context, j *job.Job, device string) {
	fail := func(step string, p *job.Problem) {
		j.Update(step, job.Failed, p.Title, 0)
		j.Finish(job.Failed, p, nil)
	}

	// Java
	if p := t.Java(); p.OK {
		j.Update("java", job.Skipped, "Java "+p.Version+" ("+sourceWord(p.Source)+")", 0)
	} else {
		j.Update("java", job.Running, "Downloading Java (Eclipse Temurin, about 50 MB)…", 0)
		if err := t.InstallJava(ctx, func(f float64) { j.Progress("java", f) }); err != nil {
			fail("java", &job.Problem{Code: "java_download", Title: "Couldn't set up Java", Fix: err.Error() + ". Check your internet connection and try again.", Action: "retry"})
			return
		}
		j.Update("java", job.Done, "Java "+t.Java().Version, 0)
	}

	// SDK
	if p := t.SDK(); p.OK {
		j.Update("sdk", job.Skipped, "SDK "+p.Version+" ("+sourceWord(p.Source)+")", 0)
	} else if !t.LicenseAccepted() {
		j.Update("sdk", job.NeedsUser, "Accept Garmin's Connect IQ license to download the SDK.", 0)
		j.Finish(job.NeedsUser, &job.Problem{Code: "license", Title: "Garmin's license", Fix: "Garmin's compiler is free, but you download it from Garmin under their license. Read it, then accept to continue.", Action: "accept_license", Data: map[string]string{"url": LicenseURL}}, nil)
		return
	} else {
		j.Update("sdk", job.Running, "Downloading Garmin's Connect IQ SDK (about 250 MB)…", 0)
		v, err := t.InstallSDK(ctx, func(f float64) { j.Progress("sdk", f) })
		if err != nil {
			fail("sdk", &job.Problem{Code: "sdk_download", Title: "Couldn't download Garmin's SDK", Fix: err.Error() + ". Check your internet connection and try again.", Action: "retry"})
			return
		}
		j.Update("sdk", job.Done, "SDK "+v+" from Garmin", 0)
	}

	// Key
	if t.Key().OK {
		j.Update("key", job.Skipped, "Already made", 0)
	} else {
		j.Update("key", job.Running, "Making your developer key…", 0)
		if err := t.MakeKey(); err != nil {
			fail("key", &job.Problem{Code: "key", Title: "Couldn't make a developer key", Fix: err.Error(), Action: "retry"})
			return
		}
		j.Update("key", job.Done, "Made, in the helper's folder", 0)
	}

	// Device files
	if device == "" {
		if have := t.InstalledDevices(); len(have) > 0 {
			j.Update("device", job.Skipped, fmt.Sprintf("%d watch%s ready", len(have), plural(len(have), "", "es")), 0)
			j.Finish(job.Done, nil, nil)
			return
		}
		j.Update("device", job.NeedsUser, "Plug in your watch, or get its files from Garmin.", 0)
		j.Finish(job.NeedsUser, deviceProblem(t, ""), nil)
		return
	}
	if t.HasDevice(device) {
		j.Update("device", job.Skipped, deviceName(device)+" ready", 0)
		j.Finish(job.Done, nil, nil)
		return
	}
	if !t.SDKManager().OK {
		j.Update("device", job.Running, "Getting Garmin's SDK Manager…", 0)
		if _, err := t.InstallSDKManager(ctx, func(f float64) { j.Progress("device", f) }); err != nil {
			fail("device", &job.Problem{Code: "sdkmanager_download", Title: "Couldn't download Garmin's SDK Manager", Fix: err.Error(), Action: "retry"})
			return
		}
	}
	j.Update("device", job.NeedsUser, "Sign in to Garmin in the SDK Manager and download "+deviceName(device)+".", 0)
	j.Finish(job.NeedsUser, deviceProblem(t, device), nil)
}

func deviceProblem(t *T, device string) *job.Problem {
	name := "your watch"
	if device != "" {
		name = deviceName(device)
	}
	return &job.Problem{
		Code:   "device_files",
		Title:  "One step with your Garmin account",
		Fix:    "Garmin only gives watch files to signed-in developers. In Garmin's SDK Manager: sign in with your Garmin account, click Next until it's done, then open Devices and download " + name + ". Dialed Helper notices it by itself.",
		Action: "open_sdk_manager",
		Data:   map[string]string{"device": device, "deviceName": name},
	}
}

func deviceName(id string) string {
	if d, ok := devices.ByID(id); ok {
		return d.Name
	}
	return id
}

func sourceWord(s string) string {
	switch s {
	case "sdkmanager":
		return "from Garmin's SDK Manager"
	case "helper":
		return "installed by Dialed Helper"
	case "env":
		return "from your settings"
	default:
		return "already on this computer"
	}
}

func plural(n int, one, many string) string {
	if n == 1 {
		return one
	}
	return many
}

// ErrCanceled is returned when setup is stopped.
var ErrCanceled = errors.New("canceled")
