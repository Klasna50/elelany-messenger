"""Temporary: notifications on a simulated Android phone. They are sent through Google with the real key, the news in them is made up."""
import io, json, os, re, subprocess, sys, time
from PIL import Image, ImageDraw

ADB = sys.argv[1]
only = sys.argv[2:]
APP = "com.elelany.messenger"
MIRA, TRIP, LENA, TOM = (f"00000000-0000-4000-8000-000000000{n}" for n in (101, 102, 120, 121))
CALL = "00000000-0000-4000-8000-000000007001"
top = 0.0
number = 5000
failed = []


def adb(*words, **more):
    return subprocess.run([ADB, *words], capture_output=True, **more).stdout


def shell(*words):
    return adb("shell", *words).decode(errors="replace").strip()


def say(text):
    print("STEP", time.strftime("%H:%M:%S"), text, flush=True)


def check(what, holds, more=""):
    if not holds:
        failed.append(what)
    say(f"{'ok  ' if holds else 'FAIL'} {what} {'' if holds else more}")


def shot(name, wide=411, quality=62):
    picture = Image.open(io.BytesIO(adb("exec-out", "screencap", "-p"))).convert("RGB")
    picture.resize((wide, wide * picture.height // picture.width), Image.LANCZOS).save(f"/tmp/shots/{name}.jpg", quality=quality)
    say(f"picture {name}, in front {front()}")


def front():
    found = re.search(r"(?:topResumedActivity|mResumedActivity|ResumedActivity)[^\n]*?\s(\S+/\S+)", shell("dumpsys", "activity", "activities"))
    return found.group(1) if found else "?"


# The page

def page():
    try:
        return json.load(open("/tmp/where-4173.json"))
    except (OSError, ValueError):
        return {"time": 0, "places": {}, "ratio": 1, "tapped": [], "taps": 0, "view": ""}


def fresh():
    for n in range(60):
        if time.time() * 1000 - page()["time"] < 1200:
            return True
        if n % 20 == 10:
            lines()
        time.sleep(0.25)
    return False


def lines():
    for port in ("4173", "4599"):
        adb("reverse", f"tcp:{port}", f"tcp:{port}")


def wait_for(name, seconds=60):
    for _ in range(seconds * 2):
        if name in page()["places"] and time.time() * 1000 - page()["time"] < 3000:
            return True
        time.sleep(0.5)
    return False


def settle():
    """Finds out how far below the screen's top the page begins. Just after its start it may still move."""
    global top
    last = None
    for _ in range(12):
        ratio, taps = page()["ratio"], page()["taps"]
        shell("input", "tap", str(round(250 * ratio)), str(round(110 * ratio)))
        time.sleep(2)
        if page()["taps"] == taps:
            continue
        top = (110 - page()["tapped"][1]) * ratio
        if top == last:
            return
        last = top


def press(name, rest=1.5):
    fresh()
    now = page()
    for _ in range(20):  # something above it may still be appearing
        time.sleep(0.7)
        before, now = now, page()
        if now["time"] != before["time"] and now["places"].get(name) == before["places"].get(name):
            break
    if name not in now["places"]:
        return check(f"{name} is on the page", False, str(sorted(now["places"])))
    x, y = now["places"][name]
    for _ in range(3):  # just after the app has come back, a tap can get lost
        shell("input", "tap", str(round(x * now["ratio"])), str(round(top + y * now["ratio"])))
        time.sleep(rest)
        if page()["taps"] != now["taps"]:
            return
    say(f"the tap on {name} did not arrive")


def sees(what, words, seconds=30):
    """Waits until the page shows it."""
    began = time.time()
    while words not in page()["view"] and time.time() - began < seconds:
        if time.time() * 1000 - page()["time"] > 4000:
            lines()
        time.sleep(0.3)
    check(what, words in page()["view"], page()["view"])
    say(f"   after {time.time() - began:.1f} s: {page()['view']}")


def write_to_mira(text):
    if "composer" not in page()["places"]:
        press("mira")
    press("composer")
    shell("input", "text", text.replace(" ", "%s"))
    time.sleep(1)
    press("send")


# The phone

def nodes():
    # A banner on top is a window of its own. Older ones do not know "--windows" and pass over it.
    shell("uiautomator", "dump", "--windows", "/sdcard/window.xml")
    text = re.sub(r"&#(\d{4,6});", lambda found: chr(int(found.group(1))), shell("cat", "/sdcard/window.xml"))
    return re.findall(r"<node [^>]*>", text)


def tap_banner(words):
    """A banner's text or button. Android 10 does not tell where they are, but they are always at the same place."""
    if sdk >= 30:
        return tap_on(words)
    x, y = {"Decline": (282, 356), "Answer|Accept": (796, 356)}.get(words, (440, 190))
    if y == 356:
        time.sleep(2)  # it slides in, and a call's stays
    shell("input", "tap", str(x), str(y))
    return True


def tap_on(words, seconds=8, long=False):
    """Taps on a button or a line of the phone itself."""
    end = time.time() + seconds
    while time.time() < end:
        for node in nodes():
            if re.search(rf'(?:text|content-desc)="(?:{words})"', node) or re.search(rf'resource-id="[^"]*(?:{words})"', node):
                left, up, right, down = map(int, re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', node).groups())
                x, y = str((left + right) // 2), str((up + down) // 2)
                shell("input", "swipe", x, y, x, y, "900") if long else shell("input", "tap", x, y)
                return True
    return False


def records():
    """Everything the app shows, and Android's own bundles around it, as the phone lists it."""
    text = shell("dumpsys", "notification", "--noredact").split("Notification List:")[-1].split("mArchive")[0]
    return [part for part in re.split(r"\n\s+NotificationRecord\(", text)[1:] if f"pkg={APP} " in part.split("\n")[0]]


def shown():
    """The app's notifications: channel, number, name, texts, time. Without Android's own bundles."""
    found = []
    for part in records():
        head = part.split("\n")[0]
        if re.search("ranker_group|Aggregate_", head.split("tag=")[1].split(" importance")[0]):
            continue
        words = re.search(r"android\.text=\w+ \((.*)\)", part)
        at = re.search(r"mUpdateTimeMs=(\d+)", part)
        found.append(dict(id=int(re.search(r" id=(\d+)", head).group(1)), name=re.search(r" tag=(\S+)", head).group(1),
                          channel=re.search(r"channel=(\S+)", part).group(1), text=words.group(1) if words else "", at=at.group(1) if at else ""))
    return sorted(found, key=lambda notice: (notice["id"], notice["name"]))


def rings():
    return bool(re.search(r"state:started[^\n]*USAGE_NOTIFICATION_RINGTONE", shell("dumpsys", "audio")))


def starts_to_ring(what):
    """The simulated phone takes some seconds for it."""
    began = time.time()
    while not rings() and time.time() - began < 15:
        time.sleep(0.5)
    check(what, rings(), f"after {time.time() - began:.0f} s")
    say(f"   after {time.time() - began:.1f} s")


def why_silent():
    for line in shell("dumpsys", "audio").splitlines():
        if re.search(r"RINGTONE|state:started|- mode|ringer mode|Focus stack|STREAM_RING|exclusive", line, re.I):
            say(f"   audio: {line.strip()[:260]}")
    for line in shell("dumpsys", "notification", "--noredact").splitlines():
        if re.search(r"SoundNotif|VibrateNotif|EffectsSuppress|DisableNotif|mCallState|mSystemReady|InCall|olite|ooldown|valanche", line):
            say(f"   notification: {line.strip()[:260]}")
    for line in shell("logcat", "-d", "-t", "4000").splitlines():
        if re.search(r"NotificationAttention|Muting|onPanelRevealed|clearEffects", line):
            say(f"   log: {line[:260]}")


def lets_ring():
    """A simulated Android 10 starts with all sounds of notifications off, until it has been locked once."""
    off = lambda: "mDisableNotificationEffects=true" in shell("dumpsys", "notification", "--noredact")
    if not off():
        return
    for line in shell("dumpsys", "statusbar").splitlines():
        if re.search(r"disable|pkg=", line, re.I):
            say(f"   status bar: {line.strip()[:200]}")
    say(f"   set up: {shell('settings', 'get', 'global', 'device_provisioned')} {shell('settings', 'get', 'secure', 'user_setup_complete')}")
    shell("locksettings", "set-pin", "1234")
    shell("input", "keyevent", "223")
    time.sleep(3)
    check("can be unlocked", unlock())
    shell("locksettings", "clear", "--old", "1234")
    home()
    say(f"   all sounds of notifications off: {off()}, locked: {is_locked()}, in front: {front()}")


def is_locked():
    return "KeyguardShowing=true" in shell("dumpsys", "activity", "activities")


def unlock():
    """With the code 1234, which only goes in where the phone asks for it."""
    for _ in range(5):
        shell("input", "keyevent", "224")
        time.sleep(1)
        shell("wm", "dismiss-keyguard")
        time.sleep(2)
        if is_locked():
            shell("input", "text", "1234")
            shell("input", "keyevent", "66")
            time.sleep(2)
        if not is_locked():
            return True
        shell("input", "keyevent", "223")  # what was typed so far is forgotten
        time.sleep(2)
    return False


def awake():
    """Whether the screen is on."""
    return "mWakefulness=Awake" in shell("dumpsys", "power")


def requests():
    try:
        return open("/tmp/requests.log").read().splitlines()
    except OSError:
        return []


def address():
    saved = shell("cat", f"/data/data/{APP}/shared_prefs/notifications.xml")
    found = re.search(r'name="phone">([^<]+)<', saved)
    return found.group(1) if found else ""


def send(kind, chat=None, name="Mira", wait=True, picture=True, **more):
    """Sends it and waits until the phone shows it."""
    global number
    number += 1
    news = dict(kind=kind, chat=chat or MIRA, at=int(time.time() * 1000), **{"from": dict(id=name.lower(), name=name)}, **more)
    if kind in ("message", "reaction"):
        news.setdefault("message", f"00000000-0000-4000-8000-00000000{number}")
        news["html"] = news["text"]
    lines()
    before = json.dumps(shown())
    start = time.time()
    answer = subprocess.run(["node", "android-check/send.mjs"], input=json.dumps(dict(
        token=phone, news=news, picture="http://localhost:4599/face.png" if picture else None, groupPicture="http://localhost:4599/cabin.png" if "group" in more else None)), capture_output=True, text=True)
    say(f"sent {kind} from {name}: {answer.stdout.strip()} {answer.stderr.strip()[:300]}")
    own = {"message": 1, "reaction": 2, "incoming-call": 3, "missed-call": 4}.get(kind)
    while wait and time.time() - start < 40:
        now = shown()
        if json.dumps(now) != before and (not own or own in [n["id"] for n in now]):
            say(f"   there after {time.time() - start:.1f} s")
            return True
        time.sleep(0.4)
    return False


def call(kind, **more):
    return send(kind, call=CALL, video=False, **more)


def home():
    for _ in range(4):  # the key can get lost while the phone is busy
        shell("input", "keyevent", "3")
        time.sleep(1.5)
        if APP not in front():
            return


def shade(open_it=True):
    shell("cmd", "statusbar", "expand-notifications" if open_it else "collapse")
    time.sleep(1.5)


def clear():
    shell("cmd", "statusbar", "collapse")
    shell("am", "force-stop", APP)
    time.sleep(1)


def start():
    shell("am", "start", "-W", "-n", f"{APP}/.MainActivity")
    ready = wait_for("mira")
    time.sleep(1)
    return ready


def close():
    """As Android does it when it needs the memory. After "force stop" nothing would arrive."""
    home()
    time.sleep(6)
    shell("am", "kill", APP)
    time.sleep(1)
    check("the app is closed", not shell("pidof", APP), shell("pidof", APP))


# What is tried

def question():
    shell("am", "start", "-W", "-n", f"{APP}/.MainActivity")
    wait_for("mira")
    time.sleep(4)
    if sdk >= 33:
        shot("1-question")
        # Right after its first start the phone is too busy to say where its buttons are.
        for _ in range(6):
            tap_on("permission_allow_button", 20)
            time.sleep(2)
            if "Permission" not in front():
                break
        check("asks for permission", "Permission" not in front(), front())
        if "Permission" in front():  # then without the button, or the rest of the walk would be for nothing
            shell("pm", "grant", APP, "android.permission.POST_NOTIFICATIONS")
            shell("am", "force-stop", APP)
            start()
    settle()
    # Takes a second on a real phone; a simulated one first brings Google's services up to date.
    began = time.time()
    while not address() and time.time() - began < 180:
        time.sleep(2)
    check("Google gives the phone an address", bool(address()), f"after {time.time() - began:.0f} seconds")
    if not address():
        for line in shell("logcat", "-d").splitlines():
            if re.search(r"FirebaseMessaging|Firebase-Installations|no address for notif|CheckinService|GCM +:|GmsRpc|isolated.*gms", line):
                say(f"   log: {line[:220]}")
    # Until it has looked through its own sounds, a brand-new phone has no ringtone.
    began = time.time()
    while shell("settings", "get", "system", "ringtone") in ("", "null") and time.time() - began < 120:
        time.sleep(2)
    say(f"   its ringtone after {time.time() - began:.0f} s: {shell('settings', 'get', 'system', 'ringtone')}")
    lets_ring()
    # Google's connection to a brand-new phone takes up to a minute more. Until then nothing arrives.
    global phone
    phone = address()
    home()
    began = time.time()
    while not shown() and time.time() - began < 150:
        send("message", LENA, "Lena", text="First", wait=False)
        time.sleep(4)
    check("the first one arrives", bool(shown()))
    say(f"   after {time.time() - began:.0f} s")


def in_front():
    start()
    send("message", LENA, "Lena", text="Are we still on for dinner tonight? 🍝", wait=False)
    time.sleep(6)
    check("chat list in front: nothing shows", not shown(), str(shown()))
    press("mira")
    send("message", MIRA, "Mira", text="Have a look at this 🙂", wait=False)
    time.sleep(5)
    check("the same chat in front: nothing shows", not shown(), str(shown()))
    check("another chat in front: shows", send("message", LENA, "Lena", text="Are we still on for dinner tonight? 🍝"))
    shot("2-other-chat")
    check("the banner can be tapped", tap_banner("Are we still on for dinner tonight\\? 🍝"))
    sees("the tapped chat opens", "Lena")
    shot("2-tapped")
    check("the tapped one is gone", not shown(), str(shown()))


def behind():
    start()
    home()
    check("a message shows", send("message", LENA, "Lena", text="Are we still on for dinner tonight? 🍝"))
    shot("3-01-message", 822, 80)
    send("message", LENA, "Lena", text="I found a nice place.")
    check("two messages of one chat are one notification", len(shown()) == 1, str(shown()))
    send("message", TRIP, "Jonas", text="I booked the cabin for Saturday.", group="Weekend trip")
    send("reaction", TOM, "Tom", text="Older message 177", emoji="❤️", message="00000000-0000-4000-8000-000000001089")
    call("missed-call")
    began = time.time()
    while len(shown()) != 4 and time.time() - began < 6:  # while Android bundles them, it does not name them all
        time.sleep(1)
    check("four in all", len(shown()) == 4, str(shown()))
    shade()
    time.sleep(3)  # until then they still move
    shot("3-02-shade", 822, 80)
    send("read", TRIP)
    check("what was read elsewhere is gone", TRIP not in [n["name"] for n in shown()], str(shown()))
    # Several together are one bundle for Android, and a tap on that only opens the app. So one at a time.
    clear()
    start()
    home()
    send("reaction", TOM, "Tom", text="Older message 177", emoji="❤️", message="00000000-0000-4000-8000-000000001089")
    shade()
    check("the reaction can be tapped", tap_on("Reacted ❤️ to “Older message 177”"))
    sees("the reaction opens its message", 'lit "Older message 177')
    shot("3-03-reaction-tapped")
    home()
    call("missed-call")
    shade()
    shot("3-04-shade-again", 822, 80)
    check("the missed call can be tapped", tap_on("Missed voice call"))
    sees("the missed call opens the Calls page", "Calls")
    shot("3-05-missed-tapped")
    check("reaction and missed call are gone", not [n for n in shown() if n["channel"] != "messages"], str(shown()))
    shell("am", "start", "-n", f"{APP}/.MainActivity")
    time.sleep(3)
    say(f"left after opening the app: {shown()}")


def closed():
    start()
    early = len(requests())
    close()
    check("shows while the app is closed", send("message", MIRA, "Mira", text="Have a look at this 🙂"))
    time.sleep(3)
    told = [line for line in requests()[early:] if "/rpc/message_arrived" in line]
    say("   asked before: " + str([line[:150] for line in requests()[:early]]))
    say("   asked now: " + str([line[:150] for line in told]))
    check("the sender is told that it has arrived", len(told) == 1 and "00000000-0000-4000-8000-00000000" in told[0] and address()[:20] in told[0], str(len(told)))
    check("the app stays closed", APP not in front(), front())
    shot("4-01-closed")
    shade()
    check("it can be tapped", tap_on("Have a look at this 🙂"))
    sees("the closed app opens the chat", "Mira", 60)
    shot("4-02-opened")
    # Coming back later must not open that chat again.
    shell("input", "keyevent", "4")
    time.sleep(1)
    home()


def decline():
    start()
    close()
    before = len(requests())
    check("a call shows while the app is closed", call("incoming-call"))
    time.sleep(1)
    shot("5-01-ring", 822, 80)
    starts_to_ring("and rings")
    time.sleep(20)
    check("still rings after 20 s", rings())
    shot("5-02-ring-later")
    check("has the button Decline", tap_banner("Decline"))
    for _ in range(20):
        time.sleep(1)
        if len(requests()) > before:
            break
    say(f"   told after the tap: {before} before, now " + str([line[:150] for line in requests()]))
    check("the server was told", len(requests()) == before + 1 and CALL in requests()[-1] and address()[:20] in requests()[-1], str(len(requests())))
    check("silent and gone", not rings() and not shown(), str(shown()))
    check("the app stays closed", APP not in front(), front())


def over():
    start()
    close()
    call("incoming-call")
    call("missed-call")
    time.sleep(1)
    check("missed takes the place of the ring", [n["channel"] for n in shown()] == ["missed-calls"] and not rings(), str(shown()))
    shot("6-01-missed")
    call("incoming-call")
    call("call-accepted")
    time.sleep(1)
    check("answered elsewhere: silent", [n["channel"] for n in shown()] == ["missed-calls"] and not rings(), str(shown()))
    call("incoming-call")
    time.sleep(66)
    check("does not ring forever", [n["channel"] for n in shown()] == ["missed-calls"] and not rings(), str(shown()))


def accept():
    shell("pm", "grant", APP, "android.permission.RECORD_AUDIO")
    start()
    write_to_mira("Call me now")
    time.sleep(2)
    shot("7-01-rings-in-the-app")
    call("incoming-call", wait=False)
    time.sleep(5)
    check("rings in the app: no notification", not shown(), str(shown()))
    home()
    check("rings behind", call("incoming-call"))
    check("has the button to accept", tap_banner("Answer|Accept"))
    sees("the call is accepted", "In call")
    shot("7-02-accepted")
    check("silent and gone", not rings() and not shown(), str(shown()))
    clear()
    start()
    write_to_mira("Ring at the next start")
    time.sleep(2)
    close()
    check("rings while closed", call("incoming-call"))
    check("has the button to accept", tap_banner("Answer|Accept"))
    sees("the call is accepted in the closed app", "In call", 60)
    shot("7-03-accepted-from-closed")


def locked():
    shell("pm", "grant", APP, "android.permission.RECORD_AUDIO")
    shell("locksettings", "set-pin", "1234")
    start()
    write_to_mira("Ring at the next start")
    time.sleep(2)
    close()
    shell("input", "keyevent", "223")
    time.sleep(3)
    send("message", LENA, "Lena", text="Are we still on for dinner tonight? 🍝")
    time.sleep(1)
    shell("input", "keyevent", "224")
    time.sleep(2)
    shot("8-01-locked-message", 822, 80)
    shell("input", "keyevent", "223")
    time.sleep(3)
    before = len(requests())
    call("incoming-call")
    time.sleep(3)
    shot("8-02-locked-ring", 822, 80)
    check("the call fills the screen", "CallActivity" in front(), front())
    check("and switches it on", awake())
    starts_to_ring("rings")
    if not rings():
        why_silent()
    check("can be declined", tap_on("Decline"))
    time.sleep(3)
    check("the server was told", len(requests()) == before + 1, str(len(requests())))
    check("silent", not rings())
    shot("8-03-declined")
    shell("input", "keyevent", "223")
    time.sleep(3)
    call("incoming-call")
    time.sleep(3)
    call("missed-call")
    time.sleep(2)
    check("closes when the caller gives up", "CallActivity" not in front() and not rings(), front())
    shot("8-04-missed")
    shell("input", "keyevent", "223")
    time.sleep(3)
    call("incoming-call")
    time.sleep(3)
    check("can be accepted", tap_on("Accept"))
    time.sleep(3)
    shot("8-05-asks-for-the-code")
    shell("input", "text", "1234")
    shell("input", "keyevent", "66")
    sees("the call is accepted once the code is right", "In call", 60)
    shot("8-06-accepted")
    shell("locksettings", "clear", "--old", "1234")


def many():
    """Since Android 16 a phone turns the sound down when an app has much to say. Does a call still ring then?"""
    start()
    home()
    for n, (chat, name) in enumerate([(LENA, "Lena"), (MIRA, "Mira"), (TOM, "Tom"), (LENA, "Lena"), (MIRA, "Mira"), (LENA, "Lena")]):
        send("message", chat, name, text=f"Message {n + 1}")
    call("incoming-call")
    starts_to_ring("rings after many messages")
    call("missed-call")
    # In the first minutes after its start a phone makes an exception for calls, later no more.
    while float(shell("cat", "/proc/uptime").split()[0]) < 300:
        time.sleep(5)
    began = time.strftime("%m-%d %H:%M:%S")
    for n in range(5):
        call("incoming-call")
        starts_to_ring(f"somebody calls again and again, {n + 1}")
        call("missed-call")
    time.sleep(3)  # it writes that down a moment later
    rung = [line.split(",")[1:] for line in alerts(began) if "|3|call-" in line]
    check("each time as loud as the first time", len(rung) == 5 and all(line[1] == "1" and line[3:4] in ([], ["0"]) for line in rung), str(rung))
    knows = "set_dnd" in shell("cmd", "notification", "help")  # Android 10 cannot be told that way
    for how in ("priority", "alarms") if knows else ():
        shell("cmd", "notification", "set_dnd", how)
        time.sleep(2)
        call("incoming-call")
        time.sleep(4)
        check(f"Do Not Disturb, {how}: silent", not rings())
        call("missed-call")
    shell("cmd", "notification", "set_dnd", "off")
    time.sleep(2)
    call("incoming-call")
    starts_to_ring("rings again after Do Not Disturb")
    call("missed-call")
    close()
    shell("input", "keyevent", "223")
    time.sleep(3)
    for n in range(3):
        send("message", LENA, "Lena", text=f"Locked {n + 1}", wait=False)
    call("incoming-call")
    starts_to_ring("rings on the locked phone right after a message")
    check("fills the locked screen", "CallActivity" in front() and awake(), front())
    if not rings():
        why_silent()
    call("missed-call")


def alerts(since=""):
    """What the phone itself wrote down: vibrates, sounds, blinks, turned down (0, 1 or 2, since Android 15), silent and why."""
    log = adb("logcat", "-b", "events", "-d").decode(errors="replace").splitlines()
    return [line[:200].rstrip("]") for line in log if "notification_alert" in line and APP in line and line[:14] >= since]


def xiaomi():
    """As on one of Xiaomi's phones: the card above the menu bar, and the lines in the settings that open the phone's own pages."""
    start()
    check("the card is there", wait_for("showme", 20), str(sorted(page()["places"])))
    time.sleep(4)  # a simulated phone draws late
    shot("9-1-card")
    press("showme", 3)
    check("all three lines can be seen at once", all(f"open{nr}" in page()["places"] for nr in (1, 2, 3)), str(sorted(page()["places"])))
    shot("9-2-lines")
    for nr in (1, 2, 3):
        press(f"open{nr}", 4)
        check(f"line {nr} opens the phone's settings", "com.android.settings" in front(), front())
        say(f"   {shell('dumpsys', 'activity', 'activities').split('act=android.settings.')[-1][:60]}")
        shot(f"9-{nr + 2}-line-{nr}")
        shell("input", "keyevent", "4")
        time.sleep(3)
        check("and back again", APP in front(), front())
    press("close", 2)
    check("the card is gone", "showme" not in page()["places"])
    clear()
    start()
    time.sleep(6)
    check("and stays away", "showme" not in page()["places"])


def sign_out():
    start()
    home()
    send("message", LENA, "Lena", text="Are we still on for dinner tonight? 🍝")
    say("shortcuts: " + str(len(re.findall(rf"ShortcutInfo {{id={LENA}", shell("dumpsys", "shortcut")))))
    time.sleep(10)  # the banner lies over "Sign out"
    shell("am", "start", "-n", f"{APP}/.MainActivity")
    time.sleep(2)
    if "back" in page()["places"]:
        press("back")
    press("signout")
    time.sleep(3)
    say(f"the page: {page()['view']}, {sorted(page()['places'])}")
    check("signed out: nothing is left", not shown() and not address(), str(shown()))
    send("message", LENA, "Lena", text="Are you there?", wait=False)
    time.sleep(8)
    check("and nothing arrives any more", not shown(), str(shown()))


def arrives(what, text, seconds=40):
    end = time.time() + seconds
    while time.time() < end:
        if send("message", LENA, "Lena", text=text):
            return check(what, True)
    check(what, False, str(shown()))


def swiped():
    """Closed the way people do it: swiped away from the list of open apps."""
    start()
    home()
    shell("input", "keyevent", "KEYCODE_APP_SWITCH")
    time.sleep(3)
    shot("a-1-open-apps")
    shell("input", "swipe", "540", "1200", "540", "150", "150")
    time.sleep(3)
    shot("a-2-swiped-away")
    home()
    say(f"after swiping it away: process {shell('pidof', APP) or 'gone'}, stopped by force: {'stopped=true' in shell('dumpsys', 'package', APP).split('User 0:')[-1][:300]}")
    arrives("shows after the app was swiped away", "Swiped away")


def updated():
    start()
    home()
    before = address()
    say(adb("install", "-r", "app.apk").decode().strip()[-60:])
    time.sleep(5)
    check("still has its address after an update", address() == before and bool(before))
    arrives("shows after an update, before the app was opened again", "Updated")


def doze():
    start()
    close()
    shell("input", "keyevent", "223")
    shell("dumpsys", "battery", "unplug")
    time.sleep(2)
    say(f"sleeps: {shell('dumpsys', 'deviceidle', 'force-idle')}, {shell('dumpsys', 'deviceidle', 'get', 'deep')}")
    arrives("shows while the phone sleeps deeply", "Sleeping")
    say(f"now: {shell('dumpsys', 'deviceidle', 'get', 'deep')}")
    shell("dumpsys", "deviceidle", "unforce")
    shell("dumpsys", "battery", "reset")
    shell("input", "keyevent", "224")


def restarted():
    global phone
    start()
    home()
    adb("reboot")
    time.sleep(20)
    adb("wait-for-device")
    began = time.time()
    while shell("getprop", "sys.boot_completed") != "1" and time.time() - began < 240:
        time.sleep(3)
    adb("root")
    time.sleep(5)
    adb("wait-for-device")
    lines()
    shell("input", "keyevent", "224")
    shell("wm", "dismiss-keyguard")
    say(f"the phone is there again after {time.time() - began:.0f} s, the app: {shell('pidof', APP) or 'not running'}")
    phone = address()
    arrives("shows after the phone was started again, before the app was opened", "Started again", 180)
    shot("a-3-started-again")


lines()
sdk = int(shell("getprop", "ro.build.version.sdk"))
say(f"Android {shell('getprop', 'ro.build.version.release')}, {sdk}")
face = Image.new("RGB", (600, 800), "#6366f1")
draw = ImageDraw.Draw(face)
draw.ellipse((180, 180, 420, 440), fill="#f2d3b3")
draw.ellipse((90, 470, 510, 1000), fill="#1e293b")
face.save("/tmp/face.png")
cabin = Image.new("RGB", (800, 600), "#bfdbfe")
draw = ImageDraw.Draw(cabin)
draw.polygon([(0, 420), (210, 150), (400, 380), (560, 190), (800, 430), (800, 600), (0, 600)], fill="#64748b")
draw.rectangle((0, 440, 800, 600), fill="#4d7c0f")
draw.polygon([(270, 330), (400, 210), (530, 330)], fill="#7c2d12")
draw.rectangle((295, 330, 505, 480), fill="#b45309")
draw.rectangle((370, 390, 430, 480), fill="#fde68a")
cabin.save("/tmp/cabin.png")
phone = address()
scenes = [question, in_front, behind, closed, swiped, updated, doze, restarted, decline, over, accept, locked, many, xiaomi, sign_out]
for scene in scenes:
    if only and scene.__name__ not in only and scene is not question:
        continue
    say(f"--- {scene.__name__}")
    try:
        scene()
    except Exception as error:
        check(f"{scene.__name__} runs through", False, repr(error))
        shot(f"x-{scene.__name__}")
    phone = address()
    clear()
for line in alerts():
    say(f"   {line}")
say(f"{len(failed)} FAILED: {failed}" if failed else "all fine")
