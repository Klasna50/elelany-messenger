"""Temporary: does the message box jump when the keyboard comes and goes, and when the emojis take its place? keys_walk.py <adb> <name>"""
import os
exec(open(os.path.join(os.path.dirname(__file__), "contacts_walk.py")).read().split('\nadb("reverse"')[0])

adb("reverse", "tcp:4173", "tcp:4173")
for permission in ("POST_NOTIFICATIONS", "CAMERA", "RECORD_AUDIO"):
    shell("pm", "grant", APP, f"android.permission.{permission}")
shell("settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
shell("settings", "put", "system", "screen_off_timeout", "1800000")
shell("cmd", "overlay", "enable-exclusive", "--category", "com.android.internal.systemui.navbar.threebutton")
time.sleep(6)
shell("am", "force-stop", APP)
shell("am", "start", "-W", "-n", f"{APP}/.MainActivity")
check("starts", wait_for("mira", 120))
time.sleep(5)
settle()
if "ownwindow" in page()["places"]:
    press("closeprofile")
    shell("input", "tap", "20", str(round(top + 600 * page()["ratio"])))
press("mira", 3)
for n in range(5):
    say(f"opens, {n + 1}")
    press("composer", 3)
    say(f"closes, {n + 1}")
    back()
    time.sleep(2)
shot("keys")
for n in range(4):  # a new start each time: is the menu bar at its place at once?
    shell("am", "force-stop", APP)
    shell("am", "start", "-W", "-n", f"{APP}/.MainActivity")
    time.sleep(9)
shot("started")
