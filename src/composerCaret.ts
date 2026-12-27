/**
 * Writing into the message box while the cursor is not in it. With the emoji
 * picker open on a phone, putting it there would bring the keyboard back.
 * `remembered` is where the cursor was last; without one it is the end.
 */

const BLOCKS = "div, p, ul, ol, li, blockquote, h1, h2, h3, h4, h5, h6";
const isBlock = (node: Node | null) => node instanceof Element && node.matches(BLOCKS);
const isLineBreak = (node: Node | null) => node?.nodeName === "BR";
/** Also line breaks in the source of something pasted, and the mark that holds a style chosen before typing. */
const isBlank = (text: string) => /^\u200B*$|^\s*\n\s*$/.test(text);
const all = (nodes: Node[], what: string) =>
  nodes.flatMap((node) => (node instanceof Element ? (node.matches(what) ? [node] : Array.from(node.querySelectorAll(what))) : []));
const isEmpty = (nodes: Node[]) => nodes.every((node) => isBlank(node.textContent || "")) && !all(nodes, "img").length;

function placeIn(editor: HTMLElement, remembered: Range | null) {
  if (remembered && editor.contains(remembered.commonAncestorContainer)) return remembered;

  let line: Node = editor;
  while (isBlock(line.lastChild)) line = line.lastChild!;
  const end = document.createRange();
  end.selectNodeContents(line);
  // A line break at the very end only keeps an empty line open.
  if (isLineBreak(line.lastChild)) end.setEndBefore(line.lastChild!);
  end.collapse(false);
  return end;
}

/** Behind the last letter, where people go on writing a message that they change. */
export function putCursorAtEnd(editor: HTMLElement) {
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(placeIn(editor, null));
  editor.scrollTop = editor.scrollHeight;
}

export function insertHtmlAt(editor: HTMLElement, remembered: Range | null, html: string): Range {
  const place = placeIn(editor, remembered);
  place.deleteContents();
  const line = lineAt(place);
  if (isEmpty(line)) all(line, "br").pop()?.remove();
  const content = place.createContextualFragment(html);
  const last = content.lastElementChild;
  place.insertNode(content);
  place.collapse(false);
  last?.scrollIntoView({ block: "nearest" });
  return place;
}

/** What the backspace key does: takes away one character, one picture or one line break. */
export function deleteBefore(editor: HTMLElement, remembered: Range | null): Range {
  const place = placeIn(editor, remembered);

  if (place.collapsed) {
    const before = lastBefore(editor, place);
    if (!before) return place;
    if (!joinLines(before, place)) {
      if (before instanceof Text) deleteCharacter(before, place);
      else before.remove();
    }
  } else {
    place.deleteContents();
  }

  if (isEmpty([editor]) && all([editor], "br").length < 2) {
    // Without any leftovers the hint in the box comes back.
    editor.replaceChildren();
  } else if (needsLineBreak(editor, place)) {
    place.insertNode(document.createElement("br"));
    place.collapse(true);
  }
  return place;
}

/** The last piece of text, picture or line break that begins before the place. */
function lastBefore(editor: HTMLElement, place: Range): Text | Element | null {
  const nodes = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let last: Text | Element | null = null;
  while (nodes.nextNode()) {
    const node = nodes.currentNode as Text | Element;
    if (node instanceof Text ? isBlank(node.data) : !node.matches("img, br")) continue;
    const parent = node.parentNode!;
    const begins = node instanceof Text ? place.comparePoint(node, 0) : place.comparePoint(parent, Array.prototype.indexOf.call(parent.childNodes, node));
    if (begins >= 0) break;
    last = node;
  }
  return last;
}

function deleteCharacter(text: Text, place: Range) {
  const end = text === place.startContainer ? place.startOffset : text.length;
  const characters = Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text.data.slice(0, end)));
  const last = characters.reverse().find(({ segment }) => segment !== "\u200B") || characters[0];
  text.deleteData(last.index, end - last.index);
}

const blockOf = (node: Node) => (node instanceof Element ? node : node.parentElement!).closest(BLOCKS)!;

/** What is in the cursor's line. Text can also stand directly in the box, between lines that have their own block. */
function lineAt(place: Range): ChildNode[] {
  const block = blockOf(place.startContainer);
  let inner: Node = place.startContainer;
  while (inner !== block && inner.parentNode !== block) inner = inner.parentNode!;
  const nodes = Array.from(block.childNodes);
  const index = inner === block ? place.startOffset : nodes.indexOf(inner as ChildNode);
  let from = index;
  while (from > 0 && !isBlock(nodes[from - 1])) from -= 1;
  let to = index;
  while (to < nodes.length && !isBlock(nodes[to])) to += 1;
  return nodes.slice(from, to);
}

/** A line without anything in it is only there with a line break at its end. */
function needsLineBreak(editor: HTMLElement, place: Range) {
  const line = lineAt(place);
  const before = lastBefore(editor, place);
  if (before && !isLineBreak(before) && line.some((node) => node.contains(before))) return false;
  const rest = place.cloneRange();
  if (line.length) rest.setEndAfter(line[line.length - 1]);
  const after = Array.from(rest.cloneContents().childNodes);
  return isEmpty(after) && !all(after, "br").length;
}

/**
 * With the cursor at the beginning of a line, that line moves up behind the one
 * above. Returns false if it is not at the beginning of one.
 */
function joinLines(before: Text | Element, place: Range) {
  const line = lineAt(place);
  const breaks = all(line, "br").length;
  if ((isEmpty(line) && !breaks) || line.some((node) => node.contains(before))) return false;

  const block = blockOf(place.startContainer);
  const above = blockOf(before);
  let end = before;
  while (end.parentNode !== above) end = end.parentNode as Element;
  if (isLineBreak(before)) place.setStartBefore(before);
  else place.setStartAfter(end);
  place.collapse(true);

  // A line break that only kept an empty line open is not needed any more.
  if (isEmpty(line) && breaks === 1) {
    line.forEach((node) => node.remove());
  } else {
    end.after(...line);
    if (isLineBreak(before)) before.remove();
  }

  for (let empty: Element | null = block; empty && !empty.hasChildNodes(); ) {
    const parent: Element | null = empty.parentElement;
    empty.remove();
    empty = parent;
  }
  return true;
}
