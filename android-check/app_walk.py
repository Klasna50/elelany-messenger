"""Temporary: walks through the Android app on a simulated phone, with made-up chats.
The page itself tells where things are (watch.js, by way of /tmp/where.json)."""
import io, json, re, subprocess, sys, time
from PIL import Image, ImageStat

ADB = sys.argv[1]
APP = "com.elelany.messenger"
# Where the page begins on the screen: below the phone's own bar.
top = 0.0


def adb(*words, **more):
    return subprocess.run([ADB, *words], capture_output=True, **more).stdout


def shell(*words):
    return adb("shell", *words).decode(errors="replace").strip()


def say(text):
    print("STEP", time.strftime("%H:%M:%S"), text, flush=True)


def page():
    try:
        return json.load(open("/tmp/where-4173.json"))
    except (OSError, ValueError):
        return {"site": "", "time": 0, "places": {}, "height": 0, "page": 0, "ratio": 1, "tapped": []}


def front():
    found = re.search(r"(?:topResumedActivity|mResumedActivity|ResumedActivity)[^\n]*?\s(\S+/\S+)", shell("dumpsys", "activity", "activities"))
    return found.group(1) if found else "?"


def shot(name, wide=300):
    picture = Image.open(io.BytesIO(adb("exec-out", "screencap", "-p"))).convert("RGB")
    picture.resize((wide, wide * picture.height // picture.width), Image.LANCZOS).save(f"/tmp/shots/{name}.jpg", quality=55)
    now = page()
    say(f"picture {name}, seen {now['height']:.0f} of {now['page']}, keyboard {'mInputShown=true' in shell('dumpsys', 'input_method')}, in front {front()}")


def fresh():
    for _ in range(40):
        if time.time() * 1000 - page()["time"] < 1200:
            return True
        time.sleep(0.25)
    return False


def wait_for(name, seconds=90):
    for _ in range(seconds):
        if name in page()["places"] and time.time() * 1000 - page()["time"] < 3000:
            return True
        time.sleep(1)
    return False


def press(name, picture, at_once=False, rest=2.0):
    fresh()
    now = page()
    if name not in now["places"]:
        say(f"no {name} for {picture}, only {sorted(now['places'])}")
        return False
    x, y = now["places"][name]
    shell("input", "tap", str(round(x * now["ratio"])), str(round(top + y * now["ratio"])))
    if at_once:
        shot(f"{picture}-at-once")
    time.sleep(rest)
    shot(picture)
    return True


def write(text):
    shell("input", "text", text.replace(" ", "%s"))
    time.sleep(1)


def back(picture):
    shell("input", "keyevent", "4")
    time.sleep(2)
    shot(picture)


def home_again():
    if APP not in front():
        shell("am", "start", "-n", f"{APP}/.MainActivity")
        time.sleep(3)


def pid():
    return shell("pidof", APP)


def answer(which):
    """Presses a button of Android's own question."""
    shell("uiautomator", "dump", "/sdcard/window.xml")
    found = re.search(rf'resource-id="[^"]*{which}"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', shell("cat", "/sdcard/window.xml"))
    if not found:
        say(f"no {which} on the screen")
        return False
    left, up, right, down = map(int, found.groups())
    shell("input", "tap", str((left + right) // 2), str((up + down) // 2))
    time.sleep(3)
    return True


def questions(size):
    """The microphone question, dismissed several times, then refused, then allowed."""
    for n in range(1, 5):
        before = pid()
        press("call", f"q{size}-{n}-asked", rest=4)
        back(f"q{size}-{n}-dismissed")
        say(f"size {size}, question {n} dismissed: app was {before}, is {pid()}, in front {front()}")
        if pid() != before or APP not in front():
            home_again()
            wait_for("mira", 20)
        if "call" not in page()["places"]:
            press("mira", f"q{size}-{n}-chat-again")


def settle():
    """Finds out how far below the screen's top the page begins."""
    global top
    for _ in range(8):
        if top:
            return
        ratio = page()["ratio"]
        shell("input", "tap", str(round(250 * ratio)), str(round(110 * ratio)))
        time.sleep(3)
        if page()["tapped"]:
            top = (110 - page()["tapped"][1]) * ratio


def page_process():
    """The page runs in a process of its own."""
    found = re.findall(r"am_proc_start: \[\d+,(\d+),\d+,[^\n]*?\{com\.elelany\.messenger/org\.chromium", shell("logcat", "-b", "events", "-d"))
    return found[-1] if found else ""


def end_page(name):
    """Ends that process, as Android does when memory is short."""
    app, was = pid(), page_process()
    shell("kill", "-9", was)
    time.sleep(1)
    shot(f"{name}-at-once")
    time.sleep(7)
    alive = fresh()
    shot(f"{name}-later")
    say(f"{name}: the page's process {was} ended, now {page_process()}; app was {app}, is {pid() or 'GONE'}; the page {'answers' if alive else 'does not answer'}, in front {front()}")


if "fonts" in sys.argv:
    # Whoever holds on to a provider of Google's services goes down with them. Which one, and for how long?
    adb("reverse", "tcp:4173", "tcp:4173")
    for n in range(1, 4):
        shell("am", "force-stop", APP)
        time.sleep(4)
        shell("am", "start", "-n", f"{APP}/.MainActivity")
        start, held = time.time(), {}
        opened = False
        while time.time() - start < 25:
            now, provider = time.time() - start, ""
            for line in shell("dumpsys", "activity", "providers").splitlines():
                if "ContentProviderRecord{" in line:
                    provider = line.split("}")[0].split()[-1]
                elif "-> " in line and APP in line:
                    counts = re.search(r"s\d+/\d+ u\d+/\d+", line)
                    held.setdefault((provider, counts.group(0) if counts else line.strip()), [now, now])[1] = now
            if now > 14 and not opened:
                settle()
                press("mira", f"f-{n}-chat", rest=0)
                opened = True
        for (provider, counts), (first, last) in held.items():
            say(f"start {n}: {provider} {counts} from {first:.1f} to {last:.1f} s")
    sys.exit(0)

if "return" in sys.argv:
    # The app once stayed white when it was opened again after 20 seconds.
    adb("reverse", "tcp:4173", "tcp:4173")
    adb("logcat", "-b", "events", "-c")
    adb("logcat", "-G", "16M")
    say("Android " + shell("getprop", "ro.build.version.release") + ", " + shell("cat", "/proc/meminfo").split("\n")[0])
    shell("am", "start", "-W", "-n", f"{APP}/.MainActivity")
    wait_for("mira")
    time.sleep(4)
    settle()
    ratio = page()["ratio"]

    def drawn():
        """How much there is to see between the phone's own bars. An empty page has next to nothing."""
        picture = Image.open(io.BytesIO(adb("exec-out", "screencap", "-p"))).convert("L")
        wide, high = picture.size
        return round(ImageStat.Stat(picture.crop((0, high // 8, wide, high * 7 // 8))).stddev[0], 1)

    def asleep(pids):
        """When Android put these processes to sleep and woke them up."""
        lines = shell("logcat", "-b", "events", "-d", "-v", "time").splitlines()
        return [re.sub(r"^\S+ (\S+) ./(\w+)\s*\([ \d]+\): ", r"\1 \2 ", x)[:90] for x in lines if re.search(r"am_(un)?freeze", x) and any(p and f"[{p}," in x for p in pids)][-6:]

    number = 0
    for place, ways in (("list", ("home", "back")), ("activity", ("home", "back")), ("chat", ("home",))):
        if place == "activity":
            shell("input", "tap", str(round(204 * ratio)), str(round(top + 383 * ratio)))
            time.sleep(2)
        if place == "chat":
            shell("input", "tap", str(round(80 * ratio)), str(round(top + 383 * ratio)))
            time.sleep(2)
            press("mira", "w-chat")
        shot(f"w-{place}")
        for way in ways:
            for away in (3, 13, 22, 40):
                number += 1
                before = (pid(), page_process())
                shell("input", "keyevent", "3" if way == "home" else "4")
                time.sleep(away)
                shell("am", "start", "-n", f"{APP}/.MainActivity")
                seen = []
                for wait in (1.5, 3, 6):
                    time.sleep(wait)
                    seen.append(drawn())
                    if seen[-1] > 5:
                        break
                alive, after = fresh(), (pid(), page_process())
                say(f"round {number}: {place}, left by {way} for {away} s, seen {seen}, the page {'answers' if alive else 'IS SILENT'}, processes {before}{' stayed' if before == after else f' became {after}'}, sleep {asleep(before)}")
                if seen[-1] <= 5:
                    shot(f"w-{number}-white")
                    shell("input", "tap", str(round(250 * ratio)), str(round(110 * ratio)))
                    time.sleep(3)
                    say(f"round {number}: after a touch {drawn()}, tapped {page()['tapped']}")
                    shell("input", "keyevent", "3")
                    time.sleep(3)
                    shell("am", "start", "-n", f"{APP}/.MainActivity")
                    time.sleep(5)
                    say(f"round {number}: opened once more {drawn()}")
                    if drawn() <= 5:
                        shell("am", "force-stop", APP)
                        shell("am", "start", "-W", "-n", f"{APP}/.MainActivity")
                        wait_for("mira")
                        time.sleep(4)
                        say(f"round {number}: started anew {drawn()}")
    sys.exit(0)

if "remedies" in sys.argv:
    # What makes the web view draw again? The made-up app does what the intent says when it comes back.
    adb("reverse", "tcp:4173", "tcp:4173")
    say("Android " + shell("getprop", "ro.build.version.release") + ", WebView " + " ".join(re.findall(r"versionName=(\S+)", shell("dumpsys", "package", "com.google.android.webview"))[:1]))
    say(shell("am", "start", "-W", "-n", f"{APP}/.MainActivity").replace("\n", " "))
    if not wait_for("mira"):
        shot("nothing")
        say("the page has not come up")
        sys.exit(1)
    time.sleep(4)
    settle()
    ratio = page()["ratio"]

    def drawn():
        """How much there is to see between the phone's own bars. An empty page has next to nothing."""
        picture = Image.open(io.BytesIO(adb("exec-out", "screencap", "-p"))).convert("L")
        wide, high = picture.size
        return round(ImageStat.Stat(picture.crop((0, high // 8, wide, high * 7 // 8))).stddev[0], 1)

    for turn in (1, 2):
        for remedy in ("none", "invalidate", "invalidate-later", "pause-resume", "hide-show", "script", "script-later", "none", "preraster", "none-after-preraster", "no-preraster"):
            before = pid()
            shell("input", "keyevent", "3")
            time.sleep(14)
            shell("am", "start", "-n", f"{APP}/.MainActivity", "--es", "remedy", remedy)
            seen = []
            for wait in (0.6, 1, 2, 3):
                time.sleep(wait)
                seen.append(drawn())
            say(f"turn {turn}, {remedy}: seen {seen}" + ("" if before == pid() else ", and the app is a new one"))
            if seen[-1] <= 5:
                shell("input", "tap", str(round(250 * ratio)), str(round(110 * ratio)))
                time.sleep(2)
                say(f"   after a touch {drawn()}")
    print(shell("logcat", "-d", "-v", "time", "-s", "Remedy"), flush=True)
    sys.exit(0)

if "renderer" in sys.argv:
    adb("root")
    time.sleep(6)
    adb("reverse", "tcp:4173", "tcp:4173")
    adb("logcat", "-b", "events", "-c")
    for where in ("question", "chat", "home"):
        shell("am", "force-stop", APP)
        time.sleep(4)
        shell("am", "start", "-W", "-n", f"{APP}/.MainActivity")
        wait_for("mira")
        time.sleep(4)
        settle()
        press("mira", f"r-{where}-1-chat")
        if where == "question":
            press("call", f"r-{where}-2-asked", rest=4)
        if where == "home":
            shell("input", "keyevent", "3")
            time.sleep(3)
        end_page(f"r-{where}-3")
        if where == "question":
            back(f"r-{where}-4-back")
        home_again()
        time.sleep(4)
        shot(f"r-{where}-5-app")
        press("mira", f"r-{where}-6-chat-again")
        if where == "chat":
            end_page(f"r-{where}-7-again-within-a-minute")
    sys.exit(0)

if "video" in sys.argv:
    adb("reverse", "tcp:4173", "tcp:4173")
    adb("logcat", "-c")
    adb("logcat", "-b", "events", "-c")
    shell("am", "start", "-W", "-n", f"{APP}/.MainActivity")
    wait_for("mira")
    time.sleep(4)
    for _ in range(8):
        if top:
            break
        ratio = page()["ratio"]
        shell("input", "tap", str(round(250 * ratio)), str(round(110 * ratio)))
        time.sleep(3)
        if page()["tapped"]:
            top = (110 - page()["tapped"][1]) * ratio
    press("mira", "v-chat")
    before = pid()
    press("video", "v-1-asked", rest=5)
    answer("permission_allow_foreground_only_button")
    shot("v-2-asked")
    answer("permission_allow_foreground_only_button")
    time.sleep(5)
    shot("v-3-calling")
    press("camera", "v-4-camera-off", rest=3)
    press("camera", "v-5-camera-on", rest=3)
    press("endcall", "v-6-ended")
    press("video", "v-7-again", rest=6)
    press("endcall", "v-8-ended")
    say(f"video: app was {before}, is {pid()}, in front {front()}")
    sys.exit(0)

if "again" in sys.argv:
    # The app once disappeared while the microphone question stood in front of it. Is it the app, or does it go down with
    # Google's own services, which a new phone restarts by itself after a minute or two?
    adb("root")
    time.sleep(6)
    adb("reverse", "tcp:4173", "tcp:4173")
    adb("logcat", "-c")
    adb("logcat", "-b", "events", "-c")
    lost = 0
    for n in range(1, 15):
        services = n % 2 == 0
        shell("am", "force-stop", APP)
        shell("settings", "put", "system", "font_scale", "1.3" if n % 4 > 1 else "1.0")
        time.sleep(4)
        shell("am", "start", "-W", "-n", f"{APP}/.MainActivity")
        wait_for("mira")
        time.sleep(1.5)
        while not top:
            ratio = page()["ratio"]
            shell("input", "tap", str(round(250 * ratio)), str(round(110 * ratio)))
            time.sleep(3)
            if page()["tapped"]:
                top = (110 - page()["tapped"][1]) * ratio
        before = pid()
        fresh()
        for name, rest in (("mira", 2.5), ("attach", 3)):
            fresh()
            x, y = page()["places"].get(name, (0, 0))
            shell("input", "tap", str(round(x * page()["ratio"])), str(round(top + y * page()["ratio"])))
            time.sleep(rest)
        shell("input", "keyevent", "4")
        time.sleep(2.5)
        fresh()
        x, y = page()["places"].get("call", (0, 0))
        shell("input", "tap", str(round(x * page()["ratio"])), str(round(top + y * page()["ratio"])))
        time.sleep(2.5)
        asked = "GrantPermissions" in front()
        if services:
            shell("kill -9 $(pidof com.google.android.gms com.google.android.gms.persistent)")
        time.sleep(5)
        now = pid()
        lost += now != before
        say(f"round {n}: asked {asked}, Google's services {'ended' if services else 'left alone'}, app was {before}, is {now or 'GONE'}")
        if now != before:
            shot(f"a{n}-gone")
        shell("input", "keyevent", "4")
        time.sleep(1)
    say(f"the app was lost {lost} times")
    sys.exit(0)

if "questions" in sys.argv:
    adb("reverse", "tcp:4173", "tcp:4173")
    say("Android " + shell("getprop", "ro.build.version.release") + ", memory " + shell("cat", "/proc/meminfo").split("\n")[0])
    adb("logcat", "-c")
    adb("logcat", "-b", "events", "-c")
    for size in ("1.0", "1.3"):
        shell("am", "force-stop", APP)
        shell("settings", "put", "system", "font_scale", size)
        time.sleep(4)
        shell("am", "start", "-W", "-n", f"{APP}/.MainActivity")
        wait_for("mira")
        time.sleep(4)
        ratio = page()["ratio"]
        top = 0.0
        shell("input", "tap", str(round(250 * ratio)), str(round(110 * ratio)))
        time.sleep(1.5)
        if page()["tapped"]:
            top = (110 - page()["tapped"][1]) * ratio
        press("mira", f"q{size}-chat")
        questions(size)
    before = pid()
    press("call", "q-asked", rest=4)
    answer("permission_deny_button")
    shot("q-refused")
    say(f"refused: app was {before}, is {pid()}")
    press("call", "q-asked-again", rest=4)
    answer("permission_allow_foreground_only_button")
    shot("q-allowed")
    time.sleep(3)
    say(f"allowed: app was {before}, is {pid()}, places {sorted(page()['places'])}")
    press("endcall", "q-call-ended")
    press("call", "q-called-again", rest=5)
    back("q-back-during-call")
    say(f"back during a call: app was {before}, is {pid()}, in front {front()}")
    sys.exit(0)


adb("reverse", "tcp:4173", "tcp:4173")
shell("settings", "put", "secure", "show_ime_with_hard_keyboard", "1")
say("Android " + shell("getprop", "ro.build.version.release") + ", WebView " + shell("dumpsys", "package", "com.google.android.webview").split("versionName=")[-1].split()[0])
if "large" in sys.argv:
    # As many people have it: Android's own setting for larger text.
    shell("settings", "put", "system", "font_scale", "1.3")
    time.sleep(3)
adb("logcat", "-c")
say(shell("am", "start", "-W", "-n", f"{APP}/.MainActivity").replace("\n", " "))
if not wait_for("mira"):
    shot("00-nothing", 412)
    say("the page has not come up")
    sys.exit(1)
film = subprocess.Popen([ADB, "shell", "screenrecord", "--time-limit", "100", "--size", "540x1200", "--bit-rate", "1500000", "/sdcard/film.mp4"])
time.sleep(5)
settle()
ratio = page()["ratio"]
say(f"the page begins at {top / ratio}, ratio {ratio}, tapped {page()['tapped']}")
shot("01-list", 412)
if "photos" not in sys.argv:
    press("mira", "02-chat")
    press("composer", "03-keyboard", True)
    write("Hello there")
    shot("04-written")
    press("send", "05-sent", True)
    time.sleep(4)
    shot("06-answered")
    press("smiley", "07-emojis", True)
    press("emoji", "08-emoji-written")
    press("smiley", "09-keyboard-again", True)
    write("ok")
    press("send", "10-sent-with-emoji")
    back("11-back-closes-keyboard")
    shell("input", "swipe", "540", "900", "540", "1700", "200")
    time.sleep(2)
    shot("12-scrolled")
    shell("input", "swipe", "540", "1700", "540", "700", "200")
    time.sleep(2)
    press("bubble", "13-message-buttons")
    press("attach", "14-choose-a-file", rest=4)
    back("15-back-from-files")
    home_again()
    press("call", "16-call", rest=5)
    back("17-back-from-permission")
    home_again()
    press("endcall", "18-call-ended")
    film.wait()
    adb("pull", "/sdcard/film.mp4", "/tmp/film-app.mp4")
    if not page()["places"].get("mira"):
        back("19-back-to-list")
press("trip", "20-group-with-photos")
wait_for("link", 20)
time.sleep(4)
for _ in range(8):
    fresh()
    if "picture" in page()["places"]:
        break
    shell("input", "swipe", "540", "900", "540", "1300", "500")
    time.sleep(1.5)
press("picture", "21-photo", rest=4)
press("download", "22-download", rest=9)
home_again()
shot("23-app-again")
back("24-back-from-photo")
press("link", "24b-link", rest=9)
home_again()
back("25-back-to-list")
press("calls", "26-calls")
press("settings", "27-settings")
back("28-back-from-settings")
back("29-back-to-list-again")
back("29b-back-leaves")
shell("am", "start", "-n", f"{APP}/.MainActivity")
time.sleep(3)
shot("30-opened-again")
time.sleep(4)
shot("30-opened-again-later")
shell("settings", "put", "system", "user_rotation", "1")
shell("settings", "put", "system", "accelerometer_rotation", "0")
time.sleep(3)
shot("31-turned", 600)
shell("settings", "put", "system", "user_rotation", "0")
