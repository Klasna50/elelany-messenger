"""Temporary: the app and the phone's own bars in the dark, and the emojis at a tap. dark_walk.py <adb> <name>"""
import os
exec(open(os.path.join(os.path.dirname(__file__), "bars_walk.py")).read().split('\nadb("reverse"')[0])


def look(what):
    measure(what)
    picture = Image.open(io.BytesIO(adb("exec-out", "screencap", "-p"))).convert("RGB")
    wide, high = picture.size
    begins = bar()
    at = lambda y: "#%02x%02x%02x" % picture.getpixel((round(wide * 0.012), min(high - 1, max(0, round(y)))))
    say(f"   colours of {what}: bar at the top {at(6)}, page {at(top + 8)} to {at(begins - 8)}, bar at the bottom {at(begins + 10)} to {at(high - 4)}")


def start():
    shell("am", "force-stop", APP)
    if os.path.exists("/tmp/where-4173.json"):
        os.remove("/tmp/where-4173.json")
    shell("am", "start", "-W", "-n", f"{APP}/.MainActivity")


adb("reverse", "tcp:4173", "tcp:4173")
for permission in ("POST_NOTIFICATIONS", "CAMERA", "RECORD_AUDIO"):
    shell("pm", "grant", APP, f"android.permission.{permission}")
shell("settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
shell("settings", "put", "system", "screen_off_timeout", "1800000")
shell("cmd", "uimode", "night", "no")
shell("cmd", "overlay", "enable-exclusive", "--category", "com.android.internal.systemui.navbar.threebutton")
time.sleep(6)
start()
check("starts", wait_for("mira", 120))
time.sleep(5)
settle()
if "ownwindow" in page()["places"]:
    press("closeprofile")
    shell("input", "tap", "20", str(round(top + 600 * page()["ratio"])))
look("1-light")
shell("cmd", "uimode", "night", "yes")
time.sleep(7)
look("2-dark-while-open")
press("mira", 2)
look("3-chat")
press("bubble", 2)
check("the emojis are there at a tap", "reaction" in page()["places"], str(sorted(page()["places"])))
look("4-emojis")
press("reaction", 2)
look("5-reacted")
press("composer", 4)
shot("6-keyboard")
back()
time.sleep(2)
press("smiley", 3)
look("7-picker")
back()
time.sleep(1)
back()
time.sleep(1)
press("tab4", 2)
look("8-settings")
start()
shot("9-just-started")
check("starts in the dark", wait_for("mira", 120))
time.sleep(4)
look("10-started")
press("mira", 2)
press("video", 3)
for _ in range(60):
    if page().get("connection") == "connected": break
    time.sleep(0.5)
time.sleep(3)
look("11-call")
if "endcall" not in page()["places"]:  # the buttons hide by themselves
    width, high = re.findall(r"(\d+)x(\d+)", shell("wm", "size"))[-1]
    shell("input", "tap", str(int(width) // 2), str(int(high) // 2))
    time.sleep(1)
press("endcall", 3)
look("12-after-the-call")
shell("cmd", "uimode", "night", "no")
time.sleep(7)
look("13-light-again")
