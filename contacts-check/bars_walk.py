"""Temporary: does anything of the app lie under the phone's own buttons at the bottom? bars_walk.py <adb> <name>"""
import os
# The helpers of the other walk, without the walk itself.
exec(open(os.path.join(os.path.dirname(__file__), "contacts_walk.py")).read().split('\nadb("reverse"')[0])
sdk = int(shell("getprop", "ro.build.version.sdk"))


def bar():
    """Where the phone's own bar at the bottom begins, in pixels of the screen."""
    text = shell("dumpsys", "window")
    if sdk < 30:  # what it leaves to the apps
        found = [("0", bottom) for bottom in re.findall(r"mStable=\[\d+,\d+\]\[\d+,(\d+)\]", text)]
        if not found:
            say("   no bar found: " + " / ".join(line.strip() for line in text.split("\n") if "table" in line)[:600])
        return min((int(f[1]) for f in found), default=0)
    found = re.findall(r"type=(?:ITYPE_NAVIGATION_BAR|navigationBars),? (?:.*?)frame=\[(\d+),(\d+)\]\[(\d+),(\d+)\]", text)
    return min((int(f[1]) for f in found if int(f[3]) > int(f[1])), default=0)


def measure(what, wide=300):
    fresh()
    time.sleep(1)
    n, r, begins = page()["bars"], page()["ratio"], bar()
    high = int(re.findall(r"(\d+)x(\d+)", shell("wm", "size"))[-1][1])
    say(f"   {what}: web view {n['web']}, page {n['inner']} from {top / r:.0f} of {high / r:.0f}, room named {n['safe']}, taken {n.get('room')}, the phone's bar from {begins / r:.0f}, things end at {n['edges']}")
    for name, end in n["edges"].items():
        if name == "settings" and n.get("left", -1) > 1:
            continue  # a long page may reach under the bar, only its end may not (settings_walk.py)
        check(f"{what}: {name} above the phone's bar", top + end * r <= begins + 2, f"{(top + end * r - begins) / r:.0f} px under it")
    shot(what, wide)


adb("reverse", "tcp:4173", "tcp:4173")
for permission in ("POST_NOTIFICATIONS", "CAMERA", "RECORD_AUDIO"):
    shell("pm", "grant", APP, f"android.permission.{permission}")
shell("settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
shell("settings", "put", "system", "screen_off_timeout", "1800000")
for how, overlay in (("buttons", "threebutton"), ("line", "gestural")):
    say(f"=== {how}")
    shell("cmd", "overlay", "enable-exclusive", "--category", f"com.android.internal.systemui.navbar.{overlay}")
    time.sleep(6)
    if how == "line":
        measure("line-0-changed-while-open")
    shell("am", "force-stop", APP)
    if os.path.exists("/tmp/where-4173.json"):
        os.remove("/tmp/where-4173.json")
    shell("am", "start", "-W", "-n", f"{APP}/.MainActivity")
    check("starts", wait_for("mira", 120))
    time.sleep(5)
    settle()
    if "ownwindow" in page()["places"]:
        press("closeprofile")
        shell("input", "tap", "20", str(round(top + 600 * page()["ratio"])))
    measure(f"{how}-1-list")
    press("tab4", 2)
    measure(f"{how}-2-settings")
    press("messages")
    press("mira", 2)
    measure(f"{how}-3-chat")
    press("composer", 4)
    shot(f"{how}-4-keyboard")
    back()
    time.sleep(2)
    measure(f"{how}-5-keyboard-closed")
    press("smiley", 3)
    measure(f"{how}-6-picker")
    back()
    time.sleep(1)
    shell("input", "keyevent", "3")
    time.sleep(14)
    shell("am", "start", "-n", f"{APP}/.MainActivity")
    time.sleep(3)
    measure(f"{how}-7-came-back")
    if how == "buttons":
        press("video", 3)
        for _ in range(60):
            if page().get("connection") == "connected": break
            time.sleep(0.5)
        time.sleep(3)
        measure(f"{how}-8-call")
        shell("input", "keyevent", "3")
        time.sleep(6)
        shot(f"{how}-9-small-window")
        shell("am", "start", "-n", f"{APP}/.MainActivity")
        time.sleep(4)
        measure(f"{how}-10-call-again")
        if "endcall" not in page()["places"]:  # they hide by themselves
            width, high = re.findall(r"(\d+)x(\d+)", shell("wm", "size"))[-1]
            shell("input", "tap", str(int(width) // 2), str(int(high) // 2))
            time.sleep(1)
        press("endcall", 3)
        measure(f"{how}-11-after-the-call")
    back()
    time.sleep(1)
    measure(f"{how}-12-list-again")
