// The Dialed renderer. Mirrors src/core/render.ts: same coordinate rounding, same draw order,
// same always-on rules. Design.mc (generated) supplies the elements as arrays of numbers.
//
// Element layout: [type, x, y, aod, color, rules, ruleField, ...params]; see docs/architecture.md.
import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
import Toybox.System;
import Toybox.Time;
import Toybox.Time.Gregorian;
import Toybox.WatchUi;

class DialedView extends WatchUi.WatchFace {
    // Element types
    enum {
        T_TIME = 1, T_DATE = 2, T_TEXT = 3, T_DATA = 4, T_ICON = 5, T_CIRCLE = 6, T_ARC = 7, T_RECT = 8,
        T_LINE = 9, T_GARC = 10, T_GBAR = 11, T_GDOTS = 12, T_TICKS = 13, T_HANDS = 14, T_IMAGE = 15
    }

    var W as Number = 260;
    var lowPower as Boolean = false;
    var burnIn as Boolean = false;
    var fonts as Array = [];
    var bitmaps as Array = [];
    var grid = null;
    var bgImage = null;
    // Offscreen buffer for partial-update seconds on MIP watches.
    var buffer = null;
    var lastSecRect = null;

    // Per-frame state
    var ox as Number = 0;
    var oy as Number = 0;
    var aod as Boolean = false;
    var vals as Dictionary = {};
    var metric as Array<Boolean> = [true, true, true];
    var is24 as Boolean = true;
    var clock = null;
    var info = null;

    function initialize() {
        WatchFace.initialize();
        var ds = System.getDeviceSettings();
        burnIn = (ds has :requiresBurnInProtection) && ds.requiresBurnInProtection;
    }

    function onLayout(dc as Dc) as Void {
        W = dc.getWidth();
        var f = Design.fonts();
        fonts = new [f.size()];
        for (var i = 0; i < f.size(); i++) { fonts[i] = WatchUi.loadResource(f[i]); }
        var b = Design.bitmaps();
        bitmaps = new [b.size()];
        for (var i = 0; i < b.size(); i++) { bitmaps[i] = WatchUi.loadResource(b[i]); }
        if (Design.BG_IMAGE >= 0) { bgImage = bitmaps[Design.BG_IMAGE]; }
        if (burnIn && Design.AOD_GRID) { grid = WatchUi.loadResource(Rez.Drawables.DialedGrid); }
    }

    function onEnterSleep() as Void { lowPower = true; WatchUi.requestUpdate(); }
    function onExitSleep() as Void { lowPower = false; WatchUi.requestUpdate(); }

    // ---------- math shared with render.ts ----------

    function u(v) as Number {
        var f = v.toFloat() * W / 1000.0 + 0.5;
        var n = f.toNumber();
        if (f < n) { n -= 1; }
        return n;
    }
    function u1(v) as Number { var n = u(v); return n < 1 ? 1 : n; }
    function X(v) as Number { return u(v) + ox; }
    function Y(v) as Number { return u(v) + oy; }

    function dim(c as Number) as Number { return (c >> 1) & 0x7F7F7F; }

    function aodOffset(minute as Number) as Array<Number> {
        var k = W / 104;
        if (k < 2) { k = 2; }
        var seq = [[0, 0], [k, 0], [k, k], [0, k], [-k, k], [-k, 0], [-k, -k], [0, -k], [k, -k]];
        return seq[minute % 9];
    }

    // ---------- data ----------

    function gather() as Void {
        var ds = System.getDeviceSettings();
        is24 = Design.HOUR12 == 0 ? ds.is24Hour : Design.HOUR12 == 2;
        if (Design.UNITS == 0) {
            metric = [ds.distanceUnits == System.UNIT_METRIC, ds.temperatureUnits == System.UNIT_METRIC,
                      ds.elevationUnits == System.UNIT_METRIC];
        } else {
            var m = Design.UNITS == 1;
            metric = [m, m, m];
        }
        clock = System.getClockTime();
        info = Gregorian.info(Time.now(), Time.FORMAT_SHORT);
        vals = {};
        var fs = Design.FIELDS;
        for (var i = 0; i < fs.size(); i++) { vals[fs[i]] = DialedData.read(fs[i] as Number); }
    }

    function goal(field as Number, g) {
        if ((g instanceof Number || g instanceof Float) && g < 0) {
            var d = DialedData.deviceGoal(field);
            return (d != null && d > 0) ? d : 1;
        }
        return g;
    }

    function ratio(field as Number, g) as Float {
        var v = vals[field];
        if (v instanceof Array) { v = v[0]; }
        if (!(v instanceof Number || v instanceof Float || v instanceof Long || v instanceof Double)) { return 0.0; }
        var gg = goal(field, g).toFloat();
        if (gg <= 0) { return 0.0; }
        var r = v.toFloat() / gg;
        return r < 0 ? 0.0 : (r > 1 ? 1.0 : r);
    }

    function litCount(r as Float, n as Number) as Number {
        return (r * n + 0.000001).toNumber();
    }

    // First matching color rule wins (rules are [when, value, color] triples).
    function color(e as Array) as Number {
        var c = e[4] as Number;
        var ri = e[5] as Number;
        if (ri < 0) { return c; }
        var field = e[6] as Number;
        var raw = vals[field];
        var kind = Design.FK[field] as Number;
        var v = DialedFormat.ruleValue(kind, raw, metric);
        var rs = Design.R[ri] as Array;
        for (var i = 0; i + 2 < rs.size(); i += 3) {
            var when = rs[i] as Number;
            if (when == 2) {
                var g = goal(field, rs[i + 1]);
                var rv = raw;
                if (rv instanceof Array) { rv = rv[0]; }
                if ((rv instanceof Number || rv instanceof Float) && rv >= g) { return rs[i + 2] as Number; }
            } else if (v != null) {
                if (when == 0 && v < rs[i + 1]) { return rs[i + 2] as Number; }
                if (when == 1 && v > rs[i + 1]) { return rs[i + 2] as Number; }
            }
        }
        return c;
    }

    // ---------- drawing ----------

    function onUpdate(dc as Dc) as Void {
        gather();
        aod = lowPower && burnIn;
        ox = 0; oy = 0;
        if (aod && Design.AOD_SHIFT) {
            var o = aodOffset(clock.min);
            ox = o[0]; oy = o[1];
        }
        var useBuffer = lowPower && !burnIn && Design.LP_SECONDS && Design.HAS_SECONDS
            && (Graphics has :createBufferedBitmap) && (WatchUi.WatchFace has :onPartialUpdate);
        if (useBuffer) {
            if (buffer == null) {
                buffer = Graphics.createBufferedBitmap({:width => W, :height => W}).get();
            }
            var bdc = buffer.getDc();
            drawFace(bdc, false);
            dc.drawBitmap(0, 0, buffer);
            lastSecRect = drawSeconds(dc);
            return;
        }
        buffer = null;
        drawFace(dc, !lowPower);
    }

    // MIP low power: redraw only what the seconds touch, from the buffer (20 ms budget).
    function onPartialUpdate(dc as Dc) as Void {
        if (buffer == null || !lowPower) { return; }
        clock = System.getClockTime();
        var r = secondsRect();
        var box = r;
        if (lastSecRect != null && box != null) { box = union(lastSecRect, box); }
        if (box == null) { return; }
        var b = box as Array<Number>;
        dc.setClip(b[0], b[1], b[2], b[3]);
        dc.drawBitmap(0, 0, buffer);
        drawSeconds(dc);
        dc.clearClip();
        lastSecRect = r;
    }

    function union(a as Array, b as Array) as Array {
        var x0 = a[0] < b[0] ? a[0] : b[0];
        var y0 = a[1] < b[1] ? a[1] : b[1];
        var x1 = (a[0] + a[2]) > (b[0] + b[2]) ? (a[0] + a[2]) : (b[0] + b[2]);
        var y1 = (a[1] + a[3]) > (b[1] + b[3]) ? (a[1] + a[3]) : (b[1] + b[3]);
        return [x0, y0, x1 - x0, y1 - y0];
    }

    function drawFace(dc as Dc, seconds as Boolean) as Void {
        if (dc has :setAntiAlias) { dc.setAntiAlias(true); }
        dc.setColor(aod ? Graphics.COLOR_BLACK : Design.BG, aod ? Graphics.COLOR_BLACK : Design.BG);
        dc.clear();
        if (!aod && bgImage != null) { dc.drawBitmap(0, 0, bgImage); }
        var es = Design.E;
        for (var i = 0; i < es.size(); i++) {
            var e = es[i] as Array;
            var mode = e[3] as Number;
            if (aod && mode == 0) { continue; }
            if (isSeconds(e) && !seconds) { continue; }
            drawElement(dc, e, aod && mode == 2, seconds);
        }
        if (aod && grid != null) {
            // Checkerboard mask, flipped each minute, so no pixel stays lit for long.
            var gw = (grid as WatchUi.BitmapResource).getWidth();
            var xs = (clock.min % 2 == 0) ? 0 : -1;
            for (var y = 0; y < W; y += gw) {
                for (var x = xs; x < W; x += gw) { dc.drawBitmap(x, y, grid); }
            }
        }
    }

    function isSeconds(e as Array) as Boolean {
        return (e[0] == T_TIME && e[9] == 3);
    }

    // Seconds parts drawn on top of the buffered face (MIP low power).
    function drawSeconds(dc as Dc) {
        var es = Design.E;
        for (var i = 0; i < es.size(); i++) {
            var e = es[i] as Array;
            if (isSeconds(e)) { drawElement(dc, e, false, true); }
            if (e[0] == T_HANDS && e[13] == 1) { drawSecondHand(dc, e, false); }
        }
        return secondsRect();
    }

    function secondsRect() {
        var box = null;
        var es = Design.E;
        for (var i = 0; i < es.size(); i++) {
            var e = es[i] as Array;
            var r = null;
            if (isSeconds(e)) {
                var f = fonts[e[7]];
                var h = Graphics.getFontHeight(f);
                var w = (Graphics.getFontHeight(f) * 3) / 2 + 4;
                var x = X(e[1]);
                var al = e[8] as Number;
                var x0 = al == 1 ? x - w / 2 : (al == 2 ? x - w : x);
                r = [x0 - 2, Y(e[2]) - h / 2 - 2, w + 4, h + 4];
            } else if (e[0] == T_HANDS && e[13] == 1) {
                var pts = quadPts(X(e[1]), Y(e[2]), clock.sec * 6, -(u(e[14]) / 5), u(e[14]), u1(e[15]), u1(e[15]));
                var x0 = 10000, y0 = 10000, x1 = -10000, y1 = -10000;
                for (var k = 0; k < pts.size(); k++) {
                    var p = pts[k] as Array<Numeric>;
                    if (p[0] < x0) { x0 = p[0]; } if (p[0] > x1) { x1 = p[0]; }
                    if (p[1] < y0) { y0 = p[1]; } if (p[1] > y1) { y1 = p[1]; }
                }
                var c = u1(e[17]) + 2;
                r = [x0.toNumber() - c, y0.toNumber() - c, (x1 - x0).toNumber() + 2 * c + 1, (y1 - y0).toNumber() + 2 * c + 1];
            }
            if (r != null) { box = box == null ? r : union(box, r); }
        }
        return box;
    }

    function drawElement(dc as Dc, e as Array, dimmed as Boolean, seconds as Boolean) as Void {
        var t = e[0] as Number;
        var c = color(e);
        if (dimmed) { c = dim(c); }
        dc.setColor(c, Graphics.COLOR_TRANSPARENT);
        if (t <= T_ICON) {
            var s = "";
            if (t == T_TIME) { s = timeText(e); }
            else if (t == T_DATE) { s = DialedFormat.applyCase(DialedFormat.date(Design.DF[e[9]] as Array, info), e[10] as Number); }
            else if (t == T_TEXT) { s = Design.S[e[9]]; }
            else if (t == T_DATA) { s = dataText(e); }
            else if (t == T_ICON) {
                if ((e[8] as Number) >= 0) { s = Design.S[e[8]]; }
                else {
                    var g = vals[12];
                    var gi = (g instanceof Number) ? g : 8;
                    s = (Design.S[e[9]] as String).substring(gi, gi + 1);
                }
            }
            var align = t == T_ICON ? 1 : e[8] as Number;
            text(dc, fonts[e[7]], X(e[1]), Y(e[2]), s, align);
            return;
        }
        var cx = X(e[1]), cy = Y(e[2]);
        switch (t) {
            case T_CIRCLE: {
                var r = u(e[7]);
                if (e[8] > 0) { dc.setPenWidth(u1(e[8])); dc.drawCircle(cx, cy, r); }
                else { dc.fillCircle(cx, cy, r); }
                break;
            }
            case T_ARC:
                arc(dc, cx, cy, u(e[7]), e[8], e[9], u1(e[10]), e[11] == 1);
                break;
            case T_RECT: {
                var w = u(e[7]), h = u(e[8]);
                var rr = u(e[9]);
                var mn = (w < h ? w : h) / 2;
                if (rr > mn) { rr = mn; }
                if (e[10] > 0) { dc.setPenWidth(u1(e[10])); dc.drawRoundedRectangle(cx - w / 2, cy - h / 2, w, h, rr); }
                else if (rr > 0) { dc.fillRoundedRectangle(cx - w / 2, cy - h / 2, w, h, rr); }
                else { dc.fillRectangle(cx - w / 2, cy - h / 2, w, h); }
                break;
            }
            case T_LINE: {
                var lw = u1(e[9]);
                dc.setPenWidth(lw);
                var x2 = X(e[7]), y2 = Y(e[8]);
                dc.drawLine(cx, cy, x2, y2);
                if (e[10] == 1 && lw > 2) { dc.fillCircle(cx, cy, lw / 2); dc.fillCircle(x2, y2, lw / 2); }
                break;
            }
            case T_GARC: {
                var rt = ratio(e[7], e[8]);
                var r = u(e[11]), lw = u1(e[14]);
                var st = e[12].toFloat(), en = e[13].toFloat();
                var span = en - st;
                var round = e[15] == 1;
                var n = e[10] as Number;
                var track = e[9] as Number;
                if (dimmed && track >= 0) { track = dim(track); }
                if (n <= 1) {
                    if (track >= 0) { dc.setColor(track, Graphics.COLOR_TRANSPARENT); arc(dc, cx, cy, r, st, en, lw, round); }
                    if (rt > 0) { dc.setColor(c, Graphics.COLOR_TRANSPARENT); arc(dc, cx, cy, r, st, st + span * rt, lw, round); }
                } else {
                    var gap = e[16].toFloat();
                    var seg = (span - gap * (n - 1)) / n;
                    var lit = litCount(rt, n);
                    for (var i = 0; i < n; i++) {
                        if (i >= lit && track < 0) { continue; }
                        dc.setColor(i < lit ? c : track, Graphics.COLOR_TRANSPARENT);
                        var a0 = st + i * (seg + gap);
                        arc(dc, cx, cy, r, a0, a0 + seg, lw, round);
                    }
                }
                break;
            }
            case T_GBAR: {
                var rt = ratio(e[7], e[8]);
                var w = u(e[11]), h = u(e[12]);
                var x = cx - w / 2, y = cy - h / 2;
                var rr = u(e[13]);
                var mn = (w < h ? w : h) / 2;
                if (rr > mn) { rr = mn; }
                var n = e[10] as Number;
                var vert = e[15] == 1;
                var track = e[9] as Number;
                if (dimmed && track >= 0) { track = dim(track); }
                if (n <= 1) {
                    if (track >= 0) { dc.setColor(track, Graphics.COLOR_TRANSPARENT); rrect(dc, x, y, w, h, rr); }
                    if (rt > 0) {
                        dc.setColor(c, Graphics.COLOR_TRANSPARENT);
                        if (vert) {
                            var fh = (h * rt).toNumber();
                            var m = 2 * rr < h ? 2 * rr : h;
                            if (fh < m) { fh = m; }
                            rrect(dc, x, y + h - fh, w, fh, rr);
                        } else {
                            var fw = (w * rt).toNumber();
                            var m = 2 * rr < w ? 2 * rr : w;
                            if (fw < m) { fw = m; }
                            rrect(dc, x, y, fw, h, rr);
                        }
                    }
                } else {
                    var gap = u(e[14]);
                    var lit = litCount(rt, n);
                    var len = vert ? h : w;
                    var seg = (len - gap * (n - 1)) / n;
                    for (var i = 0; i < n; i++) {
                        if (i >= lit && track < 0) { continue; }
                        dc.setColor(i < lit ? c : track, Graphics.COLOR_TRANSPARENT);
                        var o = i * (seg + gap);
                        if (vert) { rrect(dc, x, y + h - o - seg, w, seg, rr); }
                        else { rrect(dc, x + o, y, seg, h, rr); }
                    }
                }
                break;
            }
            case T_GDOTS: {
                var rt = ratio(e[7], e[8]);
                var n = e[10] as Number;
                var lit = litCount(rt, n);
                var sp = u(e[12]), r = u1(e[11]);
                var x0 = cx - (sp * (n - 1)) / 2;
                var track = e[9] as Number;
                if (dimmed && track >= 0) { track = dim(track); }
                for (var i = 0; i < n; i++) {
                    if (i >= lit && track < 0) { continue; }
                    dc.setColor(i < lit ? c : track, Graphics.COLOR_TRANSPARENT);
                    shape(dc, e[13] as Number, x0 + i * sp, cy, r);
                }
                break;
            }
            case T_TICKS: {
                var r = u(e[7]);
                var n = e[8] as Number;
                var major = e[11] as Number;
                var mc = e[14] as Number;
                if (dimmed) { mc = dim(mc); }
                for (var i = 0; i < n; i++) {
                    var isMajor = major > 0 && i % major == 0;
                    dc.setColor(isMajor ? mc : c, Graphics.COLOR_TRANSPARENT);
                    var len = u(isMajor ? e[12] : e[9]);
                    var lw = u1(isMajor ? e[13] : e[10]);
                    dc.fillPolygon(quadPts(cx, cy, i * 360.0 / n, r - len, r, lw, lw));
                }
                break;
            }
            case T_HANDS: {
                var hr = clock.hour % 12;
                var hs = handShape(e[7] as Number, u(e[8]), u1(e[9]));
                dc.fillPolygon(quadPts(cx, cy, (hr + clock.min / 60.0) * 30.0, hs[0], hs[1], hs[2], hs[3]));
                var mc = e[12] as Number;
                dc.setColor(dimmed ? dim(mc) : mc, Graphics.COLOR_TRANSPARENT);
                var ms = handShape(e[7] as Number, u(e[10]), u1(e[11]));
                dc.fillPolygon(quadPts(cx, cy, clock.min * 6.0, ms[0], ms[1], ms[2], ms[3]));
                if (seconds && e[13] == 1 && buffer == null) { drawSecondHand(dc, e, dimmed); }
                else if (e[17] > 0) { center(dc, e, dimmed); }
                break;
            }
            case T_IMAGE: {
                var b = bitmaps[e[9]];
                dc.drawBitmap(cx - u(e[7]) / 2, cy - u(e[8]) / 2, b);
                break;
            }
        }
    }

    function drawSecondHand(dc as Dc, e as Array, dimmed as Boolean) as Void {
        var sc = e[16] as Number;
        dc.setColor(dimmed ? dim(sc) : sc, Graphics.COLOR_TRANSPARENT);
        var L = u(e[14]);
        var sw = u1(e[15]);
        dc.fillPolygon(quadPts(X(e[1]), Y(e[2]), clock.sec * 6.0, -(L / 5), L, sw, sw));
        if (e[17] > 0) { center(dc, e, dimmed); }
    }

    function center(dc as Dc, e as Array, dimmed as Boolean) as Void {
        var cc = e[18] as Number;
        dc.setColor(dimmed ? dim(cc) : cc, Graphics.COLOR_TRANSPARENT);
        dc.fillCircle(X(e[1]), Y(e[2]), u1(e[17]));
    }

    function handShape(style as Number, len as Number, w as Number) as Array<Number> {
        if (style == 0) { return [-(len / 10), len, w, w]; }
        if (style == 2) { return [-((len * 15) / 100), len, w, 1]; }
        var tip = w / 2;
        return [0, len, w, tip < 1 ? 1 : tip];
    }

    // Same math as render.ts quadPoints().
    function quadPts(cx, cy, deg, r0, r1, w0, w1) as Array {
        var a = Math.toRadians(deg);
        var s = Math.sin(a), c = Math.cos(a);
        var h0 = w0 / 2.0, h1 = w1 / 2.0;
        return [
            [cx + r0 * s - h0 * c, cy - r0 * c - h0 * s],
            [cx + r1 * s - h1 * c, cy - r1 * c - h1 * s],
            [cx + r1 * s + h1 * c, cy - r1 * c + h1 * s],
            [cx + r0 * s + h0 * c, cy - r0 * c + h0 * s]
        ];
    }

    function shape(dc as Dc, kind as Number, x as Number, y as Number, r as Number) as Void {
        if (kind == 0) { dc.fillCircle(x, y, r); return; }
        if (kind == 2) { dc.fillRectangle(x - r, y - r, 2 * r, 2 * r); return; }
        var pts = new [10];
        for (var i = 0; i < 10; i++) {
            var rr = i % 2 == 0 ? r : r * 0.45;
            var a = Math.toRadians(i * 36);
            pts[i] = [x + rr * Math.sin(a), y - rr * Math.cos(a)];
        }
        dc.fillPolygon(pts);
    }

    function rrect(dc as Dc, x, y, w, h, r) as Void {
        if (w <= 0 || h <= 0) { return; }
        if (r > 0) { dc.fillRoundedRectangle(x, y, w, h, r); } else { dc.fillRectangle(x, y, w, h); }
    }

    // Arc from start to end degrees, clockwise from 12 o'clock.
    function arc(dc as Dc, cx, cy, r, start, end, lw as Number, round as Boolean) as Void {
        dc.setPenWidth(lw);
        if (end - start >= 360) { dc.drawCircle(cx, cy, r); return; }
        if (end - start <= 0.01) { return; }
        dc.drawArc(cx, cy, r, Graphics.ARC_CLOCKWISE, 90 - start, 90 - end);
        if (round && lw > 2) {
            var h = lw / 2;
            var a0 = Math.toRadians(start), a1 = Math.toRadians(end);
            dc.fillCircle(cx + r * Math.sin(a0), cy - r * Math.cos(a0), h);
            dc.fillCircle(cx + r * Math.sin(a1), cy - r * Math.cos(a1), h);
        }
    }

    // Text from a bitmap font, vertically centered on y (the font's line box centers on caps).
    function text(dc as Dc, font, x as Number, y as Number, s as String, align as Number) as Void {
        var w = dc.getTextWidthInPixels(s, font);
        var x0 = align == 1 ? x - w / 2 : (align == 2 ? x - w : x);
        var top = y - Graphics.getFontHeight(font) / 2;
        dc.drawText(x0, top, font, s, Graphics.TEXT_JUSTIFY_LEFT);
    }

    function timeText(e as Array) as String {
        var h = is24 ? clock.hour : DialedFormat.hour12(clock.hour);
        var hs = e[11] == 1 ? DialedFormat.pad2(h) : h.toString();
        var s;
        switch (e[9] as Number) {
            case 1: s = hs; break;
            case 2: s = DialedFormat.pad2(clock.min); break;
            case 3: s = DialedFormat.pad2(clock.sec); break;
            case 4: s = clock.hour < 12 ? "AM" : "PM"; break;
            default: s = hs + Design.S[e[10]] + DialedFormat.pad2(clock.min);
        }
        return DialedFormat.applyCase(s, e[12] as Number);
    }

    function dataText(e as Array) as String {
        var field = e[9] as Number;
        var kind = Design.FK[field] as Number;
        var v = vals[field];
        var s = DialedFormat.value(kind, v, e[10] as Number, metric, is24);
        var ui = (kind == DialedFormat.K_DISTANCE ? metric[0] : (kind == DialedFormat.K_ALTITUDE ? metric[2] : metric[1])) ? e[11] : e[12];
        if ((ui as Number) >= 0 && !s.equals("--")) { s = s + Design.S[ui]; }
        var pre = (e[13] as Number) >= 0 ? Design.S[e[13]] : "";
        var suf = (e[14] as Number) >= 0 ? Design.S[e[14]] : "";
        return DialedFormat.applyCase(pre + s + suf, e[15] as Number);
    }
}
