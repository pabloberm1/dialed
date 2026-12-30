// Text formatting. Mirrors src/core/format.ts exactly (tests/format.test.ts pins the outputs).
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
