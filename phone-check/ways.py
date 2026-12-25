# Temporary: other ways to keep an iPhone from sliding the page up when the keyboard comes.
import sys
site, src = sys.argv[1:]

def swap(name, old, new):
    text = open(f"{src}/{name}", encoding="utf8").read()
    assert text.count(old) == 1, (name, old)
    open(f"{src}/{name}", "w", encoding="utf8").write(text.replace(old, new))

if site == "jump":
    # The message box is in its place at once, so there is nothing to slide for.
    swap("index.css", ".phone-picker[data-slides],\n:root[data-makes-room] .phone-picker:not([data-open]) {", ".phone-picker[data-slides] {")
if site == "trick":
    # For two pictures the field seems to be far above.
    swap("keyboardSpace.ts", "    makeRoom(expectedHeight());\n", """    makeRoom(expectedHeight());
    const box = document.activeElement as HTMLElement;
    box.style.transform = "translateY(-2000px)";
    requestAnimationFrame(() => requestAnimationFrame(() => (box.style.transform = "")));
""")
if site == "back":
    # The page goes back at once.
    swap("keyboardSpace.ts", '  window.addEventListener("scroll", () => {\n', """  window.addEventListener("scroll", () => {
    if (isWriting() && makesRoomForKeyboard() && window.scrollY) window.scrollTo(0, 0);
""")
