// genicons draws the helper's icons: the menu-bar template icon, the Windows .ico and the
// app icon (the Dialed ring), so no binary art is hand-made.
//
//	go run ./scripts/genicons <out-dir>
package main

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/color"
	"image/png"
	"math"
	"os"
	"path/filepath"
)

// ring draws the Dialed logo: a track, a 3/8 arc from 12 o'clock, a center dot.
func ring(size int, track, arc, dot, bg color.RGBA, rounded bool) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, size, size))
	s := float64(size)
	cx, cy := s/2, s/2
	pad := 0.0
	if rounded {
		pad = s * 0.1
	}
	R := (s-2*pad)*26/64 + 0
	W := (s - 2*pad) * 8 / 64
	dotR := (s - 2*pad) * 6 / 64
	end := math.Atan2(40-32, 56.7-32) // from the SVG path end point
	start := -math.Pi / 2
	for y := 0; y < size; y++ {
		for x := 0; x < size; x++ {
			var c color.RGBA
			// supersample 4x4
			var acc [4]float64
			for sy := 0; sy < 4; sy++ {
				for sx := 0; sx < 4; sx++ {
					px := float64(x) + (float64(sx)+0.5)/4
					py := float64(y) + (float64(sy)+0.5)/4
					dx, dy := px-cx, py-cy
					d := math.Hypot(dx, dy)
					var p color.RGBA
					if rounded {
						// rounded-square background
						q := s/2 - pad
						ax, ay := math.Abs(dx)-(q-s*0.2), math.Abs(dy)-(q-s*0.2)
						if math.Hypot(math.Max(ax, 0), math.Max(ay, 0)) <= s*0.2 {
							p = bg
						}
					}
					if math.Abs(d-R) <= W/2 {
						p = track
						a := math.Atan2(dy, dx)
						if a < start {
							a += 2 * math.Pi
						}
						if a >= start && a <= end {
							p = arc
						}
					}
					// round caps of the arc
					for _, t := range []float64{start, end} {
						ex, ey := cx+R*math.Cos(t), cy+R*math.Sin(t)
						if math.Hypot(px-ex, py-ey) <= W/2 {
							p = arc
						}
					}
					if d <= dotR {
						p = dot
					}
					a := float64(p.A) / 255
					acc[0] += float64(p.R) * a
					acc[1] += float64(p.G) * a
					acc[2] += float64(p.B) * a
					acc[3] += a
				}
			}
			if acc[3] > 0 {
				c = color.RGBA{uint8(acc[0] / acc[3]), uint8(acc[1] / acc[3]), uint8(acc[2] / acc[3]), uint8(acc[3] / 16 * 255)}
			}
			img.SetRGBA(x, y, c)
		}
	}
	return img
}

func pngBytes(img image.Image) []byte {
	var b bytes.Buffer
	_ = png.Encode(&b, img)
	return b.Bytes()
}

func main() {
	out := os.Args[1]
	_ = os.MkdirAll(out, 0o755)
	black := color.RGBA{0, 0, 0, 255}
	faint := color.RGBA{0, 0, 0, 90}
	// Menu-bar template icon (macOS tints it): 36 px for a 18 pt @2x bar.
	_ = os.WriteFile(filepath.Join(out, "icon.png"), pngBytes(ring(36, faint, black, black, color.RGBA{}, false)), 0o644)
	lime := color.RGBA{0xd4, 0xff, 0x3a, 255}
	track := color.RGBA{0x2c, 0x2c, 0x33, 255}
	white := color.RGBA{0xed, 0xed, 0xf0, 255}
	bg := color.RGBA{0x0b, 0x0e, 0x14, 255}
	// Windows .ico: one 32 px and one 256 px PNG entry.
	var ico bytes.Buffer
	imgs := [][]byte{pngBytes(ring(32, track, lime, white, color.RGBA{}, false)), pngBytes(ring(256, track, lime, white, bg, true))}
	binary.Write(&ico, binary.LittleEndian, []uint16{0, 1, uint16(len(imgs))})
	off := 6 + 16*len(imgs)
	for i, b := range imgs {
		sz := []int{32, 0}[i] // 0 means 256
		ico.Write([]byte{byte(sz), byte(sz), 0, 0})
		binary.Write(&ico, binary.LittleEndian, []uint16{1, 32})
		binary.Write(&ico, binary.LittleEndian, []uint32{uint32(len(b)), uint32(off)})
		off += len(b)
	}
	for _, b := range imgs {
		ico.Write(b)
	}
	_ = os.WriteFile(filepath.Join(out, "icon.ico"), ico.Bytes(), 0o644)
	// App icon set for iconutil.
	set := filepath.Join(out, "AppIcon.iconset")
	_ = os.MkdirAll(set, 0o755)
	for _, s := range []int{16, 32, 128, 256, 512} {
		_ = os.WriteFile(filepath.Join(set, "icon_"+itoa(s)+"x"+itoa(s)+".png"), pngBytes(ring(s, track, lime, white, bg, true)), 0o644)
		_ = os.WriteFile(filepath.Join(set, "icon_"+itoa(s)+"x"+itoa(s)+"@2x.png"), pngBytes(ring(2*s, track, lime, white, bg, true)), 0o644)
	}
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	s := ""
	for n > 0 {
		s = string(rune('0'+n%10)) + s
		n /= 10
	}
	return s
}
