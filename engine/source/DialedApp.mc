// Dialed engine: one renderer for every face. Generated faces only add Design.mc (the design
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
