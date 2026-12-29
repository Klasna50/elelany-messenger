"""Temporary: does a sticker that was tapped once stand in the chat once? stickers_walk.py <adb> <name>"""
import os
exec(open(os.path.join(os.path.dirname(__file__), "chats_walk.py")).read().split("\nready()  # the walk")[0])


def count():
    fresh()
    return page()["calm"].get("stickers") or {"sent": 0, "onTheirWay": 0, "twice": 0, "missing": 0}


def words(now): return f"{now['sent']} sent, {now['onTheirWay']} on their way, {now['twice']} twice, {now['missing']} missing"


ready()
for who, title in (("mira", "Mira"), ("rowtom", "Tom"), ("rowweekend", "Weekend trip")):
    say(f"=== {title}")
    press(who, 3)
    press("smiley", 2)
    press("stickers", 1.5)
    # One after the other, then the same one again while the last is just being seen.
    for nr in range(8):
        press("sticker", 2.5 if nr < 5 else 0.3)
        say(f"   {title}, sticker {nr + 1}: {words(count())}")
    for _ in range(8):
        now = count()
        if not now["onTheirWay"]: break
        time.sleep(1.5)
    shot(f"{title.split()[0]}-1", 480)
    fine = lambda now: not now["onTheirWay"] and not now["twice"] and not now["missing"]
    check(f"{title}: something was sent", now["sent"] > 0, str(now["sent"]))
    check(f"{title}: every sticker stands in the chat once", fine(now), words(now))
    back()
    time.sleep(1.3)
    press("composer", 1)
    shell("input", "text", "Hello")
    time.sleep(1)
    press("send", 3)
    now = count()
    check(f"{title}: and also after a text", fine(now), words(now))
    shot(f"{title.split()[0]}-2", 480)
    for _ in range(4):
        fresh()
        if "mira" in page()["places"] and "composer" not in page()["places"]: break
        back()
        time.sleep(1.3)
say("the end")
