"""Temporary: does a sticker that was tapped once stand in the chat once? stickers_walk.py <adb> <name>"""
import os
exec(open(os.path.join(os.path.dirname(__file__), "chats_walk.py")).read().split("\nready()  # the walk")[0])


def count():
    fresh()
    calm = page()["calm"]
    return calm.get("stickers") or {"shown": 0, "onTheirWay": 0}, calm.get("sent", 0)


ready()
for who, title in (("mira", "Mira"), ("rowtom", "Tom"), ("rowweekend", "Weekend trip")):
    say(f"=== {title}")
    press(who, 3)
    before, sent_before = count()
    press("smiley", 2)
    press("stickers", 1.5)
    for nr in range(6):
        press("sticker", 2.5)
        now, sent = count()
        say(f"   {title}, sticker {nr + 1}: {sent - sent_before} sent, {now['shown'] - before['shown']} shown, {now['onTheirWay']} on their way")
    for _ in range(8):
        now, sent = count()
        if not now["onTheirWay"]: break
        time.sleep(1.5)
    shot(f"{title.split()[0]}-1", 480)
    check(f"{title}: something was sent", sent > sent_before, str(sent - sent_before))
    check(f"{title}: every sticker stands in the chat once", now["shown"] - before["shown"] == sent - sent_before and not now["onTheirWay"],
          f"{sent - sent_before} sent, {now['shown'] - before['shown']} shown, {now['onTheirWay']} still waiting")
    back()
    time.sleep(1.3)
    press("composer", 1)
    shell("input", "text", "Hello")
    time.sleep(1)
    press("send", 3)
    now, sent = count()
    check(f"{title}: and also after a text", now["shown"] - before["shown"] == sent - sent_before, f"{sent - sent_before} sent, {now['shown'] - before['shown']} shown")
    shot(f"{title.split()[0]}-2", 480)
    for _ in range(4):
        fresh()
        if "mira" in page()["places"] and "composer" not in page()["places"]: break
        back()
        time.sleep(1.3)
say("the end")
