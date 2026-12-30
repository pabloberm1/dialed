// Reads live data. Field codes match src/core/fields.ts. Every read is guarded: a value the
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
