// Package devices knows the Garmin watches Dialed builds for: their Connect IQ product ids,
// names, Garmin part numbers and the USB product ids those part numbers map to.
//
// Keep in step with src/core/devices.ts (the web app's list). Part numbers come from each
// device's compiler.json in the Connect IQ SDK (partNumbers[].number, "006-B4257-00").
package devices

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// GarminVendorID is Garmin's USB vendor id.
const GarminVendorID = 0x091e

type Device struct {
	ID    string   `json:"id"`    // Connect IQ product id (manifest.xml)
	Name  string   `json:"name"`  // "Forerunner 265"
	Short string   `json:"short"` // "FR 265"
	Parts []int    `json:"-"`     // Garmin part numbers, the 4257 in 006-B4257-00
	Match []string `json:"-"`     // lower-case, accent-free model names the watch reports over MTP
}

// Supported is every watch Dialed can build for, most specific names first in Match.
var Supported = []Device{
	{"fr265", "Forerunner 265", "FR 265", []int{4257}, []string{"forerunner 265"}},
	{"fr265s", "Forerunner 265S", "FR 265S", []int{4258}, []string{"forerunner 265s"}},
	{"fr965", "Forerunner 965", "FR 965", []int{4315}, []string{"forerunner 965"}},
	{"fr165", "Forerunner 165", "FR 165", []int{4432}, []string{"forerunner 165"}},
	{"fr165m", "Forerunner 165 Music", "FR 165M", []int{4433}, []string{"forerunner 165 music"}},
	{"fr255", "Forerunner 255", "FR 255", []int{3992}, []string{"forerunner 255"}},
	{"fr255m", "Forerunner 255 Music", "FR 255M", []int{3990}, []string{"forerunner 255 music"}},
	{"fr255s", "Forerunner 255S", "FR 255S", []int{3993}, []string{"forerunner 255s"}},
	{"fr255sm", "Forerunner 255S Music", "FR 255SM", []int{3991}, []string{"forerunner 255s music"}},
	{"fr955", "Forerunner 955", "FR 955", []int{4024}, []string{"forerunner 955"}},
	{"fenix7", "fēnix 7", "fēnix 7", []int{3906, 3909}, []string{"fenix 7", "quatix 7"}},
	{"fenix7s", "fēnix 7S", "fēnix 7S", []int{3905, 3908}, []string{"fenix 7s"}},
	{"fenix7x", "fēnix 7X", "fēnix 7X", []int{3907, 3910, 4135, 4341}, []string{"fenix 7x", "tactix 7", "enduro 2", "quatix 7x"}},
	{"fenix7pro", "fēnix 7 Pro", "fēnix 7 Pro", []int{4375}, []string{"fenix 7 pro"}},
	{"fenix7spro", "fēnix 7S Pro", "fēnix 7S Pro", []int{4374}, []string{"fenix 7s pro"}},
	{"fenix7xpro", "fēnix 7X Pro", "fēnix 7X Pro", []int{4376}, []string{"fenix 7x pro"}},
	{"fenix7pronowifi", "fēnix 7 Pro Solar", "fēnix 7 Pro S", []int{4595}, nil},
	{"fenix7xpronowifi", "fēnix 7X Pro Solar", "fēnix 7X Pro S", []int{4596}, nil},
	{"epix2", "epix (Gen 2)", "epix 2", []int{3943, 3944}, []string{"epix", "quatix 7 sapphire"}},
	{"epix2pro42mm", "epix Pro 42mm", "epix Pro 42", []int{4312}, []string{"epix pro 42"}},
	{"epix2pro47mm", "epix Pro 47mm", "epix Pro 47", []int{4313}, []string{"epix pro 47", "quatix 7 pro"}},
	{"epix2pro51mm", "epix Pro 51mm", "epix Pro 51", []int{4314, 4542, 4556}, []string{"epix pro 51", "d2 mach 1 pro"}},
	{"venu3", "Venu 3", "Venu 3", []int{4260}, []string{"venu 3"}},
	{"venu3s", "Venu 3S", "Venu 3S", []int{4261}, []string{"venu 3s"}},
	{"vivoactive5", "vívoactive 5", "vívoactive 5", []int{4426}, []string{"vivoactive 5"}},
	{"marq2", "MARQ (Gen 2)", "MARQ 2", []int{4105, 4472}, []string{"marq"}},
	{"marq2aviator", "MARQ Aviator (Gen 2)", "MARQ 2 Aviator", []int{4124}, []string{"marq aviator"}},
	{"d2mach1", "D2 Mach 1", "D2 Mach 1", []int{4079}, []string{"d2 mach 1"}},
	{"d2mach2", "D2 Mach 2", "D2 Mach 2", []int{4879}, []string{"d2 mach 2"}},
}

// ByID returns a supported device by product id.
func ByID(id string) (Device, bool) {
	for _, d := range Supported {
		if d.ID == id {
			return d, true
		}
	}
	return Device{}, false
}

// ValidID reports whether s looks like a Connect IQ product id (used before it touches a path).
var ValidID = regexp.MustCompile(`^[a-z0-9_]{2,40}$`).MatchString

// PartFromUSB turns a Garmin USB product id into its part number. Garmin's MTP product ids are
// 0x4000 plus the part number (Forerunner 245 Music, 006-B3077, is 0x4C05).
func PartFromUSB(pid uint16) int {
	if pid < 0x4000 {
		return 0
	}
	return int(pid) - 0x4000
}

// ByUSB finds the supported device for a Garmin USB product id.
func ByUSB(pid uint16) (Device, bool) {
	part := PartFromUSB(pid)
	for _, d := range Supported {
		for _, p := range d.Parts {
			if p == part {
				return d, true
			}
		}
	}
	return Device{}, false
}

// Fold lower-cases s, strips accents, trademark signs and extra spaces: "fēnix® 7S Pro" → "fenix 7s pro".
func Fold(s string) string {
	var b strings.Builder
	for _, r := range norm.NFKD.String(s) {
		switch {
		case unicode.Is(unicode.Mn, r):
		case r == '®' || r == '™':
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			b.WriteRune(unicode.ToLower(r))
		default:
			b.WriteRune(' ')
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

// ByModel finds the device for the model name a watch reports ("Forerunner 265", "fēnix 7X Pro").
// The longest matching name wins, so "Forerunner 265S" isn't taken for a 265.
func ByModel(model string) (Device, bool) {
	m := Fold(model)
	if m == "" {
		return Device{}, false
	}
	words := strings.Fields(m)
	best, bestLen := Device{}, 0
	for _, d := range Supported {
		for _, name := range d.Match {
			if matchWords(strings.Fields(name), words) && len(name) > bestLen {
				best, bestLen = d, len(name)
			}
		}
	}
	return best, bestLen > 0
}

// matchWords: each word of name starts a word of model, in order ("epix pro 47" in
// "epix pro gen 2 47mm"). The digits of a word must match whole ("265" doesn't start "2650"),
// but a letter may follow them ("47" starts "47mm", "265" starts "265s").
func matchWords(name, model []string) bool {
	i := 0
	for _, w := range name {
		found := false
		for i < len(model) {
			mw := model[i]
			i++
			if strings.HasPrefix(mw, w) && (len(mw) == len(w) || !unicode.IsDigit(rune(mw[len(w)]))) {
				found = true
				break
			}
		}
		if !found {
			return false
		}
	}
	return true
}

// SDKInfo is what a device's compiler.json in the SDK's device library says about it.
type SDKInfo struct {
	ID          string
	DisplayName string
	Parts       []int
}

// ReadSDKDevices reads compiler.json of every device in a Connect IQ device library
// (…/ConnectIQ/Devices). Unknown or unreadable entries are skipped.
func ReadSDKDevices(dir string) []SDKInfo {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	var out []SDKInfo
	for _, e := range entries {
		if !e.IsDir() || !ValidID(e.Name()) {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(dir, e.Name(), "compiler.json"))
		if err != nil {
			continue
		}
		var c struct {
			DisplayName string `json:"displayName"`
			PartNumbers []struct {
				Number string `json:"number"`
			} `json:"partNumbers"`
		}
		if json.Unmarshal(raw, &c) != nil {
			continue
		}
		info := SDKInfo{ID: e.Name(), DisplayName: c.DisplayName}
		for _, p := range c.PartNumbers {
			if n := ParsePart(p.Number); n > 0 {
				info.Parts = append(info.Parts, n)
			}
		}
		out = append(out, info)
	}
	return out
}

var partRE = regexp.MustCompile(`^006-B(\d{4})-\d\d$`)

// ParsePart reads 4257 from "006-B4257-00".
func ParsePart(s string) int {
	m := partRE.FindStringSubmatch(s)
	if m == nil {
		return 0
	}
	n, _ := strconv.Atoi(m[1])
	return n
}
