"""Temporary: the ten updates of 2026-12-29 (1.1.73) on a simulated Android phone. chats_walk.py <adb> <name>"""
import os
exec(open(os.path.join(os.path.dirname(__file__), "themes_walk.py")).read().split("\n# A photo as phones make them")[0])


NONE = {"row": [0, 0, 0, 0], "at": -1, "says": "", "number": "", "time": ""}


def rows():
    fresh()
    return {r["name"]: r for r in page().get("rows", [])}


def finger(x1, y1, x2, y2, ms):
    r = page()["ratio"]
    shell("input", "swipe", *(str(round(n)) for n in (x1 * r, top + y1 * r, x2 * r, top + y2 * r, ms)))


def list_top():
    """Where the chats begin, below their three tabs."""
    return page().get("listtop") or 440


def to_top():
    for _ in range(3): finger(200, 480, 200, 660, 200)
    time.sleep(1.5)


def into_view(name):
    """Scrolls the list until the chat lies clear of the menu bar, as a person does."""
    for _ in range(12):
        row = rows().get(name)
        if not row: break
        up, low = row["row"][1], row["row"][3]
        bar = page()["bars"].get("barfrom") or page()["height"] - 110
        if up >= list_top() - 2 and low <= bar - 4:
            time.sleep(0.5)
            if (rows().get(name) or {}).get("row") == row["row"]: return row["row"]
            continue
        # The list itself begins at about 430 and ends at the menu bar.
        finger(330, 480 if up < list_top() else 600, 330, 640 if up < list_top() else 460, 600)
        time.sleep(1.2)
    check(f"{name} can be reached in the list", False, f"{page()['view']} {rows().get(name)}")


def swipe(name, way, ms=500, start=0.3, down=0):
    row = into_view(name)
    if not row: return
    left, up, right, low = row
    x, y = left + (right - left) * start, (up + low) / 2
    finger(x, y, x + way, y + down, ms)
    time.sleep(1)


def film(what, act, seconds=5):
    path = f"/sdcard/{what}.mp4"
    shell("rm", "-f", path)
    running = subprocess.Popen([ADB, "shell", "screenrecord", "--size", "540x1200", "--bit-rate", "3000000", "--time-limit", str(seconds), path])
    time.sleep(1.2)
    act()
    running.wait()
    time.sleep(0.5)
    adb("pull", path, f"/tmp/shots/{name}-{what}.mp4")


def lie_over(a, b):
    return min(a[2], b[2]) - max(a[0], b[0]) > 1 and min(a[3], b[3]) - max(a[1], b[1]) > 1


def nothing_left(what):
    fresh()
    check(f"{what}: nothing is left of the movement", page().get("left") == "", str(page().get("left")))


def list_is_tidy(what):
    seen = rows()
    for who, r in seen.items():
        parts = {k: r[k] for k in ("title", "times", "numbers", "menu") if r[k]}
        if "menu" in parts:  # of the button only the three dots can be seen
            x, y = (r["menu"][0] + r["menu"][2]) / 2, (r["menu"][1] + r["menu"][3]) / 2
            parts["menu"] = [x - 8, y - 2, x + 8, y + 2]
        for a in parts:
            for b in parts:
                if a < b: check(f"{what}: {who}: {a} and {b} are apart", not lie_over(parts[a], parts[b]), f"{parts[a]} {parts[b]}") if lie_over(parts[a], parts[b]) else None
        check(f"{what}: {who} has a time", bool(r["time"]) and r["times"][2] <= r["row"][2], str(r)) if not r["time"] or r["times"][2] > r["row"][2] else None
    say(f"   {what}: " + ", ".join(f"{who} {r['time']}{' (' + r['number'] + ')' if r['number'] else ''}" for who, r in seen.items()))


def chat_is_tidy(what):
    fresh()
    all_of = page().get("messages", [])
    gaps = []
    for one, after in zip(all_of, all_of[1:]):
        gaps.append(round(after["bubble"][1] - one["bubble"][3]))
        for part in ("tick", "reactions"):
            if one[part]: check(f"{what}: {part} are clear of the next message", not lie_over(one[part], after["bubble"]), f"{one} {after}")
        if one["tick"] and one["reactions"]: check(f"{what}: the tick is clear of the reactions", not lie_over(one["tick"], one["reactions"]), str(one))
    say(f"   {what}: gaps between bubbles {gaps}")


ready()  # the walk
say("=== the list")
shot("list-1", 480)
list_is_tidy("the list")
say(f"   waiting on the server: {page().get('waiting')}, marks {page().get('marks')}")

say("=== swiping a chat")
swipe("Tom", 100)
tom = rows().get("Tom", NONE)
check("a short swipe uncovers the button", 80 <= tom["at"] <= 96 and tom["says"] == "Unread", str(tom))
shot("swipe-1-open", 480)
press("swipeaction", 1.5)
tom = rows().get("Tom", NONE)
check("the button marks the chat as unread", tom["number"] == "1" and tom["at"] == 0 and not tom["says"] and "Tom true" in page().get("marks", []), f"{tom} {page().get('marks')}")
shot("swipe-2-unread", 480)
film("swipe-far", lambda: swipe("Tom", 240, 900), 4)
tom = rows().get("Tom", NONE)
check("a long swipe marks it as read again", not tom["number"] and tom["at"] == 0 and "Tom false" in page().get("marks", []), f"{tom} {page().get('marks')}")
swipe("Tom", 240, 700)
check("and as unread again", rows().get("Tom", NONE)["number"] == "1", str(rows().get("Tom", NONE)))
ask("message Lena")
time.sleep(2.5)
row = rows().get("Lena", {})
check("a new message shows its number and time", row.get("number") == "1" and ":" in row.get("time", ""), str(row))
list_is_tidy("with a new message")
shot("swipe-2b-new-message", 480)
swipe("Lena", 240, 700)
time.sleep(1.5)
row = rows().get("Lena", {})
check("a long swipe reads it, here and on the server", not row.get("number") and "Lena" not in page().get("waiting", {}), f"{row} {page().get('waiting')}")
swipe("Tom", 60, 60)
say(f"   after a quick flick: {rows()['Tom']['at']} {rows()['Tom']['says']}")
swipe("Tom", 30, 400)
say(f"   after another small one: {rows()['Tom']['at']} {rows()['Tom']['says']}")
if rows().get("Tom", NONE)["at"]:
    press("rowtom", 1.5)
    check("a tap on the moved row only puts it back", rows().get("Tom", {}).get("at") == 0, str(page()["view"]))
swipe("Ada", 100)
press("rowtom", 1.5)
say(f"   a tap on another chat while one is open: {page()['view']}, {rows().get('Ada', {}).get('at')}")
if page()["view"].startswith("chat"): back()
if rows().get("Ada", {}).get("at"): press("rowada", 1.5)
swipe("Ada", -120)
check("a swipe to the left does nothing", rows().get("Ada", {}).get("at") == 0, page()["view"])
to_top()
was = into_view("Weekend trip")[1]
swipe("Weekend trip", 14, 350, 0.5, -170)
now = rows()
check("the list still scrolls", now.get("Weekend trip", NONE)["row"][1] < was - 60 and not any(r["at"] for r in now.values()), f"{was} then {now.get('Weekend trip', NONE)['row'][1]}")
shot("swipe-3-scrolled")
to_top()
check("Elelany is still in front", "elelany" in front(), front())

say("=== opening a chat and going back")
film("open", lambda: press("mira", 2))
sees("the chat is open", "Mira")
nothing_left("open")
shot("open-1", 480)
chat_is_tidy("Mira")
film("back", back)
check("back shows the list", "mira" in page()["places"] and here(), page()["view"])
nothing_left("back")
for wait in (60, 150, 260):
    ask(f"turnback {wait}")
    time.sleep(1)
    fresh()
    check(f"turned back after {wait} ms: the list is there", "mira" in page()["places"], f"{page()['view']} {sorted(page()['places'])}")
    nothing_left(f"turned back after {wait} ms")
press("mira", 2)
for wait in (60, 150, 260):
    ask(f"again {wait}")
    time.sleep(1)
    fresh()
    say(f"   away and opened again after {wait} ms: {page()['view']}, left: {page().get('left')!r}")
    if "composer" not in page()["places"]: press("mira", 2)
back()
(x, y), r = page()["places"]["mira"], page()["ratio"]
at = f"{round(x * r)} {round(top + y * r)}"
shell(f"input tap {at} & sleep 0.16; input tap {at}")
time.sleep(2.5)
fresh()
say(f"   after a double tap: {page()['view']}")
check("a double tap opens the chat and nothing in it", "composer" in page()["places"] and "viewer" not in page()["view"] and "answer" not in page()["places"], f"{page()['view']} {sorted(page()['places'])}")
shot("open-2-double-tap")

say("=== the picker")
film("picker-in", lambda: press("smiley", 1.5))
fresh()
check("the picker is open", "emoji" in page()["places"], str(sorted(page()["places"])))
check("all its pictures are there", page().get("missing") == 0, str(page().get("missing")))
nothing_left("the picker")
shot("picker-1-emojis", 480)
press("stickers", 1)
check("the stickers are there", page().get("missing") == 0 and "sticker" in page()["places"], f"{page().get('missing')}")
shot("picker-2-stickers", 480)
press("sticker", 3)
shot("picker-3-sent", 480)
nothing_left("a sticker")
film("picker-out", back)
check("back closes the picker and stays in the chat", "emoji" not in page()["places"] and "sticker" not in page()["places"] and "composer" in page()["places"], str(sorted(page()["places"])))
nothing_left("the picker away")
chat_is_tidy("with a sticker")
shot("picker-4-away", 480)
press("smiley", 1.5)
film("picker-to-keyboard", lambda: press("composer", 2))
check("the keyboard takes its place", keyboard() and "emoji" not in page()["places"], str(sorted(page()["places"])))
shot("picker-5-keyboard")
film("keyboard-to-picker", lambda: press("smiley", 2))
check("and the picker the keyboard's", not keyboard(), str(sorted(page()["places"])))
shot("picker-6-again")
back()
if "composer" not in page()["places"]: press("mira", 2)
press("composer", 3)
write("Good evening")
film("sent", lambda: press("send", 1.5))
shot("sent", 480)
back()
time.sleep(1)
back()
if not page()["view"].startswith("list"): back()
check("back at the list", page()["view"].startswith("list") and here(), page()["view"])
to_top()
press("rowweekend", 3)
shot("group", 480)
chat_is_tidy("the group")
back()

say("=== the saturation of the theme color")
for how, part in (("none", 0.02), ("full", 0.98)):
    press("tab4", 2)
    bring("setappearance")
    press("setappearance", 1.5)
    bring("saturation")
    slider = page()["places"].get("saturation")
    if not slider: break
    x, y = slider
    finger(x, y, 40 if part < 0.5 else 330, y, 700)
    time.sleep(1)
    shot(f"color-1-{how}", 480)
    back()
    time.sleep(0.5)
    back()
    time.sleep(1)
    to_top()
    press("mira", 2.5)
    shot(f"color-2-{how}")
    back()
press("tab4", 2)
bring("setappearance")
press("setappearance", 1.5)
bring("saturationreset")
press("saturationreset", 1)
check("reset puts it back", "saturationreset" not in page()["places"], str(sorted(page()["places"])))
shot("color-3-reset", 480)
back()
back()

say("=== a new start, dark")
shell("cmd", "uimode", "night", "yes")
start()
check("starts again", wait_for("mira", 120))
time.sleep(4)
swipe("Ada", 100)
shot("dark-1-swipe", 480)
press("swipeaction", 1)
to_top()
press("mira", 2.5)
shot("dark-2-chat", 480)
back()

say("=== the line instead of the buttons")
shell("cmd", "overlay", "enable-exclusive", "--category", "com.android.internal.systemui.navbar.gestural")
time.sleep(6)
begin()
swipe("Nils", 100, start=0.12)
check("a swipe from the picture of the chat works beside the phone's own gesture", rows().get("Nils", NONE)["at"] > 80, str(rows().get("Nils", NONE)))
shot("line-1-swipe")
if "swipeaction" in page()["places"]: press("swipeaction", 1)
to_top()
press("mira", 2)
r = page()["ratio"]
high = page()["height"]
film("line-back", lambda: finger(1, high * 0.45, 190, high * 0.45, 250))
check("the phone's own gesture leads back to the list", "mira" in page()["places"] and here(), f"{page()['view']} {front()}")
nothing_left("the gesture")
press("mira", 2)
press("smiley", 2)
shot("line-2-picker")
measure("line-picker")
