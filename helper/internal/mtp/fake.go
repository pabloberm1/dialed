package mtp

import (
	"encoding/binary"
	"errors"
	"strings"
	"sync"
	"time"
)

// Fake is a pretend Garmin watch on the other end of a Transport: one storage with
// GARMIN/APPS, enough MTP to list, delete and send. Used by tests and by the helper's
// --fake-watch development mode (no watch needed to try the whole flow).
type Fake struct {
	mu        sync.Mutex
	Model     string
	Free      uint64
	Capacity  uint64
	Locked    bool // storage present but not available (watch asleep/locked)
	Objects   map[uint32]*FakeObject
	next      uint32
	inbox     []byte
	outbox    [][]byte
	pending   *pendingSend
	session   bool
	MaxPkt    int
	pendingOp uint16
	pendingP  []uint32
	pendingT  uint32
	closed    bool
	Sent      []string // names of files sent, in order
}

type FakeObject struct {
	Parent uint32
	Name   string
	Folder bool
	Data   []byte
}

type pendingSend struct {
	parent uint32
	name   string
	size   uint32
	handle uint32
}

const fakeStorage = 0x00010001

// NewFake makes a watch with GARMIN/APPS and one face already on it.
func NewFake(model string) *Fake {
	f := &Fake{Model: model, Free: 2 << 30, Capacity: 4 << 30, Objects: map[uint32]*FakeObject{}, next: 1, MaxPkt: 512}
	g := f.add(Root, "GARMIN", true, nil)
	apps := f.add(g, "Apps", true, nil)
	f.add(apps, "Crystal.prg", false, make([]byte, 30000))
	f.add(g, "Activity", true, nil)
	return f
}

func (f *Fake) add(parent uint32, name string, folder bool, data []byte) uint32 {
	h := f.next
	f.next++
	f.Objects[h] = &FakeObject{Parent: parent, Name: name, Folder: folder, Data: data}
	return h
}

// FindPath returns a file's data by path ("GARMIN/Apps/Tempo-fr265.prg"), case-insensitive.
func (f *Fake) FindPath(p string) ([]byte, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	parent := uint32(Root)
	parts := strings.Split(p, "/")
	for i, part := range parts {
		found := false
		for h, o := range f.Objects {
			if o.Parent == parent && strings.EqualFold(o.Name, part) {
				if i == len(parts)-1 {
					return o.Data, true
				}
				parent, found = h, true
				break
			}
		}
		if !found {
			return nil, false
		}
	}
	return nil, false
}

func (f *Fake) MaxPacket() int { return f.MaxPkt }

// Close ends the USB side; the pretend watch stays plugged in for the next Open.
func (f *Fake) Close() error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.inbox, f.outbox, f.session = nil, nil, false
	return nil
}

func (f *Fake) Write(p []byte, _ time.Duration) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.closed {
		return 0, errors.New("closed")
	}
	f.inbox = append(f.inbox, p...)
	for len(f.inbox) >= headerLen {
		n := int(binary.LittleEndian.Uint32(f.inbox))
		if len(f.inbox) < n {
			break
		}
		c := f.inbox[:n]
		f.inbox = append([]byte(nil), f.inbox[n:]...)
		f.handle(c)
	}
	return len(p), nil
}

func (f *Fake) Read(p []byte, _ time.Duration) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.outbox) == 0 {
		return 0, errors.New("timeout: nothing to read")
	}
	b := f.outbox[0]
	// Hand back at most len(p) bytes per read, like a real bulk transfer.
	n := copy(p, b)
	if n < len(b) {
		f.outbox[0] = b[n:]
	} else {
		f.outbox = f.outbox[1:]
	}
	return n, nil
}

func (f *Fake) reply(code uint16, tid uint32, params ...uint32) {
	p := make([]byte, 4*len(params))
	for i, v := range params {
		binary.LittleEndian.PutUint32(p[4*i:], v)
	}
	f.outbox = append(f.outbox, container(typeResponse, code, tid, p))
}

func (f *Fake) data(op uint16, tid uint32, payload []byte) {
	f.outbox = append(f.outbox, container(typeData, op, tid, payload))
}

func (f *Fake) handle(c []byte) {
	kind := binary.LittleEndian.Uint16(c[4:])
	op := binary.LittleEndian.Uint16(c[6:])
	tid := binary.LittleEndian.Uint32(c[8:])
	payload := c[headerLen:]
	var params []uint32
	if kind == typeCommand {
		for i := 0; i+4 <= len(payload); i += 4 {
			params = append(params, binary.LittleEndian.Uint32(payload[i:]))
		}
	}
	if kind == typeData {
		f.handleData(f.pendingOp, f.pendingP, f.pendingT, payload)
		return
	}
	switch op {
	case OpOpenSession:
		if f.session {
			f.reply(RespSessionAlreadyOpen, tid)
			return
		}
		f.session = true
		f.reply(RespOK, tid)
		return
	case OpGetDeviceInfo:
		var w writer
		w.u16(100)
		w.u32(6)
		w.u16(100)
		w.str("microsoft.com: 1.0;")
		w.u16(0)
		w.arr16([]uint16{OpGetDeviceInfo, OpOpenSession, OpCloseSession, OpGetStorageIDs, OpGetStorageInfo, OpGetObjectHandles, OpGetObjectInfo, OpDeleteObject, OpSendObjectInfo, OpSendObject})
		w.arr16(nil)
		w.arr16(nil)
		w.arr16(nil)
		w.arr16(nil)
		w.str("Garmin")
		w.str(f.Model)
		w.str("27.15")
		w.str("3456789012")
		f.data(op, tid, w.Bytes())
		f.reply(RespOK, tid)
		return
	}
	if !f.session {
		f.reply(RespSessionNotOpen, tid)
		return
	}
	switch op {
	case OpCloseSession:
		f.session = false
		f.reply(RespOK, tid)
	case OpGetStorageIDs:
		var w writer
		if f.Locked {
			w.arr32([]uint32{0x00010000})
		} else {
			w.arr32([]uint32{fakeStorage})
		}
		f.data(op, tid, w.Bytes())
		f.reply(RespOK, tid)
	case OpGetStorageInfo:
		if params[0] != fakeStorage || f.Locked {
			f.reply(RespStoreNotAvailable, tid)
			return
		}
		var w writer
		w.u16(3)
		w.u16(2)
		w.u16(0)
		w.u64(f.Capacity)
		w.u64(f.Free)
		w.u32(0xFFFFFFFF)
		w.str("Internal Storage")
		w.str("GARMIN")
		f.data(op, tid, w.Bytes())
		f.reply(RespOK, tid)
	case OpGetObjectHandles:
		var hs []uint32
		for h, o := range f.Objects {
			if o.Parent == params[2] || (params[2] == 0 && o.Parent == Root) {
				hs = append(hs, h)
			}
		}
		var w writer
		w.arr32(hs)
		f.data(op, tid, w.Bytes())
		f.reply(RespOK, tid)
	case OpGetObjectInfo:
		o, ok := f.Objects[params[0]]
		if !ok {
			f.reply(RespInvalidObjectHandle, tid)
			return
		}
		format := uint16(FormatUndefined)
		if o.Folder {
			format = FormatAssociation
		}
		var w writer
		w.u32(fakeStorage)
		w.u16(format)
		w.u16(0)
		w.u32(uint32(len(o.Data)))
		w.u16(0)
		w.u32(0)
		w.u32(0)
		w.u32(0)
		w.u32(0)
		w.u32(0)
		w.u32(0)
		w.u32(o.Parent)
		w.u16(0)
		w.u32(0)
		w.u32(0)
		w.str(o.Name)
		w.str("")
		w.str("")
		w.str("")
		f.data(op, tid, w.Bytes())
		f.reply(RespOK, tid)
	case OpDeleteObject:
		o, ok := f.Objects[params[0]]
		if !ok {
			f.reply(RespInvalidObjectHandle, tid)
			return
		}
		f.Free += uint64(len(o.Data))
		delete(f.Objects, params[0])
		f.reply(RespOK, tid)
	case OpSendObjectInfo, OpSendObject:
		f.pendingOp, f.pendingP, f.pendingT = op, params, tid
	default:
		f.reply(0x2005, tid) // operation not supported
	}
}

func (f *Fake) handleData(op uint16, params []uint32, tid uint32, payload []byte) {
	switch op {
	case OpSendObjectInfo:
		o, err := parseObjectInfo(payload)
		if err != nil {
			f.reply(RespGeneralError, tid)
			return
		}
		parent := params[1]
		if p, ok := f.Objects[parent]; !ok || !p.Folder {
			f.reply(RespInvalidObjectHandle, tid)
			return
		}
		if uint64(o.Size) > f.Free {
			f.reply(RespStoreFull, tid)
			return
		}
		h := f.next
		f.next++
		f.pending = &pendingSend{parent: parent, name: o.Name, size: o.Size, handle: h}
		f.reply(RespOK, tid, fakeStorage, parent, h)
	case OpSendObject:
		if f.pending == nil || uint32(len(payload)) != f.pending.size {
			f.reply(RespGeneralError, tid)
			return
		}
		f.Objects[f.pending.handle] = &FakeObject{Parent: f.pending.parent, Name: f.pending.name, Data: append([]byte(nil), payload...)}
		f.Free -= uint64(len(payload))
		f.Sent = append(f.Sent, f.pending.name)
		f.pending = nil
		f.reply(RespOK, tid)
	}
}
