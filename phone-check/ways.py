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

# The second round: what iOS 27 looks at may be noted down while focus() runs, so the page must be ready before it.
WRITE_IN = """
export function writeIn(box: HTMLElement | null) {
  if (!box) return;
  if (!makesRoomForKeyboard() || isWriting()) return box.focus({ preventScroll: makesRoomForKeyboard() });
%s}

/** The room gets its true height once the keyboard has come, and closes if none comes. */
"""
if site in ("early", "feint", "first", "after"):
    swap("App.tsx", "    editorRef.current?.focus({ preventScroll: makesRoomForKeyboard() });\n", "    writeIn(editorRef.current);\n")
    swap("App.tsx", "      editor.focus({ preventScroll: true });\n", "      writeIn(editor);\n")
    swap("App.tsx", 'import { afterKeyboardCame, makesRoomForKeyboard } from "./keyboardSpace";', 'import { afterKeyboardCame, writeIn } from "./keyboardSpace";')
    swap("keyboardSpace.ts", "      if (makesRoomForKeyboard()) (event.target as Element).closest<HTMLElement>(MESSAGE_BOX)?.focus({ preventScroll: true });\n", """      const box = (event.target as Element).closest<HTMLElement>(MESSAGE_BOX);
      if (!box || !makesRoomForKeyboard() || isWriting()) return;
      HOLD
      writeIn(box);
""".replace("HOLD\n", "event.preventDefault();\n" if site == "first" else "\n"))

def write_in(body):
    swap("keyboardSpace.ts", "\n/** The room gets its true height once the keyboard has come, and closes if none comes. */\n", WRITE_IN % body)

if site == "early":
    # The message box is in its place before the cursor comes.
    swap("index.css", ".phone-picker[data-slides],\n:root[data-makes-room] .phone-picker:not([data-open]) {", ".phone-picker[data-slides] {")
    write_in("""  makeRoom(expectedHeight());
  box.focus({ preventScroll: true });
""")
if site == "feint":
    # The same, but only while focus() runs: nobody sees it, and the box then rises with the keyboard as before.
    swap("index.css", "/* Otherwise a finger at the end", ":root[data-feint] .phone-picker { transition: none !important; }\n\n/* Otherwise a finger at the end")
    write_in("""  const root = document.documentElement;
  root.toggleAttribute("data-feint", true);
  makeRoom(expectedHeight());
  box.focus({ preventScroll: true });
  makeRoom(0);
  box.getBoundingClientRect();
  root.toggleAttribute("data-feint", false);
  box.getBoundingClientRect();
  makeRoom(expectedHeight());
""")
if site == "first":
    # A hidden field at the top gets the cursor first, the message box once the keyboard has come.
    write_in("""  if (isKeyboardUp()) return box.focus({ preventScroll: true });
  let first = document.querySelector<HTMLElement>("#first-field");
  if (!first) {
    first = document.createElement("div");
    first.id = "first-field";
    first.contentEditable = "true";
    first.style.cssText = "position:fixed;top:80px;left:20px;width:2px;height:20px;opacity:0;font-size:16px;overflow:hidden;pointer-events:none";
    document.body.append(first);
  }
  makeRoom(expectedHeight());
  first.focus({ preventScroll: true });
  afterKeyboardCame(() => box.focus({ preventScroll: true }));
""")
if site == "after":
    # Safari may slide the page up. The room opens when the keyboard is there, and the page goes back in the same step.
    swap("index.css", ".phone-picker[data-slides],\n:root[data-makes-room] .phone-picker:not([data-open]) {", ".phone-picker[data-slides] {")
    swap("keyboardSpace.ts", "    makeRoom(expectedHeight());\n    waiting", "    waiting")
    write_in("""  box.focus();
""")
if site == "anchor":
    # Safari 27 is the first that holds on to what is on the screen when something above changes.
    swap("index.css", "/* Otherwise a finger at the end", "html, body, .message-flow-surface { overflow-anchor: none; }\n\n/* Otherwise a finger at the end")
