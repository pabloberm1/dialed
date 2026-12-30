package mtp

import "testing"

func TestDeviceInfoAndStorage(t *testing.T) {
	f := NewFake("Forerunner 265")
	c, err := Open(f)
	if err != nil {
		t.Fatal(err)
	}
	di, err := c.DeviceInfo()
	if err != nil || di.Model != "Forerunner 265" || di.Manufacturer != "Garmin" {
		t.Fatalf("%+v %v", di, err)
	}
	ids, err := c.StorageIDs()
	if err != nil || len(ids) != 1 {
		t.Fatalf("%v %v", ids, err)
	}
	si, err := c.StorageInfo(ids[0])
	if err != nil || si.FreeBytes != 2<<30 || si.Description != "Internal Storage" {
		t.Fatalf("%+v %v", si, err)
	}
	// Session left open (a crash last time): Open closes and reopens it.
	if _, err := Open(f); err != nil {
		t.Fatal(err)
	}
}

func TestStringRoundTrip(t *testing.T) {
	var w writer
	w.str("fēnix 7 – Tempo")
	w.str("")
	r := &reader{b: w.Bytes()}
	if s := r.str(); s != "fēnix 7 – Tempo" {
		t.Fatal(s)
	}
	if s := r.str(); s != "" || r.err != nil {
		t.Fatal(s, r.err)
	}
}

func TestMalformedReplies(t *testing.T) {
	r := &reader{b: []byte{1, 2}}
	r.u32()
	if r.err == nil {
		t.Fatal("short read not caught")
	}
	if _, err := parseDeviceInfo([]byte{0, 1}); err == nil {
		t.Fatal("short device info accepted")
	}
}

func TestLocked(t *testing.T) {
	f := NewFake("Forerunner 265")
	f.Locked = true
	c, _ := Open(f)
	if ids, err := c.StorageIDs(); err != nil || len(ids) != 0 {
		t.Fatalf("locked storage visible: %v %v", ids, err)
	}
}
