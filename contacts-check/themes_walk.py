"""Temporary: themes, backgrounds behind the chat, the row of emojis, unread marks (1.1.70). themes_walk.py <adb> <name>"""
import os
from PIL import ImageChops, ImageDraw, ImageStat
exec(open(os.path.join(os.path.dirname(__file__), "settings_walk.py")).read().split('\nready()  # the walk')[0])


def calm():
    fresh()
    return page().get("calm") or {}


def screen():
    return Image.open(io.BytesIO(adb("exec-out", "screencap", "-p"))).convert("RGB")


def stands_still(what, before, after, until):
    """The narrow strip beside the messages shows only what lies behind them."""
    r = page()["ratio"]
    strip = lambda picture: picture.crop((round(3 * r), round(top + 120 * r), round(12 * r), round(top + until * r)))
    moved = ImageStat.Stat(ImageChops.difference(strip(before), strip(after)).convert("L")).mean[0]
    check(f"{what}: nothing behind the chat moves", moved < 2, f"differs by {moved:.1f}")
    say(f"   {what}: differs by {moved:.2f}")


def to_appearance():
    press("tab4", 2)
    bring("setappearance")
    press("setappearance", 1.5)


def to_chats():
    back()
    time.sleep(0.5)
    back()
    time.sleep(1)


def keyboard_over(what):
    """Opens and closes the keyboard in the chat; the background has to stay where it is."""
    was, before = calm(), screen()
    press("composer", 3.5)
    now, up = calm(), screen()
    shot(f"{what}-keyboard")
    check(f"{what}: the background keeps its size and place", was.get("background") == now.get("background") != "none", f"{was.get('background')} then {now.get('background')}")
    stands_still(what, before, up, page()["height"] - 110)
    back()
    time.sleep(2.5)
    stands_still(f"{what}, keyboard away", before, screen(), 500)


def words_on_screen():
    shell("uiautomator", "dump", "/sdcard/w.xml")
    return re.findall(r'<node [^>]*?text="([^"]*)" resource-id="([^"]*)"[^>]*?content-desc="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', shell("cat", "/sdcard/w.xml"))


def choose_photo():
    """In the phone's own list of pictures."""
    seen = []
    for _ in range(12):
        time.sleep(1.5)
        seen = words_on_screen()
        for text, name, more, *box in seen:
            if re.search(r"photo\.jpg|^Photo taken|^Media item|Photo.*(AM|PM|\d:\d\d)", f"{more}|{text}") or name.endswith("icon_thumbnail"):
                a = [int(n) for n in box]
                say(f"   the phone's own list: {front()}, {text or more or name}")
                shell("input", "tap", str((a[0] + a[2]) // 2), str((a[1] + a[3]) // 2))
                time.sleep(2)
                return True
    check("the photo is in the phone's list", False, f"{front()} {[(t or d or n) for t, n, d, *_ in seen if t or d][:30]}")
    return False


def ask(text):
    open("/tmp/todo.part", "w").write(text)
    os.rename("/tmp/todo.part", "/tmp/todo")
    time.sleep(1.5)


# A photo as phones make them: upright and large, with a frame that shows where it is cut off.
photo = Image.new("RGB", (3000, 4000))
draw = ImageDraw.Draw(photo)
for n in range(40):
    draw.rectangle((0, n * 100, 3000, n * 100 + 100), fill=(240 - n * 4, 150 + n * 2, 60 + n * 4))
    draw.ellipse((n * 75, n * 100, n * 75 + 260, n * 100 + 260), fill=(20 + n * 5, 90, 160))
draw.rectangle((40, 40, 2959, 3959), outline=(255, 255, 255), width=60)
photo.save("/tmp/photo.jpg", quality=88)
shell("mkdir", "-p", "/sdcard/Pictures")
adb("push", "/tmp/photo.jpg", "/sdcard/Pictures/photo.jpg")
shell("am", "broadcast", "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE", "-d", "file:///sdcard/Pictures/photo.jpg")

ready()  # the walk
say("=== the row of emojis, with nothing moving")
press("mira", 3)
press("theirbubble", 2)
shot("row-1-few")
for _ in range(3):
    if "emojiadd" not in page()["places"]: press("emojiplus", 1)
    press("emojiadd", 1)
shot("row-2-chosen")
press("emojiplus", 1)
row = calm().get("row") or {}
check("nine emojis stay in one line", row.get("emojis") == 9 and row.get("lines") == 1 and row.get("high", 99) < 50, str(row))
check("the panel stays on the screen", min(calm().get("panel") or [-1]) >= 0, str(calm().get("panel")))
shot("row-3-nine")
say(f"   the row: {row}")
for way in (1, -1):  # it already stands at its end, where the last new one is
    if "emojirow" not in page()["places"]: break
    (x, y), r = page()["places"]["emojirow"], page()["ratio"]
    was = calm()
    shell("input", "swipe", *(str(round(n)) for n in ((x - way * 90) * r, top + y * r, (x + way * 90) * r, top + y * r, 250)))
    time.sleep(1.2)
    now = calm()
    check(f"the row moves {'on' if way < 0 else 'back'} with a finger", bool(now.get("row")) and (now["row"]["moved"] > was["row"]["moved"]) == (way < 0), f"{was.get('row')} {now.get('row')}")
    check("the chat behind it stays", was.get("messages") == now.get("messages") and page()["view"].startswith("chat"), f"{was.get('messages')} {now.get('messages')} {page()['view']}")
shot("row-4-swiped")
was = calm()
press("emojilast", 2.5)
now = calm()
check("the last emoji reacts", now.get("reactions", 0) == was.get("reactions", 0) + 1 and not now.get("row"), f"{was} {now}")
check("no message moves", was.get("messages") == now.get("messages"), f"{was.get('messages')} then {now.get('messages')}")
say(f"   messages at {now.get('messages')}, pulled sideways by {now.get('wide')}")
shot("row-5-reacted")
back()
time.sleep(1)

say("=== backgrounds")
to_appearance()
shot("bg-0-appearance")
bring("bgkoalas")
press("bgkoalas", 1.5)
shot("bg-1-koalas-chosen")
bring("bgcolorsky")
shot("bg-2-colors")
to_chats()
press("mira", 3)
look("bg-3-koalas")
keyboard_over("bg-4-koalas")
press("composer", 3)
write("Good evening")
shell("rm", "-f", "/sdcard/sent.mp4")
film = subprocess.Popen([ADB, "shell", "screenrecord", "--size", "540x1200", "--bit-rate", "2000000", "--time-limit", "6", "/sdcard/sent.mp4"])
time.sleep(1.2)
press("send", 1)
film.wait()
adb("pull", "/sdcard/sent.mp4", "/tmp/shots/sent.mp4")
shot("bg-5-sent")
back()
time.sleep(1)
back()
time.sleep(1)

say("=== one's own photo")
to_appearance()
bring("bgphoto")
press("bgphoto", 3)
if choose_photo():
    shot("photo-1-chosen")
    time.sleep(3)
    fresh()
    if "slider" not in page()["places"]: bring("slider")
    shot("photo-2-settings")
    if "slider" in page()["places"]:
        (x, y), r = page()["places"]["slider"], page()["ratio"]
        shell("input", "swipe", *(str(round(n)) for n in ((x - 40) * r, top + y * r, (x + 60) * r, top + y * r, 400)))
        time.sleep(1)
        shot("photo-3-softer")
    to_chats()
    press("mira", 3)
    look("photo-4-chat")
    keyboard_over("photo-5")
    back()
    time.sleep(1)
    start()
    there = wait_for("mira", 120)
    check("starts again", there)
    time.sleep(4)
    press("mira", 3)
    check("the photo is still there after a new start", calm().get("background", "none") != "none", str(calm().get("background")))
    shot("photo-6-after-a-new-start")
back()
time.sleep(1)

say("=== themes")
for theme in ("appgray", "appsand", "appmonochrome", "appgraphite", "appmidnight", "appblack"):
    to_appearance()
    if theme == "appgray":
        bring("bgnone")
        press("bgnone", 1)
        to_start_of_page = 4
        for _ in range(to_start_of_page):
            if theme in page()["places"]: break
            (x, y), r = page()["places"]["settingsbox"], page()["ratio"]
            shell("input", "swipe", *(str(round(n)) for n in (x * r, top + (y - 100) * r, x * r, top + (y + 140) * r, 300)))
            time.sleep(1.2)
            fresh()
    press(theme, 2)
    look(f"{theme}-1-settings")
    to_chats()
    look(f"{theme}-2-list")
    press("mira", 2.5)
    look(f"{theme}-3-chat")
    back()
    time.sleep(1)
start()
check("starts in the last theme", wait_for("mira", 120))
time.sleep(4)
say(f"   {page().get('look')}")
look("black-after-a-new-start")

say("=== unread marks")
press("miramenu", 1.5)
shot("mark-1-menu")
press("markunread", 2)
say(f"   shown {calm().get('marked')}, on the server {page().get('marks')}")
check("a mark set here is shown and told to the server", any("Mira" in m for m in calm().get("marked", [])) and "Mira true" in page().get("marks", []), str(page().get("marks")))
shot("mark-2-set")
ask("marks Tom")
check("a mark from another device appears", any("Tom" in m for m in calm().get("marked", [])), str(calm().get("marked")))
ask("quietly Ada")
check("the third is not heard of", not any("Ada" in m for m in calm().get("marked", [])), str(calm().get("marked")))
shell("input", "keyevent", "3")
time.sleep(5)
shell("am", "start", "-n", f"{APP}/.MainActivity")
time.sleep(5)
check("it is there after coming back to the app", any("Ada" in m for m in calm().get("marked", [])), str(calm().get("marked")))
shot("mark-3-all")
press("mira", 2.5)
back()
time.sleep(1)
check("opening the chat takes its mark away, here and on the server", not any("Mira" in m for m in calm().get("marked", [])) and "Mira false" in page().get("marks", []), f"{calm().get('marked')} {page().get('marks')}")
