"""Temporary: do the messages stand where they stood once the emoji picker is away again? picker_walk.py <adb> <name>"""
import os
exec(open(os.path.join(os.path.dirname(__file__), "chats_walk.py")).read().split("\nready()  # the walk")[0])

told = 0


def frames():
    """What moved since the last call, picture by picture: time, message box, picker, last message."""
    global told
    time.sleep(0.7)
    lines = open("/tmp/diary.log", encoding="utf8", errors="replace").read().split("\n")
    new, told = lines[told:], len(lines)
    seen = [re.search(r"app\s+(\d+) SLIDE chat (\S+) list (\S+) box (\S+) picker (\S+) last (\S+)", x) for x in new]
    return [(int(m[1]), *(None if m[n] == "-" else int(m[n]) for n in (4, 5, 6))) for m in seen if m]


def stands():
    fresh()
    return page()["calm"].get("messages") or []


def one_way(what, opens):
    """The last message goes one way only, and nothing jumps."""
    seen = [f for f in frames() if f[3] is not None]
    at = [f[3] for f in seen]
    steps = [b - a for a, b in zip(at, at[1:])]
    wrong = [s for s in steps if (s > 1 if opens else s < -1)]
    check(f"{what}: the messages move one way only", not wrong, f"{at}")
    say(f"   {what}: {len(at)} pictures, largest step {max(map(abs, steps), default=0)}, last message {at[0] if at else '-'} to {at[-1] if at else '-'}")


def same(what, before):
    now = stands()
    ok = len(now) == len(before) and all(abs(a - b) <= 1 for a, b in zip(now, before))
    check(f"{what}: every message stands where it stood", ok and bool(now), f"{before} then {now}")


def by_back():
    back()


def by_tap():
    r = page()["ratio"]
    shell("input", "tap", str(round(6 * r)), str(round(top + 300 * r)))


def there_and_back(what, close, touch=False):
    before = stands()
    frames()
    press("smiley", 1.2)
    if "emojis" not in page()["places"]: time.sleep(1.5); fresh()
    check(f"{what}: the picker is open", "emojis" in page()["places"], str(sorted(page()["places"])))
    one_way(f"{what}, opening", True)
    if touch:
        finger(200, 260, 200, 300, 200)
        time.sleep(1.2)
        finger(200, 300, 200, 260, 200)
        time.sleep(1.2)
        frames()
    close()
    time.sleep(1.3)
    fresh()
    check(f"{what}: the picker is away, the chat still there", "emojis" not in page()["places"] and "composer" in page()["places"], str(sorted(page()["places"])))
    one_way(f"{what}, closing", False)
    nothing_left(what)
    if not touch: same(what, before)
    else: say(f"   {what}: {before} then {stands()}")


def scroll(up):
    finger(200, 250 if up > 0 else 600, 200, 250 + up if up > 0 else 600 + up, 350)
    time.sleep(1.8)


ready()  # the walk
for who, title in (("mira", "Mira"), ("rowtom", "Tom"), ("rowweekend", "Weekend trip")):
    say(f"=== {title}")
    press(who, 2.5)
    sees(f"{title} is open", title)
    say(f"   messages at {stands()}")
    there_and_back(f"{title}, at the end, by back", by_back)
    there_and_back(f"{title}, at the end, by a tap beside it", by_tap)
    scroll(260)
    there_and_back(f"{title}, a little up, by back", by_back)
    there_and_back(f"{title}, a little up, by a tap", by_tap)
    for _ in range(5): scroll(330)
    shot(f"{title.split()[0]}-top", 480)
    there_and_back(f"{title}, at the top, by back", by_back)
    there_and_back(f"{title}, at the top, reading on", by_back, touch=True)
    for _ in range(6): scroll(-330)
    before = stands()
    press("composer", 3)
    up = stands()
    press("smiley", 1.8)
    say(f"   {title}: with the keyboard {up}, with the picker {stands()}")
    shot(f"{title.split()[0]}-picker", 480)
    back()
    time.sleep(1.5)
    same(f"{title}, keyboard, then picker, then neither", before)
    press("smiley", 1.5)
    press("composer", 2.5)
    back()
    time.sleep(1.8)
    if "composer" not in page()["places"]: press(who, 2.5)
    same(f"{title}, picker, then keyboard, then neither", before)
    r = page()
    press("smiley", 1.5)
    press("stickers", 1)
    press("sticker", 3)
    with_picker = page().get("messages", [])
    box = page()["places"]["composer"][1]
    say(f"   {title}: a sticker with the picker open: last {with_picker[-1:]}, message box at {box}")
    frames()
    back()
    time.sleep(1.3)
    one_way(f"{title}, closing after a sticker", False)
    after = page().get("messages", [])
    say(f"   {title}: and without the picker: last {after[-1:]}, message box at {page()['places'].get('composer')}")
    shot(f"{title.split()[0]}-sticker", 480)
    back()
    time.sleep(1)
    check("back at the list", "mira" in page()["places"], page()["view"])
    if "mira" not in page()["places"]: back()

say("=== opening and closing in a hurry")
press("mira", 2.5)
before = stands()
(x, y), r = page()["places"]["smiley"], page()["ratio"]
at = f"{round(x * r)} {round(top + y * r)}"
for wait in (0.1, 0.2, 0.3):
    shell(f"input tap {at}; sleep {wait}; input keyevent 4")
    time.sleep(2)
    fresh()
    if "composer" not in page()["places"]:
        say(f"   back after {wait} s went to the list")
        press("mira", 2.5)
    if "emojis" in page()["places"]:
        say(f"   the picker is still there after {wait} s")
        back()
        time.sleep(1.2)
    nothing_left(f"opened and closed after {wait} s")
    same(f"opened and closed after {wait} s", before)
shot("hurry", 480)
