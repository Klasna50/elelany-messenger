"""Temporary: the new settings on a simulated Android phone, every page to its end. settings_walk.py <adb> <name>"""
import os
exec(open(os.path.join(os.path.dirname(__file__), "dark_walk.py")).read().split('\nadb("reverse"')[0])

PAGES = [("setprofile", "Profile"), ("setaccount", "Account"), ("setprivacy", "Privacy"), ("setappearance", "Appearance"),
         ("setchats", "Chats"), ("setnotifications", "Notifications"), ("setlanguage", "Language"), ("setapp", "App and updates")]


def pull():
    """Moves the settings up by a finger."""
    now = page()
    (x, y), r = now["places"]["settingsbox"], now["ratio"]
    shell("input", "swipe", *(str(round(n)) for n in (x * r, top + (y + 60) * r, x * r, top + (y - 100) * r, 400)))


def to_end(what):
    for pulls in range(14):
        time.sleep(0.8)
        fresh()
        now = page()
        if now["bars"]["left"] <= 1:
            return say(f"   {what} is at its end after {pulls} pulls")
        if "settingsbox" not in now["places"]:
            break
        pull()
    check(f"{what} can be pulled to its end", False, f"{page()['bars']} {sorted(page()['places'])}")


def above_bar(what):
    """On newer phones the page goes on under the phone's own buttons, and there a tap is theirs."""
    now = page()
    return what in now["places"] and now["places"][what][1] < now["bars"]["inner"] - float(now["bars"]["room"].replace("px", "") or 0) - 12


def bring(what):
    """Pulls the settings up until a finger can get at it."""
    for pulls in range(14):
        time.sleep(0.7)
        fresh()
        now = page()
        if above_bar(what):
            return pulls and say(f"   {what} had to be pulled up {pulls} times")
        if "settingsbox" not in now["places"]:
            break
        pull()
    check(f"{what} can be reached", False, f"{page()['bars']} {sorted(page()['places'])}")


def to_start():
    for _ in range(4):
        now = page()
        if "setprofile" in now["places"] or "settingsbox" not in now["places"]: return
        (x, y), r = now["places"]["settingsbox"], now["ratio"]
        shell("input", "swipe", *(str(round(n)) for n in (x * r, top + (y - 100) * r, x * r, top + (y + 100) * r, 300)))
        time.sleep(1.5)
        fresh()


def begin():
    start()
    check("starts", wait_for("mira", 120))
    time.sleep(5)
    settle()
    if "ownwindow" in page()["places"]:
        press("closeprofile")
        shell("input", "tap", "20", str(round(top + 600 * page()["ratio"])))


def list_end(what):
    to_end(what)
    n, places = page()["bars"], page()["places"]
    check(f"{what}: the last row ends above the menu bar", n["rows"] <= n["barfrom"], f"{n['rows']}, the bar from {n['barfrom']}")
    for row in ("setapp", "setsignout"):
        check(f"{what}: {row} can be pressed", row in places, str(sorted(places)))
    measure(what)


def typing(what, words):
    if what != "settingssearch": bring(what)
    press(what, 3)
    sees(f"{what} is above the keyboard", "in full view", 6)
    check(f"{what}: the keyboard is up", keyboard())
    write(words)
    shot(f"key-{what}")


def pages(how, which=PAGES):
    press("tab4", 2)
    sees("the settings open", "settings: Settings")
    shot(f"{how}-list")
    list_end(f"{how}-list-end")
    for row, title in which:
        to_start() if row == "setprofile" else bring(row)
        press(row, 1.5)
        sees(f"the page {title} opens", f"settings: {title}")
        if page()["bars"]["left"] > 1:
            shot(f"{how}-{row}")
            to_end(title)
        measure(f"{how}-{row}-end")
        back()
        sees(f"the phone's back key leads from {title} to the list", "settings: Settings")


def ready():
    adb("reverse", "tcp:4173", "tcp:4173")
    for permission in ("POST_NOTIFICATIONS", "CAMERA", "RECORD_AUDIO"):
        shell("pm", "grant", APP, f"android.permission.{permission}")
    shell("settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
    shell("settings", "put", "system", "screen_off_timeout", "1800000")
    shell("cmd", "overlay", "enable-exclusive", "--category", "com.android.internal.systemui.navbar.threebutton")
    time.sleep(6)
    begin()


ready()  # the walk
pages("buttons")

say("=== the keyboard")
to_start()
press("setprofile", 2)
typing("setname", "1")
typing("setabout", "Hello")
typing("setemail", "a")
bring("setsave")
shot("key-save")
back()
sees("the first back key only closes the keyboard", "settings: Profile")
back()
sees("the second leads to the list", "settings: Settings")
press("setaccount", 2)
typing("setpassword", "secret")
bring("setsave")
back()
back()
sees("back on the list", "settings: Settings")
typing("settingssearch", "dark")
press("settingsfound", 2)
sees("what was found opens its page", "settings: Appearance")
shot("found")

say("=== dark by the app's own setting")
press("appdark", 3)
look("dark-appearance")
back()
time.sleep(1)
look("dark-list")
back()
sees("the back key closes the settings", "settings:", not_there=True)
press("tab4", 2)
press("contacts", 2)
sees("a tab of the menu bar closes the settings", "settings:", not_there=True)
sees("and shows its page", "Contacts")
press("tab4", 2)
bring("setappearance")
press("setappearance", 2)
press("appauto", 3)
back()
time.sleep(1)
back()
time.sleep(1)
press("messages", 2)

say("=== the line instead of the buttons")
shell("cmd", "overlay", "enable-exclusive", "--category", "com.android.internal.systemui.navbar.gestural")
time.sleep(6)
begin()
pages("line", [PAGES[3], PAGES[5]])
