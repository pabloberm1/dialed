// Package mtp speaks the Media Transfer Protocol (PTP/MTP over USB bulk endpoints) just far
// enough to put a file in GARMIN/APPS: device and storage info, list a folder, delete a file,
// send a file. It's pure Go over a Transport, so it's tested against a fake device.
package mtp

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"
	"unicode/utf16"
)

// Transport is the USB side: bulk out, bulk in. Implementations live in usbmtp.
type Transport interface {
	Write(p []byte, timeout time.Duration) (int, error)
	Read(p []byte, timeout time.Duration) (int, error)
	MaxPacket() int
	Close() error
}

const (
	typeCommand  = 1
	typeData     = 2
	typeResponse = 3

	OpGetDeviceInfo    = 0x1001
	OpOpenSession      = 0x1002
	OpCloseSession     = 0x1003
	OpGetStorageIDs    = 0x1004
	OpGetStorageInfo   = 0x1005
	OpGetObjectHandles = 0x1007
	OpGetObjectInfo    = 0x1008
	OpDeleteObject     = 0x100B
	OpSendObjectInfo   = 0x100C
	OpSendObject       = 0x100D

	RespOK                  = 0x2001
	RespGeneralError        = 0x2002
	RespSessionNotOpen      = 0x2003
	RespAccessDenied        = 0x200F
	RespStoreFull           = 0x200C
	RespObjectWriteProtect  = 0x200D
	RespStoreReadOnly       = 0x200E
	RespStoreNotAvailable   = 0x2013
	RespDeviceBusy          = 0x2019
	RespSessionAlreadyOpen  = 0x201E
	RespInvalidStorageID    = 0x2008
	RespInvalidObjectHandle = 0x2009

	FormatUndefined   = 0x3000
	FormatAssociation = 0x3001 // a folder

	headerLen = 12
	timeout   = 10 * time.Second
)

// RespError is a response code other than OK.
type RespError struct {
	Op, Code uint16
}

func (e *RespError) Error() string {
	name := map[uint16]string{
		RespGeneralError: "general error", RespSessionNotOpen: "session not open", RespAccessDenied: "access denied",
		RespStoreFull: "storage full", RespObjectWriteProtect: "write protected", RespStoreReadOnly: "storage read-only",
		RespStoreNotAvailable: "storage not available", RespDeviceBusy: "device busy",
		RespInvalidStorageID: "invalid storage", RespInvalidObjectHandle: "invalid object",
	}[e.Code]
	if name == "" {
		name = fmt.Sprintf("0x%04x", e.Code)
	}
	return fmt.Sprintf("MTP operation 0x%04x: %s", e.Op, name)
}

// IsCode reports whether err is an MTP response with this code.
func IsCode(err error, code uint16) bool {
	var re *RespError
	return errors.As(err, &re) && re.Code == code
}

// Conn is an open MTP session.
type Conn struct {
	t   Transport
	tid uint32
}

// Open starts a session on the transport.
func Open(t Transport) (*Conn, error) {
	c := &Conn{t: t}
	_, _, err := c.run(OpOpenSession, []uint32{1}, nil, false)
	if IsCode(err, RespSessionAlreadyOpen) {
		// Left open by a previous run; close it and start again.
		_, _, _ = c.run(OpCloseSession, nil, nil, false)
		_, _, err = c.run(OpOpenSession, []uint32{1}, nil, false)
	}
	if err != nil {
		return nil, err
	}
	return c, nil
}

func (c *Conn) Close() error {
	_, _, err := c.run(OpCloseSession, nil, nil, false)
	return err
}

func container(kind, code uint16, tid uint32, payload []byte) []byte {
	b := make([]byte, headerLen+len(payload))
	binary.LittleEndian.PutUint32(b[0:], uint32(len(b)))
	binary.LittleEndian.PutUint16(b[4:], kind)
	binary.LittleEndian.PutUint16(b[6:], code)
	binary.LittleEndian.PutUint32(b[8:], tid)
	copy(b[headerLen:], payload)
	return b
}

func (c *Conn) write(b []byte) error {
	mp := c.t.MaxPacket()
	for off := 0; off < len(b); {
		end := off + 256<<10
		if end > len(b) {
			end = len(b)
		}
		n, err := c.t.Write(b[off:end], timeout)
		if err != nil {
			return err
		}
		if n <= 0 {
			return io.ErrShortWrite
		}
		off += n
	}
	// A transfer that ends exactly on a packet boundary needs a zero-length packet to end it.
	if mp > 0 && len(b)%mp == 0 {
		if _, err := c.t.Write(nil, timeout); err != nil {
			return err
		}
	}
	return nil
}

// writeData sends a data phase the way Garmin watches need it: the 12-byte container header in a
// transfer of its own, then the payload (a combined header+payload transfer makes a Forerunner 265
// wait forever for SendObjectInfo). Same framing as libmtp.
func (c *Conn) writeData(op uint16, payload []byte) error {
	hdr := container(typeData, op, c.tid, nil)
	binary.LittleEndian.PutUint32(hdr[0:], uint32(headerLen+len(payload)))
	if n, err := c.t.Write(hdr, timeout); err != nil {
		return err
	} else if n != len(hdr) {
		return io.ErrShortWrite
	}
	for off := 0; off < len(payload); {
		end := off + 256<<10
		if end > len(payload) {
			end = len(payload)
		}
		n, err := c.t.Write(payload[off:end], timeout)
		if err != nil {
			return err
		}
		if n <= 0 {
			return io.ErrShortWrite
		}
		off += n
	}
	// The payload transfer ends on a packet boundary: a zero-length packet ends it.
	if mp := c.t.MaxPacket(); mp > 0 && len(payload) > 0 && len(payload)%mp == 0 {
		if _, err := c.t.Write(nil, timeout); err != nil {
			return err
		}
	}
	return nil
}

// readContainer reads one container (data or response), however many transfers it takes.
func (c *Conn) readContainer() (kind, code uint16, payload []byte, err error) {
	buf := make([]byte, 64<<10)
	var got []byte
	for tries := 0; len(got) < headerLen; tries++ {
		n, err := c.t.Read(buf, timeout)
		if err != nil {
			return 0, 0, nil, err
		}
		if n == 0 && tries < 4 {
			continue // a zero-length packet left over from the previous transfer
		}
		if n == 0 {
			return 0, 0, nil, errors.New("the watch stopped answering")
		}
		got = append(got, buf[:n]...)
	}
	total := int(binary.LittleEndian.Uint32(got[0:]))
	if total < headerLen || total > 64<<20 {
		return 0, 0, nil, fmt.Errorf("the watch sent a malformed reply (length %d)", total)
	}
	for len(got) < total {
		n, err := c.t.Read(buf, timeout)
		if err != nil {
			return 0, 0, nil, err
		}
		if n == 0 {
			continue
		}
		got = append(got, buf[:n]...)
	}
	kind = binary.LittleEndian.Uint16(got[4:])
	code = binary.LittleEndian.Uint16(got[6:])
	return kind, code, got[headerLen:total], nil
}

// run does one transaction: command, optional data out, optional data in, response.
func (c *Conn) run(op uint16, params []uint32, dataOut []byte, wantData bool) (data []byte, resp []uint32, err error) {
	c.tid++
	p := make([]byte, 4*len(params))
	for i, v := range params {
		binary.LittleEndian.PutUint32(p[4*i:], v)
	}
	if err := c.write(container(typeCommand, op, c.tid, p)); err != nil {
		return nil, nil, err
	}
	if dataOut != nil {
		if err := c.writeData(op, dataOut); err != nil {
			return nil, nil, err
		}
	}
	for {
		kind, code, payload, err := c.readContainer()
		if err != nil {
			return nil, nil, err
		}
		switch kind {
		case typeData:
			data = payload
		case typeResponse:
			for i := 0; i+4 <= len(payload); i += 4 {
				resp = append(resp, binary.LittleEndian.Uint32(payload[i:]))
			}
			if code != RespOK {
				return data, resp, &RespError{Op: op, Code: code}
			}
			if wantData && data == nil {
				return nil, resp, fmt.Errorf("MTP operation 0x%04x: no data", op)
			}
			return data, resp, nil
		default:
			// Events go to the interrupt endpoint; anything else here is unexpected but harmless.
		}
	}
}

// ---------- datasets ----------

type reader struct {
	b   []byte
	err error
}

func (r *reader) need(n int) bool {
	if r.err != nil {
		return false
	}
	if len(r.b) < n {
		r.err = errors.New("short dataset")
		return false
	}
	return true
}
func (r *reader) u16() uint16 {
	if !r.need(2) {
		return 0
	}
	v := binary.LittleEndian.Uint16(r.b)
	r.b = r.b[2:]
	return v
}
func (r *reader) u32() uint32 {
	if !r.need(4) {
		return 0
	}
	v := binary.LittleEndian.Uint32(r.b)
	r.b = r.b[4:]
	return v
}
func (r *reader) u64() uint64 {
	if !r.need(8) {
		return 0
	}
	v := binary.LittleEndian.Uint64(r.b)
	r.b = r.b[8:]
	return v
}
func (r *reader) str() string {
	if !r.need(1) {
		return ""
	}
	n := int(r.b[0])
	r.b = r.b[1:]
	if n == 0 || !r.need(2*n) {
		return ""
	}
	u := make([]uint16, n)
	for i := range u {
		u[i] = binary.LittleEndian.Uint16(r.b[2*i:])
	}
	r.b = r.b[2*n:]
	return strings.TrimRight(string(utf16.Decode(u)), "\x00")
}
func (r *reader) arr16() []uint16 {
	n := int(r.u32())
	if n > 4096 || !r.need(2*n) {
		r.err = errors.New("bad array")
		return nil
	}
	out := make([]uint16, n)
	for i := range out {
		out[i] = r.u16()
	}
	return out
}
func (r *reader) arr32() []uint32 {
	n := int(r.u32())
	if n > 1<<20 || !r.need(4*n) {
		r.err = errors.New("bad array")
		return nil
	}
	out := make([]uint32, n)
	for i := range out {
		out[i] = r.u32()
	}
	return out
}

type writer struct{ bytes.Buffer }

func (w *writer) u16(v uint16) { _ = binary.Write(&w.Buffer, binary.LittleEndian, v) }
func (w *writer) u32(v uint32) { _ = binary.Write(&w.Buffer, binary.LittleEndian, v) }
func (w *writer) u64(v uint64) { _ = binary.Write(&w.Buffer, binary.LittleEndian, v) }
func (w *writer) str(s string) {
	if s == "" {
		w.WriteByte(0)
		return
	}
	u := utf16.Encode([]rune(s + "\x00"))
	w.WriteByte(byte(len(u)))
	for _, c := range u {
		w.u16(c)
	}
}
func (w *writer) arr16(a []uint16) {
	w.u32(uint32(len(a)))
	for _, v := range a {
		w.u16(v)
	}
}
func (w *writer) arr32(a []uint32) {
	w.u32(uint32(len(a)))
	for _, v := range a {
		w.u32(v)
	}
}

type DeviceInfo struct {
	Manufacturer, Model, Version, Serial string
	Operations                           []uint16
}

func (c *Conn) DeviceInfo() (DeviceInfo, error) {
	data, _, err := c.run(OpGetDeviceInfo, nil, nil, true)
	if err != nil {
		return DeviceInfo{}, err
	}
	return parseDeviceInfo(data)
}

func parseDeviceInfo(data []byte) (DeviceInfo, error) {
	r := &reader{b: data}
	r.u16() // standard version
	r.u32() // vendor extension id
	r.u16() // vendor extension version
	r.str() // vendor extension description
	r.u16() // functional mode
	ops := r.arr16()
	r.arr16() // events
	r.arr16() // device properties
	r.arr16() // capture formats
	r.arr16() // playback formats
	d := DeviceInfo{Operations: ops, Manufacturer: r.str(), Model: r.str(), Version: r.str(), Serial: r.str()}
	return d, r.err
}

func (c *Conn) StorageIDs() ([]uint32, error) {
	data, _, err := c.run(OpGetStorageIDs, nil, nil, true)
	if err != nil {
		return nil, err
	}
	r := &reader{b: data}
	ids := r.arr32()
	// 0x????0000 ids are storages that exist but aren't mounted (a locked or busy watch).
	var out []uint32
	for _, id := range ids {
		if id&0xffff != 0 {
			out = append(out, id)
		}
	}
	return out, r.err
}

type StorageInfo struct {
	MaxCapacity, FreeBytes uint64
	Description, Label     string
	ReadOnly               bool
}

func (c *Conn) StorageInfo(id uint32) (StorageInfo, error) {
	data, _, err := c.run(OpGetStorageInfo, []uint32{id}, nil, true)
	if err != nil {
		return StorageInfo{}, err
	}
	return parseStorageInfo(data)
}

func parseStorageInfo(data []byte) (StorageInfo, error) {
	r := &reader{b: data}
	r.u16() // storage type
	r.u16() // filesystem type
	access := r.u16()
	s := StorageInfo{MaxCapacity: r.u64(), FreeBytes: r.u64()}
	r.u32() // free objects
	s.Description = r.str()
	s.Label = r.str()
	s.ReadOnly = access == 1 || access == 2
	return s, r.err
}

// Root is the parent handle meaning "the top of the storage".
const Root = 0xFFFFFFFF

func (c *Conn) Children(storage, parent uint32) ([]uint32, error) {
	data, _, err := c.run(OpGetObjectHandles, []uint32{storage, 0, parent}, nil, true)
	if err != nil {
		return nil, err
	}
	r := &reader{b: data}
	h := r.arr32()
	return h, r.err
}

type ObjectInfo struct {
	Handle  uint32
	Storage uint32
	Format  uint16
	Size    uint32
	Parent  uint32
	Name    string
}

func (o ObjectInfo) IsFolder() bool { return o.Format == FormatAssociation }

func (c *Conn) ObjectInfo(h uint32) (ObjectInfo, error) {
	data, _, err := c.run(OpGetObjectInfo, []uint32{h}, nil, true)
	if err != nil {
		return ObjectInfo{}, err
	}
	o, err := parseObjectInfo(data)
	o.Handle = h
	return o, err
}

func parseObjectInfo(data []byte) (ObjectInfo, error) {
	r := &reader{b: data}
	o := ObjectInfo{Storage: r.u32(), Format: r.u16()}
	r.u16() // protection
	o.Size = r.u32()
	r.u16() // thumb format
	r.u32() // thumb size
	r.u32()
	r.u32() // thumb w, h
	r.u32()
	r.u32()
	r.u32() // image w, h, depth
	o.Parent = r.u32()
	r.u16() // association type
	r.u32() // association desc
	r.u32() // sequence
	o.Name = r.str()
	return o, r.err
}

func objectInfoDataset(storage, parent uint32, name string, size uint32) []byte {
	var w writer
	w.u32(storage)
	w.u16(FormatUndefined)
	w.u16(0) // protection: none
	w.u32(size)
	w.u16(0) // thumb format
	w.u32(0) // thumb size
	w.u32(0)
	w.u32(0) // thumb w, h
	w.u32(0)
	w.u32(0)
	w.u32(0)
	w.u32(parent)
	w.u16(0) // association type
	w.u32(0) // association desc
	w.u32(0) // sequence
	w.str(name)
	w.str("") // created
	w.str("") // modified
	w.str("") // keywords
	return w.Bytes()
}

func (c *Conn) Delete(h uint32) error {
	_, _, err := c.run(OpDeleteObject, []uint32{h, 0}, nil, false)
	return err
}

// Send puts a file into a folder and returns its new handle.
func (c *Conn) Send(storage, parent uint32, name string, data []byte) (uint32, error) {
	_, resp, err := c.run(OpSendObjectInfo, []uint32{storage, parent}, objectInfoDataset(storage, parent, name, uint32(len(data))), false)
	if err != nil {
		return 0, err
	}
	var h uint32
	if len(resp) >= 3 {
		h = resp[2]
	}
	if _, _, err := c.run(OpSendObject, nil, data, false); err != nil {
		return h, err
	}
	return h, nil
}

// Find returns the child of parent with this name (case-insensitive), if any.
func (c *Conn) Find(storage, parent uint32, name string) (ObjectInfo, bool, error) {
	hs, err := c.Children(storage, parent)
	if err != nil {
		return ObjectInfo{}, false, err
	}
	for _, h := range hs {
		o, err := c.ObjectInfo(h)
		if err != nil {
			return ObjectInfo{}, false, err
		}
		if strings.EqualFold(o.Name, name) {
			return o, true, nil
		}
	}
	return ObjectInfo{}, false, nil
}
