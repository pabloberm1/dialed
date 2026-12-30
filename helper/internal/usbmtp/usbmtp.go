//go:build !windows

// Package usbmtp is the USB side of MTP on Mac and Linux, through libusb (gousb). The Mac
// app bundles libusb (LGPL-2.1, dynamically linked) so people install nothing.
package usbmtp

import (
	"context"
	"errors"
	"fmt"
	"runtime"
	"sync"
	"time"

	"github.com/google/gousb"
	"github.com/pabloberm1/dialed/helper/internal/devices"
	"github.com/pabloberm1/dialed/helper/internal/mtp"
	"github.com/pabloberm1/dialed/helper/internal/watch"
)

type Backend struct {
	mu  sync.Mutex
	ctx *gousb.Context
}

func New() *Backend { return &Backend{} }

func (b *Backend) context() *gousb.Context {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.ctx == nil {
		b.ctx = gousb.NewContext()
	}
	return b.ctx
}

func key(d *gousb.DeviceDesc) string {
	return fmt.Sprintf("%d/%d/%04x", d.Bus, d.Address, uint16(d.Product))
}

// List reads descriptors only; it opens nothing, so it never disturbs Garmin Express.
func (b *Backend) List() ([]watch.USBDevice, error) {
	var out []watch.USBDevice
	_, err := b.context().OpenDevices(func(d *gousb.DeviceDesc) bool {
		if uint16(d.Vendor) == devices.GarminVendorID && mtpInterface(d) != nil {
			out = append(out, watch.USBDevice{Key: key(d), ProductID: uint16(d.Product)})
		}
		return false
	})
	return out, err
}

type ifaceChoice struct {
	cfg, num, alt int
	in, out       gousb.EndpointAddress
	maxPacket     int
}

// mtpInterface finds the interface with a bulk in, a bulk out and an interrupt in endpoint:
// class 6 (still image, PTP/MTP), or Garmin's vendor-specific MTP interface.
func mtpInterface(d *gousb.DeviceDesc) *ifaceChoice {
	var best *ifaceChoice
	for cn, cfg := range d.Configs {
		for _, it := range cfg.Interfaces {
			for _, alt := range it.AltSettings {
				if alt.Class != gousb.ClassPTP && alt.Class != gousb.ClassVendorSpec {
					continue
				}
				var c ifaceChoice
				var intr bool
				for _, ep := range alt.Endpoints {
					switch {
					case ep.TransferType == gousb.TransferTypeBulk && ep.Direction == gousb.EndpointDirectionIn:
						c.in, c.maxPacket = ep.Address, ep.MaxPacketSize
					case ep.TransferType == gousb.TransferTypeBulk && ep.Direction == gousb.EndpointDirectionOut:
						c.out = ep.Address
					case ep.TransferType == gousb.TransferTypeInterrupt:
						intr = true
					}
				}
				if c.in == 0 || c.out == 0 || !intr {
					continue
				}
				c.cfg, c.num, c.alt = cn, it.Number, alt.Alternate
				if best == nil || alt.Class == gousb.ClassPTP {
					cc := c
					best = &cc
				}
			}
		}
	}
	return best
}

type transport struct {
	dev  *gousb.Device
	cfg  *gousb.Config
	intf *gousb.Interface
	in   *gousb.InEndpoint
	out  *gousb.OutEndpoint
	mp   int
}

func (b *Backend) Open(w watch.USBDevice) (mtp.Transport, error) {
	ctx := b.context()
	var choice *ifaceChoice
	devs, err := ctx.OpenDevices(func(d *gousb.DeviceDesc) bool {
		if uint16(d.Vendor) == devices.GarminVendorID && key(d) == w.Key {
			choice = mtpInterface(d)
			return choice != nil
		}
		return false
	})
	if len(devs) == 0 {
		if isAccess(err) {
			return nil, watch.ErrBusy
		}
		if err != nil {
			return nil, err
		}
		return nil, errors.New("the watch was unplugged")
	}
	dev := devs[0]
	for _, extra := range devs[1:] {
		extra.Close()
	}
	if runtime.GOOS == "linux" {
		// Linux: let go of a kernel driver. Not on a Mac: there libusb's detach means "capture",
		// which needs root and fails with "bad access", while a watch needs no detaching at all.
		_ = dev.SetAutoDetach(true)
	}
	t := &transport{dev: dev, mp: choice.maxPacket}
	fail := func(err error) (mtp.Transport, error) {
		t.Close()
		if isAccess(err) {
			return nil, watch.ErrBusy
		}
		return nil, err
	}
	if t.cfg, err = dev.Config(choice.cfg); err != nil {
		return fail(err)
	}
	if t.intf, err = t.cfg.Interface(choice.num, choice.alt); err != nil {
		return fail(err)
	}
	if t.in, err = t.intf.InEndpoint(int(choice.in & 0x0f)); err != nil {
		return fail(err)
	}
	if t.out, err = t.intf.OutEndpoint(int(choice.out & 0x0f)); err != nil {
		return fail(err)
	}
	return t, nil
}

func isAccess(err error) bool {
	var e gousb.Error
	return errors.As(err, &e) && (e == gousb.ErrorAccess || e == gousb.ErrorBusy)
}

func (t *transport) MaxPacket() int { return t.mp }

func (t *transport) Write(p []byte, timeout time.Duration) (int, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	if len(p) == 0 {
		_, err := t.out.WriteContext(ctx, []byte{})
		return 0, err
	}
	return t.out.WriteContext(ctx, p)
}

func (t *transport) Read(p []byte, timeout time.Duration) (int, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	return t.in.ReadContext(ctx, p)
}

func (t *transport) Close() error {
	if t.intf != nil {
		t.intf.Close()
	}
	if t.cfg != nil {
		t.cfg.Close()
	}
	if t.dev != nil {
		return t.dev.Close()
	}
	return nil
}
