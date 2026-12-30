package devices

import "testing"

func TestByUSB(t *testing.T) {
	// 0x4000 + 4257 (006-B4257-00, Forerunner 265)
	if d, ok := ByUSB(0x4000 + 4257); !ok || d.ID != "fr265" {
		t.Fatalf("fr265 by USB: %v %v", d, ok)
	}
	if _, ok := ByUSB(0x0003); ok {
		t.Fatal("mass-storage id matched")
	}
}

func TestByModel(t *testing.T) {
	cases := map[string]string{
		"Forerunner 265":        "fr265",
		"Forerunner® 265S":      "fr265s",
		"Forerunner 255s Music": "fr255sm",
		"fēnix 7X Pro":          "fenix7xpro",
		"fenix 7":               "fenix7",
		"epix Pro (Gen 2) 47mm": "epix2pro47mm",
		"Venu 3S":               "venu3s",
		"vívoactive 5":          "vivoactive5",
		"MARQ Aviator":          "marq2aviator",
	}
	for model, want := range cases {
		if d, ok := ByModel(model); !ok || d.ID != want {
			t.Errorf("%q: got %q, want %q", model, d.ID, want)
		}
	}
	for _, model := range []string{"", "Forerunner 2650", "Edge 1040", "Venu Sq 2"} {
		if d, ok := ByModel(model); ok {
			t.Errorf("%q matched %q", model, d.ID)
		}
	}
}

func TestParsePart(t *testing.T) {
	if ParsePart("006-B4257-00") != 4257 || ParsePart("nope") != 0 {
		t.Fatal("ParsePart")
	}
}
