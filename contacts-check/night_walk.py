"""Temporary: does the app turn dark with the phone and by its own setting, on Android 10 too? night_walk.py <adb> <name>"""
import os
exec(open(os.path.join(os.path.dirname(__file__), "dark_walk.py")).read().split('\nadb("reverse"')[0])


def wrote(when):
    """What the app itself wrote down about light and dark, see look_log.py."""
    for line in shell("logcat", "-d", "-v", "time", "-s", "LOOK:I").splitlines():
        if "LOOK" in line: say(f"   {when}: {line[6:18]} {line.split('): ', 1)[-1]}")
    shell("logcat", "-c")


def there():
    """The page has answered and the app is still in front. Google's services restart once on a brand-new phone and take
    the apps that use them along: then what Android says about it, and one more start."""
    came = wait_for("mira", 120)
    time.sleep(4)
    if APP not in front():
        why = re.findall(r"reason=[^\n]*|description=[^\n]*", shell("dumpsys", "activity", "exit-info", APP))
        say(f"   the app is gone, {front()} is in front: {' / '.join(why[:4])[:400]}")
        start()
        came = wait_for("mira", 120)
        time.sleep(4)
    check("starts", came and APP in front())


def told():
    setup, saved = (shell("settings", "get", "secure", what) for what in ("user_setup_complete", "ui_night_mode"))
    now = re.findall(r"[^\n]*Global ?Config[^\n]*", shell("dumpsys", "activity", "activities") + shell("dumpsys", "window"))[:1]
    dark = bool(now and re.search(r"\snight\b", now[0]))
    say(f"   the phone is {'DARK' if dark else 'light'}, says {shell('cmd', 'uimode', 'night')!r}, set up {setup}, saved {saved}, {now}")
    return dark


def ready():
    adb("reverse", "tcp:4173", "tcp:4173")
    for permission in ("POST_NOTIFICATIONS", "CAMERA", "RECORD_AUDIO"):
        shell("pm", "grant", APP, f"android.permission.{permission}")
    shell("settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
    shell("settings", "put", "system", "screen_off_timeout", "1800000")
    shell("cmd", "overlay", "enable-exclusive", "--category", "com.android.internal.systemui.navbar.threebutton")
    time.sleep(6)
    start()
    there()
    time.sleep(1)



def again():
    """Starts Android anew without starting the phone. A brand-new Android 10 only lets its colours be changed after that."""
    adb("root")
    time.sleep(5)
    adb("wait-for-device")
    shell("settings", "put", "secure", "user_setup_complete", "1")
    shell("settings", "put", "global", "device_provisioned", "1")
    time.sleep(4)
    shell("stop")
    time.sleep(3)
    shell("setprop", "sys.boot_completed", "0")
    shell("start")
    for _ in range(120):
        if shell("getprop", "sys.boot_completed") == "1": break
        time.sleep(1)
    time.sleep(12)
    shell("input", "keyevent", "82")
    shell("wm", "dismiss-keyguard")


def turn(dark):
    say(f"asks for {dark}: " + shell("cmd", "uimode", "night", dark))
    time.sleep(6)
    if told() != (dark == "yes"):
        say("the phone itself does not: " + " / ".join(re.findall(r"[^\n]*(?:Night mode|UiModeManager)[^\n]*", shell("logcat", "-d")))[-700:])


if sdk < 30:
    again()
ready()
settle()
if "ownwindow" in page()["places"]:
    press("closeprofile")
    shell("input", "tap", "20", str(round(top + 600 * page()["ratio"])))
turn("yes")
look("1-phone-dark")
press("mira", 2)
check("the chat is there", wait_for("bubble", 20))
press("bubble", 2)
look("2-emojis")
press("composer", 4)
shot("3-keyboard")
back()
time.sleep(1)
press("back", 2)
turn("no")
look("4-phone-light")
press("tab4", 3)
press("setappearance", 2)
press("appdark", 3)
look("5-app-dark")
wrote("5-app-dark")
back()
time.sleep(1)
back()
time.sleep(1)
look("6-app-dark-list")
start()
shot("7-just-started")
there()
look("8-started")
wrote("8-started")
press("mira", 2)
check("the chat is there", wait_for("composer", 20))
press("composer", 4)
shot("9-keyboard")
back()
time.sleep(1)
press("back", 2)
press("tab4", 3)
press("setappearance", 2)
press("appauto", 3)
look("10-automatic-again")
wrote("10-automatic-again")
turn("yes")
look("11-follows-the-phone")
wrote("11-follows-the-phone")
press("applight", 3)
look("12-app-light")
start()
shot("13-just-started")
there()
look("14-started-light")
wrote("14-started-light")
press("tab4", 3)
press("setappearance", 2)
press("appauto", 3)
look("15-automatic-on-dark")
wrote("15-automatic-on-dark")
turn("no")
look("16-both-light")
wrote("16-both-light")
