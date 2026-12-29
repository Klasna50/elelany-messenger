"""Temporary: only one's own photo behind the chat, chosen in the phone's own list, with photos of several kinds. photo_walk.py <adb> <name>"""
import os
exec(open(os.path.join(os.path.dirname(__file__), "themes_walk.py")).read().split("\n# A photo as phones make them")[0])


def make(what, wide, high, colours, noise, quality, turned=False):
    """A photo with an arrow that points up. `turned`: lying on its side, with the note that phones add for it."""
    small = Image.linear_gradient("L").resize((wide // 4, high // 4))
    if noise: small = ImageChops.add(small, Image.effect_noise(small.size, noise), scale=1, offset=-128)
    picture = Image.merge("RGB", [small.point(lambda n, a=a, b=b: a + (b - a) * n // 255) for a, b in zip(*colours)]).resize((wide, high))
    if noise: picture = Image.blend(picture, Image.merge("RGB", [Image.effect_noise((wide, high), noise)] * 3), 0.25)
    draw, w, h = ImageDraw.Draw(picture), wide, high
    draw.polygon([(w * 0.5, h * 0.12), (w * 0.8, h * 0.4), (w * 0.6, h * 0.4), (w * 0.6, h * 0.8), (w * 0.4, h * 0.8), (w * 0.4, h * 0.4), (w * 0.2, h * 0.4)], fill=(255, 255, 255))
    note = Image.Exif()
    if turned:
        picture = picture.transpose(Image.ROTATE_90)
        note[0x0112] = 6
    picture.save(f"/tmp/{what}.jpg", quality=quality, exif=note)
    adb("push", f"/tmp/{what}.jpg", f"/sdcard/Pictures/{what}.jpg")
    # Android 10 only listens when it is named.
    for to in ([], ["-n", "com.android.providers.media/.MediaScannerReceiver"]):
        shell("am", "broadcast", "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE", *to, "-d", f"file:///storage/emulated/0/Pictures/{what}.jpg")
    say(f"   {what}: {picture.size[0]}x{picture.size[1]}, {os.path.getsize(f'/tmp/{what}.jpg') // 1024} KB")
    time.sleep(3)
    say(f"   the phone knows {len(re.findall('Row:', shell('content', 'query', '--uri', 'content://media/external/images/media', '--projection', '_display_name')))} pictures")


shell("mkdir", "-p", "/sdcard/Pictures")
ready()
KINDS = [("small", 900, 1200, ((250, 120, 120), (250, 230, 120)), 0, 85),
         ("flat", 3000, 4000, ((250, 170, 90), (90, 200, 190)), 0, 80),
         ("camera", 3000, 4000, ((60, 110, 200), (240, 190, 210)), 60, 92, True),
         ("huge", 6000, 8000, ((60, 150, 80), (240, 230, 120)), 40, 80)]


def pick():
    """The newest photo in the phone's own list."""
    seen = was = None
    for _ in range(14):  # until nothing in the list moves any more
        seen = [n for n in words_on_screen() if re.search(r"\.jpg|^Photo taken|^Media item", f"{n[2]}|{n[0]}") or n[1].endswith("icon_thumbnail")]
        if seen and seen == was: break
        was = seen
        time.sleep(1)
    say(f"   {front()}: {seen[:3]}")
    if seen:
        global tapped
        a, tapped = [int(n) for n in seen[0][3:]], shell("date", "+%H:%M:%S")
        shell("input", "tap", str((a[0] + a[2]) // 2), str((a[1] + a[3]) // 2))
    return bool(seen)


say("=== which way a chosen photo can be read")
make(*KINDS[1])
to_appearance()
bring("bgphoto")
for way in ("empty-0-bytes", "empty-0-bitmap", "empty-0-picture", "keep-0-bytes", "keep-0-bitmap", "keep-1500-bytes", "keep-10000-bytes", "empty-1500-bytes"):
    ask(f"way {way}")
    press("bgphoto", 2)
    if not pick(): break
    time.sleep(4 + int(way.split("-")[1]) // 1000)
    fresh()
ask("way app")
back()
time.sleep(1)
back()
time.sleep(1)
taken = False
say(f"   {shell('cat', '/proc/meminfo').splitlines()[0]}, low memory: {shell('getprop', 'ro.config.low_ram')!r}")
for turn, kind in enumerate(KINDS, 1):
    what = kind[0]
    say(f"=== one's own photo: {what}")
    make(*kind)
    to_appearance()
    fresh()
    button = "changephoto" if taken else "bgphoto"
    bring(button)
    press(button, 2)
    shot(f"{turn}-{what}-1-list")
    pick()
    began = time.time()
    while time.time() - began < 25:
        time.sleep(1)
        fresh()
        if calm().get("note") or "slider" in page()["places"]: break
    if not calm().get("note"): bring("slider")
    time.sleep(5)
    taken = "slider" in page()["places"]
    check(f"{what}: the photo is taken", taken, f"note '{calm().get('note')}' after {time.time() - began:.0f} s")
    shot(f"{turn}-{what}-2-settings")
    to_chats()
    press("mira", 3)
    say(f"   {calm().get('background')}")
    check(f"{what}: it lies behind the chat", calm().get("background", "none") != "none", str(calm().get("background")))
    shot(f"{turn}-{what}-3-chat")
    back()
    time.sleep(1)
say("=== the same photo as a file for a message")
press("mira", 3)
press("attach", 3)
was = None
for _ in range(12):
    seen = [n for n in words_on_screen() if "flat.jpg" in f"{n[0]}|{n[2]}"]
    if seen and seen == was: break
    was = seen
    time.sleep(1)
say(f"   {front()}: {seen[:3]}")
shot("8-a-files")
if seen:
    a = [int(n) for n in seen[0][3:]]
    shell("input", "tap", str((a[0] + a[2]) // 2), str((a[1] + a[3]) // 2))
time.sleep(9)
shot("8-b-sent")
start()
check("starts again", wait_for("mira", 120))
time.sleep(4)
press("mira", 3)
check("the last photo is still there after a new start", calm().get("background", "none") != "none", str(calm().get("background")))
shot("9-after-a-new-start")
say(f"   {front()}")
