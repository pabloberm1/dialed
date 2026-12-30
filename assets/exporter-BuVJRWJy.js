import{D as e,O as t,S as n,T as r,_,g,h,mt as s,n as c,o,s as u,ut as d,w as f,x}from"./index-BwNnyvVN.js";var m={engine:{"DialedApp.mc":`// Dialed engine: one renderer for every face. Generated faces only add Design.mc (the design
// as constants) and resources (bitmap fonts and images). https://github.com/pabloberm1/dialed
import Toybox.Application;
import Toybox.Lang;
import Toybox.WatchUi;

class DialedApp extends Application.AppBase {
    function initialize() {
        AppBase.initialize();
    }

    function getInitialView() as [WatchUi.Views] or [WatchUi.Views, WatchUi.InputDelegates] {
        return [new DialedView()];
    }
}
`,"DialedView.mc":`// The Dialed renderer. Mirrors src/core/render.ts: same coordinate rounding, same draw order,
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
`,"DialedData.mc":`// Reads live data. Field codes match src/core/fields.ts. Every read is guarded: a value the
// watch doesn't have shows as "--" instead of crashing the face.
import Toybox.Activity;
import Toybox.ActivityMonitor;
import Toybox.Complications;
import Toybox.Lang;
import Toybox.SensorHistory;
import Toybox.System;
import Toybox.Time;
import Toybox.UserProfile;
import Toybox.Weather;

module DialedData {
    // Garmin Weather.CONDITION_* (0..53) to Dialed's 9 weather groups.
    const COND = [0, 1, 2, 3, 4, 7, 5, 4, 6, 6, 3, 3, 5, 3, 3, 3, 4, 4, 4, 4, 2, 4, 1, 0, 3, 3, 3, 3, 5, 6,
                  6, 3, 7, 6, 4, 6, 7, 7, 6, 6, 0, 7, 7, 4, 4, 3, 4, 4, 4, 3, 4, 4, 1, 8];

    function comp(t) {
        try {
            var c = Complications.getComplication(new Complications.Id(t));
            return c.value;
        } catch (e) {
            return null;
        }
    }

    function num(v) {
        if (v instanceof Number || v instanceof Float || v instanceof Long || v instanceof Double) { return v; }
        return null;
    }

    function weather() {
        if (!(Toybox has :Weather)) { return null; }
        try { return Weather.getCurrentConditions(); } catch (e) { return null; }
    }

    // Seconds since local midnight of a Moment.
    function secsOfDay(m) {
        if (m == null) { return null; }
        var i = Time.Gregorian.info(m, Time.FORMAT_SHORT);
        return (i.hour as Number) * 3600 + (i.min as Number) * 60 + (i.sec as Number);
    }

    function sun(rise as Boolean) {
        var v = num(comp(rise ? Complications.COMPLICATION_TYPE_SUNRISE : Complications.COMPLICATION_TYPE_SUNSET));
        if (v != null) { return v; }
        var w = weather();
        if (w != null && w.observationLocationPosition != null) {
            try {
                var now = Time.now();
                var m = rise ? Weather.getSunrise(w.observationLocationPosition, now) : Weather.getSunset(w.observationLocationPosition, now);
                return secsOfDay(m);
            } catch (e) { }
        }
        return null;
    }

    function heartRate() {
        var a = Activity.getActivityInfo();
        if (a != null && a.currentHeartRate != null) { return a.currentHeartRate; }
        var v = num(comp(Complications.COMPLICATION_TYPE_HEART_RATE));
        if (v != null) { return v; }
        if (ActivityMonitor has :getHeartRateHistory) {
            var it = ActivityMonitor.getHeartRateHistory(1, true);
            var s = it.next();
            if (s != null && s.heartRate != ActivityMonitor.INVALID_HR_SAMPLE) { return s.heartRate; }
        }
        return null;
    }

    function history(kind as Number) {
        if (!(Toybox has :SensorHistory)) { return null; }
        try {
            var it = null;
            if (kind == 0 && (SensorHistory has :getBodyBatteryHistory)) { it = SensorHistory.getBodyBatteryHistory({:period => 1}); }
            if (kind == 1 && (SensorHistory has :getStressHistory)) { it = SensorHistory.getStressHistory({:period => 1}); }
            if (it != null) {
                var s = it.next();
                if (s != null && s.data != null) { return s.data.toNumber(); }
            }
        } catch (e) { }
        return null;
    }

    // Returns Number, Float, String, an [high, low] Array, or null.
    function read(code as Number) {
        var am = ActivityMonitor.getInfo();
        switch (code) {
            case 1: return heartRate();
            case 2: return am.steps;
            case 3: return am.calories;
            case 4: return (am has :floorsClimbed) ? am.floorsClimbed : null;
            case 5: return (am has :activeMinutesWeek && am.activeMinutesWeek != null) ? am.activeMinutesWeek.total : null;
            case 6: return (am.distance != null) ? am.distance / 100.0 : null; // cm -> m
            case 7: return System.getSystemStats().battery;
            case 8: {
                var st = System.getSystemStats();
                return (st has :batteryInDays) ? st.batteryInDays : null;
            }
            case 9: {
                var v = num(comp(Complications.COMPLICATION_TYPE_BODY_BATTERY));
                return v != null ? v : history(0);
            }
            case 10: {
                var v = num(comp(Complications.COMPLICATION_TYPE_STRESS));
                return v != null ? v : history(1);
            }
            case 11: {
                var w = weather();
                if (w != null && w.temperature != null) { return w.temperature; }
                return num(comp(Complications.COMPLICATION_TYPE_CURRENT_TEMPERATURE));
            }
            case 12: {
                var w = weather();
                if (w != null && w.condition != null) {
                    var c = w.condition as Number;
                    return (c >= 0 && c < COND.size()) ? COND[c] : 8;
                }
                return null;
            }
            case 13: {
                var w = weather();
                if (w != null && w.highTemperature != null && w.lowTemperature != null) { return [w.highTemperature, w.lowTemperature]; }
                return null;
            }
            case 14: return sun(true);
            case 15: return sun(false);
            case 16: return System.getDeviceSettings().notificationCount;
            case 17: return num(comp(Complications.COMPLICATION_TYPE_VO2MAX_RUN));
            case 18: return num(comp(Complications.COMPLICATION_TYPE_RECOVERY_TIME));
            case 19: {
                var v = comp(Complications.COMPLICATION_TYPE_TRAINING_STATUS);
                return (v instanceof String) ? v : null;
            }
            case 20: return num(comp(Complications.COMPLICATION_TYPE_PULSE_OX));
            case 21: return num(comp(Complications.COMPLICATION_TYPE_RESPIRATION_RATE));
            case 22: return num(comp(Complications.COMPLICATION_TYPE_ALTITUDE));
            case 23: return num(comp(Complications.COMPLICATION_TYPE_SEA_LEVEL_PRESSURE));
            case 24: return num(comp(Complications.COMPLICATION_TYPE_WEEKLY_RUN_DISTANCE));
            case 25: return num(comp(Complications.COMPLICATION_TYPE_WEEKLY_BIKE_DISTANCE));
            case 26: return num(comp(Complications.COMPLICATION_TYPE_RACE_PREDICTOR_5K));
            case 27: return num(comp(Complications.COMPLICATION_TYPE_RACE_PREDICTOR_10K));
            case 28: return num(comp(Complications.COMPLICATION_TYPE_RACE_PREDICTOR_HALF_MARATHON));
            case 29: return num(comp(Complications.COMPLICATION_TYPE_RACE_PREDICTOR_MARATHON));
            case 30: return num(comp(Complications.COMPLICATION_TYPE_SOLAR_INPUT));
            case 31: {
                var v = comp(Complications.COMPLICATION_TYPE_CALENDAR_EVENTS);
                return (v instanceof String) ? v : null;
            }
            case 32: {
                var p = UserProfile.getProfile();
                return (p != null) ? p.restingHeartRate : null;
            }
            case 33: {
                var rise = sun(true);
                var set = sun(false);
                if (rise == null || set == null) { return null; }
                var t = System.getClockTime();
                var now = t.hour * 3600 + t.min * 60;
                return (now >= rise && now < set) ? set : rise;
            }
        }
        return null;
    }

    // Goals the watch knows about (step goal etc.). -1 means "use the design's number".
    function deviceGoal(code as Number) {
        var am = ActivityMonitor.getInfo();
        if (code == 2) { return am.stepGoal; }
        if (code == 4) { return (am has :floorsClimbedGoal) ? am.floorsClimbedGoal : null; }
        if (code == 5) { return (am has :activeMinutesWeekGoal) ? am.activeMinutesWeekGoal : null; }
        return null;
    }
}
`,"DialedFormat.mc":`// Text formatting. Mirrors src/core/format.ts exactly (tests/format.test.ts pins the outputs).
import Toybox.Lang;
import Toybox.System;

module DialedFormat {
    const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const WX = ["Clear", "Partly cloudy", "Cloudy", "Rain", "Snow", "Storm", "Fog", "Wind", "--"];

    // Field kinds (src/core/fields.ts FieldKind).
    enum {
        K_INT = 0, K_COUNT = 1, K_PERCENT = 2, K_DISTANCE = 3, K_TEMP = 4, K_TOD = 5, K_DURATION = 6,
        K_STRING = 7, K_ALTITUDE = 8, K_PRESSURE = 9, K_HOURS = 10, K_CONDITION = 11, K_HIGHLOW = 12
    }

    function pad2(n as Number) as String {
        return n < 10 ? "0" + n.toString() : n.toString();
    }

    function applyCase(s as String, c as Number) as String {
        if (c == 1) { return s.toUpper(); }
        if (c == 2) { return s.toLower(); }
        return s;
    }

    // Round half away from zero.
    function roundHalf(x) as Number {
        var f = x.toFloat();
        return f < 0 ? -((-f + 0.5).toNumber()) : (f + 0.5).toNumber();
    }

    function fixed1(x) as String {
        var r = roundHalf(x.toFloat() * 10.0);
        var sign = r < 0 ? "-" : "";
        var a = r < 0 ? -r : r;
        return sign + (a / 10).toString() + "." + (a % 10).toString();
    }

    function hour12(h as Number) as Number {
        var x = h % 12;
        return x == 0 ? 12 : x;
    }

    function commas(n as Number) as String {
        var neg = n < 0;
        var s = (neg ? -n : n).toString();
        var out = "";
        while (s.length() > 3) {
            out = "," + s.substring(s.length() - 3, s.length()) + out;
            s = s.substring(0, s.length() - 3);
        }
        return (neg ? "-" : "") + s + out;
    }

    function count(v, fmt as Number) as String {
        var i = v.toNumber();
        if (fmt == 1 && i >= 1000) {
            return i >= 100000 ? (i / 1000).toString() + "k" : fixed1(i / 1000.0) + "k";
        }
        if (fmt == 2) { return commas(i); }
        return i.toString();
    }

    function timeOfDay(secs, is24 as Boolean) as String {
        var s = secs.toNumber();
        var h = (s / 3600) % 24;
        var m = (s / 60) % 60;
        return is24 ? pad2(h) + ":" + pad2(m) : hour12(h).toString() + ":" + pad2(m);
    }

    function duration(secs) as String {
        var s = secs.toNumber();
        var h = s / 3600;
        var m = (s / 60) % 60;
        var ss = s % 60;
        return h > 0 ? h.toString() + ":" + pad2(m) + ":" + pad2(ss) : m.toString() + ":" + pad2(ss);
    }

    function distance(m, metric as Boolean) as String {
        var v = metric ? m.toFloat() / 1000.0 : m.toFloat() / 1609.344;
        return v >= 100 ? roundHalf(v).toString() : fixed1(v);
    }

    function temp(c, metric as Boolean) as Number {
        return roundHalf(metric ? c.toFloat() : c.toFloat() * 9.0 / 5.0 + 32.0);
    }

    // Unit systems: [distance, temperature, elevation], each true for metric.
    function value(kind as Number, v, fmt as Number, metric as Array<Boolean>, is24 as Boolean) as String {
        if (v == null) { return "--"; }
        if (v instanceof String) { return v.length() == 0 ? "--" : v; }
        if (kind == K_HIGHLOW) {
            if (!(v instanceof Array)) { return "--"; }
            return temp(v[0], metric[1]).toString() + "°/" + temp(v[1], metric[1]).toString() + "°";
        }
        if (v instanceof Array) { return "--"; }
        switch (kind) {
            case K_COUNT: return count(v, fmt);
            case K_DISTANCE: return distance(v, metric[0]);
            case K_TEMP: return temp(v, metric[1]).toString();
            case K_TOD: return timeOfDay(v, is24);
            case K_DURATION: return duration(v);
            case K_HOURS: return ((v.toNumber() + 59) / 60).toString();
            case K_ALTITUDE: return roundHalf(metric[2] ? v.toFloat() : v.toFloat() * 3.28084).toString();
            case K_PRESSURE: return roundHalf(v.toFloat() / 100.0).toString();
            case K_CONDITION: {
                var g = v.toNumber();
                return WX[g < 0 ? 0 : (g > 8 ? 8 : g)];
            }
        }
        return roundHalf(v).toString();
    }

    // Value in display units for color rules (mirrors ruleValue in format.ts).
    function ruleValue(kind as Number, v, metric as Array<Boolean>) {
        if (v == null || v instanceof String) { return null; }
        if (v instanceof Array) { v = v[0]; }
        var f = v.toFloat();
        switch (kind) {
            case K_DISTANCE: return metric[0] ? f / 1000.0 : f / 1609.344;
            case K_HOURS: return f / 60.0;
            case K_TEMP: case K_HIGHLOW: return metric[1] ? f : f * 9.0 / 5.0 + 32.0;
            case K_TOD: return f / 3600.0;
            case K_DURATION: return f / 60.0;
            case K_PRESSURE: return f / 100.0;
            case K_ALTITUDE: return metric[2] ? f : f * 3.28084;
        }
        return f;
    }

    function dateToken(code as Number, info) as String {
        var dow = (info.day_of_week as Number) - 1; // Gregorian: 1 = Sunday
        var mon = (info.month as Number) - 1;
        switch (code) {
            case 0: return info.day.toString();
            case 1: return pad2(info.day as Number);
            case 2: return (DAYS[dow] as String).substring(0, 3);
            case 3: return DAYS[dow];
            case 4: return info.month.toString();
            case 5: return pad2(info.month as Number);
            case 6: return (MONTHS[mon] as String).substring(0, 3);
            case 7: return MONTHS[mon];
            case 8: return pad2((info.year as Number) % 100);
            case 9: return info.year.toString();
        }
        return "";
    }

    function date(parts as Array, info) as String {
        var s = "";
        for (var i = 0; i < parts.size(); i++) {
            var p = parts[i];
            s += (p instanceof String) ? p : dateToken(p as Number, info);
        }
        return s;
    }
}
`},buildSh:`#!/usr/bin/env bash
# Build this Dialed watch face, and copy it to your watch if you like.
#
#   ./build.sh                 build for every watch in manifest.xml
#   ./build.sh fr265           build for one watch
#   ./build.sh --install       build for the plugged-in watch and copy it to GARMIN/APPS
#   ./build.sh fr265 --install
#
# Needs Garmin's Connect IQ SDK (free, but Garmin's license doesn't let us bundle it) and Java.
# Made with Dialed: https://github.com/pabloberm1/dialed
set -euo pipefail
cd "$(dirname "$0")"

APP="__APP__"
PRODUCTS="__PRODUCTS__"
DEVICE=""
INSTALL=0
for a in "$@"; do
  case "$a" in
    --install|-i) INSTALL=1 ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    -*) echo "Unknown option $a"; exit 2 ;;
    *) DEVICE="$a" ;;
  esac
done

if [ -t 1 ]; then B=$'\\033[1m'; G=$'\\033[32m'; R=$'\\033[31m'; Y=$'\\033[33m'; N=$'\\033[0m'; else B=""; G=""; R=""; Y=""; N=""; fi
say()  { echo "\${B}==>\${N} $*"; }
ok()   { echo "\${G}✓\${N} $*"; }
warn() { echo "\${Y}!\${N} $*"; }
die()  { echo; echo "\${R}✗ $1\${N}"; shift; for l in "$@"; do echo "  $l"; done; echo; exit 1; }

# Ctrl-C: stop cleanly, without a half-written .prg that looks finished.
CURRENT=""
trap 'echo; [ -n "$CURRENT" ] && rm -f "$CURRENT"; echo "\${Y:-}!\${N:-} Stopped."; exit 130' INT TERM

OS="$(uname -s)"
case "$OS" in
  Darwin) GARMIN_HOME="$HOME/Library/Application Support/Garmin/ConnectIQ" ;;
  *)      GARMIN_HOME="$HOME/.Garmin/ConnectIQ" ;;
esac

# ---------- Java ----------
find_java() {
  if [ -n "\${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/java" ]; then echo "$JAVA_HOME/bin"; return; fi
  if command -v java >/dev/null 2>&1 && java -version >/dev/null 2>&1; then dirname "$(command -v java)"; return; fi
  for d in /opt/homebrew/opt/openjdk/bin /usr/local/opt/openjdk/bin /opt/homebrew/opt/openjdk@21/bin /usr/lib/jvm/default-java/bin; do
    if [ -x "$d/java" ]; then echo "$d"; return; fi
  done
  if [ "$OS" = Darwin ] && /usr/libexec/java_home >/dev/null 2>&1; then echo "$(/usr/libexec/java_home)/bin"; return; fi
}
JAVA_BIN="$(find_java || true)"
if [ -z "$JAVA_BIN" ]; then
  if [ "$OS" = Darwin ]; then
    die "Java isn't installed (Garmin's compiler needs it)." \\
      "Install it with Homebrew:  brew install openjdk" \\
      "or download it from https://adoptium.net, then run ./build.sh again."
  else
    die "Java isn't installed (Garmin's compiler needs it)." \\
      "Install it:  sudo apt install default-jre   (or your distro's OpenJDK package)"
  fi
fi
export PATH="$JAVA_BIN:$PATH"
JAVA_VERSION="$("$JAVA_BIN/java" -version 2>&1 | sed -n 's/.*version "\\([^"]*\\)".*/\\1/p' | head -n1)"
JAVA_MAJOR="$(echo "$JAVA_VERSION" | sed -e 's/^1\\.//' -e 's/[^0-9].*//')"
if [ -n "$JAVA_MAJOR" ] && [ "$JAVA_MAJOR" -lt 8 ] 2>/dev/null; then
  die "Java $JAVA_VERSION is too old for Garmin's compiler." \\
    "Install a current Java: brew install openjdk (Mac), or https://adoptium.net, then run ./build.sh again." \\
    "If you keep the old one, point JAVA_HOME at the new one."
fi
ok "Java \${JAVA_VERSION:-found}"

# ---------- Connect IQ SDK ----------
find_sdk() {
  for v in "\${CIQ_SDK:-}" "\${CIQ_HOME:-}"; do
    if [ -n "$v" ] && [ -x "$v/bin/monkeyc" ]; then echo "$v"; return; fi
  done
  if [ -f "$GARMIN_HOME/current-sdk.cfg" ]; then
    local p; p="$(head -n1 "$GARMIN_HOME/current-sdk.cfg" | sed 's:/*$::')"
    if [ -x "$p/bin/monkeyc" ]; then echo "$p"; return; fi
  fi
  if [ -d "$GARMIN_HOME/Sdks" ]; then
    local last=""
    for d in "$GARMIN_HOME"/Sdks/*/; do [ -x "$d/bin/monkeyc" ] && last="\${d%/}"; done
    if [ -n "$last" ]; then echo "$last"; return; fi
  fi
  if command -v monkeyc >/dev/null 2>&1; then dirname "$(dirname "$(command -v monkeyc)")"; return; fi
}
SDK="$(find_sdk || true)"
if [ -z "$SDK" ]; then
  die "Garmin's Connect IQ SDK isn't installed." \\
    "1. Download the SDK Manager: https://developer.garmin.com/connect-iq/sdk/" \\
    "2. Open it, sign in with your Garmin account, and download the latest SDK." \\
    "3. In the Devices tab, download your watch (\${PRODUCTS})." \\
    "Then run ./build.sh again. (Or set CIQ_SDK=/path/to/sdk.)"
fi
ok "Connect IQ SDK: $(basename "$SDK")"

# ---------- which watch ----------
model_to_id() {
  case "$1" in
    *"Forerunner 265S"*|*"Forerunner 265s"*) echo fr265s ;;
    *"Forerunner 265"*) echo fr265 ;;
    *"Forerunner 965"*) echo fr965 ;;
    *"Forerunner 165 Music"*) echo fr165m ;;
    *"Forerunner 165"*) echo fr165 ;;
    *"Forerunner 255S Music"*|*"Forerunner 255s Music"*) echo fr255sm ;;
    *"Forerunner 255S"*|*"Forerunner 255s"*) echo fr255s ;;
    *"Forerunner 255 Music"*) echo fr255m ;;
    *"Forerunner 255"*) echo fr255 ;;
    *"Forerunner 955"*) echo fr955 ;;
    *"epix Pro"*"42"*) echo epix2pro42mm ;;
    *"epix Pro"*"47"*) echo epix2pro47mm ;;
    *"epix Pro"*"51"*) echo epix2pro51mm ;;
    *"epix"*) echo epix2 ;;
    *"fenix 7X Pro"*|*"fēnix 7X Pro"*) echo fenix7xpro ;;
    *"fenix 7S Pro"*|*"fēnix 7S Pro"*) echo fenix7spro ;;
    *"fenix 7 Pro"*|*"fēnix 7 Pro"*) echo fenix7pro ;;
    *"fenix 7X"*|*"fēnix 7X"*) echo fenix7x ;;
    *"fenix 7S"*|*"fēnix 7S"*) echo fenix7s ;;
    *"fenix 7"*|*"fēnix 7"*) echo fenix7 ;;
    *"Venu 3S"*) echo venu3s ;;
    *"Venu 3"*) echo venu3 ;;
    *"vivoactive 5"*|*"vívoactive 5"*) echo vivoactive5 ;;
    *"MARQ"*) echo marq2 ;;
    *"Mach 2"*) echo d2mach2 ;;
    *"Mach 1"*) echo d2mach1 ;;
  esac
}

mtp_model() {
  command -v mtp-detect >/dev/null 2>&1 || return 0
  LANG=en_US.UTF-8 mtp-detect 2>/dev/null | sed -n 's/^ *Model: *//p' | head -n1
}

if [ "$INSTALL" = 1 ] && [ -z "$DEVICE" ]; then
  set -- $PRODUCTS
  if [ "$#" = 1 ]; then DEVICE="$1"; else
    MODEL="$(mtp_model)"
    if [ -n "$MODEL" ]; then DEVICE="$(model_to_id "$MODEL")"; [ -n "$DEVICE" ] && ok "Found $MODEL ($DEVICE)"; fi
    [ -z "$DEVICE" ] && die "Which watch? Run ./build.sh <device> --install with one of: $PRODUCTS"
  fi
fi
TARGETS=""
MISSING=""
for d in \${DEVICE:-$PRODUCTS}; do
  case " $PRODUCTS " in *" $d "*) ;; *) die "$d isn't in this face's manifest.xml." "Built for: $PRODUCTS" "Export again from Dialed with $d ticked, or add <iq:product id=\\"$d\\"/> to manifest.xml." ;; esac
  if [ ! -d "$GARMIN_HOME/Devices/$d" ]; then
    # One watch's files missing shouldn't stop the others; asked for by name, it should.
    [ -n "$DEVICE" ] && die "The SDK doesn't have the $d device files yet." \\
      "Open the Connect IQ SDK Manager, go to Devices, and download $d. Then run ./build.sh again."
    warn "Skipping $d: the SDK doesn't have its device files. Download $d in the SDK Manager's Devices tab to build it."
    MISSING="$MISSING $d"
  else
    TARGETS="$TARGETS $d"
  fi
done
[ -n "$TARGETS" ] || die "The SDK doesn't have the device files for any of this face's watches ($PRODUCTS)." \\
  "Open the Connect IQ SDK Manager, go to Devices, and download your watch. Then run ./build.sh again."

# ---------- developer key ----------
KEY="\${DIALED_KEY:-$HOME/.dialed/developer_key.der}"
if [ ! -f "$KEY" ]; then
  command -v openssl >/dev/null 2>&1 || die "openssl is needed to make a developer key." "Install OpenSSL, or set DIALED_KEY to an existing Connect IQ developer key (.der)."
  mkdir -p "$(dirname "$KEY")"
  openssl genrsa -out "\${KEY%.der}.pem" 4096 >/dev/null 2>&1
  openssl pkcs8 -topk8 -inform PEM -outform DER -in "\${KEY%.der}.pem" -out "$KEY" -nocrypt
  chmod 600 "$KEY" "\${KEY%.der}.pem"
  ok "Made a developer key at $KEY (keep it: updates to this face must be signed with the same key)"
fi

# ---------- build ----------
mkdir -p bin
BUILT=""
FAILED=""
for d in $TARGETS; do
  OUT="bin/$APP-$d.prg"
  say "Building $OUT"
  rm -f "$OUT"
  CURRENT="$OUT"
  "$SDK/bin/monkeyc" -d "$d" -f monkey.jungle -o "$OUT" -y "$KEY" -r || true
  CURRENT=""
  if [ -f "$OUT" ]; then
    ok "Built $OUT ($(wc -c < "$OUT" | tr -d ' ') bytes)"
    BUILT="$OUT"
  else
    warn "The build for $d failed (see the messages above)."
    FAILED="$FAILED $d"
  fi
done
if [ -n "$FAILED" ]; then
  die "Couldn't build:$FAILED" "Java $JAVA_VERSION, SDK $(basename "$SDK")." \\
    "Please open an issue with the messages above: https://github.com/pabloberm1/dialed/issues"
fi
[ -z "$MISSING" ] || warn "Not built (no device files in the SDK):$MISSING"

[ "$INSTALL" = 1 ] || { echo; echo "Next: ./build.sh \${DEVICE:-<device>} --install with your watch plugged in, or see INSTALL.md."; exit 0; }

# ---------- install ----------
PRG="$BUILT"
NAME="$(basename "$PRG")"
# Older watches and some Linux setups mount as a drive.
for v in /Volumes/GARMIN /media/"$USER"/GARMIN /run/media/"$USER"/GARMIN; do
  if [ -d "$v/GARMIN/APPS" ]; then
    cp "$PRG" "$v/GARMIN/APPS/$NAME"
    ok "Copied to $v/GARMIN/APPS/$NAME. Eject the watch, then pick the face on the watch."
    exit 0
  fi
done
for g in /run/user/"$(id -u)"/gvfs/mtp:*/; do
  for s in "$g"*/GARMIN/Apps "$g"*/GARMIN/APPS; do
    if [ -d "$s" ]; then cp "$PRG" "$s/$NAME"; ok "Copied to $s/$NAME. Unplug, then pick the face on the watch."; exit 0; fi
  done
done

manual() {
  if [ "$OS" = Darwin ]; then
    die "$1" \\
      "Copy it by hand instead (see INSTALL.md):" \\
      "1. Quit Garmin Express if it's open (it holds on to the watch)." \\
      "2. Open OpenMTP (free: https://openmtp.ganeshrvel.com), pick the watch on the right." \\
      "3. Drag $PRG into GARMIN/APPS. Unplug, then pick the face on the watch." \\
      "Or install libmtp (brew install libmtp) and run ./build.sh --install again."
  else
    die "$1" "Copy $PRG into GARMIN/APPS on the watch with your file manager (see INSTALL.md)," "or install libmtp (sudo apt install mtp-tools) and run ./build.sh --install again."
  fi
}

command -v mtp-sendfile >/dev/null 2>&1 || manual "The watch isn't mounted as a drive, and libmtp isn't installed."
MODEL="$(mtp_model)"
[ -n "$MODEL" ] || manual "No watch found over USB. Plug it in (data cable) and unlock it."
say "Copying to $MODEL over MTP"
if LANG=en_US.UTF-8 mtp-sendfile "$PRG" "/GARMIN/APPS/$NAME" >/tmp/dialed-mtp.log 2>&1; then
  ok "Installed $NAME on $MODEL. Unplug the watch, then pick the face: hold UP (or the screen) on the watch face > Watch Face."
else
  cat /tmp/dialed-mtp.log | tail -n 5
  manual "Copying over MTP failed."
fi
`,buildPs1:`# Build this Dialed watch face on Windows.
#
#   .\\build.ps1             build for every watch in manifest.xml
#   .\\build.ps1 fr265       build for one watch
#
# If Windows says running scripts is disabled, run it this way instead (nothing to change system-wide):
#   powershell -ExecutionPolicy Bypass -File .\\build.ps1 fr265
#
# Then copy bin\\<name>-<device>.prg to the watch's GARMIN\\APPS folder in File Explorer (see INSTALL.md).
# Needs Garmin's Connect IQ SDK (free, but Garmin's license doesn't let us bundle it) and Java.
# Made with Dialed: https://github.com/pabloberm1/dialed
param([string]$Device = "")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$App = "__APP__"
$Products = "__PRODUCTS__".Split(" ")

function Fail($msg, [string[]]$lines) {
  Write-Host ""
  Write-Host "X $msg" -ForegroundColor Red
  foreach ($l in $lines) { Write-Host "  $l" }
  Write-Host ""
  exit 1
}

# Java
$java = Get-Command java -ErrorAction SilentlyContinue
if (-not $java -and $env:JAVA_HOME) { $env:Path = "$env:JAVA_HOME\\bin;$env:Path"; $java = Get-Command java -ErrorAction SilentlyContinue }
if (-not $java) {
  Fail "Java isn't installed (Garmin's compiler needs it)." @("Install it from https://adoptium.net (Temurin), then run .\\build.ps1 again.")
}
# Through cmd: Windows PowerShell 5.1 turns a native program's stderr into errors when ErrorActionPreference is Stop.
$javaVersion = ""
$verLine = (cmd /c "java -version 2>&1" | Select-Object -First 1) -as [string]
if ($verLine -match 'version "([^"]+)"') { $javaVersion = $Matches[1] }
$javaMajor = 0
if ($javaVersion -match '^1\\.(\\d+)') { $javaMajor = [int]$Matches[1] } elseif ($javaVersion -match '^(\\d+)') { $javaMajor = [int]$Matches[1] }
if ($javaMajor -gt 0 -and $javaMajor -lt 8) {
  Fail "Java $javaVersion is too old for Garmin's compiler." @("Install a current Java from https://adoptium.net (Temurin), then run .\\build.ps1 again.")
}
Write-Host "OK Java $javaVersion" -ForegroundColor Green

# Connect IQ SDK
$garmin = Join-Path $env:APPDATA "Garmin\\ConnectIQ"
$sdk = $env:CIQ_SDK
if (-not $sdk -or -not (Test-Path "$sdk\\bin\\monkeyc.bat")) {
  $cfg = Join-Path $garmin "current-sdk.cfg"
  if (Test-Path $cfg) { $sdk = (Get-Content $cfg -TotalCount 1).Trim().TrimEnd("\\", "/") }
}
if (-not $sdk -or -not (Test-Path "$sdk\\bin\\monkeyc.bat")) {
  $found = Get-ChildItem (Join-Path $garmin "Sdks") -Directory -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
  if ($found) { $sdk = $found.FullName }
}
if (-not $sdk -or -not (Test-Path "$sdk\\bin\\monkeyc.bat")) {
  Fail "Garmin's Connect IQ SDK isn't installed." @(
    "1. Download the SDK Manager: https://developer.garmin.com/connect-iq/sdk/",
    "2. Open it, sign in with your Garmin account, and download the latest SDK.",
    "3. In the Devices tab, download your watch ($($Products -join ', ')).",
    "Then run .\\build.ps1 again. (Or set \`$env:CIQ_SDK to the SDK folder.)")
}
Write-Host "OK Connect IQ SDK: $(Split-Path $sdk -Leaf)" -ForegroundColor Green

$wanted = if ($Device) { @($Device) } else { $Products }
$targets = @()
$missing = @()
foreach ($d in $wanted) {
  if ($Products -notcontains $d) { Fail "$d isn't in this face's manifest.xml." @("Built for: $($Products -join ', ')") }
  if (-not (Test-Path -LiteralPath (Join-Path $garmin "Devices\\$d"))) {
    # One watch's files missing shouldn't stop the others; asked for by name, it should.
    if ($Device) { Fail "The SDK doesn't have the $d device files yet." @("Open the Connect IQ SDK Manager, go to Devices, and download $d.") }
    Write-Host "! Skipping \${d}: the SDK doesn't have its device files. Download $d in the SDK Manager's Devices tab to build it." -ForegroundColor Yellow
    $missing += $d
  } else { $targets += $d }
}
if ($targets.Count -eq 0) {
  Fail "The SDK doesn't have the device files for any of this face's watches ($($Products -join ', '))." @("Open the Connect IQ SDK Manager, go to Devices, and download your watch.")
}

# Developer key
$key = if ($env:DIALED_KEY) { $env:DIALED_KEY } else { Join-Path $HOME ".dialed\\developer_key.der" }
if (-not (Test-Path -LiteralPath $key)) {
  $openssl = Get-Command openssl -ErrorAction SilentlyContinue
  if (-not $openssl) {
    Fail "No developer key yet, and OpenSSL isn't installed to make one." @(
      "Easiest: in VS Code with the Monkey C extension, run 'Monkey C: Generate a Developer Key',",
      "then set \`$env:DIALED_KEY to that .der file and run .\\build.ps1 again.",
      "Or install OpenSSL (it comes with Git for Windows) and run again.")
  }
  New-Item -ItemType Directory -Force (Split-Path $key) | Out-Null
  $pem = $key -replace "\\.der$", ".pem"
  $ErrorActionPreference = "Continue"
  & openssl genrsa -out $pem 4096 2>$null
  & openssl pkcs8 -topk8 -inform PEM -outform DER -in $pem -out $key -nocrypt
  $ErrorActionPreference = "Stop"
  if (-not (Test-Path -LiteralPath $key)) { Fail "Couldn't make a developer key with OpenSSL." @("Set \`$env:DIALED_KEY to an existing Connect IQ developer key (.der) and run again.") }
  Write-Host "OK Made a developer key at $key (keep it: updates must be signed with the same key)" -ForegroundColor Green
}

New-Item -ItemType Directory -Force bin | Out-Null
$failed = @()
foreach ($d in $targets) {
  $out = "bin\\$App-$d.prg"
  Write-Host "==> Building $out"
  Remove-Item -LiteralPath $out -ErrorAction SilentlyContinue
  $ErrorActionPreference = "Continue"
  try {
    & "$sdk\\bin\\monkeyc.bat" -d $d -f monkey.jungle -o $out -y "$key" -r
  } finally {
    # Ctrl-C lands here too: don't leave a half-written .prg that looks finished.
    $ErrorActionPreference = "Stop"
    if ($LASTEXITCODE -ne 0) { Remove-Item -LiteralPath $out -ErrorAction SilentlyContinue }
  }
  if (Test-Path -LiteralPath $out) { Write-Host "OK Built $out" -ForegroundColor Green }
  else { Write-Host "! The build for $d failed (see the messages above)." -ForegroundColor Yellow; $failed += $d }
}
if ($failed.Count -gt 0) {
  Fail "Couldn't build: $($failed -join ', ')" @("Java $javaVersion, SDK $(Split-Path $sdk -Leaf).", "Please open an issue with the messages above: https://github.com/pabloberm1/dialed/issues")
}
if ($missing.Count -gt 0) { Write-Host "! Not built (no device files in the SDK): $($missing -join ', ')" -ForegroundColor Yellow }
Write-Host ""
Write-Host "Next: plug in the watch, open it in File Explorer (This PC > your watch > Internal Storage > GARMIN > APPS)"
Write-Host "and copy the .prg from the bin folder there. Unplug, then pick the face on the watch."
`,installMd:`# Install "__NAME__" on your watch

This folder is a complete Connect IQ project made with [Dialed](https://github.com/pabloberm1/dialed).
It's yours: read it, change it, keep it in git. Built for: __PRODUCTS__.

**Easiest:** [Dialed Helper](https://github.com/pabloberm1/dialed/blob/main/docs/helper.md) installs faces from
Dialed in one click (Export › Install on my watch). The steps below are the do-it-yourself way.

## 1. One-time setup (about 10 minutes)

Garmin's compiler is free but Garmin's license doesn't allow anyone to bundle it, so you install it once:

1. **Java.** Mac: \`brew install openjdk\` (or [Temurin](https://adoptium.net)). Windows/Linux: [Temurin](https://adoptium.net).
2. **Connect IQ SDK Manager**: download it from <https://developer.garmin.com/connect-iq/sdk/>, open it, sign in
   with your Garmin account, and download the latest SDK.
3. In the SDK Manager's **Devices** tab, download your watch.

A developer key (it signs the face) is made for you on the first build, in \`~/.dialed/developer_key.der\`.
Keep it: future versions of the same face must be signed with the same key.

## 2. Build

Mac / Linux, in this folder:

\`\`\`bash
./build.sh                # every watch listed above
./build.sh fr265          # just one
\`\`\`

Windows (PowerShell):

\`\`\`powershell
.\\build.ps1 fr265
\`\`\`

If Windows says running scripts is disabled on this system, run it this way instead (it changes nothing system-wide):

\`\`\`powershell
powershell -ExecutionPolicy Bypass -File .\\build.ps1 fr265
\`\`\`

The face lands in \`bin/__APP__-<device>.prg\`.

## 3. Put it on the watch

### Mac, the one-command way

\`\`\`bash
brew install libmtp       # once
./build.sh --install      # builds for the plugged-in watch and copies it over
\`\`\`

Quit Garmin Express first if it's open: only one app can talk to the watch at a time.

### Mac, by hand with OpenMTP

Newer Garmins (Forerunner 265/965, fēnix 7, epix…) don't show up in Finder: they use MTP, like Android phones.

1. Install [OpenMTP](https://openmtp.ganeshrvel.com) (free). Quit Garmin Express.
2. Plug the watch in with its data cable. In OpenMTP, the watch is on the right.
3. Open \`GARMIN\` > \`APPS\`, and drag \`bin/__APP__-<device>.prg\` into it.
4. Unplug the watch.

### Windows

1. Plug the watch in. Open File Explorer > This PC > your watch > Internal Storage > \`GARMIN\` > \`APPS\`.
2. Copy \`bin\\__APP__-<device>.prg\` into it. Unplug.

### Linux

\`./build.sh --install\` copies it if the watch is mounted (GNOME/KDE do this) or if \`mtp-tools\` is installed.

## 4. Pick the face

On the watch, hold **UP** (or touch and hold the face) > **Watch Face**, scroll to "__NAME__" and select it.

Notes:

- Faces copied over USB ("sideloaded") don't show settings in Garmin Connect: the design is baked in.
  To change it, edit it in Dialed, export again and copy the new \`.prg\` over the old one.
- To remove it, delete the \`.prg\` from \`GARMIN/APPS\`, or remove it from the watch's face list.
- Something not right? Open an issue: <https://github.com/pabloberm1/dialed/issues>
`};async function l(e,t){let n=await x(e,t,m),r={};for(let[e,t]of Object.entries(n)){let n=typeof t==`string`?o(t):t;r[e]=e.endsWith(`.sh`)?[n,{os:3,attrs:33261<<16}]:n}return{name:`${f(e.name)}-garmin.zip`,zip:u(r,{level:6})}}async function a(e,t){let{name:n,zip:r}=await l(e,t);return c(n,new Blob([r],{type:`application/zip`})),{name:n,bytes:r.length}}async function i(e,r){let _=r.size,g=r.display===`mip`,h=new Map;e.bg.image&&h.set(`__bg`,await n(e.bg.image,_,_,g,e.bg.imageDim??0));for(let r of e.elements)r.type===`image`&&r.src&&h.set(r.id,await n(r.src,t(r.w,_),t(r.h,_),g));return h}async function v(t,n,s={}){let c=document.createElement(`canvas`);c.width=c.height=n.size;let o=c.getContext(`2d`,{willReadFrequently:!0}),u=await i(t,n),f=_(s.time??h,s.is24??!0,s.metric??!0);return await r(g,()=>!e(o,t,{device:n,env:f,samples:s.samples??d(),lowPower:!!s.aod,atlases:g,images:u}).missing,200),c}async function y(e,t,n){let r=s(t),_=await v(e,r,{samples:n}),g=1600,h=1200,o=document.createElement(`canvas`);o.width=g,o.height=h;let u=o.getContext(`2d`),d=u.createRadialGradient(g/2,h*.45,50,g/2,h*.45,g*.75);d.addColorStop(0,`#1b1b21`),d.addColorStop(1,`#060607`),u.fillStyle=d,u.fillRect(0,0,g,h),function(e,t,n,r,_){let g=e=>t+(e-500)*.86,h=e=>n+(e-500)*.86,s=e.createLinearGradient(0,h(-20),0,h(1020));s.addColorStop(0,`#141417`),s.addColorStop(.5,`#1d1d22`),s.addColorStop(1,`#141417`),e.fillStyle=s,b(e,g(318),h(-140),313.04,326.8,34.4),b(e,g(318),h(760),313.04,326.8,34.4);let c=_.buttons===4?[[1,-40],[1,40]]:[[-1,-48],[-1,0],[-1,48],[1,-40],[1,40]];e.fillStyle=`#2b2b31`;for(let[t,n]of c){let r=n*Math.PI/180;e.save(),e.translate(g(500+t*432*Math.cos(r)),h(500+432*Math.sin(r))),e.rotate(t*n*Math.PI/180),b(e,-22*.86,-24.08,44*.86,48.16,12.04),e.restore()}let o=_.family===`fenix`||_.family===`marq`,u=e.createRadialGradient(g(380),h(300),0,g(380),h(300),688);u.addColorStop(0,o?`#5a5a62`:`#3a3a41`),u.addColorStop(.55,o?`#2e2e33`:`#222227`),u.addColorStop(1,`#111114`),p(e,t,n,378.4,u);let d=e.createLinearGradient(g(100),h(100),g(900),h(900));d.addColorStop(0,`#2a2a30`),d.addColorStop(1,`#0c0c0e`),p(e,t,n,347.44,d),p(e,t,n,297.56,`#000`)}(u,800,560,860,r);let x=283.8;u.save(),u.beginPath(),u.arc(800,560,x,0,Math.PI*2),u.clip(),u.imageSmoothingEnabled=r.display!==`mip`,u.imageSmoothingQuality=`high`,u.drawImage(_,516.2,276.2,x*2,x*2),u.restore();let m=u.createLinearGradient(516.2,276.2,1083.8,843.8);m.addColorStop(0,`rgba(255,255,255,0.07)`),m.addColorStop(.45,`rgba(255,255,255,0)`),u.fillStyle=m,u.beginPath(),u.arc(800,560,x,0,Math.PI*2),u.fill(),u.fillStyle=`#ededf0`,u.textAlign=`left`,u.font=`600 44px "Dialed Display", -apple-system, sans-serif`,u.fillText(e.name,72,1108),u.fillStyle=`#8b8b95`,u.font=`26px -apple-system, sans-serif`,u.fillText(`${r.name}${e.author?` · by `+e.author:``}`,72,1148),u.textAlign=`right`,u.fillStyle=`#d4ff3a`,u.font=`600 34px "Dialed Display", -apple-system, sans-serif`,u.fillText(`Dialed`,1528,1108),u.fillStyle=`#8b8b95`,u.font=`24px -apple-system, sans-serif`,u.fillText(`Free, open-source Garmin faces`,1528,1148);let l=await new Promise(e=>o.toBlob(t=>e(t),`image/png`));c(`${f(e.name)}-${r.id}.png`,l)}function b(e,t,n,r,_,g){e.beginPath(),e.roundRect(t,n,r,_,g),e.fill()}function p(e,t,n,r,_){e.fillStyle=_,e.beginPath(),e.arc(t,n,r,0,Math.PI*2),e.fill()}export{y as exportMockup,a as n,v as r,l as t};