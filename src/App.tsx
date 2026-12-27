import { KeepAwake } from "@capacitor-community/keep-awake";
import { App as PhoneApp } from "@capacitor/app";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Session } from "@supabase/supabase-js";
import { dateText, membersText, t, tAny, useLanguage, type TextKey } from "./language";
import { AppearanceSetting } from "./AppearanceSetting";
import { useDark } from "./appearance";
import { darkThemeStyle, darkTint, isPaleGray, messageColorsOnDark, readableOnDark } from "./darkColors";
import { LanguageSetting } from "./LanguageSetting";
import { isPhoneApp, onPhoneLayout, onTouchScreen, phoneUpdatesText, publicAppUrl, usePhoneLayout } from "./platform";
import { leaveNewest, usePressOutside } from "./pressOutside";
import { supabase } from "./supabaseClient";
import type { ContactRequestRow, Conversation, MessageRow, Profile, ReactionRow } from "./types";
import { ANIMATED_EMOJI_META } from "./animatedEmojiMeta";
import { FLOWER_STICKERS } from "./flowerStickers";
import { FLOWER_STICKERS_2 } from "./flowerStickers2";
import { sanitizeMessageHtml } from "./messageHtml";
import { attachedFileName, displayFileName, enhanceMessageHtml, firstLink, withDownloadName } from "./messageLinks";
import { LinkPreviewCard } from "./LinkPreviewCard";
import { attachmentItems, attachmentKeyFromClick, attachmentKind } from "./attachmentItems";
import { AttachmentViewer, VIEWER_STEP } from "./AttachmentViewer";
import { CallPhoneIcon, CallVideoIcon } from "./callIcons";
import { CallScreen } from "./CallScreen";
import { useCalls } from "./calls";
import { usePhoneCall } from "./phoneCall";
import { CallsPanel } from "./CallsPanel";
import { ContactsList } from "./ContactsList";
import { ContactProfile } from "./ContactProfile";
import { loadContactDetails, saveContactDetails, type ContactDetails } from "./contactDetails";
import { deleteBefore, insertHtmlAt } from "./composerCaret";
import { followNewest, watchNewest } from "./followNewest";
import { afterKeyboardCame, makesRoomForKeyboard, openKeyboard } from "./keyboardSpace";
import { appear, fly, takeOff } from "./messageMotion";
import MacNotificationsHint from "./MacNotificationsHint";
import { hasMacNotifications, openMacNotificationSettings, tellMissedCall, useMacNotifications } from "./macNotifications";
import { notificationsText, openNotificationSettings, stopPhoneNotifications, usePhoneNotifications, type PhoneNews } from "./phoneNotifications";
import { PhonePicker, type PickerItem, type PickerSection, type PickerTab } from "./PhonePicker";
import { PhoneTabBar, type PhoneTab } from "./PhoneTabBar";
import { picturesLoaded } from "./picturesLoaded";
import { shownSize, takeVideoPreview, useMissingVideoPreview, videoPreviewAttributes, type VideoPreview } from "./videoPreview";
import { AnimatedEmojiIcon, EmojiModernIcon, KeyboardIcon, StickerModernIcon } from "./pickerIcons";
import { isRepeatedTap } from "./secondTap";
import { CHAT_PHOTO, PROFILE_PICTURE, shrinkImage } from "./shrinkImage";
import fisherGirlCat from "./assets/stickers/sticker-fisher-girl-cat.png";
import pinkHeart from "./assets/stickers/sticker-pink-heart.png";
import pinkFlower from "./assets/stickers/sticker-pink-flower.png";
// Settings button artwork: the still frame is shown grayscaled, and the
// animated APNG (same koala) takes over on hover.
import koalaStatic from "./assets/ui/koala-static.png";
import koalaAnimated from "./assets/ui/koala-animated.png";

type ChatListItem = {
  conversation: Conversation;
  otherUser: Profile | null;
  members: Profile[];
  lastMessage: MessageRow | null;
  displayName: string;
  memberCount: number;
  avatar: string;
  avatarUrl: string | null;
  isGroup: boolean;
  unreadCount: number;
  // When this user joined. Messages older than this are not visible to them,
  // so the chat can explain the gap instead of just looking empty.
  joinedAt?: string | null;
};

// One chat as the server returns it, before it is dressed up as a ChatListItem.
type ChatRow = {
  conversation: Conversation;
  joinedAt: string | null;
  members: Array<{ user_id: string; profiles: Profile | null }>;
  lastMessage: MessageRow | null;
};

type ChatSortOption = "recent" | "unread" | "az" | "groups" | "private";

const CHAT_SORT_OPTIONS: Array<{ value: ChatSortOption; short: TextKey; label: TextKey }> = [
  { value: "recent", short: "Recent", label: "Recent" },
  { value: "unread", short: "Unread", label: "Unread first" },
  { value: "az", short: "A–Z", label: "A–Z" },
  { value: "groups", short: "Groups", label: "Groups first" },
  { value: "private", short: "Private", label: "Private first" },
];

type LocalPendingMessage = MessageRow & {
  is_local_pending?: boolean;
  local_status?: "sending" | "failed";
  local_client_id?: string;
};

type ComposerContext = {
  kind: "answer" | "quote";
  sourceMessageId: string;
  senderName: string;
  previewText: string;
  previewImageUrl?: string;
};

// Marks the step in the browser history that an open chat takes on a phone.
const CHAT_STEP = "elelanyChat";

type CallMode = "voice" | "video";
type CallStatus = "idle" | "calling" | "ringing" | "connecting" | "in-call";

type CallSignalRow = {
  id: string;
  call_id: string;
  conversation_id: string;
  sender_id: string;
  recipient_id?: string | null;
  type: "incoming-call" | "call-accepted" | "call-declined" | "call-ended" | "offer" | "answer" | "ice-candidate";
  payload?: Record<string, unknown> | null;
  created_at?: string;
};

type CallRow = {
  id: string;
  conversation_id: string;
  caller_id: string;
  mode: CallMode;
  status?: string;
  created_at?: string;
};

type SeenSummary = {
  seen_count: number;
  total_other_members: number;
  seen_names: string[];
};

type ActivityFeedItem = {
  id: string;
  type: "reaction";
  created_at: string;
  conversation_id: string;
  message_id: string;
  actor_id: string;
  actor_name: string;
  actor_avatar_url: string | null;
  emoji: string;
  message_preview: string;
  conversation_title: string;
  is_group: boolean;
  target_message?: MessageRow | null;
};

type AccentTheme = "emerald" | "sky" | "violet" | "rose" | "amber" | "slate" | "teal" | "cyan" | "blue" | "indigo" | "purple" | "fuchsia" | "pink" | "red" | "orange" | "lime" | "yellow" | "mint" | "lavender" | "coral" | "peach" | "aqua" | "navy" | "olive" | "stone" | "plum" | "forest" | "crimson" | "grape" | "turquoise" | "burgundy";
type UiTextSize = "compact" | "normal" | "large";
type AccentEffect = "plain" | "sunset" | "aurora" | "orchid" | "ocean" | "peach-glow" | "rose-milk" | "lavender-dream" | "mint-cream" | "golden-sand" | "sky-soft" | "coffee-cream" | "night-pearl" | "cherry-soft" | "mediterranean" | "spring-meadow" | "berry-cream" | "twilight" | "citrus" | "cotton-candy";

const ACCENT_THEMES: Array<{ id: AccentTheme; label: TextKey; swatch: string }> = [
  { id: "sky", label: "Sky", swatch: "#38bdf8" },
  { id: "emerald", label: "Emerald", swatch: "#34d399" },
  { id: "violet", label: "Violet", swatch: "#8b5cf6" },
  { id: "rose", label: "Rose", swatch: "#fb7185" },
  { id: "amber", label: "Amber", swatch: "#f59e0b" },
  { id: "slate", label: "Slate", swatch: "#64748b" },
  { id: "teal", label: "Teal", swatch: "#14b8a6" },
  { id: "cyan", label: "Cyan", swatch: "#06b6d4" },
  { id: "blue", label: "Blue", swatch: "#3b82f6" },
  { id: "indigo", label: "Indigo", swatch: "#6366f1" },
  { id: "purple", label: "Purple", swatch: "#a855f7" },
  { id: "fuchsia", label: "Fuchsia", swatch: "#d946ef" },
  { id: "pink", label: "Pink", swatch: "#ec4899" },
  { id: "red", label: "Red", swatch: "#ef4444" },
  { id: "orange", label: "Orange", swatch: "#f97316" },
  { id: "lime", label: "Lime", swatch: "#84cc16" },
  { id: "yellow", label: "Yellow", swatch: "#eab308" },
  { id: "mint", label: "Mint", swatch: "#10b981" },
  { id: "lavender", label: "Lavender", swatch: "#a78bfa" },
  { id: "coral", label: "Coral", swatch: "#fb7185" },
  { id: "peach", label: "Peach", swatch: "#fdba74" },
  { id: "aqua", label: "Aqua", swatch: "#22d3ee" },
  { id: "navy", label: "Navy", swatch: "#1e3a8a" },
  { id: "olive", label: "Olive", swatch: "#84cc16" },
  { id: "stone", label: "Stone", swatch: "#78716c" },
  { id: "plum", label: "Plum", swatch: "#7e22ce" },
  { id: "forest", label: "Forest", swatch: "#16a34a" },
  { id: "crimson", label: "Crimson", swatch: "#dc2626" },
  { id: "grape", label: "Grape", swatch: "#9333ea" },
  { id: "turquoise", label: "Turquoise", swatch: "#0d9488" },
  { id: "burgundy", label: "Burgundy", swatch: "#9f1239" },
];

const TEXT_SIZE_OPTIONS: Array<{ id: UiTextSize; label: TextKey; helper: TextKey }> = [
  { id: "compact", label: "Compact", helper: "Smaller UI text" },
  { id: "normal", label: "Normal", helper: "Current comfortable size" },
  { id: "large", label: "Large", helper: "Larger and easier to read" },
];

const ACCENT_EFFECTS: Array<{ id: AccentEffect; label: TextKey; helper: TextKey; swatch: string; vars?: React.CSSProperties }> = [
  { id: "plain", label: "Plain", helper: "Use the selected theme color", swatch: "var(--accent-400)" },
  { id: "sunset", label: "Sunset", helper: "Orange to purple glow", swatch: "linear-gradient(135deg, #fff7ed, #fed7aa, #ede9fe)", vars: { "--app-gradient-a": "#fff7ed", "--app-gradient-b": "#fed7aa", "--app-gradient-c": "#ede9fe" } as React.CSSProperties },
  { id: "aurora", label: "Aurora", helper: "Mint to sky softness", swatch: "linear-gradient(135deg, #ecfdf5, #ccfbf1, #dbeafe)", vars: { "--app-gradient-a": "#ecfdf5", "--app-gradient-b": "#ccfbf1", "--app-gradient-c": "#dbeafe" } as React.CSSProperties },
  { id: "orchid", label: "Orchid", helper: "Rose to lavender", swatch: "linear-gradient(135deg, #fff1f2, #fce7f3, #ede9fe)", vars: { "--app-gradient-a": "#fff1f2", "--app-gradient-b": "#fce7f3", "--app-gradient-c": "#ede9fe" } as React.CSSProperties },
  { id: "ocean", label: "Ocean", helper: "Aqua to blue calm", swatch: "linear-gradient(135deg, #ecfeff, #cffafe, #dbeafe)", vars: { "--app-gradient-a": "#ecfeff", "--app-gradient-b": "#cffafe", "--app-gradient-c": "#dbeafe" } as React.CSSProperties },
  { id: "peach-glow", label: "Peach Glow", helper: "Creamy peach and soft blush", swatch: "linear-gradient(135deg, #fff7ed, #ffe4d6, #f6d8ff)", vars: { "--app-gradient-a": "#fff7ed", "--app-gradient-b": "#ffe4d6", "--app-gradient-c": "#f6d8ff" } as React.CSSProperties },
  { id: "rose-milk", label: "Rose Milk", helper: "Gentle rose and milk white", swatch: "linear-gradient(135deg, #fff5f7, #ffe4ea, #fff0f5)", vars: { "--app-gradient-a": "#fff5f7", "--app-gradient-b": "#ffe4ea", "--app-gradient-c": "#fff0f5" } as React.CSSProperties },
  { id: "lavender-dream", label: "Lavender Dream", helper: "Soft violet with blush", swatch: "linear-gradient(135deg, #faf5ff, #efe4ff, #fff1fb)", vars: { "--app-gradient-a": "#faf5ff", "--app-gradient-b": "#efe4ff", "--app-gradient-c": "#fff1fb" } as React.CSSProperties },
  { id: "mint-cream", label: "Mint Cream", helper: "Fresh mint and warm cream", swatch: "linear-gradient(135deg, #f3fff8, #dffbee, #f7fff3)", vars: { "--app-gradient-a": "#f3fff8", "--app-gradient-b": "#dffbee", "--app-gradient-c": "#f7fff3" } as React.CSSProperties },
  { id: "golden-sand", label: "Golden Sand", helper: "Warm sand and honey glow", swatch: "linear-gradient(135deg, #fffaf0, #fff0c7, #ffe8d6)", vars: { "--app-gradient-a": "#fffaf0", "--app-gradient-b": "#fff0c7", "--app-gradient-c": "#ffe8d6" } as React.CSSProperties },
  { id: "sky-soft", label: "Sky Soft", helper: "Light sky and pale violet", swatch: "linear-gradient(135deg, #f1fbff, #dcefff, #f7f7ff)", vars: { "--app-gradient-a": "#f1fbff", "--app-gradient-b": "#dcefff", "--app-gradient-c": "#f7f7ff" } as React.CSSProperties },
  { id: "coffee-cream", label: "Coffee Cream", helper: "Elegant beige coffee tone", swatch: "linear-gradient(135deg, #fffaf5, #f3e2cf, #fff1df)", vars: { "--app-gradient-a": "#fffaf5", "--app-gradient-b": "#f3e2cf", "--app-gradient-c": "#fff1df" } as React.CSSProperties },
  { id: "night-pearl", label: "Night Pearl", helper: "Soft dark pearl mood", swatch: "linear-gradient(135deg, #111827, #1f2937, #312e81)", vars: { "--app-gradient-a": "#111827", "--app-gradient-b": "#1f2937", "--app-gradient-c": "#312e81" } as React.CSSProperties },
  { id: "cherry-soft", label: "Cherry Soft", helper: "Muted cherry and cream", swatch: "linear-gradient(135deg, #fff5f5, #ffe0e0, #fff1e8)", vars: { "--app-gradient-a": "#fff5f5", "--app-gradient-b": "#ffe0e0", "--app-gradient-c": "#fff1e8" } as React.CSSProperties },
  { id: "mediterranean", label: "Mediterranean", helper: "Aegean blue and sunny cream", swatch: "linear-gradient(135deg, #f2fbff, #dff3ed, #fff2d9)", vars: { "--app-gradient-a": "#f2fbff", "--app-gradient-b": "#dff3ed", "--app-gradient-c": "#fff2d9" } as React.CSSProperties },
  { id: "spring-meadow", label: "Spring Meadow", helper: "Fresh green and cream", swatch: "linear-gradient(135deg, #f0fdf4, #d9f9e6, #eefbe0)", vars: { "--app-gradient-a": "#f0fdf4", "--app-gradient-b": "#d9f9e6", "--app-gradient-c": "#eefbe0" } as React.CSSProperties },
  { id: "berry-cream", label: "Berry Cream", helper: "Soft berry and cream", swatch: "linear-gradient(135deg, #fff5f9, #ffe0ee, #fff0f5)", vars: { "--app-gradient-a": "#fff5f9", "--app-gradient-b": "#ffe0ee", "--app-gradient-c": "#fff0f5" } as React.CSSProperties },
  { id: "twilight", label: "Twilight", helper: "Blue into purple dusk", swatch: "linear-gradient(135deg, #eef2ff, #e0e7ff, #ede9fe)", vars: { "--app-gradient-a": "#eef2ff", "--app-gradient-b": "#e0e7ff", "--app-gradient-c": "#ede9fe" } as React.CSSProperties },
  { id: "citrus", label: "Citrus", helper: "Lemon and lime zest", swatch: "linear-gradient(135deg, #fefce8, #ecfccb, #fff7d6)", vars: { "--app-gradient-a": "#fefce8", "--app-gradient-b": "#ecfccb", "--app-gradient-c": "#fff7d6" } as React.CSSProperties },
  { id: "cotton-candy", label: "Cotton Candy", helper: "Pink and blue pastel", swatch: "linear-gradient(135deg, #fdf2ff, #fce7f3, #e0f2fe)", vars: { "--app-gradient-a": "#fdf2ff", "--app-gradient-b": "#fce7f3", "--app-gradient-c": "#e0f2fe" } as React.CSSProperties },
];

type RichTextPicker = "textColor" | "overlayColor" | "textSize";
type RichTextIconSize = "small" | "normal" | "large";
type RichTextToolbarMode = "hidden" | "text" | "emoji" | "all";
type ScreenshotEditorTool = "select" | "crop" | "pen" | "highlight" | "line" | "rectangle" | "arrow" | "text" | "eraser";
type ScreenshotRect = { x: number; y: number; width: number; height: number };

type ScreenshotPointerState = {
  active: boolean;
  mode: ScreenshotEditorTool;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  baseImageData: ImageData | null;
};

const SCREENSHOT_PAINT_COLORS = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#0ea5e9", "#6366f1", "#a855f7", "#ec4899", "#0f172a", "#ffffff"];

const RICH_TEXT_ICON_SIZE_OPTIONS: Array<{ id: RichTextIconSize; label: TextKey; helper: TextKey }> = [
  { id: "small", label: "Small", helper: "Compact toolbar icons" },
  { id: "normal", label: "Normal", helper: "Balanced default size" },
  { id: "large", label: "Large", helper: "Bigger editor icons" },
];

const RICH_TEXT_TOOLBAR_MODE_OPTIONS: Array<{ id: RichTextToolbarMode; label: TextKey; helper: TextKey }> = [
  { id: "hidden", label: "Hide all", helper: "Only show the menu button" },
  { id: "text", label: "View text editor", helper: "Bold, lists, colors, highlight and size" },
  { id: "emoji", label: "View emoji set only", helper: "Sticker, animated emoji and emoji buttons" },
  { id: "all", label: "View all", helper: "Text tools, media and emoji buttons" },
];

// Colour of the unread-count circle on the chat list. The number inside stays
// white; "Theme default" keeps the original dark badge so nothing changes for
// anyone who never opens this setting.
type UnreadBadgeColor = "default" | "red" | "black" | "green";
const UNREAD_BADGE_COLOR_VALUES: Record<UnreadBadgeColor, string> = {
  // Follows the user's chosen accent theme (the badge sits inside the themed
  // root, so this CSS var resolves to whatever theme color is selected).
  default: "var(--accent-500, #1e293b)",
  red: "#ef4444",
  black: "#0f172a",
  green: "#16a34a",
};
const UNREAD_BADGE_COLOR_OPTIONS: Array<{ id: UnreadBadgeColor; label: TextKey }> = [
  { id: "default", label: "Theme default" },
  { id: "red", label: "Red" },
  { id: "black", label: "Black" },
  { id: "green", label: "Green" },
];

const RICH_TEXT_COLORS = [
  "#0f172a",
  "#475569",
  "#dc2626",
  "#ea580c",
  "#ca8a04",
  "#16a34a",
  "#0d9488",
  "#0284c7",
  "#4f46e5",
  "#9333ea",
  "#db2777",
];

const COMPOSER_COLORS_ON_DARK = RICH_TEXT_COLORS.map((color) => {
  const rgb = `rgb(${[1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)).join(", ")})`;
  return `[data-theme="dark"] .composer-copy [style*="color: ${rgb}"]:not([style*="background-color: rgb"], [style*="background-color: rgb"] *) { color: ${readableOnDark(color)} !important; }`;
}).join("\n");

const RICH_TEXT_OVERLAY_COLORS = [
  "#fef3c7",
  "#ffedd5",
  "#dcfce7",
  "#ccfbf1",
  "#dbeafe",
  "#ede9fe",
  "#fce7f3",
  "#e2e8f0",
];

const RICH_TEXT_COLOR_LABELS: Record<string, TextKey> = {
  "#0f172a": "Ink",
  "#475569": "Slate",
  "#dc2626": "Rose red",
  "#ea580c": "Burnt orange",
  "#ca8a04": "Honey",
  "#16a34a": "Leaf",
  "#0d9488": "Teal",
  "#0284c7": "Ocean",
  "#4f46e5": "Indigo",
  "#9333ea": "Violet",
  "#db2777": "Berry",
  "#fef3c7": "Vanilla",
  "#ffedd5": "Peach cream",
  "#dcfce7": "Mint wash",
  "#ccfbf1": "Aqua mist",
  "#dbeafe": "Sky wash",
  "#ede9fe": "Lavender",
  "#fce7f3": "Blush",
  "#e2e8f0": "Soft stone",
};

function richTextColorLabel(color: string): string {
  const label = RICH_TEXT_COLOR_LABELS[color.toLowerCase()];
  return label ? t(label) : color;
}

const RICH_TEXT_SIZE_OPTIONS: Array<{ label: string; value: string; helper: TextKey }> = [
  { label: "S", value: "14px", helper: "Small" },
  { label: "M", value: "18px", helper: "Normal" },
  { label: "L", value: "22px", helper: "Large" },
  { label: "XL", value: "28px", helper: "Extra large" },
];


const RICH_EDITOR_ICON_CLASS = "rich-editor-svg";
// 1.7 renders crisply on Windows too; the old 0.92 hairline looked faint/blurry
// anywhere without macOS-grade subpixel smoothing.
const RICH_EDITOR_ICON_STROKE = 1.4;

function RichBoldIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={RICH_EDITOR_ICON_CLASS} fill="none" stroke="currentColor" strokeWidth={RICH_EDITOR_ICON_STROKE} strokeLinecap="round" strokeLinejoin="round">
      <path d="M7.5 5h5.6a3.4 3.4 0 0 1 0 6.8H7.5z" />
      <path d="M7.5 11.8h6.3a3.6 3.6 0 0 1 0 7.2H7.5z" />
    </svg>
  );
}

function RichItalicIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={RICH_EDITOR_ICON_CLASS} fill="none" stroke="currentColor" strokeWidth={RICH_EDITOR_ICON_STROKE} strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 5.5h-6" />
      <path d="M13 18.5H7" />
      <path d="M14.5 5.5 9.5 18.5" />
    </svg>
  );
}

function RichUnderlineIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={RICH_EDITOR_ICON_CLASS} fill="none" stroke="currentColor" strokeWidth={RICH_EDITOR_ICON_STROKE} strokeLinecap="round" strokeLinejoin="round">
      <path d="M7.5 5v5.8a4.5 4.5 0 0 0 9 0V5" />
      <path d="M6 19.5h12" />
    </svg>
  );
}

function RichBulletListIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={RICH_EDITOR_ICON_CLASS} fill="none" stroke="currentColor" strokeWidth={RICH_EDITOR_ICON_STROKE} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="5.2" cy="7" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="5.2" cy="12" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="5.2" cy="17" r="1.05" fill="currentColor" stroke="none" />
      <path d="M9.6 7h9.2" />
      <path d="M9.6 12h9.2" />
      <path d="M9.6 17h9.2" />
    </svg>
  );
}

function RichNumberedListIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={RICH_EDITOR_ICON_CLASS} fill="none" stroke="currentColor" strokeWidth={RICH_EDITOR_ICON_STROKE} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.7 6 5.9 5.2V9" />
      <path d="M4.5 11.1c.25-.5.75-.8 1.35-.8.7 0 1.2.42 1.2 1.02 0 .48-.3.82-.85 1.24L4.5 14h2.9" />
      <path d="M4.6 15.6c.28-.32.72-.5 1.25-.5.75 0 1.25.4 1.25.98 0 .5-.42.85-1.05.85.72 0 1.2.36 1.2.92 0 .62-.55 1.05-1.35 1.05-.55 0-1.02-.18-1.3-.5" />
      <path d="M10 7h8.8" />
      <path d="M10 12h8.8" />
      <path d="M10 17h8.8" />
    </svg>
  );
}

function RichTextColorIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={RICH_EDITOR_ICON_CLASS} fill="none" stroke="currentColor" strokeWidth={RICH_EDITOR_ICON_STROKE} strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.4 16.6 11 5.8h2l4.6 10.8" />
      <path d="M8.4 13.1h7.2" />
      <rect x="5.2" y="19.2" width="13.6" height="2.3" rx="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}

function RichOverlayColorIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={RICH_EDITOR_ICON_CLASS} fill="none" stroke="currentColor" strokeWidth={RICH_EDITOR_ICON_STROKE} strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.2 14.6 14.8 6a2.25 2.25 0 0 1 3.2 3.2l-8.6 8.6H6.2z" />
      <rect x="4.8" y="20" width="14.4" height="2.2" rx="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function RichTextSizeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={RICH_EDITOR_ICON_CLASS} fill="none" stroke="currentColor" strokeWidth={RICH_EDITOR_ICON_STROKE} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.8 6.6V5.2h9.4v1.4" />
      <path d="M8.5 5.2v13.4" />
      <path d="M6.4 18.6h4.2" />
      <path d="M14.6 12.6v-1.2h6.2v1.2" />
      <path d="M17.7 11.4v7.2" />
      <path d="M16.2 18.6h3" />
    </svg>
  );
}

function RichScreenshotIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={RICH_EDITOR_ICON_CLASS} fill="none" stroke="currentColor" strokeWidth={RICH_EDITOR_ICON_STROKE} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.2 8.6V6.2a2 2 0 0 1 2-2h2.4" />
      <path d="M15.4 4.2h2.4a2 2 0 0 1 2 2v2.4" />
      <path d="M19.8 15.4v2.4a2 2 0 0 1-2 2h-2.4" />
      <path d="M8.6 19.8H6.2a2 2 0 0 1-2-2v-2.4" />
      <circle cx="12" cy="12" r="2.6" />
    </svg>
  );
}

function RichToolbarMenuIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={RICH_EDITOR_ICON_CLASS} fill="none" stroke="currentColor" strokeWidth={RICH_EDITOR_ICON_STROKE} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="6.4" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="17.6" cy="12" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}


function CallMicIcon({ muted }: { muted?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3.8a2.8 2.8 0 0 0-2.8 2.8v5a2.8 2.8 0 0 0 5.6 0v-5A2.8 2.8 0 0 0 12 3.8Z" />
      <path d="M5.6 10.8a6.4 6.4 0 0 0 12.8 0" />
      <path d="M12 17.2v3" />
      <path d="M8.8 20.2h6.4" />
      {muted ? <path d="m4.8 4.8 14.4 14.4" /> : null}
    </svg>
  );
}

function PaperclipModernIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d="m20.2 11.2-8.1 8.1a5.15 5.15 0 0 1-7.28-7.28l8.7-8.7a3.45 3.45 0 0 1 4.88 4.88l-8.72 8.72a1.75 1.75 0 0 1-2.48-2.48l7.8-7.8" />
    </svg>
  );
}

function MessageEditMiniIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[24px] w-[24px]" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.8 19.2h4.1L18.6 9.5a2.45 2.45 0 0 0-3.46-3.46l-9.7 9.7-.64 3.46Z" />
      <path d="m13.9 7.3 2.8 2.8" />
    </svg>
  );
}

function MessageTrashMiniIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[24px] w-[24px]" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5.5 7.2h13" />
      <path d="M9.5 7.2V5.6h5v1.6" />
      <path d="M8 9.5v8.1c0 .9.55 1.4 1.45 1.4h5.1c.9 0 1.45-.5 1.45-1.4V9.5" />
      <path d="M10.5 11.4v5.2" />
      <path d="M13.5 11.4v5.2" />
    </svg>
  );
}

function emojiToTwemojiCodepoint(emoji: string, options?: { keepVariationSelector?: boolean }): string {
  return Array.from(emoji)
    .map((char) => char.codePointAt(0)?.toString(16))
    .filter((codepoint): codepoint is string => Boolean(codepoint))
    .filter((codepoint) => options?.keepVariationSelector || codepoint !== "fe0f")
    .join("-");
}

function twemojiCodepointCandidates(emoji: string): string[] {
  const raw = emojiToTwemojiCodepoint(emoji, { keepVariationSelector: true });
  const hasJoiner = raw.includes("-200d-");
  const normalized = emojiToTwemojiCodepoint(emoji, { keepVariationSelector: hasJoiner });

  return Array.from(new Set([normalized, raw, raw.replace(/-fe0f/g, ""), emojiToTwemojiCodepoint(emoji)]).values()).filter(Boolean);
}

function twemojiUrlFromCodepoint(codepoint: string): string {
  return `https://cdn.jsdelivr.net/gh/jdecked/twemoji@17.0.2/assets/svg/${codepoint}.svg`;
}

function twemojiUrl(emoji: string): string {
  return twemojiUrlFromCodepoint(twemojiCodepointCandidates(emoji)[0]);
}

function twemojiFallbackUrl(emoji: string): string {
  const candidates = twemojiCodepointCandidates(emoji);
  return twemojiUrlFromCodepoint(candidates[1] || candidates[0]);
}

function buildTwemojiImgHtml(emoji: string, className = "twemoji-inline"): string {
  return `<img data-twemoji="true" src="${twemojiUrl(emoji)}" data-fallback-src="${twemojiFallbackUrl(emoji)}" alt="${escapeHtml(emoji)}" draggable="false" class="${className}" />`;
}

function renderTwemojiHtml(html: string): string {
  return html
    .split(/(<[^>]+>)/g)
    .map((part) => {
      if (!part || part.startsWith("<")) return part;
      return part.replace(PLAIN_EMOJI_CLUSTER_RE, (emoji) => buildTwemojiImgHtml(emoji, "twemoji-inline"));
    })
    .join("");
}

function renderTextWithTwemoji(value: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;

  for (const match of value.matchAll(PLAIN_EMOJI_CLUSTER_RE)) {
    const emoji = match[0];
    const index = match.index ?? 0;

    if (index > lastIndex) {
      parts.push(value.slice(lastIndex, index));
    }

    parts.push(<TwemojiImage key={`${emoji}-${index}`} emoji={emoji} className="twemoji-inline h-[1em] w-[1em]" />);
    lastIndex = index + emoji.length;
  }

  if (lastIndex < value.length) {
    parts.push(value.slice(lastIndex));
  }

  return parts;
}

function TwemojiText({ value, className = "" }: { value: string; className?: string }) {
  return <span className={className}>{renderTextWithTwemoji(value)}</span>;
}

function TwemojiImage({ emoji, className = "inline-block h-[1em] w-[1em] align-[-0.12em]", loading = "lazy" }: { emoji: string; className?: string; loading?: "lazy" | "eager" }) {
  return (
    <img
      src={twemojiUrl(emoji)}
      data-fallback-src={twemojiFallbackUrl(emoji)}
      alt={emoji}
      draggable={false}
      loading={loading}
      className={className}
      onError={(event) => {
        const img = event.currentTarget;
        const fallback = img.dataset.fallbackSrc;

        if (fallback && img.src !== fallback) {
          img.src = fallback;
          return;
        }

        img.style.display = "none";
      }}
    />
  );
}

const renderPickerEmoji = (emoji: string) => <TwemojiImage emoji={emoji} loading="eager" className="h-full w-full" />;

const PLAIN_EMOJI_CLUSTER_RE = /((?:(?![0-9#*])[\p{Emoji}\p{Extended_Pictographic}])(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D(?:(?![0-9#*])[\p{Emoji}\p{Extended_Pictographic}])(?:\uFE0F|\p{Emoji_Modifier})?)*)/gu;

function buildTwemojiHtml(value: string, className: string): string {
  let output = "";
  let lastIndex = 0;

  for (const match of value.matchAll(PLAIN_EMOJI_CLUSTER_RE)) {
    const emoji = match[0];
    const index = match.index ?? 0;

    output += escapeHtml(value.slice(lastIndex, index));
    output += buildTwemojiImgHtml(emoji, className);

    lastIndex = index + emoji.length;
  }

  output += escapeHtml(value.slice(lastIndex));
  return output;
}


function ChatMenuMiniIcon({ type }: { type: "unread" | "read" | "star" | "bell" | "eyeOff" | "ban" | "trash" }) {
  const common = "h-[15px] w-[15px]";

  if (type === "unread") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={common} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="5.25" />
      </svg>
    );
  }

  if (type === "read") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={common} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.2 9.2 16.4 19 6.8" />
      </svg>
    );
  }

  if (type === "star") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={common} fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
        <path d="m12 4.8 2.15 4.36 4.8.7-3.47 3.39.82 4.78L12 15.77 7.7 18.03l.82-4.78-3.47-3.39 4.8-.7L12 4.8Z" />
      </svg>
    );
  }

  if (type === "bell") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={common} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 9.8a6 6 0 0 0-12 0c0 7-2.25 7.9-2.25 7.9h16.5S18 16.8 18 9.8Z" />
        <path d="M9.75 20a2.4 2.4 0 0 0 4.5 0" />
        <path d="m4.6 4.6 14.8 14.8" />
      </svg>
    );
  }

  if (type === "eyeOff") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={common} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3.75 12s2.8-5.25 8.25-5.25c1.18 0 2.25.24 3.2.62" />
        <path d="M20.25 12s-2.8 5.25-8.25 5.25c-1.18 0-2.25-.24-3.2-.62" />
        <path d="M10.2 10.2a2.55 2.55 0 0 0 3.6 3.6" />
        <path d="m4.8 4.8 14.4 14.4" />
      </svg>
    );
  }

  if (type === "ban") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" className={common} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="7.25" />
        <path d="m7 7 10 10" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={common} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5.5 7.2h13" />
      <path d="M9.5 7.2V5.6h5v1.6" />
      <path d="M8 9.5v8.1c0 .9.55 1.4 1.45 1.4h5.1c.9 0 1.45-.5 1.45-1.4V9.5" />
      <path d="M10.5 11.4v5.2" />
      <path d="M13.5 11.4v5.2" />
    </svg>
  );
}

function makeAccentVars(
  accent50: string,
  accent100: string,
  accent200: string,
  accent300: string,
  accent400: string,
  accent500: string,
  accent700: string,
  gradientB: string,
  gradientC: string
): React.CSSProperties {
  return {
    "--accent-50": accent50,
    "--accent-100": accent100,
    "--accent-200": accent200,
    "--accent-300": accent300,
    "--accent-400": accent400,
    "--accent-500": accent500,
    "--accent-700": accent700,
    "--app-gradient-a": "#f8fafc",
    "--app-gradient-b": gradientB,
    "--app-gradient-c": gradientC,
  } as React.CSSProperties;
}

const ACCENT_VARS: Record<AccentTheme, React.CSSProperties> = {
  sky: makeAccentVars("#f0f9ff", "#e0f2fe", "#bae6fd", "#7dd3fc", "#38bdf8", "#0ea5e9", "#0369a1", "#f0f9ff", "#ecfeff"),
  emerald: makeAccentVars("#ecfdf5", "#d1fae5", "#a7f3d0", "#6ee7b7", "#34d399", "#10b981", "#047857", "#ecfdf5", "#f0fdfa"),
  violet: makeAccentVars("#f5f3ff", "#ede9fe", "#ddd6fe", "#c4b5fd", "#8b5cf6", "#7c3aed", "#5b21b6", "#f5f3ff", "#faf5ff"),
  rose: makeAccentVars("#fff1f2", "#ffe4e6", "#fecdd3", "#fda4af", "#fb7185", "#f43f5e", "#be123c", "#fff1f2", "#fdf2f8"),
  amber: makeAccentVars("#fffbeb", "#fef3c7", "#fde68a", "#fcd34d", "#f59e0b", "#d97706", "#b45309", "#fffbeb", "#fff7ed"),
  slate: makeAccentVars("#f8fafc", "#f1f5f9", "#e2e8f0", "#cbd5e1", "#64748b", "#475569", "#334155", "#f1f5f9", "#e2e8f0"),
  teal: makeAccentVars("#f0fdfa", "#ccfbf1", "#99f6e4", "#5eead4", "#14b8a6", "#0d9488", "#0f766e", "#f0fdfa", "#ecfeff"),
  cyan: makeAccentVars("#ecfeff", "#cffafe", "#a5f3fc", "#67e8f9", "#06b6d4", "#0891b2", "#0e7490", "#ecfeff", "#f0f9ff"),
  blue: makeAccentVars("#eff6ff", "#dbeafe", "#bfdbfe", "#93c5fd", "#3b82f6", "#2563eb", "#1d4ed8", "#eff6ff", "#f0f9ff"),
  indigo: makeAccentVars("#eef2ff", "#e0e7ff", "#c7d2fe", "#a5b4fc", "#6366f1", "#4f46e5", "#3730a3", "#eef2ff", "#f5f3ff"),
  purple: makeAccentVars("#faf5ff", "#f3e8ff", "#e9d5ff", "#d8b4fe", "#a855f7", "#9333ea", "#7e22ce", "#faf5ff", "#f5f3ff"),
  fuchsia: makeAccentVars("#fdf4ff", "#fae8ff", "#f5d0fe", "#f0abfc", "#d946ef", "#c026d3", "#a21caf", "#fdf4ff", "#fdf2f8"),
  pink: makeAccentVars("#fdf2f8", "#fce7f3", "#fbcfe8", "#f9a8d4", "#ec4899", "#db2777", "#be185d", "#fdf2f8", "#fff1f2"),
  red: makeAccentVars("#fef2f2", "#fee2e2", "#fecaca", "#fca5a5", "#ef4444", "#dc2626", "#b91c1c", "#fef2f2", "#fff1f2"),
  orange: makeAccentVars("#fff7ed", "#ffedd5", "#fed7aa", "#fdba74", "#f97316", "#ea580c", "#c2410c", "#fff7ed", "#fffbeb"),
  lime: makeAccentVars("#f7fee7", "#ecfccb", "#d9f99d", "#bef264", "#84cc16", "#65a30d", "#4d7c0f", "#f7fee7", "#f0fdf4"),
  yellow: makeAccentVars("#fefce8", "#fef9c3", "#fef08a", "#fde047", "#eab308", "#ca8a04", "#a16207", "#fefce8", "#fffbeb"),
  mint: makeAccentVars("#ecfdf5", "#d1fae5", "#a7f3d0", "#6ee7b7", "#10b981", "#059669", "#047857", "#ecfdf5", "#f0fdfa"),
  lavender: makeAccentVars("#faf5ff", "#f3e8ff", "#e9d5ff", "#d8b4fe", "#a78bfa", "#8b5cf6", "#6d28d9", "#faf5ff", "#f5f3ff"),
  coral: makeAccentVars("#fff1f2", "#ffe4e6", "#fecdd3", "#fda4af", "#fb7185", "#f43f5e", "#be123c", "#fff1f2", "#fff7ed"),
  peach: makeAccentVars("#fff7ed", "#ffedd5", "#fed7aa", "#fdba74", "#fdba74", "#fb923c", "#c2410c", "#fff7ed", "#fffbeb"),
  aqua: makeAccentVars("#ecfeff", "#cffafe", "#a5f3fc", "#67e8f9", "#22d3ee", "#06b6d4", "#0e7490", "#ecfeff", "#f0fdfa"),
  navy: makeAccentVars("#eff6ff", "#dbeafe", "#bfdbfe", "#93c5fd", "#1e3a8a", "#1d4ed8", "#1e40af", "#eff6ff", "#eef2ff"),
  olive: makeAccentVars("#f7fee7", "#ecfccb", "#d9f99d", "#bef264", "#84cc16", "#65a30d", "#3f6212", "#f7fee7", "#fefce8"),
  stone: makeAccentVars("#fafaf9", "#f5f5f4", "#e7e5e4", "#d6d3d1", "#78716c", "#57534e", "#44403c", "#fafaf9", "#f5f5f4"),
  plum: makeAccentVars("#faf5ff", "#f3e8ff", "#e9d5ff", "#d8b4fe", "#7e22ce", "#6b21a8", "#581c87", "#faf5ff", "#fdf4ff"),
  forest: makeAccentVars("#f0fdf4", "#dcfce7", "#bbf7d0", "#86efac", "#22c55e", "#16a34a", "#166534", "#f0fdf4", "#ecfdf5"),
  crimson: makeAccentVars("#fef2f2", "#fee2e2", "#fecaca", "#fca5a5", "#ef4444", "#dc2626", "#991b1b", "#fef2f2", "#fff1f2"),
  grape: makeAccentVars("#faf5ff", "#f3e8ff", "#e9d5ff", "#d8b4fe", "#c084fc", "#9333ea", "#6b21a8", "#faf5ff", "#fdf4ff"),
  turquoise: makeAccentVars("#f0fdfa", "#ccfbf1", "#99f6e4", "#5eead4", "#2dd4bf", "#0d9488", "#115e59", "#f0fdfa", "#ecfeff"),
  burgundy: makeAccentVars("#fdf2f4", "#fce7ea", "#f9d0d8", "#f2a3b3", "#e11d48", "#9f1239", "#881337", "#fdf2f4", "#fff1f2"),
};

type ProfileWithAvatar = Profile & {
  avatar_url?: string | null;
};

type ConversationWithAvatar = Conversation & {
  avatar_url?: string | null;
};

function getConversationAvatarUrl(conversation: Conversation | null | undefined): string | null {
  return ((conversation as ConversationWithAvatar | null | undefined)?.avatar_url || null) as string | null;
}

function getAvatarUrl(profile: Profile | null | undefined): string | null {
  return ((profile as ProfileWithAvatar | null | undefined)?.avatar_url || null) as string | null;
}

function AvatarCircle({
  imageUrl,
  label,
  size = "md",
  online,
  showPresence = false,
}: {
  imageUrl?: string | null;
  label: string | null | undefined;
  size?: "sm" | "md" | "lg" | "xl";
  online?: boolean;
  showPresence?: boolean;
}) {
  const sizeClass = size === "sm" ? "h-8 w-8 text-[13px]" : size === "xl" ? "h-28 w-28 text-[36px]" : size === "lg" ? "h-12 w-12 text-[15px]" : "h-11 w-11 text-[15px]";
  const dotClass = size === "sm" ? "h-2.5 w-2.5" : size === "xl" ? "h-5 w-5 !bottom-1.5 !right-1.5" : "h-3 w-3";

  return (
    <div className={`relative flex shrink-0 items-center justify-center overflow-visible rounded-full bg-slate-50 font-semibold text-slate-600 ${sizeClass}`}>
      <div className="h-full w-full overflow-hidden rounded-full">
        {imageUrl ? (
          <img src={imageUrl} alt={label || t("Avatar")} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center">{initials(label)}</div>
        )}
      </div>

      {showPresence ? (
        <span
          className={`absolute bottom-0 right-0 rounded-full border-2 border-white shadow-sm ${dotClass}`}
          style={{ backgroundColor: online ? "#22c55e" : "rgb(var(--slate-300))" }}
          title={online ? t("Online") : t("Offline")}
          aria-label={online ? t("Online") : t("Offline")}
        />
      ) : null}
    </div>
  );
}

const REACTION_EMOJIS = ["❤️", "👍", "😂", "😍", "🙏", "🔥"];
const REACTION_EMOJIS_KEY = "elelany_reaction_emojis_v1";
// The 6 defaults plus up to 3 the user adds.
const REACTION_EMOJIS_MAX = 9;

// Palette offered when a user customises their 6 quick reactions.
const REACTION_EMOJI_CHOICES = [
  "❤️", "👍", "👎", "😂", "🤣", "😍", "🥰", "🙏", "🔥", "👏",
  "🎉", "🥳", "😊", "😇", "😎", "🤩", "😅", "🤔", "🫡", "🙌",
  "💪", "🤝", "✌️", "👌", "🫶", "💯", "⭐", "✅", "💖", "💐",
  "😢", "😭", "😮", "😱", "😡", "😴", "🤗", "🤯",
];
const DELETE_MESSAGE_WINDOW_MS = 60 * 60 * 1000; // market standard: longer delete-for-everyone window
const CHAT_UPLOAD_BUCKET = "chat-uploads";
const MAX_ATTACHMENT_SIZE_BYTES = 20 * 1024 * 1024;
const FULL_EMOJIS = [
  "😀", "😃", "😄", "😁", "😆", "😅", "😂", "🤣", "🥲", "😊", "😇", "🙂", "🙃", "😉", "😌", "😍",
  "🥰", "😘", "😗", "😙", "😚", "😋", "😛", "😝", "😜", "🤪", "🤨", "🧐", "🤓", "😎", "🥸", "🤩",
  "🥳", "🙂‍↕️", "😏", "😒", "🙂‍↔️", "😞", "😔", "😟", "😕", "🙁", "☹️", "😣", "😖", "😫", "😩", "🥺",
  "😢", "😭", "😤", "😠", "😡", "🤬", "🤯", "😳", "🥵", "🥶", "😱", "😨", "😰", "😥", "😓", "🤗",
  "🤔", "🫣", "🤭", "🫢", "🫡", "🤫", "🫠", "🤥", "😶", "🫥", "😐", "🫤", "😑", "😬", "🙄", "😯",
  "😦", "😧", "😮", "😲", "🥱", "😴", "🤤", "😪", "😮‍💨", "😵", "😵‍💫", "🤐", "🥴", "🤢", "🤮", "🤧",
  "😷", "🤒", "🤕", "🤑", "🤠", "😈", "👿", "👻", "💀", "☠️", "👽", "🤖", "🎃", "😺", "😸", "😹",
  "😻", "😼", "😽", "🙀", "😿", "😾",

  "👋", "🤚", "🖐️", "✋", "🖖", "🫱", "🫲", "👌", "🤌", "🤏", "✌️", "🤞", "🫰", "🤟", "🤘", "🤙",
  "👈", "👉", "👆", "👇", "☝️", "🫵", "👍", "👎", "✊", "👊", "🤛", "🤜", "👏", "🙌", "🫶", "👐",
  "🤲", "🤝", "🙏", "✍️", "💅", "💪", "🦾", "🦵", "🦶", "👂", "👃", "🧠", "🫀", "🫁", "🦷", "🦴",
  "👀", "👁️", "👅", "👄", "🫦",

  "❤️", "🧡", "💛", "💚", "💙", "🩵", "💜", "🤎", "🖤", "🩶", "🤍", "🩷", "💔", "❤️‍🔥", "❤️‍🩹", "❣️",
  "💕", "💞", "💓", "💗", "💖", "💘", "💝", "💟", "💌", "💋", "💯", "💢", "💥", "💫", "💦", "💨",
  "🕳️", "💬", "👁️‍🗨️", "🗨️", "🗯️", "💭", "💤",

  "🌹", "🥀", "🌺", "🌸", "🌼", "🌻", "🌷", "🪻", "💐", "🌾", "🌿", "🍀", "🍃", "🍂", "🍁", "🌵",
  "🌲", "🌳", "🌴", "🪴", "🌱", "🌍", "🌎", "🌏", "🌙", "⭐", "🌟", "✨", "⚡", "🔥", "🌈", "☀️",
  "⛅", "☁️", "🌧️", "❄️", "☃️", "🌊",

  "🎉", "🎊", "🎈", "🎁", "🎀", "🏆", "🥇", "🥈", "🥉", "🏅", "🎖️", "🎵", "🎶", "🎤", "🎧", "🎸",
  "🎹", "🥁", "🎬", "🎨", "🧸", "🪄", "🎯", "🎲", "🧩", "🎮", "🕹️",

  "☕", "🍵", "🥂", "🍾", "🍷", "🍸", "🍹", "🧃", "🍰", "🎂", "🧁", "🍫", "🍬", "🍭", "🍩", "🍪",
  "🍓", "🍒", "🍎", "🍊", "🍋", "🍉", "🍇", "🍕", "🍔", "🍟", "🍣", "🍜",

  "✅", "☑️", "✔️", "❌", "❎", "➕", "➖", "➗", "🔴", "🟠", "🟡", "🟢", "🔵", "🟣", "⚪", "⚫",
  "🔔", "🔕", "📌", "📍", "📎", "✏️", "📝", "📅", "📷", "📱", "💻", "⌚", "💡", "🔒", "🔓", "🔑"
];

type EmojiSection = {
  id: string;
  label: TextKey;
  emojis: string[];
};

function getEmojiSections(recentEmojis: string[] = []): EmojiSection[] {
  const handStart = FULL_EMOJIS.indexOf("👋");
  const heartStart = FULL_EMOJIS.indexOf("❤️");
  const natureStart = FULL_EMOJIS.indexOf("🌹");
  const celebrationStart = FULL_EMOJIS.indexOf("🎉");
  const foodStart = FULL_EMOJIS.indexOf("☕");
  const objectStart = FULL_EMOJIS.indexOf("✅");

  const sections: EmojiSection[] = [];

  if (recentEmojis.length) {
    sections.push({ id: "recent", label: "Recently used", emojis: recentEmojis.filter((emoji) => FULL_EMOJIS.includes(emoji)) });
  }

  sections.push(
    { id: "faces", label: "Faces & emotions", emojis: FULL_EMOJIS.slice(0, handStart) },
    { id: "hands", label: "Hands & body", emojis: FULL_EMOJIS.slice(handStart, heartStart) },
    { id: "hearts", label: "Hearts & symbols", emojis: FULL_EMOJIS.slice(heartStart, natureStart) },
    { id: "nature", label: "Flowers & nature", emojis: FULL_EMOJIS.slice(natureStart, celebrationStart) },
    { id: "celebration", label: "Celebration & fun", emojis: FULL_EMOJIS.slice(celebrationStart, foodStart) },
    { id: "food", label: "Food & drinks", emojis: FULL_EMOJIS.slice(foodStart, objectStart) },
    { id: "objects", label: "Objects & signs", emojis: FULL_EMOJIS.slice(objectStart) }
  );

  return sections.filter((section) => section.emojis.length > 0);
}




const ANIMATED_EMOJI_MANIFEST_URL = "https://ddsuhlptcpihdmcwacns.supabase.co/storage/v1/object/public/animated-emojis/manifest.json";
const ANIMATED_EMOJI_BASE_URL = "https://ddsuhlptcpihdmcwacns.supabase.co/storage/v1/object/public/animated-emojis";

const animatedEmojiUrl = (item: AnimatedEmojiItem) => `${ANIMATED_EMOJI_BASE_URL}/${encodeURIComponent(item.filename)}`;
/** What stands for each category in the phone's picker. */
const ANIMATED_EMOJI_CATEGORY_ICONS: Record<string, string> = {
  Smileys: "😀",
  Hearts: "❤️",
  "Hands & people": "👋",
  "Animals & nature": "🐻",
  "Food & drink": "🍔",
  "Travel & places": "🚗",
  Activities: "⚽",
  Objects: "💡",
  Symbols: "🔣",
};

const INITIAL_MESSAGE_DAYS = 3;
const OLDER_MESSAGE_PAGE_SIZE = 70;
const LATEST_MESSAGE_SYNC_SIZE = 40;
// How many of a chat's newest files the viewer lists.
const VIEWER_FILE_LIMIT = 300;

// Live updates bring messages and calls. These checks are only the safety net:
// rare while live updates work, frequent while they do not.
const MESSAGE_CHECK_MS = 20_000;
const MESSAGE_CHECK_FAST_MS = 3_000;
const CALL_CHECK_MS = 10_000;
const CALL_CHECK_FAST_MS = 2_000;
// How long a call rings. Compare 'incoming-call' in supabase/push-notifications.sql.
const CALL_RING_MS = 60_000;
// Once one of these was sent, a call does not ring any more.
const CALL_SETTLED: Array<CallSignalRow["type"]> = ["call-accepted", "call-declined", "call-ended"];
// How long to keep checking often after live updates missed a message.
const MISSED_MESSAGE_CAUTION_MS = 2 * 60_000;
// Until a video has its first picture, Android's web view shows a large grey play sign. An empty picture in the usual size prevents that.
const EMPTY_POSTER = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='150'/%3E";
// How long a call that has lost its connection looks for a new way before it ends.
const CALL_LOST_MS = 40_000;
const CALL_VIDEO: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 } };
const CALL_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun2.l.google.com:19302" },
  { urls: "stun:global.stun.twilio.com:3478" },
];

type AnimatedEmojiItem = {
  id: string;
  filename: string;
  emoji?: string;
  label?: string;
  category?: string;
  tags?: string[];
};

const STICKERS = [
  {
    id: "fisher-girl-cat",
    label: "Fisher Girl Cat",
    accent: "#ec4899",
    bg: "transparent",
    src: fisherGirlCat,
  },
  {
    id: "pink-heart",
    label: "Love Heart",
    src: pinkHeart,
    accent: "#ec4899",
    bg: "transparent",
  },
  {
    id: "pink-flower",
    label: "Love Flower",
    src: pinkFlower,
    accent: "#ec4899",
    bg: "transparent",
  },
] as const;

type StickerTheme = { accent: string; bg: string };
type CustomSticker = {
  id: string;
  label: string;
  src: string;
  packId: string;
  packName: string;
  accent: string;
  bg: string;
};
type AnySticker = {
  id: string;
  label: string;
  accent: string;
  bg: string;
  emoji?: string;
  src?: string;
  packId?: string;
  packName?: string;
};
type StickerPack = {
  id: string;
  name: string;
  stickers: CustomSticker[];
};

type PendingUpload = {
  id: string;
  conversationId: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  previewUrl?: string;
  /** How large a video shows. A photo has the size of its picture. */
  previewSize?: { width: number; height: number };
  status: "uploading" | "error";
  error?: string;
  /** Where the file is, once it has been uploaded. */
  fileUrl?: string;
};

const STICKER_STORAGE_KEY = "elelany_custom_sticker_packs_v1";
const STICKER_FAVORITES_KEY = "elelany_favorite_stickers_v1";
const STICKER_RECENTS_KEY = "elelany_recent_stickers_v1";
const EMOJI_RECENTS_KEY = "elelany_recent_plain_emojis_v1";
const DEFAULT_STICKER_THEME: StickerTheme = { accent: "#0f766e", bg: "#f0fdfa" };
const ANIMATED_EMOJI_FAVORITES_KEY = "elelany_animated_emoji_favorites_v1";
const ANIMATED_EMOJI_RECENTS_KEY = "elelany_animated_emoji_recents_v1";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function textToHtml(value: string): string {
  return escapeHtml(value.replace(/\r\n/g, "\n").replace(/\r/g, "\n")).replace(/\n/g, "<br>");
}

function cleanComposerHtml(html: string): string {
  return html
    .replace(/\u200B/g, "")
    .replace(/<span([^>]*)>\s*<\/span>/gi, "")
    .replace(/<font([^>]*)>/gi, "<span>")
    .replace(/<\/font>/gi, "</span>");
}

// Pasting rich content (a copied message, formatted text) should keep bold /
// italic / underline / colors / line breaks / emojis, but the result is stored
// and rendered as HTML on every client, so it must be sanitised to a safe
// whitelist first (no scripts, event handlers, external styles or unknown tags).
const PASTE_ALLOWED_TAGS = new Set([
  "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "DEL", "BR", "DIV", "P", "SPAN",
  "UL", "OL", "LI", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "H5", "H6", "IMG",
]);
const PASTE_DROP_TAGS = new Set([
  "SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "LINK", "META", "SVG", "MATH",
  "NOSCRIPT", "TEMPLATE", "FORM", "INPUT", "BUTTON", "TEXTAREA", "SELECT",
]);
// Note: background/background-color are intentionally NOT allowed — copying a
// message would otherwise drag the bubble's background colour into the composer.
const PASTE_ALLOWED_STYLE_PROPS = new Set([
  "color", "font-weight", "font-style",
  "text-decoration", "text-decoration-line", "text-decoration-style",
  "font-size", "line-height",
]);
const PASTE_ALLOWED_IMG_ATTRS = new Set([
  "src", "alt", "class", "width", "height", "draggable",
  "data-twemoji", "data-fallback-src", "data-animated-emoji", "data-sticker",
]);

function sanitizePastedStyle(styleText: string): string {
  const out: string[] = [];
  for (const declaration of styleText.split(";")) {
    const idx = declaration.indexOf(":");
    if (idx < 0) continue;
    const prop = declaration.slice(0, idx).trim().toLowerCase();
    let value = declaration.slice(idx + 1).trim();
    if (!prop || !value || !PASTE_ALLOWED_STYLE_PROPS.has(prop)) continue;
    if (/url\(|expression\(|javascript:|@import|[<>]/i.test(value)) continue;
    if (prop === "color" && isPaleGray(value)) continue;
    if (prop === "font-size") {
      const size = parseFloat(value);
      if (!Number.isFinite(size)) continue;
      if (/px/i.test(value) && size > 60) value = "60px";
    }
    out.push(`${prop}: ${value}`);
  }
  return out.join("; ");
}

function isSafePastedImgSrc(src: string): boolean {
  const value = src.trim();
  return /^https?:\/\//i.test(value) || /^data:image\/(png|jpe?g|gif|webp|bmp);/i.test(value);
}

function sanitizePastedHtml(html: string): string {
  if (typeof document === "undefined" || !html) return "";
  const template = document.createElement("template");
  template.innerHTML = html;

  const unwrap = (element: Element) => {
    const parent = element.parentNode;
    if (!parent) {
      element.remove();
      return;
    }
    while (element.firstChild) parent.insertBefore(element.firstChild, element);
    parent.removeChild(element);
  };

  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.COMMENT_NODE) {
        child.parentNode?.removeChild(child);
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue; // keep text nodes

      const element = child as HTMLElement;
      const tag = element.tagName.toUpperCase();

      if (PASTE_DROP_TAGS.has(tag)) {
        element.remove();
        continue;
      }

      if (!PASTE_ALLOWED_TAGS.has(tag)) {
        // Unknown tag (including links): keep the inner text/formatting, drop
        // the wrapper so no href or unexpected element type sneaks through.
        walk(element);
        unwrap(element);
        continue;
      }

      if (tag === "IMG") {
        const src = element.getAttribute("src") || "";
        const hasBuiltinId =
          element.hasAttribute("data-sticker") ||
          element.hasAttribute("data-animated-emoji") ||
          element.hasAttribute("data-twemoji");
        if (!isSafePastedImgSrc(src) && !hasBuiltinId) {
          element.remove();
          continue;
        }
        for (const attr of Array.from(element.attributes)) {
          const name = attr.name.toLowerCase();
          if (name === "style") {
            const clean = sanitizePastedStyle(attr.value);
            if (clean) element.setAttribute("style", clean);
            else element.removeAttribute("style");
          } else if (!PASTE_ALLOWED_IMG_ATTRS.has(name)) {
            element.removeAttribute(attr.name);
          }
        }
        // A builtin sticker/emoji re-resolves its picture by id at render time,
        // so an unsafe (build-specific) src is dropped rather than trusted.
        if (!isSafePastedImgSrc(element.getAttribute("src") || "")) {
          element.removeAttribute("src");
        }
        // Sanitising drops layout styles, which would leave an animated emoji or
        // sticker at its natural (huge) size. Restore their canonical sizing so a
        // pasted one matches what the picker inserts.
        if (element.hasAttribute("data-animated-emoji")) {
          element.setAttribute("style", ANIMATED_EMOJI_INLINE_STYLE);
        } else if (element.hasAttribute("data-sticker")) {
          element.setAttribute("style", STICKER_INLINE_STYLE);
        }
        continue;
      }

      for (const attr of Array.from(element.attributes)) {
        if (attr.name.toLowerCase() === "style") {
          const clean = sanitizePastedStyle(attr.value);
          if (clean) element.setAttribute("style", clean);
          else element.removeAttribute("style");
        } else {
          element.removeAttribute(attr.name);
        }
      }
      walk(element);
    }
  };

  walk(template.content);
  return template.innerHTML;
}

function htmlToText(html: string): string {
  return html
    .replace(/\u200B/g, "")
    .replace(/<img\b(?=[^>]*data-twemoji)[^>]*>/gi, (tag) => {
      const match = tag.match(/alt=["']([^"']*)["']/i);
      return match?.[1] || "";
    })
    .replace(/<div><br><\/div>/gi, "\n")
    .replace(/<div>/gi, "\n")
    .replace(/<\/div>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li>/gi, "\n• ")
    .replace(/<\/li>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function shortenText(value: string, maxLength = 160): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength).trim()}…`;
}

// Some words of the app itself are saved within messages, always in English, so
// that everybody can read them in their own language. This is where that happens.
// The names and texts in there belong to people and stay as they are.
const translateSavedName = (name: string) => (name === "You" || name === "User" ? t(name) : name);
const translateSavedPreview = (text: string) =>
  text === "Animated emoji" || text === "Sticker" || text === "Attachment" || text === "Photo" ? t(text) : text;

function translateSavedHtml(html: string): string {
  if (!/data-message-context=|data-forwarded-message=/i.test(html)) return html;
  return html
    .replace(
      /(<div\b[^>]*data-message-context=[^>]*>(?:<img\b[^>]*>)?<div\b[^>]*><div\b[^>]*>)(Answering|Quoted) ([^<]*)(<\/div><div\b[^>]*>)([^<]*)/i,
      (_all, start: string, kind: string, name: string, between: string, preview: string) =>
        start +
        t(kind === "Answering" ? "Answering {name}" : "Quoted {name}", { name: translateSavedName(name) }) +
        between +
        translateSavedPreview(preview)
    )
    .replace(/(<div\b[^>]*data-forwarded-message=[^>]*>↪ )Forwarded(?=<\/div>)/gi, (_all, start: string) => start + t("Forwarded"));
}

function wordForMessage(html: string) {
  if (html.includes("data-animated-emoji=")) return "Animated emoji";
  if (html.includes("data-sticker")) return "Sticker";
  if (html.includes("data-attachment")) return "Attachment";
  return "Message";
}

/** What a message says, in one line and in English, for saving it with an answer to it. */
function getMessagePreviewToSave(message: MessageRow): string {
  const fileName = attachedFileName(message.body_html || "");
  if (fileName) return `📎 ${shortenText(fileName, 180)}`;
  const raw = htmlToText(message.body_html || textToHtml(message.body_text)).trim() || message.body_text || "";
  return raw ? shortenText(raw, 180) : wordForMessage(message.body_html || "");
}

function getMessagePreviewText(message: MessageRow): string {
  const fileName = attachedFileName(message.body_html || "");
  if (fileName) return `📎 ${shortenText(fileName, 180)}`;
  const raw = htmlToText(translateSavedHtml(message.body_html || textToHtml(message.body_text))).trim() || message.body_text || "";
  if (raw) return shortenText(raw, 180);
  return t(wordForMessage(message.body_html || ""));
}

// Like getMessagePreviewText but KEEPS line breaks, capped to the first two
// lines, so the chat list can show a two-line message on two lines instead of
// running them together. (line-clamp can't clamp pre-line text, so we cap the
// lines here and the container hard-clips the height.)
function getMessagePreviewMultiline(message: MessageRow): string {
  const fileName = attachedFileName(message.body_html || "");
  if (fileName) return `📎 ${shortenText(fileName, 180)}`;
  const raw = htmlToText(translateSavedHtml(message.body_html || textToHtml(message.body_text))).trim();
  if (raw) {
    // Tidy spaces/tabs and blank-line runs, but preserve single line breaks.
    const cleaned = raw.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n").trim();
    const lines = cleaned.split("\n");
    let preview = lines.slice(0, 2).join("\n");
    if (preview.length > 200) preview = preview.slice(0, 200).trim();
    if (lines.length > 2 || cleaned.length > preview.length) preview += "…";
    return preview;
  }
  return t(wordForMessage(message.body_html || ""));
}

// Pull a picture out of a message (attachment photo, screenshot, sticker or
// animated emoji) so quotes/answers can show a thumbnail instead of just text.
function getMessageThumbnailUrl(message: MessageRow): string {
  const html = message.body_html || "";
  if (!html) return "";

  const poster = html.match(/\sdata-video-poster="([^"]+)"/i)?.[1];
  if (poster) return poster;

  const patterns = [
    /<img\b[^>]*data-attachment-image[^>]*>/i,
    /<img\b[^>]*data-screenshot-composer[^>]*>/i,
    /<img\b[^>]*data-sticker[^>]*>/i,
    /<img\b[^>]*data-animated-emoji[^>]*>/i,
  ];

  for (const pattern of patterns) {
    const tag = html.match(pattern)?.[0];
    if (!tag) continue;
    // Built-in stickers: use the local copy by id (the stored URL won't load
    // on another machine).
    const stickerId = tag.match(/\bdata-sticker=["']([^"']+)["']/i)?.[1];
    if (stickerId && BUILTIN_STICKER_SRC_BY_ID[stickerId]) return BUILTIN_STICKER_SRC_BY_ID[stickerId];
    const src = tag.match(/\ssrc=["']([^"']+)["']/i)?.[1];
    if (src) return src;
  }

  return "";
}

function buildContextBannerHtml(context: ComposerContext): string {
  const label = context.kind === "answer" ? "Answering" : "Quoted";
  const thumbnail = context.previewImageUrl
    ? `<img src="${escapeHtml(context.previewImageUrl)}" alt="" style="width:44px;height:44px;flex-shrink:0;border-radius:10px;object-fit:cover;background:rgba(255,255,255,0.7);" />`
    : "";

  return `<div data-message-context="${context.kind}" data-source-message-id="${escapeHtml(context.sourceMessageId)}" style="display:flex;gap:10px;align-items:flex-start;border-left:3px solid var(--accent-300,#fdba74);background:color-mix(in srgb,var(--accent-50,#fff7ed) 82%,white);border-radius:14px;padding:8px 10px;margin-bottom:8px;color:#475569;font-size:13px;line-height:18px;">${thumbnail}<div style="min-width:0;"><div style="font-weight:700;color:#334155;margin-bottom:2px;">${label} ${escapeHtml(context.senderName)}</div><div>${escapeHtml(shortenText(context.previewText, 220))}</div></div></div>`;
}

function buildForwardedBannerHtml(): string {
  return `<div data-forwarded-message="true" style="display:inline-flex;align-items:center;gap:6px;border-radius:999px;background:color-mix(in srgb,var(--accent-50,#fff7ed) 84%,white);color:#334155;border:1px solid color-mix(in srgb,var(--accent-100,#ffedd5) 72%,white);font-size:12px;font-weight:700;padding:4px 8px;margin-bottom:8px;">↪ Forwarded</div><br>`;
}

function normalizeSticker(sticker: AnySticker): AnySticker {
  return {
    ...sticker,
    accent: sticker.accent || DEFAULT_STICKER_THEME.accent,
    bg: sticker.bg || DEFAULT_STICKER_THEME.bg,
  };
}

function buildStickerHtml(sticker: AnySticker): string {
  const safe = normalizeSticker(sticker);

  if (safe.src) {
    return `<img data-sticker="${safe.id}" src="${safe.src}" alt="${escapeHtml(safe.label)}" width="220" height="220" style="${STICKER_INLINE_STYLE}" />`;
  }

  return `<div data-sticker="${safe.id}" style="display:block;font-size:86px;line-height:1;background:transparent;border:0;box-shadow:none;padding:0;margin:0;">${safe.emoji || "✨"}</div>`;
}

function buildStickerText(sticker: AnySticker): string {
  return `Sticker: ${sticker.label}`;
}

// Built-in stickers embed a build-specific image URL in the message HTML
// (content-hashed on the web, a file:// path in the desktop app), which won't
// load on anyone else's machine — the receiver saw an empty frame. Their stable
// `data-sticker` id does travel, so we re-resolve the image from the local copy
// by id whenever we render a sticker. Fixes messages already sent, too.
const BUILTIN_STICKER_SRC_BY_ID: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const sticker of [...FLOWER_STICKERS, ...FLOWER_STICKERS_2, ...STICKERS] as AnySticker[]) {
    if (sticker.src) map[sticker.id] = sticker.src;
  }
  return map;
})();

const BUILTIN_STICKER_SRCS = new Set(Object.values(BUILTIN_STICKER_SRC_BY_ID));

// The only way message HTML should reach the page, the composer, the clipboard
// or another chat.
function safeMessageHtml(html: string): string {
  return sanitizeMessageHtml(html, BUILTIN_STICKER_SRCS);
}

function resolveBuiltinStickerSrc(html: string): string {
  if (!html || !/data-sticker=/i.test(html)) return html;
  return html.replace(/<img\b[^>]*\bdata-sticker=["']([^"']+)["'][^>]*>/gi, (tag: string, id: string) => {
    const localSrc = BUILTIN_STICKER_SRC_BY_ID[id];
    if (!localSrc) return tag;
    return /\ssrc=/i.test(tag)
      ? tag.replace(/\ssrc=["'][^"']*["']/i, ` src="${localSrc}"`)
      : tag.replace(/<img\b/i, `<img src="${localSrc}"`);
  });
}


// Canonical inline sizing for an animated emoji / sticker. Kept as constants so
// a paste can restore them: the paste sanitiser drops layout styles, which would
// otherwise leave the image at its natural (huge) size.
const ANIMATED_EMOJI_INLINE_STYLE =
  "display:inline-block;width:34px;height:34px;vertical-align:middle;object-fit:contain;margin:0 2px;";
const STICKER_INLINE_STYLE =
  "display:block;width:220px;height:220px;max-width:220px;max-height:220px;object-fit:contain;background:transparent;border:0;box-shadow:none;padding:0;margin:0;";

function buildAnimatedEmojiHtml(item: AnimatedEmojiItem): string {
  const src = animatedEmojiUrl(item);
  const label = escapeHtml(item.emoji || item.label || item.id);
  return `<img data-animated-emoji="${escapeHtml(item.id)}" src="${src}" alt="${label}" style="${ANIMATED_EMOJI_INLINE_STYLE}" />`;
}



function getAnimatedEmojiPreviewData(html: string): { src: string; alt: string } | null {
  if (!html || !/data-animated-emoji=/i.test(html)) return null;

  const imgMatch = html.match(/<img\b[^>]*data-animated-emoji[^>]*>/i);
  const tag = imgMatch?.[0] || html;
  const src = tag.match(/\ssrc=["']([^"']+)["']/i)?.[1] || "";
  const alt = tag.match(/\salt=["']([^"']*)["']/i)?.[1] || "Animated emoji";

  return src ? { src, alt } : null;
}

function getStickerPreviewData(html: string): { src?: string; emoji?: string; alt: string } | null {
  if (!html || !/data-sticker=/i.test(html)) return null;

  const imgMatch = html.match(/<img\b[^>]*data-sticker[^>]*>/i);
  if (imgMatch) {
    const tag = imgMatch[0];
    const id = tag.match(/\bdata-sticker=["']([^"']+)["']/i)?.[1] || "";
    const storedSrc = tag.match(/\ssrc=["']([^"']+)["']/i)?.[1] || "";
    // Prefer the local copy of a built-in sticker (the stored URL is
    // build-specific and won't load on other machines).
    const src = (id && BUILTIN_STICKER_SRC_BY_ID[id]) || storedSrc;
    const alt = tag.match(/\salt=["']([^"']*)["']/i)?.[1] || "Sticker";
    return src ? { src, alt } : null;
  }

  const blockMatch = html.match(/<div\b[^>]*data-sticker[^>]*>([\s\S]*?)<\/div>/i);
  const emoji = htmlToText(blockMatch?.[1] || html).trim();
  return emoji ? { emoji, alt: "Sticker" } : null;
}

function getAnimatedEmojiCategory(item: AnimatedEmojiItem): string {
  const explicit = (item.category || "").trim();
  if (explicit) return explicit;

  const haystack = `${item.id} ${item.label || ""} ${(item.tags || []).join(" ")}`.toLowerCase();
  if (haystack.includes("heart") || haystack.includes("love")) return "Hearts";
  if (haystack.includes("happy") || haystack.includes("sad") || haystack.includes("angry") || haystack.includes("cry") || haystack.includes("laugh") || haystack.includes("emotion") || haystack.includes("smile")) return "Emotions";
  if (haystack.includes("flower") || haystack.includes("rose") || haystack.includes("nature") || haystack.includes("leaf")) return "Nature";
  if (haystack.includes("party") || haystack.includes("celebration") || haystack.includes("gift") || haystack.includes("star")) return "Celebration";
  if (haystack.includes("cute") || haystack.includes("bear") || haystack.includes("animal")) return "Cute";
  return "More";
}

// The manifest names every file by its Unicode codepoint (label === the hex
// id), so it carries no category and nothing to search by. We enrich each item
// from ANIMATED_EMOJI_META (generated offline from Unicode names) so the picker
// can group and search them. Items with no metadata still work, just uncategorised.
function enrichAnimatedEmoji(item: AnimatedEmojiItem): AnimatedEmojiItem {
  const meta = ANIMATED_EMOJI_META[item.id];
  if (!meta) return item;
  const name = meta.n;
  return {
    ...item,
    label: name,
    category: item.category || meta.c,
    // Split the name into words so a search like "heart" or "pizza" matches.
    tags: [...(item.tags || []), ...name.toLowerCase().split(/\s+/)],
  };
}

const animatedEmojiPlace = (item: AnimatedEmojiItem) => ANIMATED_EMOJI_META[item.id]?.o ?? Number.MAX_SAFE_INTEGER;

function isAnimatedEmojiOnlyHtml(html: string): boolean {
  if (!html) return false;
  const stripped = html
    .replace(/<img[^>]*data-animated-emoji[^>]*>/gi, "")
    .replace(/<br\s*\/?>/gi, "")
    .replace(/&nbsp;/gi, "")
    .replace(/\s+/g, "")
    .trim();
  return /data-animated-emoji=/i.test(html) && !stripped;
}

function isPlainEmojiOnlyText(value: string): boolean {
  const compact = value
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, "")
    .trim();

  if (!compact) return false;

  // Digits and symbols like #/* have Unicode Emoji properties for keycap emoji,
  // but normal messages such as 123 or phone numbers must stay normal text.
  if (/[0-9#*]/.test(compact)) return false;

  const withoutEmoji = compact
    .replace(/[\p{Extended_Pictographic}\p{Emoji}\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Emoji_Component}\uFE0F\u200D]/gu, "")
    .trim();

  return withoutEmoji.length === 0;
}

function buildPlainEmojiHtml(value: string): string {
  return `<span data-plain-emoji="true">${buildTwemojiHtml(value, "twemoji-message")}</span>`;
}

function isPlainEmojiOnlyHtml(html: string, fallbackText = ""): boolean {
  if (!html && !fallbackText) return false;
  if (/data-plain-emoji=/i.test(html)) return true;
  if (/data-animated-emoji=|data-sticker=|data-attachment=|data-message-context=|data-forwarded-message=/i.test(html)) return false;

  const plainText = htmlToText(html || "").trim() || fallbackText.trim();
  return isPlainEmojiOnlyText(plainText);
}

function hasMeaningfulComposerContent(html: string): boolean {
  const plain = htmlToText(html).trim();
  if (plain) return true;
  return /data-animated-emoji=|<img\b/i.test(html);
}

function getMessageCreatedMs(message: MessageRow): number {
  const created = Date.parse(message.created_at);
  return Number.isFinite(created) ? created : 0;
}

function getMessageAgeMs(message: MessageRow): number {
  const created = getMessageCreatedMs(message);
  return created ? Date.now() - created : Number.POSITIVE_INFINITY;
}

function isStickerMessageRow(message: MessageRow): boolean {
  return Boolean((message.body_html || "").includes("data-sticker=") || message.body_text.startsWith("Sticker:"));
}

function canEditSentMessage(message: MessageRow, currentUserId: string): boolean {
  return Boolean(
    message.sender_id === currentUserId &&
      !isStickerMessageRow(message) &&
      !isAttachmentMessageRow(message)
  );
}

function canDeleteSentMessage(message: MessageRow, currentUserId: string): boolean {
  // You can delete your own messages at any time (there used to be a 60-minute
  // window, which made older messages undeletable).
  return message.sender_id === currentUserId;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || Number.isNaN(bytes)) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Each upload gets its own folder, so the last part of its address stays the
// plain file name: that is what a photo is called when saved from the browser.
function sanitizeStorageFileName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, "-");
}

function isAttachmentMessageRow(message: MessageRow): boolean {
  return Boolean((message.body_html || "").includes("data-attachment=") || message.body_text.startsWith("Attachment:"));
}

function buildAttachmentText(_fileName: string): string {
  return "Attachment";
}

function buildAttachmentHtml({
  fileUrl,
  fileName,
  fileType,
  fileSize,
  videoAttributes = {},
}: {
  fileUrl: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  videoAttributes?: Record<string, string>;
}): string {
  const safeUrl = escapeHtml(fileType.startsWith("image/") ? fileUrl : withDownloadName(fileUrl, fileName));
  const safeName = escapeHtml(displayFileName(fileName));
  const safeSize = escapeHtml(formatFileSize(fileSize));
  const safeType = escapeHtml(fileType || "file");
  const subtitle = [safeType.split("/")[0].toUpperCase(), safeSize].filter(Boolean).join(" • ");

  if (fileType.startsWith("image/")) {
    return `<div data-attachment="image" data-file-name="${safeName}" style="display:flex;flex-direction:column;gap:8px;"><a href="${safeUrl}" target="_blank" rel="noreferrer"><img data-attachment-image="true" src="${safeUrl}" alt="Attachment image" style="display:block;max-width:320px;max-height:320px;width:auto;height:auto;object-fit:cover;border-radius:20px;" /></a></div>`;
  }

  const extra = Object.entries(videoAttributes).map(([name, value]) => `${name}="${escapeHtml(value)}" `).join("");
  return `<a data-attachment="file" ${extra}href="${safeUrl}" target="_blank" rel="noreferrer" download="${safeName}" style="display:flex;align-items:center;gap:12px;min-width:220px;max-width:340px;padding:14px 16px;border-radius:22px;border:1px solid rgba(15,23,42,0.08);background:rgba(255,255,255,0.9);text-decoration:none;color:#334155;"><span data-attachment-icon="true" style="display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:14px;background:rgba(15,23,42,0.05);font-size:18px;">📎</span><span style="min-width:0;display:flex;flex-direction:column;"><span style="font-size:15px;font-weight:700;line-height:1.25;">${safeName}</span><span style="font-size:12px;line-height:1.25;color:#64748b;">${subtitle || "FILE"}</span></span></a>`;
}


function buildScreenshotComposerHtml(dataUrl: string, fileName: string): string {
  const safeUrl = escapeHtml(dataUrl);
  const safeName = escapeHtml(fileName);
  return `<div data-screenshot-composer-wrapper="true" data-file-name="${safeName}" style="display:flex;flex-direction:column;gap:8px;max-width:340px;"><img data-screenshot-composer="true" data-file-name="${safeName}" src="${safeUrl}" alt="${safeName}" style="display:block;max-width:320px;max-height:320px;width:auto;height:auto;object-fit:contain;border-radius:20px;border:1px solid rgba(251,146,60,0.24);box-shadow:0 10px 30px rgba(15,23,42,0.12);" /><div style="font-size:13px;line-height:1.3;color:#64748b;">${safeName} • ready to send</div></div>`;
}

function buildPendingAttachmentHtml({
  fileName,
  fileType,
  fileSize,
  previewUrl,
  previewSize,
  status,
  error,
}: {
  fileName: string;
  fileType: string;
  fileSize: number;
  previewUrl?: string;
  previewSize?: { width: number; height: number };
  status: "uploading" | "error";
  error?: string;
}): string {
  const safeName = escapeHtml(displayFileName(fileName));
  const safeSize = escapeHtml(formatFileSize(fileSize));
  const safeType = escapeHtml(fileType || "file");
  const typeLabel = [safeType.split("/")[0].toUpperCase(), safeSize].filter(Boolean).join(" • ");
  const statusText = error || (status === "error" ? t("Upload failed") : t("Uploading..."));
  const statusColor = status === "error" ? "#dc2626" : "#0f766e";
  const statusIcon = status === "error" ? "⚠" : "⏳";

  if (previewUrl) {
    const size = previewSize ? ` width="${previewSize.width}" height="${previewSize.height}"` : "";
    return `<div data-attachment="pending-image" data-file-name="${safeName}" style="display:flex;flex-direction:column;gap:8px;opacity:${status === "error" ? "0.72" : "0.88"};"><img data-attachment-image="true"${size} src="${escapeHtml(previewUrl)}" alt="Attachment preview" style="display:block;max-width:320px;max-height:320px;width:auto;height:auto;object-fit:cover;border-radius:20px;" /><div style="font-size:12px;line-height:1.3;font-weight:700;color:${statusColor};">${statusIcon} ${escapeHtml(statusText)}</div></div>`;
  }

  return `<div data-attachment="pending-file" style="display:flex;align-items:center;gap:12px;min-width:220px;max-width:340px;padding:14px 16px;border-radius:22px;border:1px solid rgba(15,23,42,0.08);background:rgba(255,255,255,0.9);color:#334155;opacity:${status === "error" ? "0.72" : "0.88"};"><span data-attachment-icon="true" style="display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:14px;background:rgba(15,23,42,0.05);font-size:18px;">📎</span><span style="min-width:0;display:flex;flex-direction:column;"><span style="font-size:15px;font-weight:700;line-height:1.25;">${safeName}</span><span style="font-size:12px;line-height:1.25;color:#64748b;">${typeLabel || "FILE"}</span><span style="font-size:12px;line-height:1.25;font-weight:700;color:${statusColor};">${statusIcon} ${escapeHtml(statusText)}</span></span></div>`;
}

function sanitizeStickerPacks(value: unknown): StickerPack[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((pack) => {
      const rawPack = pack as Record<string, unknown>;
      const stickers = Array.isArray(rawPack.stickers) ? rawPack.stickers : [];
      return {
        id: typeof rawPack.id === "string" ? rawPack.id : crypto.randomUUID(),
        name: typeof rawPack.name === "string" && rawPack.name.trim() ? rawPack.name.trim() : "My stickers",
        stickers: stickers
          .map((sticker) => {
            const rawSticker = sticker as Record<string, unknown>;
            if (typeof rawSticker.src !== "string" || !rawSticker.src) return null;
            return {
              id: typeof rawSticker.id === "string" ? rawSticker.id : crypto.randomUUID(),
              label: typeof rawSticker.label === "string" && rawSticker.label.trim() ? rawSticker.label.trim() : "Sticker",
              src: rawSticker.src,
              packId: typeof rawSticker.packId === "string" ? rawSticker.packId : (typeof rawPack.id === "string" ? rawPack.id : crypto.randomUUID()),
              packName: typeof rawSticker.packName === "string" && rawSticker.packName.trim() ? rawSticker.packName.trim() : (typeof rawPack.name === "string" ? rawPack.name.trim() : "My stickers"),
              accent: typeof rawSticker.accent === "string" && rawSticker.accent ? rawSticker.accent : DEFAULT_STICKER_THEME.accent,
              bg: typeof rawSticker.bg === "string" && rawSticker.bg ? rawSticker.bg : DEFAULT_STICKER_THEME.bg,
            } as CustomSticker;
          })
          .filter(Boolean) as CustomSticker[],
      } as StickerPack;
    })
    .filter((pack) => pack.stickers.length > 0);
}

function loadCustomStickerPacks(): StickerPack[] {
  try {
    return sanitizeStickerPacks(JSON.parse(localStorage.getItem(STICKER_STORAGE_KEY) || "[]"));
  } catch {
    return [];
  }
}

function saveCustomStickerPacks(packs: StickerPack[]) {
  localStorage.setItem(STICKER_STORAGE_KEY, JSON.stringify(packs));
}

function loadStringList(key: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function saveStringList(key: string, items: string[]) {
  localStorage.setItem(key, JSON.stringify(items));
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${dateText(date)}, ${hh}:${min}`;
}

function initials(name: string | null | undefined): string {
  const safe = name?.trim() || "User";
  return safe
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "U";
}

const statusOf = (item: ChatListItem) => (item.isGroup ? membersText(item.memberCount) : t("Private conversation"));

function chatListSignature(items: ChatListItem[]): string {
  return items
    .map((item) =>
      [
        item.conversation.id,
        item.displayName,
        item.avatarUrl || "",
        item.lastMessage?.id || "",
        item.lastMessage?.created_at || "",
        item.unreadCount,
        item.members.length,
      ].join("::")
    )
    .join("||");
}

function getFriendlyErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return t("Unknown error");
}


function makeDirectKey(a: string, b: string): string {
  return [a, b].sort().join(":");
}

// The desktop (Electron) bridge, exposed by electron/preload.cjs on both
// window.elelany and window.electronAPI. Absent in a plain browser.
type DesktopBridge = {
  isDesktop?: boolean;
  platform?: string;
  setUnreadBadge?: (count: number, images?: { overlayDataUrl?: string; trayDataUrl?: string }) => void;
};

// Windows has no native dock badge, so the count is drawn here as a PNG and
// handed to the main process (its nativeImage can decode PNG but not SVG).
function drawUnreadOverlayPng(count: number): string {
  const size = 32;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#ef4444";
  ctx.beginPath();
  ctx.arc(16, 16, 15, 0, Math.PI * 2);
  ctx.fill();

  const label = count > 99 ? "99+" : String(count);
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 ${label.length > 2 ? 15 : label.length > 1 ? 19 : 22}px "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 16, 18);

  return canvas.toDataURL("image/png");
}

// The taskbar button disappears when the window is hidden to the tray, so the
// tray icon itself gets the badge: the app tile with a red count dot.
function drawUnreadTrayPng(count: number): string {
  const size = 32;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const r = 7;
  ctx.fillStyle = "#fb923c";
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.arcTo(size, 0, size, size, r);
  ctx.arcTo(size, size, 0, size, r);
  ctx.arcTo(0, size, 0, 0, r);
  ctx.arcTo(0, 0, size, 0, r);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.font = `800 19px "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("E", 16, 18);

  ctx.fillStyle = "#ef4444";
  ctx.beginPath();
  ctx.arc(24, 8, 8, 0, Math.PI * 2);
  ctx.fill();

  const label = count > 9 ? "9+" : String(count);
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 ${label.length > 1 ? 8 : 11}px "Segoe UI", Arial, sans-serif`;
  ctx.fillText(label, 24, 9);

  return canvas.toDataURL("image/png");
}

function isMessengerTabActive(): boolean {
  return document.visibilityState === "visible" && document.hasFocus();
}

function SplashScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-orange-50 via-amber-50 to-rose-50 p-4 dark:bg-ground dark:bg-none">
      <div className="flex flex-col items-center gap-4">
        <div className="flex h-16 w-16 animate-pulse items-center justify-center rounded-3xl bg-orange-300 text-[28px] font-bold text-white shadow-lg">E</div>
        <div className="text-[15px] font-medium text-slate-400">{t("Loading Elelany…")}</div>
      </div>
    </div>
  );
}

// A `position: fixed` element is positioned relative to the nearest ancestor
// that establishes a containing block (any transform / filter / backdrop-filter
// / will-change / contain), NOT the viewport. The app shell uses contain: layout,
// so we must measure that ancestor's offset and work in its coordinate system —
// otherwise the popover jumps by that offset the moment it goes fixed.
function getContainingBlockOffset(el: HTMLElement): { x: number; y: number } {
  let node = el.parentElement;
  while (node && node !== document.body) {
    const s = window.getComputedStyle(node);
    const backdrop = s.backdropFilter || (s as unknown as { webkitBackdropFilter?: string }).webkitBackdropFilter || "none";
    if (
      s.transform !== "none" ||
      s.perspective !== "none" ||
      (s.filter && s.filter !== "none") ||
      (backdrop && backdrop !== "none") ||
      (s.willChange && (s.willChange.includes("transform") || s.willChange.includes("filter"))) ||
      (s.contain && /paint|layout|strict|content/.test(s.contain))
    ) {
      const r = node.getBoundingClientRect();
      return { x: r.left, y: r.top };
    }
    node = node.parentElement;
  }
  return { x: 0, y: 0 };
}

// Makes a popover draggable by its header and remembers where the user left it
// (per storageKey, in localStorage). Positions are stored in the containing
// block's coordinate system so `position: fixed` reproduces them exactly.
function useDraggablePopover(storageKey: string) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed.x === "number" && typeof parsed.y === "number" ? parsed : null;
    } catch {
      return null;
    }
  });

  // If the window shrinks, pull a floating popover back on-screen.
  useEffect(() => {
    if (!pos) return;
    const onResize = () => {
      const el = ref.current;
      if (!el) return;
      const cb = getContainingBlockOffset(el);
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      setPos((p) => {
        if (!p) return p;
        // p is in containing-block coords; clamp its viewport position, convert back.
        const vx = Math.min(Math.max(8, p.x + cb.x), Math.max(8, window.innerWidth - w - 8));
        const vy = Math.min(Math.max(8, p.y + cb.y), Math.max(8, window.innerHeight - h - 8));
        const nx = vx - cb.x;
        const ny = vy - cb.y;
        return nx === p.x && ny === p.y ? p : { x: nx, y: ny };
      });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [pos]);

  const onPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0) return;
    // Don't start a drag from a control inside the header.
    if ((event.target as HTMLElement).closest("button, input, textarea, a, [data-no-drag]")) return;
    const el = ref.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const cb = getContainingBlockOffset(el);
    const offsetX = event.clientX - rect.left;
    const offsetY = event.clientY - rect.top;
    const width = rect.width;
    const height = rect.height;

    // Seed the fixed position at the current on-screen spot, expressed in the
    // containing block's coordinates → no jump.
    setPos({ x: rect.left - cb.x, y: rect.top - cb.y });

    const onMove = (e: PointerEvent) => {
      const vx = Math.min(Math.max(8, e.clientX - offsetX), Math.max(8, window.innerWidth - width - 8));
      const vy = Math.min(Math.max(8, e.clientY - offsetY), Math.max(8, window.innerHeight - height - 8));
      setPos({ x: vx - cb.x, y: vy - cb.y });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setPos((p) => {
        if (p) {
          try {
            window.localStorage.setItem(storageKey, JSON.stringify(p));
          } catch {
            /* ignore */
          }
        }
        return p;
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    event.preventDefault();
  };

  const floatingStyle: React.CSSProperties | undefined = pos
    ? { position: "fixed", left: pos.x, top: pos.y, right: "auto", bottom: "auto", margin: 0, zIndex: 60 }
    : undefined;

  return {
    ref,
    floatingStyle,
    dragHandleProps: { onPointerDown, style: { cursor: "move" as const, touchAction: "none" as const } },
  };
}

const REMEMBER_LOGIN_KEY = "elelany_remember_login_v1";

// Only the email is remembered. Staying signed in is the job of the Supabase
// session, which renews itself; the password is never written to the device.
function loadRememberedEmail(): string {
  try {
    const raw = window.localStorage.getItem(REMEMBER_LOGIN_KEY);
    if (!raw) return "";
    return String((JSON.parse(raw) as { email?: string }).email || "");
  } catch {
    return "";
  }
}

function saveRememberedEmail(email: string) {
  try {
    window.localStorage.setItem(REMEMBER_LOGIN_KEY, JSON.stringify({ email }));
  } catch {
    // Storage can be unavailable (private mode); remembering is best-effort.
  }
}

function clearRememberedLogin() {
  try {
    window.localStorage.removeItem(REMEMBER_LOGIN_KEY);
  } catch {
    /* ignore */
  }
}

// Versions up to 1.1.49 also stored the password here in plain text. Runs on
// every launch, signed in or not, so it is wiped by the first updated start.
(() => {
  const email = loadRememberedEmail();
  if (email) saveRememberedEmail(email);
  else clearRememberedLogin();
})();

function AuthScreen() {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState(loadRememberedEmail);
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [status, setStatus] = useState("");
  const [remember, setRemember] = useState(true);

  const signIn = async (targetEmail: string, targetPassword: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: targetEmail,
      password: targetPassword,
    });

    if (error) return error;

    if (remember) saveRememberedEmail(targetEmail);
    else clearRememberedLogin();
    return null;
  };

  const submit = async () => {
    setStatus("");

    if (!email.trim() || !password.trim()) {
      setStatus(t("Please enter email and password."));
      return;
    }

    if (mode === "sign-up") {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: displayName.trim() || email.split("@")[0],
          },
        },
      });

      if (!error && remember) saveRememberedEmail(email);
      setStatus(error ? tAny(error.message) : t("Account created. Check your email if confirmation is enabled."));
      return;
    }

    const error = await signIn(email.trim(), password);
    setStatus(error ? tAny(error.message) : "");
  };

  const sendPasswordReset = async () => {
    setStatus("");

    if (!email.trim()) {
      setStatus(t("Type your email address above, then click 'Forgot password?' again."));
      return;
    }

    // Supabase can't redirect into the desktop and phone apps, so their recovery
    // links point at the web app.
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: publicAppUrl });

    setStatus(
      error
        ? tAny(error.message)
        : t("Reset link sent. Open the email, choose a new password, then sign in here with it. (Check spam if you don't see it.)")
    );
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-orange-50 via-amber-50 to-rose-50 p-4 dark:bg-ground dark:bg-none">
      <div className="w-full max-w-md rounded-[28px] border border-orange-100 bg-white/96 p-6 shadow-xl dark:bg-white">
        <div className="mb-6">
          <div className="mb-2 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-[19px] font-bold text-orange-600">E</div>
          <h1 className="text-[25px] font-semibold text-slate-900">Elelany Messenger</h1>
          <p className="mt-1 text-slate-500">{t("Private 1-to-1 chat starter")}</p>
        </div>

        <div className="mb-4 flex rounded-2xl bg-orange-50 p-1">
          <button className={`flex-1 rounded-xl px-3 py-2 ${mode === "sign-in" ? "bg-white text-orange-700 shadow-sm" : "text-slate-500"}`} onClick={() => setMode("sign-in")}>{t("Sign in")}</button>
          <button className={`flex-1 rounded-xl px-3 py-2 ${mode === "sign-up" ? "bg-white text-orange-700 shadow-sm" : "text-slate-500"}`} onClick={() => setMode("sign-up")}>{t("Sign up")}</button>
        </div>

        {mode === "sign-up" ? (
          <input
            className="mb-3 w-full rounded-2xl border border-slate-200 px-4 py-3 outline-none focus:border-orange-200"
            placeholder={t("Display name")}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        ) : null}

        <input
          className="mb-3 w-full rounded-2xl border border-slate-200 px-4 py-3 outline-none focus:border-orange-200"
          placeholder={t("Email")}
          type="email"
          name="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <input
          className="mb-3 w-full rounded-2xl border border-slate-200 px-4 py-3 outline-none focus:border-orange-200"
          placeholder={t("Password")}
          type="password"
          name="password"
          autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
        />

        <label className="mb-4 flex cursor-pointer items-start gap-2 px-1 text-[14px] text-slate-600">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 accent-orange-400"
            checked={remember}
            onChange={(e) => {
              setRemember(e.target.checked);
              if (!e.target.checked) clearRememberedLogin();
            }}
          />
          <span>
            {t("Remember my email on this device")}
            <span className="block text-[12px] text-slate-400">{t("You stay signed in until you sign out. Your password is never saved here.")}</span>
          </span>
        </label>

        <button
          className="w-full rounded-2xl bg-orange-300 px-4 py-3 font-semibold text-white hover:bg-orange-400 disabled:opacity-60"
          onClick={submit}
        >
          {mode === "sign-in" ? t("Sign in") : t("Create account")}
        </button>

        {mode === "sign-in" ? (
          <button
            type="button"
            className="mt-3 w-full text-center text-[14px] font-medium text-slate-500 underline-offset-2 hover:text-orange-600 hover:underline"
            onClick={sendPasswordReset}
          >
            {t("Forgot password?")}
          </button>
        ) : null}

        {status ? <div className="mt-4 rounded-2xl bg-orange-50 p-3 text-[15px] text-slate-600">{status}</div> : null}
      </div>
    </div>
  );
}

function MessageBubble({
  message,
  reactions,
  currentUserId,
  senderAvatarUrl,
  senderOnline,
  seenByOther,
  seenComplete,
  seenLabel,
  onReact,
  onRemoveReaction,
  onStartEdit,
  onDelete,
  onAnswer,
  onQuote,
  onForward,
  messageRef,
  highlighted,
  reactionEmojis,
  onToggleReactionEmoji,
}: {
  message: MessageRow;
  reactions: ReactionRow[];
  currentUserId: string;
  senderAvatarUrl?: string | null;
  senderOnline?: boolean;
  seenByOther: boolean;
  seenComplete?: boolean;
  seenLabel?: string;
  onReact: (messageId: string, emoji: string) => void;
  onRemoveReaction: (messageId: string) => void;
  onStartEdit: (message: MessageRow) => void;
  onDelete: (message: MessageRow) => void;
  onAnswer: (message: MessageRow) => void;
  onQuote: (message: MessageRow) => void;
  onForward: (message: MessageRow) => void;
  messageRef?: (node: HTMLDivElement | null) => void;
  highlighted?: boolean;
  reactionEmojis: string[];
  onToggleReactionEmoji: (emoji: string) => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [reactionCustomizeOpen, setReactionCustomizeOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; selection: { html: string; text: string } | null } | null>(null);
  const messageRootRef = useRef<HTMLDivElement | null>(null);
  const actionBarRef = useRef<HTMLDivElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);

  // What a mouse finds by hovering, a finger gets with a tap: "message" shows the
  // buttons below the message, and the id of whoever reacted shows their name.
  const [tapped, setTapped] = useState("");
  const toggleTapped = (what: string) => setTapped((current) => (current === what ? "" : what));
  usePressOutside(tapped !== "", (target) => messageRootRef.current?.contains(target), () => setTapped(""), { alsoTaps: true });

  const popupOpen = pickerOpen || actionsOpen || contextMenu !== null;
  const closePopups = () => {
    setPickerOpen(false);
    setActionsOpen(false);
    setReactionCustomizeOpen(false);
    setContextMenu(null);
  };

  // Close on a press anywhere outside the reaction/actions bar itself —
  // including elsewhere on this same message — but not on its own triggers
  // or popups, so the toggle buttons keep working.
  usePressOutside(popupOpen, (target) => actionBarRef.current?.contains(target) || contextMenuRef.current?.contains(target), closePopups);

  useEffect(() => {
    if (!popupOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePopups();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [popupOpen]);

  // Write both rich HTML (so pasting into the composer keeps formatting and
  // emojis) and a plain-text fallback for other apps.
  const writeToClipboard = async (html: string, text: string) => {
    try {
      if (navigator.clipboard && typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/plain": new Blob([text], { type: "text/plain" }),
            "text/html": new Blob([html], { type: "text/html" }),
          }),
        ]);
        return;
      }
      await navigator.clipboard?.writeText(text);
    } catch {
      try {
        await navigator.clipboard?.writeText(text);
      } catch {
        /* clipboard unavailable */
      }
    }
  };

  // Copy the whole message. The bubble's own background never travels —
  // body_html carries only the message content (the background is CSS).
  const copyMessageToClipboard = () => {
    const source = message.body_html || textToHtml(message.body_text);
    const text = htmlToText(source).trim() || message.body_text || "";
    const html = safeMessageHtml(renderTwemojiHtml(resolveBuiltinStickerSrc(source)));
    return writeToClipboard(html, text);
  };

  const openContextMenu = (event: React.MouseEvent) => {
    if (localPending) return;
    event.preventDefault();
    setPickerOpen(false);
    setActionsOpen(false);

    // If part of THIS message is selected, capture that selection now — clicking
    // the menu afterwards would clear it. cloneContents copies only the selected
    // inner nodes, so the bubble background (on an ancestor) is never included.
    let selection: { html: string; text: string } | null = null;
    const domSelection = window.getSelection();
    if (domSelection && !domSelection.isCollapsed && domSelection.rangeCount > 0) {
      const range = domSelection.getRangeAt(0);
      const text = domSelection.toString();
      if (
        text.trim().length > 0 &&
        messageRootRef.current &&
        messageRootRef.current.contains(range.commonAncestorContainer)
      ) {
        const holder = document.createElement("div");
        holder.appendChild(range.cloneContents());
        selection = { html: holder.innerHTML, text };
      }
    }

    const menuWidth = 180;
    const menuHeight = selection ? 56 : 268;
    const x = Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth));
    const y = Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight));
    setContextMenu({ x, y, selection });
  };

  const mine = message.sender_id === currentUserId;
  const language = useLanguage();
  const dark = useDark();
  const senderName = message.profiles?.display_name || t("User");
  const seenIconColor = seenComplete || seenByOther ? "#22c55e" : "#94a3b8";
  const rawMessageHtml = message.body_html || textToHtml(message.body_text);
  const videoPreviewVersion = useMissingVideoPreview(rawMessageHtml, messageRootRef);
  const messageHtml = useMemo(
    () => {
      const html = enhanceMessageHtml(renderTwemojiHtml(resolveBuiltinStickerSrc(translateSavedHtml(rawMessageHtml))));
      return safeMessageHtml(dark ? messageColorsOnDark(html) : html);
    },
    [rawMessageHtml, language, videoPreviewVersion, dark]
  );
  const linkUrl = useMemo(() => firstLink(messageHtml), [messageHtml]);
  const isStickerMessage = isStickerMessageRow(message);
  const isAttachmentMessage = isAttachmentMessageRow(message);
  const isAnimatedEmojiOnlyMessage = isAnimatedEmojiOnlyHtml(messageHtml);
  const plainEmojiText = htmlToText(messageHtml).trim() || message.body_text;
  const isPlainEmojiOnlyMessage = isPlainEmojiOnlyHtml(messageHtml, message.body_text);
  const plainEmojiMessageHtml = /data-plain-emoji=/i.test(messageHtml)
    ? messageHtml
    : buildPlainEmojiHtml(plainEmojiText);
  const editable = canEditSentMessage(message, currentUserId);
  const deletable = canDeleteSentMessage(message, currentUserId);
  const editedAt = (message as MessageRow & { edited_at?: string | null }).edited_at;
  const localPending = (message as LocalPendingMessage).is_local_pending;
  const localStatus = (message as LocalPendingMessage).local_status;

  // The tick only rides up onto the bubble when it is alone on the meta row —
  // otherwise it would detach from the labels beside it, or sit on the reactions.
  const tickStraddlesBubble =
    mine &&
    !reactions.length &&
    !seenLabel &&
    !editedAt &&
    !(localPending && localStatus === "failed");

  return (
    <div
      ref={(node) => {
        messageRootRef.current = node;
        messageRef?.(node);
      }}
      data-message-id={message.id}
      className={`group my-2 flex flex-wrap items-start gap-2 max-md:relative ${mine ? "justify-end" : "justify-start"}`}
      onClick={(event) => {
        if (onTouchScreen() && !isRepeatedTap() && !(event.target as Element).closest("a, button")) toggleTapped("message");
      }}
    >
      {/* Soft pale olive, about half as intense as the old slate tone. */}
      <div className="w-full text-center text-[12px] leading-none text-[#c3c7ac] dark:text-[#7f8872]">
        {formatDateTime(message.created_at)}
      </div>

      {!mine ? (
        <div className="mt-0.5 shrink-0">
          <AvatarCircle imageUrl={senderAvatarUrl} label={senderName} size="sm" online={senderOnline} showPresence />
        </div>
      ) : null}

      <div className={`flex max-w-[80%] flex-col ${mine ? "items-end" : "items-start"}`} onContextMenu={openContextMenu}>
        {!mine ? <div className="mb-1 pl-3 text-[13px] font-semibold text-slate-500">{senderName}</div> : null}

        {isAnimatedEmojiOnlyMessage ? (
          <div className={`animated-emoji-message-content mx-5 max-w-[320px] bg-transparent py-5 px-0 shadow-none ${highlighted ? "activity-message-highlight rounded-3xl" : ""}`}>
            <div
              className="message-copy break-words whitespace-pre-wrap text-[50px] leading-none [&_[data-animated-emoji]]:inline-block [&_[data-animated-emoji]]:origin-center [&_[data-animated-emoji]]:scale-[2] [&_[data-animated-emoji]]:bg-transparent [&_[data-animated-emoji]]:p-0 [&_[data-animated-emoji]]:shadow-none [&_[data-animated-emoji]]:mx-[26px] [&_[data-animated-emoji]]:my-[34px] [&_img[data-animated-emoji]]:h-[50px] [&_img[data-animated-emoji]]:w-[50px] [&_img[data-animated-emoji]]:object-contain"
              dangerouslySetInnerHTML={{ __html: messageHtml }}
            />
          </div>
        ) : isStickerMessage ? (
          <div className={`sticker-message-content flex max-w-[240px] bg-transparent px-0 py-1 shadow-none ${mine ? "justify-end" : "justify-start"} ${highlighted ? "activity-message-highlight rounded-3xl" : ""}`}>
            <div
              className={`message-copy flex min-h-[220px] w-[220px] break-words whitespace-pre-wrap text-[86px] leading-none ${mine ? "items-end justify-end" : "items-end justify-start"} [&_[data-sticker]]:block [&_[data-sticker]]:h-[220px] [&_[data-sticker]]:max-h-[220px] [&_[data-sticker]]:max-w-[220px] [&_[data-sticker]]:w-[220px] [&_[data-sticker]]:bg-transparent [&_[data-sticker]]:p-0 [&_[data-sticker]]:shadow-none [&_img[data-sticker]]:h-[220px] [&_img[data-sticker]]:w-[220px] [&_img[data-sticker]]:object-contain`}
              dangerouslySetInnerHTML={{ __html: messageHtml }}
            />

          </div>
        ) : isAttachmentMessage ? (
          <div className={`attachment-message-content max-w-[360px] bg-transparent p-0 shadow-none ${highlighted ? "activity-message-highlight rounded-3xl" : ""}`}>
            <div
              className="message-copy break-words whitespace-pre-wrap text-[18px] leading-[30px]"
              dangerouslySetInnerHTML={{ __html: messageHtml }}
            />

          </div>
        ) : isPlainEmojiOnlyMessage ? (
          <div className={`plain-emoji-message-content mx-5 max-w-[360px] bg-transparent px-0 py-5 shadow-none ${highlighted ? "activity-message-highlight rounded-3xl" : ""}`}>
            <div
              className="message-copy break-words whitespace-pre-wrap text-[82px] leading-none [&_img[data-twemoji]]:inline-block [&_img[data-twemoji]]:h-[0.95em] [&_img[data-twemoji]]:w-[0.95em] [&_img[data-twemoji]]:align-[-0.08em]"
              dangerouslySetInnerHTML={{ __html: plainEmojiMessageHtml }}
            />

          </div>
        ) : (
          // Roomy top/bottom padding (py-[50px]) so text sits well clear of the
          // bubble edges. Only this branch: emoji-only, animated-emoji, sticker
          // and attachment messages are handled above and keep their spacing.
          <div className={`rounded-3xl px-4 py-[50px] shadow-sm ${highlighted ? "activity-message-highlight" : ""} ${mine ? "mine-message-bubble rounded-br-lg bg-emerald-100/60 text-slate-700" : "other-message-bubble rounded-bl-lg border border-emerald-50 bg-white text-slate-700"}`}>
            <div
              className="message-copy break-words whitespace-pre-wrap text-[18px] leading-[30px] [&_b]:font-bold [&_strong]:font-bold [&_i]:italic [&_em]:italic [&_u]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
              dangerouslySetInnerHTML={{ __html: messageHtml }}
            />
            {linkUrl ? <LinkPreviewCard url={linkUrl} /> : null}
          </div>
        )}

        {reactions.length ? (
          <div className={`relative z-10 -mt-[13px] mb-1 flex min-h-[24px] flex-wrap items-center gap-1.5 ${mine ? "justify-end pr-4" : "justify-start pl-4"}`}>
            {reactions.map((reaction) => {
              const reactorName = reaction.user_id === currentUserId ? t("Me") : reaction.profiles?.display_name || t("User");
              const reactorAvatarUrl = getAvatarUrl(reaction.profiles as ProfileWithAvatar | null);

              return (
                <button
                  key={`${reaction.message_id}-${reaction.user_id}`}
                  type="button"
                  className={`group/reaction relative inline-flex items-center rounded-full border border-slate-100 bg-white px-1.5 py-0.5 text-[15px] leading-none text-slate-600 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${reaction.user_id === currentUserId ? "cursor-pointer" : "cursor-default"}`}
                  onClick={() => {
                    if (reaction.user_id === currentUserId) onRemoveReaction(message.id);
                    else if (onTouchScreen()) toggleTapped(reaction.user_id);
                  }}
                  aria-label={reaction.user_id === currentUserId ? t("Remove your reaction") : t("Reacted by {name}", { name: reactorName })}
                  title={reaction.user_id === currentUserId ? undefined : t("Reacted by {name}", { name: reactorName })}
                >
                  <TwemojiImage emoji={reaction.emoji} className="h-[18px] w-[18px] shrink-0" />

                  <span className={`pointer-events-none absolute bottom-full z-40 mb-2 ${tapped === reaction.user_id ? "flex" : "hidden"} min-w-[150px] items-center gap-2 rounded-2xl border border-slate-100 bg-white px-3 py-2 text-left shadow-xl group-hover/reaction:flex ${mine ? "right-0" : "left-0"}`}>
                    <AvatarCircle imageUrl={reactorAvatarUrl} label={reactorName} size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-bold text-slate-700">{reactorName}</span>
                      <span className="flex items-center gap-1 truncate text-[12px] font-medium text-slate-400"><TwemojiImage emoji={reaction.emoji} className="h-[14px] w-[14px] shrink-0" /></span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="min-h-[4px]" />
        )}

        {/* On sent messages the row is reversed and spread, so the hover action
            bar sits at the left edge of the bubble while the ticks stay right. */}
        <div className={`mt-0.5 flex ${localPending ? "min-h-9" : ""} items-center gap-1.5 text-[12px] leading-none text-slate-400 ${mine ? "w-full flex-row-reverse justify-between pr-3 text-right" : "justify-start pl-3 text-left"}`}>
          {mine ? (
            <>
              <span
                // Without reactions the tick rides up so it straddles the bubble's
                // bottom edge; with reactions it stays put so it can't collide with them.
                className={`inline-flex items-center ${tickStraddlesBubble ? "relative -top-[13px] z-10" : ""}`}
                style={{ color: seenIconColor }}
                title={seenComplete ? t("Seen by all") : seenByOther ? t("Seen") : t("Sent")}
                aria-label={seenComplete ? t("Seen by all") : seenByOther ? t("Seen") : t("Sent")}
              >
                <svg viewBox="0 0 18 12" className="h-[14px] w-[20px]" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M1.4 6.9 4.4 9.9 10.9 2.5" />
                  <path d="M6.4 7.1 9.2 9.9 16.8 1.9" />
                </svg>
              </span>

              {seenLabel ? (
                <span
                  className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[12px] font-semibold ${seenComplete ? "bg-[var(--accent-50)] text-slate-600" : "bg-slate-100 text-slate-600"}`}
                  title={seenLabel}
                  aria-label={seenLabel}
                >
                  {seenLabel}
                </span>
              ) : null}

              {editedAt ? <span className="text-[12px] text-slate-400">{t("Edited")}</span> : null}

              {localPending && localStatus === "failed" ? <span className="text-[12px] font-semibold text-rose-400">{t("Failed")}</span> : null}
            </>
          ) : (
            <>
              {editedAt ? <span className="text-[12px] text-slate-400">{t("Edited")}</span> : null}
              {localPending && localStatus === "failed" ? <span className="text-[12px] font-semibold text-rose-400">{t("Failed")}</span> : null}
            </>
          )}

          {!localPending ? (
            <div ref={actionBarRef} className={`relative ${pickerOpen ? "max-md:static" : ""} ml-1 inline-flex items-center gap-1 rounded-full border border-slate-100 bg-white/95 px-1.5 py-1 text-slate-500 shadow-md transition ${actionsOpen || pickerOpen || tapped === "message" ? "opacity-100" : "opacity-0 group-hover:opacity-100 touch:pointer-events-none"}`}>
              <button
                type="button"
                onClick={() => {
                  setActionsOpen(false);
                  setPickerOpen((value) => !value);
                }}
                className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-full text-[15px] transition hover:bg-emerald-50 hover:text-slate-700"
                aria-label={t("Add reaction")}
                title={t("Reaction")}
              >
                <EmojiModernIcon />
              </button>

              {/* The reaction panel opens to the right of the bar on both sides:
                  on sent messages the bar now sits at the bubble's left edge, so
                  opening leftward would run off the message area. A phone has no
                  room on either side: there it opens above the bar, centred on the
                  whole message row. */}
              {pickerOpen ? (
                <div className="absolute left-full top-1/2 z-30 ml-2 w-[324px] -translate-y-1/2 max-md:bottom-10 max-md:left-1/2 max-md:top-auto max-md:ml-0 max-md:-translate-x-1/2 max-md:translate-y-0 rounded-[18px] border border-emerald-100 bg-white p-2 shadow-xl">
                  <div className="flex flex-wrap items-center gap-1">
                    {reactionEmojis.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-xl bg-slate-50 px-1 text-[20px] leading-none transition hover:bg-emerald-50"
                        onClick={() => {
                          onReact(message.id, emoji);
                          setPickerOpen(false);
                          setActionsOpen(false);
                          setReactionCustomizeOpen(false);
                        }}
                      >
                        <TwemojiImage emoji={emoji} className="h-[23px] w-[23px] shrink-0" />
                      </button>
                    ))}

                    <button
                      type="button"
                      className={`inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-xl text-[19px] font-bold leading-none transition ${reactionCustomizeOpen ? "bg-emerald-100 text-emerald-700" : "bg-slate-50 text-slate-500 hover:bg-emerald-50"}`}
                      onClick={() => setReactionCustomizeOpen((open) => !open)}
                      title={t("Choose your quick reactions")}
                      aria-label={t("Choose your quick reactions")}
                    >
                      +
                    </button>
                  </div>

                  {reactionCustomizeOpen ? (
                    <div className="mt-2 border-t border-emerald-50 pt-2">
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                          {t("Your quick reactions")}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-400">{reactionEmojis.length}/{REACTION_EMOJIS_MAX}</span>
                      </div>

                      <div className="grid max-h-[140px] grid-cols-9 gap-1 overflow-y-auto pr-1">
                        {REACTION_EMOJI_CHOICES.map((emoji) => {
                          const selected = reactionEmojis.includes(emoji);
                          const full = reactionEmojis.length >= REACTION_EMOJIS_MAX && !selected;

                          return (
                            <button
                              key={emoji}
                              type="button"
                              disabled={full}
                              onClick={() => onToggleReactionEmoji(emoji)}
                              className={`inline-flex h-[28px] w-[28px] items-center justify-center rounded-lg transition ${selected ? "bg-emerald-100 ring-1 ring-emerald-300" : full ? "opacity-30" : "hover:bg-slate-100"}`}
                              title={selected ? t("Remove from quick reactions") : full ? t("Remove one first") : t("Add to quick reactions")}
                            >
                              <TwemojiImage emoji={emoji} className="h-[17px] w-[17px] shrink-0" />
                            </button>
                          );
                        })}
                      </div>

                      <div className="mt-1.5 text-[11px] text-slate-400">
                        {reactionEmojis.length >= REACTION_EMOJIS_MAX
                          ? t("Full ({count}). Tap a highlighted one to remove it.", { count: REACTION_EMOJIS_MAX })
                          : t("Tap to add up to {count} more. These stay on this device.", { count: REACTION_EMOJIS_MAX - reactionEmojis.length })}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {editable ? (
                <button
                  type="button"
                  onClick={() => {
                    setActionsOpen(false);
                    setPickerOpen(false);
                    onStartEdit(message);
                  }}
                  className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-full text-[14px] transition hover:bg-emerald-50 hover:text-slate-700"
                  aria-label={t("Edit message")}
                  title={t("Edit message")}
                >
                  <MessageEditMiniIcon />
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  setPickerOpen(false);
                  setActionsOpen((value) => !value);
                }}
                className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-full text-[17px] font-bold leading-none transition hover:bg-emerald-50 hover:text-slate-700"
                aria-label={t("More message actions")}
                title={t("More")}
              >
                ⋯
              </button>

              {actionsOpen ? (
                <div className="absolute bottom-full left-0 z-30 mb-2 min-w-[156px] overflow-hidden rounded-[18px] border border-emerald-100 bg-white shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setActionsOpen(false);
                      setPickerOpen(false);
                      onAnswer(message);
                    }}
                    className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-[14px] font-medium text-slate-700 transition hover:bg-emerald-50"
                  >
                    <span>{t("Answer")}</span>
                    <span>↩</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActionsOpen(false);
                      setPickerOpen(false);
                      onQuote(message);
                    }}
                    className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-[14px] font-medium text-slate-700 transition hover:bg-emerald-50"
                  >
                    <span>{t("Quote")}</span>
                    <span>❝</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActionsOpen(false);
                      setPickerOpen(false);
                      onForward(message);
                    }}
                    className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-[14px] font-medium text-slate-700 transition hover:bg-emerald-50"
                  >
                    <span>{t("Forward")}</span>
                    <span>↪</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActionsOpen(false);
                      setPickerOpen(false);
                      void copyMessageToClipboard();
                    }}
                    className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-[14px] font-medium text-slate-700 transition hover:bg-emerald-50"
                  >
                    <span>{t("Copy Message")}</span>
                    <span>⧉</span>
                  </button>
                  {deletable ? (
                    <button
                      type="button"
                      onClick={() => {
                        setActionsOpen(false);
                        setPickerOpen(false);
                        onDelete(message);
                      }}
                      className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-[14px] font-medium text-rose-500 transition hover:bg-rose-50"
                    >
                      <span>{t("Delete")}</span>
                      <span className="inline-flex items-center"><MessageTrashMiniIcon /></span>
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

      </div>

      {mine ? (
        <div className="mt-0.5 shrink-0">
          <AvatarCircle imageUrl={senderAvatarUrl} label={senderName} size="sm" online={senderOnline} showPresence />
        </div>
      ) : null}

      {contextMenu ? (
        <div
          ref={contextMenuRef}
          className="fixed z-50 min-w-[168px] overflow-hidden rounded-[14px] border border-emerald-100 bg-white py-1 text-[14px] font-medium text-slate-700 shadow-2xl"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onContextMenu={(event) => event.preventDefault()}
        >
          {contextMenu.selection ? (
            // A part of the message is selected: offer only "Copy", and copy
            // exactly what was selected.
            <button
              type="button"
              onClick={() => {
                const picked = contextMenu.selection;
                setContextMenu(null);
                if (picked) void writeToClipboard(picked.html, picked.text);
              }}
              className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left transition hover:bg-emerald-50"
            >
              <span>{t("Copy")}</span>
              <span>⧉</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => { setContextMenu(null); onAnswer(message); }}
                className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left transition hover:bg-emerald-50"
              >
                <span>{t("Answer")}</span>
                <span>↩</span>
              </button>
              <button
                type="button"
                onClick={() => { setContextMenu(null); onQuote(message); }}
                className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left transition hover:bg-emerald-50"
              >
                <span>{t("Quote")}</span>
                <span>❝</span>
              </button>
              <button
                type="button"
                onClick={() => { setContextMenu(null); onForward(message); }}
                className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left transition hover:bg-emerald-50"
              >
                <span>{t("Forward")}</span>
                <span>↪</span>
              </button>
              <button
                type="button"
                onClick={() => { setContextMenu(null); void copyMessageToClipboard(); }}
                className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left transition hover:bg-emerald-50"
              >
                <span>{t("Copy Message")}</span>
                <span>⧉</span>
              </button>
              {editable ? (
                <button
                  type="button"
                  onClick={() => { setContextMenu(null); onStartEdit(message); }}
                  className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left transition hover:bg-emerald-50"
                >
                  <span>{t("Edit")}</span>
                  <span>✎</span>
                </button>
              ) : null}
              {deletable ? (
                <button
                  type="button"
                  onClick={() => { setContextMenu(null); onDelete(message); }}
                  className="flex w-full items-center justify-between gap-4 px-3 py-2 text-left text-rose-500 transition hover:bg-rose-50"
                >
                  <span>{t("Delete")}</span>
                  <span>🗑</span>
                </button>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

export default function App() {
  const language = useLanguage();
  const [session, setSession] = useState<Session | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [currentProfile, setCurrentProfile] = useState<ProfileWithAvatar | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarStatus, setAvatarStatus] = useState("");
  const [profileNameEditing, setProfileNameEditing] = useState(false);
  const [profileNameDraft, setProfileNameDraft] = useState("");
  const [profileNameSaving, setProfileNameSaving] = useState(false);
  const [profileNameStatus, setProfileNameStatus] = useState("");
  const [contacts, setContacts] = useState<Profile[]>([]);
  const [incomingContactRequests, setIncomingContactRequests] = useState<ContactRequestRow[]>([]);
  const [outgoingContactRequests, setOutgoingContactRequests] = useState<ContactRequestRow[]>([]);
  const [contactRequestBusyId, setContactRequestBusyId] = useState("");
  const [contactRequestError, setContactRequestError] = useState("");
  const [conversations, setConversations] = useState<ChatListItem[]>([]);
  // When the chat list was last asked for, as far as an answer came. Only for the phone apps' notifications.
  const [chatsLoadedAt, setChatsLoadedAt] = useState(0);
  const [tappedNews, setTappedNews] = useState<(PhoneNews & { at: number }) | null>(null);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [activeOtherUser, setActiveOtherUser] = useState<Profile | null>(null);
  const [activeMembers, setActiveMembers] = useState<Profile[]>([]);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [messageFlowLoading, setMessageFlowLoading] = useState(false);
  const [messageCache, setMessageCache] = useState<Record<string, MessageRow[]>>({});
  const [messagesFullyLoaded, setMessagesFullyLoaded] = useState<Record<string, boolean>>({});
  const [messagesLoadingOlder, setMessagesLoadingOlder] = useState<Record<string, boolean>>({});
  const loadingOlderRef = useRef(new Set<string>());
  const [pendingTextMessages, setPendingTextMessages] = useState<Record<string, LocalPendingMessage[]>>({});
  const [reactions, setReactions] = useState<ReactionRow[]>([]);
  const [seenSummaries, setSeenSummaries] = useState<Record<string, SeenSummary>>({});
  const [seenSummariesCache, setSeenSummariesCache] = useState<Record<string, Record<string, SeenSummary>>>({});
  const [query, setQuery] = useState("");
  const [chatSortOption, setChatSortOption] = useState<ChatSortOption>("recent");
  const [chatSortMenuOpen, setChatSortMenuOpen] = useState(false);
  const chatSortRef = useRef<HTMLDivElement | null>(null);
  usePressOutside(chatSortMenuOpen, (target) => chatSortRef.current?.contains(target), () => setChatSortMenuOpen(false));
  const [manualUnreadConversationIds, setManualUnreadConversationIds] = useState<string[]>([]);
  const [favoriteConversationIds, setFavoriteConversationIds] = useState<string[]>([]);
  const [mutedConversationIds, setMutedConversationIds] = useState<string[]>([]);
  const [hiddenConversationIds, setHiddenConversationIds] = useState<string[]>([]);
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);
  const blockedUserIdsRef = useRef(blockedUserIds);
  blockedUserIdsRef.current = blockedUserIds;
  const [chatActionMenuId, setChatActionMenuId] = useState<string | null>(null);
  const [leftPanelMode, setLeftPanelMode] = useState<"chats" | "contacts" | "activity">("chats");
  const [activityFeed, setActivityFeed] = useState<ActivityFeedItem[]>([]);
  const [activityViewedAt, setActivityViewedAt] = useState<string>("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [koalaHovered, setKoalaHovered] = useState(false);
  const [koalaPlayCount, setKoalaPlayCount] = useState(0);
  const [koalaAnimationReady, setKoalaAnimationReady] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordStatus, setPasswordStatus] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [appVersion, setAppVersion] = useState("");
  const [updateStatusText, setUpdateStatusText] = useState("");
  // Read once on mount so we never overwrite the saved set with the default.
  const [reactionEmojis, setReactionEmojis] = useState<string[]>(() => {
    const saved = loadStringList(REACTION_EMOJIS_KEY);
    return saved.length ? saved.slice(0, REACTION_EMOJIS_MAX) : REACTION_EMOJIS;
  });
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState("");
  const [chatSearchResults, setChatSearchResults] = useState<MessageRow[]>([]);
  const [chatSearchLoading, setChatSearchLoading] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteStatus, setInviteStatus] = useState("");
  const [callStatus, setCallStatus] = useState<CallStatus>("idle");
  const [callMode, setCallMode] = useState<CallMode>("voice");
  const [callId, setCallId] = useState<string | null>(null);
  const [callConversation, setCallConversation] = useState<Conversation | null>(null);
  const [callRemoteName, setCallRemoteName] = useState("");
  const [callError, setCallError] = useState("");
  const [callMuted, setCallMuted] = useState(false);
  const [callCameraOff, setCallCameraOff] = useState(false);
  const [callFacing, setCallFacing] = useState<"user" | "environment">("user");
  // When the talk began, 0 before that.
  const [callSince, setCallSince] = useState(0);
  const [callReconnecting, setCallReconnecting] = useState(false);
  // On a phone: the chats are in front, and the call is a small tile above them.
  const [callSmall, setCallSmall] = useState(false);
  const [remoteCameraOff, setRemoteCameraOff] = useState(false);
  const [localStreamVersion, setLocalStreamVersion] = useState(0);
  const [remoteStreamVersion, setRemoteStreamVersion] = useState(0);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [unreadSeparatorMessageId, setUnreadSeparatorMessageId] = useState<string | null>(null);
  const [displayedUnreadSeparatorMessageId, setDisplayedUnreadSeparatorMessageId] = useState<string | null>(null);
  const [unreadSeparatorLeaving, setUnreadSeparatorLeaving] = useState(false);
  const [suppressUnreadSeparatorConversationId, setSuppressUnreadSeparatorConversationId] = useState<string | null>(null);
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [accentTheme, setAccentTheme] = useState<AccentTheme>("peach");
  const [accentEffect, setAccentEffect] = useState<AccentEffect>("plain");
  const [uiTextSize, setUiTextSize] = useState<UiTextSize>("normal");
  const [richTextIconSize, setRichTextIconSize] = useState<RichTextIconSize>("normal");
  const [richTextToolbarMode, setRichTextToolbarMode] = useState<RichTextToolbarMode>("all");
  const [unreadBadgeColor, setUnreadBadgeColor] = useState<UnreadBadgeColor>("default");
  const [richTextToolbarMenuOpen, setRichTextToolbarMenuOpen] = useState(false);
  const [editorActiveFormats, setEditorActiveFormats] = useState({ bold: false, italic: false, underline: false, bulletList: false, orderedList: false });
  const [groupComposerOpen, setGroupComposerOpen] = useState(false);
  const [groupTitle, setGroupTitle] = useState("");
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<string[]>([]);
  const [groupStatus, setGroupStatus] = useState("");
  const [groupEditOpen, setGroupEditOpen] = useState(false);
  // On a touch screen the member list opens with a tap instead of by hovering.
  const [groupMembersShown, setGroupMembersShown] = useState(false);
  const groupMembersRef = useRef<HTMLDivElement | null>(null);
  usePressOutside(groupMembersShown, (target) => groupMembersRef.current?.contains(target), () => setGroupMembersShown(false));
  const [groupAddBusyId, setGroupAddBusyId] = useState("");
  const [groupAddStatus, setGroupAddStatus] = useState("");
  const [groupNameDraft, setGroupNameDraft] = useState("");
  const [groupEditSaving, setGroupEditSaving] = useState(false);
  const [groupEditStatus, setGroupEditStatus] = useState("");
  const [groupAvatarUploading, setGroupAvatarUploading] = useState(false);
  const [openPicker, setOpenPicker] = useState<PickerTab | null>(null);

  // Draggable composer pickers, each remembering its last position.
  const emojiPopover = useDraggablePopover("elelany_pos_emoji_v1");
  const stickerPopover = useDraggablePopover("elelany_pos_sticker_v1");
  const animatedEmojiPopover = useDraggablePopover("elelany_pos_animated_v1");
  const [richTextPicker, setRichTextPicker] = useState<RichTextPicker | null>(null);
  const [animatedEmojiItems, setAnimatedEmojiItems] = useState<AnimatedEmojiItem[]>([]);
  const [animatedEmojiLoading, setAnimatedEmojiLoading] = useState(false);
  const [animatedEmojiSearch, setAnimatedEmojiSearch] = useState("");
  const [animatedEmojiFavorites, setAnimatedEmojiFavorites] = useState<string[]>([]);
  const [animatedEmojiRecents, setAnimatedEmojiRecents] = useState<string[]>([]);
  const [animatedEmojiTab, setAnimatedEmojiTab] = useState<"all" | "favorites" | "recent" | string>("all");
  const [customStickerPacks, setCustomStickerPacks] = useState<StickerPack[]>([]);
  const [favoriteStickerIds, setFavoriteStickerIds] = useState<string[]>([]);
  const [recentStickerIds, setRecentStickerIds] = useState<string[]>([]);
  const [recentEmojiValues, setRecentEmojiValues] = useState<string[]>([]);
  const [activeStickerPackId, setActiveStickerPackId] = useState<string>("builtin");
  const [stickerManagerOpen, setStickerManagerOpen] = useState(false);
  const [newStickerPackName, setNewStickerPackName] = useState("");
  const [newStickerPackFiles, setNewStickerPackFiles] = useState<File[]>([]);
  const [newStickerPackStatus, setNewStickerPackStatus] = useState("");
  const [composerHtml, setComposerHtml] = useState("");
  const [editingMessage, setEditingMessage] = useState<MessageRow | null>(null);
  const [composerContext, setComposerContext] = useState<ComposerContext | null>(null);
  const [forwardingMessage, setForwardingMessage] = useState<MessageRow | null>(null);
  const forwardWindowRef = useRef<HTMLDivElement | null>(null);
  usePressOutside(forwardingMessage !== null, (target) => forwardWindowRef.current?.contains(target), () => setForwardingMessage(null));
  const [messageActionStatus, setMessageActionStatus] = useState("");
  const [attachmentStatus, setAttachmentStatus] = useState("");
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [isAttachmentDragOver, setIsAttachmentDragOver] = useState(false);
  const [screenshotEditorOpen, setScreenshotEditorOpen] = useState(false);
  const [screenshotImage, setScreenshotImage] = useState("");
  const [screenshotStatus, setScreenshotStatus] = useState("");
  const [screenshotTool, setScreenshotTool] = useState<ScreenshotEditorTool>("select");
  const [screenshotCrop, setScreenshotCrop] = useState<ScreenshotRect | null>(null);
  const [screenshotBaseImage, setScreenshotBaseImage] = useState("");
  const [screenshotHistory, setScreenshotHistory] = useState<string[]>([]);
  const [screenshotPaintColor, setScreenshotPaintColor] = useState("#ef4444");
  const [screenshotBrushSize, setScreenshotBrushSize] = useState(5);
  const [screenshotSnippingActive, setScreenshotSnippingActive] = useState(false);
  const [screenshotSnipRect, setScreenshotSnipRect] = useState<ScreenshotRect | null>(null);
  const [screenshotSnipSourceImage, setScreenshotSnipSourceImage] = useState("");
  const [sidebarWidth, setSidebarWidth] = useState(390);
  // Phones show one pane at a time: the chat list, or an open conversation.
  // Purely a CSS switch below the md breakpoint — on desktop both panes are
  // always visible and this value is ignored.
  const [mobilePane, setMobilePane] = useState<"list" | "chat">("list");
  const mobilePaneRef = useRef(mobilePane);
  const [phoneTab, setPhoneTab] = useState<PhoneTab>("messages");
  const [contactSearch, setContactSearch] = useState("");
  const [profileContactId, setProfileContactId] = useState("");
  // The own contact info while it is being edited. Null while it cannot be.
  const [ownDetails, setOwnDetails] = useState<ContactDetails | null>(null);
  const [composerHeight, setComposerHeight] = useState(160);
  const [otherUserTyping, setOtherUserTyping] = useState(false);
  const [typingUserName, setTypingUserName] = useState("");
  const typingChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const directChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const [openAttachmentKey, setOpenAttachmentKey] = useState("");
  const lastAttachmentKeyRef = useRef("");
  // The chat's files from before the loaded messages, for the open viewer.
  const [olderAttachmentMessages, setOlderAttachmentMessages] = useState<MessageRow[]>([]);
  const [olderAttachmentsLoading, setOlderAttachmentsLoading] = useState(false);
  const [starredMessageIds, setStarredMessageIds] = useState<string[]>([]);
  const editingPhotoRef = useRef(false);
  const directChannelLiveRef = useRef(false);
  const syncActiveChatNowRef = useRef<(() => void) | null>(null);
  const callChannelLiveRef = useRef(false);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingSendTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentRef = useRef(0);
  const [isResizingComposer, setIsResizingComposer] = useState(false);
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);

  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedEditorRangeRef = useRef<Range | null>(null);
  const preloadedAnimatedEmojiImagesRef = useRef<HTMLImageElement[]>([]);
  const settingsWindowRef = useRef<HTMLDivElement | null>(null);
  const pickerToolbarRef = useRef<HTMLDivElement | null>(null);
  const profileEditPopupRef = useRef<HTMLDivElement | null>(null);
  const stickerPackInputRef = useRef<HTMLInputElement | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const chatSearchInputRef = useRef<HTMLInputElement | null>(null);
  const screenshotCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenshotPointerRef = useRef<ScreenshotPointerState | null>(null);
  const screenshotSnipPointerRef = useRef<{ active: boolean; startX: number; startY: number } | null>(null);
  const screenshotSnipStageRef = useRef<HTMLDivElement | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const groupAvatarInputRef = useRef<HTMLInputElement | null>(null);
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const newestRef = useRef<ReturnType<typeof followNewest> | null>(null);
  const shownRef = useRef({ chat: "", count: 0, newest: "", separator: "" });
  const takeOffRef = useRef<{ id: string; from: ReturnType<typeof takeOff> } | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  // The message that a chat is being opened at, until the chat has got there.
  const pendingActivityFocusRef = useRef<{ conversationId: string; messageId: string; activityId: string; found?: boolean } | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const callIdRef = useRef<string | null>(null);
  const callModeRef = useRef<CallMode>("voice");
  const callStatusRef = useRef<CallStatus>("idle");
  const callConversationRef = useRef<Conversation | null>(null);
  const callPeerIdRef = useRef<string | null>(null);
  const callRemoteNameRef = useRef("");
  const callToneContextRef = useRef<AudioContext | null>(null);
  const callToneTimerRef = useRef<number | null>(null);
  const processedCallSignalIdsRef = useRef<Set<string>>(new Set());
  // Where the other side can be reached, when that arrived before its offer or answer. The browser takes it only afterwards.
  const earlyIceCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  // Goes up when a call ends, so that a call still being set up can tell that "End call" was tapped meanwhile.
  const endedCallsRef = useRef(0);
  // Whoever called repairs a lost connection, and goes first when both change something at the same moment.
  const ownCallRef = useRef(false);
  const callStateChannelRef = useRef<RTCDataChannel | null>(null);
  const callRepairTimersRef = useRef<number[]>([]);
  const openingCameraRef = useRef(false);
  const callFacingRef = useRef<"user" | "environment">("user");
  // The call that was accepted on its notification, before the app knew of it.
  const acceptedCallIdRef = useRef("");
  const loadedConversationIdsRef = useRef<Set<string>>(new Set());
  const messageScrollPositionsRef = useRef<Record<string, number>>({});
  const skipNextActiveConversationLoadRef = useRef(false);
  const attachmentDragDepthRef = useRef(0);
  const sidebarResizeStartXRef = useRef(0);
  const sidebarResizeStartWidthRef = useRef(390);
  const composerResizeStartYRef = useRef(0);
  const composerResizeStartHeightRef = useRef(160);
  const composerResizeStartDistanceFromBottomRef = useRef<number | null>(null);
  const activeConversationIdRef = useRef<string | null>(null);
  const initialScrollTargetRef = useRef<"bottom" | string | null>(null);
  const conversationOpenPinRef = useRef<number | null>(null);
  const pinnedAtMessageRef = useRef(false);
  const conversationOpenPinAbortRef = useRef<(() => void) | null>(null);
  const conversationsFetchInFlightRef = useRef(false);
  const conversationsFetchQueuedRef = useRef(false);
  const conversationsFetchRequestIdRef = useRef(0);
  const chatListNeedsSeparateRequestsRef = useRef(false);
  const conversationsRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messageLoadRequestIdRef = useRef(0);
  const localOutgoingMessagesRef = useRef<Record<string, LocalPendingMessage[]>>({});
  const messageCacheRef = useRef<Record<string, MessageRow[]>>({});
  // Reactions per conversation, so re-opening a chat can show them together with
  // the (cached) messages instead of popping in a moment later and shifting the
  // layout. Kept fresh by a background fetchReactions after each open.
  const reactionsCacheRef = useRef<Record<string, ReactionRow[]>>({});
  // Ids deleted in this session. mergeMessages() unions old + new, so without
  // this a deleted message can be re-added by any later merge — a realtime echo,
  // a background profile hydrate or a refetch that still carries the old row —
  // and would stay on screen until a reload. Filtered out on every render pass.
  const deletedMessageIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    activeConversationIdRef.current = activeConversation?.id || null;
  }, [activeConversation?.id]);

  useEffect(() => {
    messageCacheRef.current = messageCache;
  }, [messageCache]);

  useEffect(() => {
    callIdRef.current = callId;
    callModeRef.current = callMode;
    callStatusRef.current = callStatus;
    callConversationRef.current = callConversation;
    callRemoteNameRef.current = callRemoteName;
  }, [callId, callMode, callStatus, callConversation, callRemoteName]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    // Switching the camera off and on brings a new <video>, which needs the picture again.
  }, [localStreamVersion, callStatus, callCameraOff]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }

    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteStreamRef.current;
      if (remoteStreamRef.current && callStatus !== "ringing") {
        remoteAudioRef.current.play().catch(() => undefined);
      }
    }
  }, [remoteStreamVersion, callStatus]);

  useEffect(() => {
    if (callStatus === "calling") {
      // On a phone the tone goes where the voice will go, but only if it begins after the microphone.
      if (!isPhoneApp || localStreamRef.current) startCallTone("outgoing");
      return;
    }

    if (callStatus === "ringing") {
      const ring = () => {
        // In the background the notification rings.
        if (notifications === "on" && document.visibilityState === "hidden") stopCallTone();
        else startCallTone("incoming");
      };
      ring();
      if (!isPhoneApp) return;
      document.addEventListener("visibilitychange", ring);
      return () => document.removeEventListener("visibilitychange", ring);
    }

    stopCallTone();
  }, [callStatus, callStatus === "calling" && localStreamVersion]);

  useEffect(() => {
    if (callStatus === "in-call") setCallSince((since) => since || Date.now());
    if (callStatus === "idle") setCallSince(0);
  }, [callStatus]);

  // The other side would go on showing the last picture, or black.
  useEffect(() => {
    if (callStatus !== "in-call") return;
    sendCallState();
    document.addEventListener("visibilitychange", sendCallState);
    return () => document.removeEventListener("visibilitychange", sendCallState);
  }, [callStatus, callCameraOff]);

  // Nobody answers. A caller's device that has fallen silent must not ring forever either.
  useEffect(() => {
    if (callStatus === "calling") {
      const timer = window.setTimeout(() => giveUpCall(), CALL_RING_MS);
      return () => window.clearTimeout(timer);
    }
    if (callStatus === "ringing") {
      const timer = window.setTimeout(resetCallUi, CALL_RING_MS + 10_000);
      return () => window.clearTimeout(timer);
    }
  }, [callStatus]);

  const isCallOpen = callStatus !== "idle";

  // A phone switches its screen off after half a minute without a touch. Soon after that it takes the microphone away as well.
  useEffect(() => {
    if (!isCallOpen) return;
    const kept = KeepAwake.keepAwake();
    kept.catch((error) => console.warn("The screen may go dark", error));
    return () => void kept.then(() => KeepAwake.allowSleep()).catch(() => undefined);
  }, [isCallOpen]);

  // Whoever was writing on a phone: the keyboard would leave little room for the call.
  useEffect(() => {
    if (isCallOpen && onPhoneLayout()) (document.activeElement as HTMLElement | null)?.blur();
  }, [isCallOpen]);

  const currentUserId = session?.user.id || "";
  const signedInUserIdRef = useRef<string>("");
  const activityStorageKey = currentUserId ? `elelany-activity-viewed-at-${currentUserId}` : "";
  const chatSortStorageKey = currentUserId ? `elelany-chat-sort-${currentUserId}` : "";
  const manualUnreadStorageKey = currentUserId ? `elelany-manual-unread-chats-${currentUserId}` : "";
  const starredMessagesStorageKey = currentUserId ? `elelany-starred-messages-${currentUserId}` : "";
  const favoriteChatsStorageKey = currentUserId ? `elelany-favorite-chats-${currentUserId}` : "";
  const mutedChatsStorageKey = currentUserId ? `elelany-muted-chats-${currentUserId}` : "";
  const hiddenChatsStorageKey = currentUserId ? `elelany-hidden-chats-${currentUserId}` : "";
  const blockedUsersStorageKey = currentUserId ? `elelany-blocked-users-${currentUserId}` : "";
  const isUserOnline = (userId?: string | null) => Boolean(userId && (userId === currentUserId || onlineUserIds.has(userId)));
  const activeIsGroup = activeConversation?.type === "group";
  const activeGroupOwnerId = activeIsGroup
    ? String(
        ((activeConversation as Conversation & { owner_id?: string | null; created_by?: string | null; created_by_id?: string | null }).owner_id ||
          (activeConversation as Conversation & { owner_id?: string | null; created_by?: string | null; created_by_id?: string | null }).created_by ||
          (activeConversation as Conversation & { owner_id?: string | null; created_by?: string | null; created_by_id?: string | null }).created_by_id ||
          "")
      )
    : "";
  const activeGroupHasOwner = activeIsGroup && Boolean(activeGroupOwnerId);
  const isActiveGroupOwner = activeIsGroup && Boolean(currentUserId && activeGroupOwnerId === currentUserId);
  const activeGroupOwnerName =
    activeGroupOwnerId === currentUserId
      ? t("You")
      : activeMembers.find((member) => member.id === activeGroupOwnerId)?.display_name || t("Group owner");
  const activeTitle = activeConversation
    ? activeIsGroup
      ? activeConversation.title || t("Group chat")
      : activeOtherUser?.display_name || t("Private chat")
    : t("Select a chat");
  // Typing is shown at the bottom-left of the message flow (see the sticky
  // indicator there), not in this header line — so the header no longer flips
  // between "Online" and "is typing...".
  const activeStatus = activeConversation
    ? activeIsGroup
      ? membersText(activeMembers.length || 1)
      : isUserOnline(activeOtherUser?.id)
        ? t("Online")
        : t("Offline")
    : t("Choose a user or group from the left");
  const typingIndicatorLabel =
    activeConversation && otherUserTyping
      ? t("{name} is typing...", { name: typingUserName || (activeIsGroup ? t("Someone") : activeOtherUser?.display_name || t("User")) })
      : "";
  const activeAvatarUrl = activeIsGroup ? getConversationAvatarUrl(activeConversation) : getAvatarUrl(activeOtherUser);

  const showPane = (pane: "list" | "chat") => {
    // Whoever was writing here is leaving: put the keyboard or the emoji picker away.
    if (pane !== mobilePaneRef.current && onPhoneLayout()) {
      (document.activeElement as HTMLElement | null)?.blur();
      setOpenPicker(null);
    }
    mobilePaneRef.current = pane;
    setMobilePane(pane);
  };

  // On a phone an open chat is a step in the browser history. That makes swiping
  // in from the left edge, and Android's back button, lead back to the list, and
  // swiping in from the right edge lead into the chat again.
  const showChatPane = () => {
    if ((isPhoneApp || onPhoneLayout()) && !window.history.state?.[CHAT_STEP]) window.history.pushState({ [CHAT_STEP]: true }, "");
    showPane("chat");
  };

  const showListPane = () => {
    showPane("list");
    if (window.history.state?.[CHAT_STEP]) window.history.back();
  };

  // Leave the current chat and go back to the empty "pick a chat" state.
  const closeActiveChat = () => {
    activeConversationIdRef.current = null;
    setActiveConversation(null);
    setActiveOtherUser(null);
    setActiveMembers([]);
    setEditingMessage(null);
    showListPane();
  };

  // Escape closes the open chat (WhatsApp-style), but only once nothing else is
  // using Escape — open menus, pickers, dialogs, search and message editing all
  // get first claim on the key.
  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (
        settingsOpen ||
        profileContactId ||
        callStatus !== "idle" ||
        newChatOpen ||
        groupComposerOpen ||
        chatSearchOpen ||
        screenshotEditorOpen ||
        editingMessage ||
        openPicker ||
        richTextPicker !== null ||
        richTextToolbarMenuOpen ||
        chatSortMenuOpen
      ) {
        return;
      }
      if (activeConversationIdRef.current) closeActiveChat();
    };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [
    settingsOpen,
    profileContactId,
    callStatus,
    newChatOpen,
    groupComposerOpen,
    chatSearchOpen,
    screenshotEditorOpen,
    editingMessage,
    openPicker,
    richTextPicker,
    richTextToolbarMenuOpen,
    chatSortMenuOpen,
  ]);

  const dark = useDark();
  const lightThemeStyle = { ...ACCENT_VARS[accentTheme], ...(ACCENT_EFFECTS.find((effect) => effect.id === accentEffect)?.vars || {}) } as React.CSSProperties;
  const themeStyle = dark ? darkThemeStyle(lightThemeStyle) : lightThemeStyle;
  const textSizeClass = `elelany-size-${uiTextSize}`;
  const phoneLayout = usePhoneLayout();
  const toolbarIconSizeClass = `elelany-rich-icons-${richTextIconSize}`;
  // Phones keep the text tools folded away behind one "Aa" button.
  const [phoneTextToolsOpen, setPhoneTextToolsOpen] = useState(false);
  const showRichTextTools = richTextToolbarMode === "text" || richTextToolbarMode === "all";
  const showEmojiSetTools = richTextToolbarMode === "emoji" || richTextToolbarMode === "all";
  const showAttachmentTool = richTextToolbarMode === "all";
  const nativeScreenSnipAvailable = typeof window !== "undefined" && Boolean(
    (window as unknown as { elelany?: { startScreenSnip?: unknown }; electronAPI?: { startScreenSnip?: unknown } }).elelany?.startScreenSnip ||
    (window as unknown as { elelany?: { startScreenSnip?: unknown }; electronAPI?: { startScreenSnip?: unknown } }).electronAPI?.startScreenSnip
  );
  const builtInStickers = useMemo<AnySticker[]>(
    () =>
      [...FLOWER_STICKERS, ...FLOWER_STICKERS_2, ...STICKERS].map((sticker) => ({
        ...sticker,
        accent: sticker.accent || "#0f766e",
        bg: sticker.bg || "transparent",
        packId: "builtin",
        packName: "Built-in",
      })),
    []
  );
  const customStickers = useMemo<AnySticker[]>(() => customStickerPacks.flatMap((pack) => pack.stickers.map((sticker) => ({ ...sticker, packId: pack.id, packName: pack.name }))), [customStickerPacks]);
  const allStickers = useMemo<AnySticker[]>(() => [...builtInStickers, ...customStickers], [builtInStickers, customStickers]);
  const sortedConversations = useMemo(() => {
    const items = conversations.filter((item) => {
      if (hiddenConversationIds.includes(item.conversation.id)) return false;
      if (!item.isGroup && item.otherUser?.id && blockedUserIds.includes(item.otherUser.id)) return false;
      return true;
    });

    const recentTime = (item: ChatListItem) =>
      new Date(item.lastMessage?.created_at || item.conversation.created_at).getTime();

    const unreadCountForSort = (item: ChatListItem) => {
      if (item.unreadCount > 0) return item.unreadCount;
      return manualUnreadConversationIds.includes(item.conversation.id) ? 1 : 0;
    };

    const favoriteRank = (item: ChatListItem) => favoriteConversationIds.includes(item.conversation.id) ? 1 : 0;

    items.sort((a, b) => {
      const favoriteDiff = favoriteRank(b) - favoriteRank(a);
      if (favoriteDiff !== 0) return favoriteDiff;

      if (chatSortOption === "unread") {
        const unreadDiff = unreadCountForSort(b) - unreadCountForSort(a);
        if (unreadDiff !== 0) return unreadDiff;
        return recentTime(b) - recentTime(a);
      }

      if (chatSortOption === "az") {
        return a.displayName.localeCompare(b.displayName);
      }

      if (chatSortOption === "groups") {
        if (a.isGroup !== b.isGroup) return a.isGroup ? -1 : 1;
        return recentTime(b) - recentTime(a);
      }

      if (chatSortOption === "private") {
        if (a.isGroup !== b.isGroup) return a.isGroup ? 1 : -1;
        return recentTime(b) - recentTime(a);
      }

      return recentTime(b) - recentTime(a);
    });

    return items;
  }, [conversations, chatSortOption, manualUnreadConversationIds, favoriteConversationIds, hiddenConversationIds, blockedUserIds]);

  const stickerById = useMemo(() => Object.fromEntries(allStickers.map((sticker) => [sticker.id, sticker])), [allStickers]);
  const recentStickers = useMemo(() => recentStickerIds.map((id) => stickerById[id]).filter(Boolean) as AnySticker[], [recentStickerIds, stickerById]);
  const favoriteStickers = useMemo(() => favoriteStickerIds.map((id) => stickerById[id]).filter(Boolean) as AnySticker[], [favoriteStickerIds, stickerById]);
  const recentAnimatedEmojiItems = useMemo(() => animatedEmojiRecents.map((id) => animatedEmojiItems.find((item) => item.id === id)).filter(Boolean) as AnimatedEmojiItem[], [animatedEmojiRecents, animatedEmojiItems]);
  const availableStickerPacks = useMemo(() => [{ id: "builtin", name: "Built-in" }, ...customStickerPacks.map((pack) => ({ id: pack.id, name: pack.name }))], [customStickerPacks]);
  const visibleStickerChoices = useMemo(() => {
    if (activeStickerPackId === "recent") return recentStickers;
    if (activeStickerPackId === "favorites") return favoriteStickers;
    if (activeStickerPackId === "builtin") return builtInStickers;
    return allStickers.filter((sticker) => sticker.packId === activeStickerPackId);
  }, [activeStickerPackId, recentStickers, favoriteStickers, builtInStickers, allStickers]);

  const emojiSections = useMemo(() => getEmojiSections(recentEmojiValues), [recentEmojiValues]);

  // What was used last keeps its place under the finger for as long as the picker is open.
  const pickerRecents = useMemo(
    () => ({ emojis: recentEmojiValues.slice(0, 24), stickers: recentStickers.slice(0, 8), animated: recentAnimatedEmojiItems.slice(0, 18) }),
    [openPicker !== null, customStickerPacks, animatedEmojiItems]
  );

  const phonePickerSections = useMemo<Record<PickerTab, PickerSection[]>>(() => {
    const emojiItem = (emoji: string): PickerItem => ({ id: emoji, label: emoji, emoji });
    const stickerItem = ({ id, label, src, emoji }: AnySticker): PickerItem => ({ id, label, src, emoji });
    const animatedItem = (item: AnimatedEmojiItem): PickerItem => ({
      id: item.id,
      label: item.label || item.emoji || item.id,
      src: animatedEmojiUrl(item),
      search: `${item.emoji || ""} ${item.label || ""} ${(item.tags || []).join(" ")}`,
    });
    const recent = (items: PickerItem[]): PickerSection[] => (items.length ? [{ id: "recent", label: t("Recently used"), items }] : []);
    const favorites = (items: PickerItem[], hint: string): PickerSection => ({ id: "favorites", label: t("Favorites"), items, hint });

    const animatedSections = Array.from(new Set(animatedEmojiItems.map(getAnimatedEmojiCategory))).map((category): PickerSection => {
      const items = animatedEmojiItems.filter((item) => getAnimatedEmojiCategory(item) === category);
      return { id: category, label: tAny(category), icon: ANIMATED_EMOJI_CATEGORY_ICONS[category] || animatedEmojiUrl(items[0]), items: items.map(animatedItem) };
    });

    return {
      emojis: [
        ...recent(pickerRecents.emojis.map(emojiItem)),
        ...getEmojiSections().map(({ id, label, emojis }) => ({ id, label: t(label), icon: emojis[0], items: emojis.map(emojiItem) })),
      ],
      stickers: [
        ...recent(pickerRecents.stickers.map(stickerItem)),
        favorites(favoriteStickers.map(stickerItem), t("Press and hold a sticker to keep it here.")),
        { id: "builtin", label: t("Built-in"), icon: "🌸", items: builtInStickers.map(stickerItem) },
        ...customStickerPacks.map(({ id, name, stickers }) => ({ id, label: name, icon: stickers[0]?.src, items: stickers.map(stickerItem) })),
      ],
      animated: animatedSections.length
        ? [
            ...recent(pickerRecents.animated.map(animatedItem)),
            favorites(animatedEmojiFavorites.flatMap((id) => animatedEmojiItems.find((item) => item.id === id) || []).map(animatedItem), t("Press and hold an animated emoji to keep it here.")),
            ...animatedSections,
          ]
        : [{ id: "none", label: t("Animated emojis"), items: [], hint: t("The animated emojis could not be loaded.") }],
    };
  }, [pickerRecents, favoriteStickers, builtInStickers, customStickerPacks, animatedEmojiItems, animatedEmojiFavorites, language]);

  const registerRecentEmoji = (emoji: string) => {
    setRecentEmojiValues((current) => [emoji, ...current.filter((item) => item !== emoji)].slice(0, 36));
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthChecked(true);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      setAuthChecked(true);

      // Arriving from a "reset password" email: drop the user straight into the
      // place where they can set a new one.
      if (event === "PASSWORD_RECOVERY") {
        setSettingsOpen(true);
        setPasswordStatus(t("Choose a new password below to finish resetting it."));
      }

      if (event === "SIGNED_OUT") stopPhoneNotifications();

      if (!nextSession) {
        resetChatWorkspace();
        setOnlineUserIds(new Set());
        setHighlightedMessageId(null);
        setCurrentProfile(null);
        setAvatarStatus("");
        setProfileNameEditing(false);
        setProfileNameDraft("");
        setProfileNameStatus("");
        setGroupEditOpen(false);
        setGroupNameDraft("");
        setGroupEditStatus("");
      }
    });

    return () => subscription.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    setCustomStickerPacks(loadCustomStickerPacks());
    setFavoriteStickerIds(loadStringList(STICKER_FAVORITES_KEY));
    setRecentStickerIds(loadStringList(STICKER_RECENTS_KEY));
    setRecentEmojiValues(loadStringList(EMOJI_RECENTS_KEY));
  }, []);

  useEffect(() => {
    saveCustomStickerPacks(customStickerPacks);
  }, [customStickerPacks]);

  useEffect(() => {
    saveStringList(STICKER_FAVORITES_KEY, favoriteStickerIds);
  }, [favoriteStickerIds]);

  useEffect(() => {
    saveStringList(STICKER_RECENTS_KEY, recentStickerIds);
  }, [recentStickerIds]);

  useEffect(() => {
    saveStringList(EMOJI_RECENTS_KEY, recentEmojiValues);
  }, [recentEmojiValues]);

  useEffect(() => {
    if (activeStickerPackId === "favorites" && favoriteStickers.length === 0) {
      setActiveStickerPackId("builtin");
      return;
    }

    if (activeStickerPackId === "recent" && recentStickers.length === 0) {
      setActiveStickerPackId("builtin");
      return;
    }

    if (
      activeStickerPackId !== "builtin" &&
      activeStickerPackId !== "favorites" &&
      activeStickerPackId !== "recent" &&
      !availableStickerPacks.some((pack) => pack.id === activeStickerPackId)
    ) {
      setActiveStickerPackId("builtin");
    }
  }, [activeStickerPackId, availableStickerPacks, favoriteStickers.length, recentStickers.length]);

  useEffect(() => {
    if (!session) {

      setOnlineUserIds(new Set());
      return;
    }

    const channel = supabase.channel("online-users", {
      config: {
        presence: {
          key: session.user.id,
        },
      },
    });

    const syncOnlineUsers = () => {
      const state = channel.presenceState();
      setOnlineUserIds(new Set(Object.keys(state)));
    };

    channel
      .on("presence", { event: "sync" }, syncOnlineUsers)
      .on("presence", { event: "join" }, syncOnlineUsers)
      .on("presence", { event: "leave" }, syncOnlineUsers)
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({
            user_id: session.user.id,
            online_at: new Date().toISOString(),
          });
        }
      });

    const heartbeatId = window.setInterval(() => {
      channel.track({
        user_id: session.user.id,
        online_at: new Date().toISOString(),
      });
    }, 30000);

    return () => {
      window.clearInterval(heartbeatId);
      supabase.removeChannel(channel);
    };
  }, [session?.user.id]);

  useEffect(() => {
    const savedAccent = window.localStorage.getItem("elelany-accent-theme") as AccentTheme | null;
    const savedAccentEffect = window.localStorage.getItem("elelany-accent-effect") as AccentEffect | null;
    const savedTextSize = window.localStorage.getItem("elelany-text-size") as UiTextSize | null;
    const savedRichTextIconSize = window.localStorage.getItem("elelany-rich-text-icon-size") as RichTextIconSize | null;
    const savedRichTextToolbarMode = window.localStorage.getItem("elelany-rich-text-toolbar-mode") as RichTextToolbarMode | null;
    const savedUnreadBadgeColor = window.localStorage.getItem("elelany-unread-badge-color") as UnreadBadgeColor | null;

    if (savedUnreadBadgeColor && UNREAD_BADGE_COLOR_OPTIONS.some((option) => option.id === savedUnreadBadgeColor)) {
      setUnreadBadgeColor(savedUnreadBadgeColor);
    }

    if (savedAccent && ACCENT_THEMES.some((theme) => theme.id === savedAccent)) {
      setAccentTheme(savedAccent);
    }

    if (savedAccentEffect && ACCENT_EFFECTS.some((effect) => effect.id === savedAccentEffect)) {
      setAccentEffect(savedAccentEffect);
    }


    if (savedTextSize && TEXT_SIZE_OPTIONS.some((option) => option.id === savedTextSize)) {
      setUiTextSize(savedTextSize);
    }

    if (savedRichTextIconSize && RICH_TEXT_ICON_SIZE_OPTIONS.some((option) => option.id === savedRichTextIconSize)) {
      setRichTextIconSize(savedRichTextIconSize);
    }

    if (savedRichTextToolbarMode && RICH_TEXT_TOOLBAR_MODE_OPTIONS.some((option) => option.id === savedRichTextToolbarMode)) {
      setRichTextToolbarMode(savedRichTextToolbarMode);
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem("elelany-accent-theme", accentTheme);
  }, [accentTheme]);

  // Desktop only: Cmd/Ctrl + scroll (and Cmd/Ctrl with +, -, 0) resizes the whole
  // UI using Chromium zoom, so text stays sharp at any scale. In the browser these
  // shortcuts are already handled natively, so this is a no-op there.
  useEffect(() => {
    const desktop = (window as unknown as { elelany?: { zoom?: (action: string) => Promise<number> } }).elelany;
    if (!desktop?.zoom) return;

    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      void desktop.zoom?.(event.deltaY < 0 ? "in" : "out");
    };

    const handleKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;

      if (event.key === "0") {
        event.preventDefault();
        void desktop.zoom?.("reset");
      } else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        void desktop.zoom?.("in");
      } else if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        void desktop.zoom?.("out");
      }
    };

    window.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("keydown", handleKey);

    return () => {
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("keydown", handleKey);
    };
  }, []);

  // Desktop: app version + live auto-update status, surfaced in Settings so the
  // Windows build doesn't need a menu bar for it.
  useEffect(() => {
    const desktop = (
      window as unknown as {
        elelany?: {
          getVersion?: () => Promise<string>;
          onUpdateStatus?: (
            callback: (payload: { status: string; version?: string; percent?: number; message?: string }) => void
          ) => () => void;
        };
      }
    ).elelany;

    if (!desktop?.getVersion) return;

    desktop
      .getVersion()
      .then((version) => setAppVersion(version))
      .catch(() => undefined);

    const unsubscribe = desktop.onUpdateStatus?.((payload) => {
      if (payload.status === "checking") setUpdateStatusText(t("Checking for updates…"));
      else if (payload.status === "available") setUpdateStatusText(t("Update {version} found. Downloading…", { version: payload.version ?? "" }));
      else if (payload.status === "downloading") setUpdateStatusText(t("Downloading… {percent}%", { percent: payload.percent ?? 0 }));
      else if (payload.status === "ready") setUpdateStatusText(t("Version {version} is ready. Restart to install.", { version: payload.version ?? "" }));
      else if (payload.status === "up-to-date") setUpdateStatusText(t("You are on the latest version."));
      else if (payload.status === "error") setUpdateStatusText(payload.message || t("Could not check for updates."));
    });

    return () => unsubscribe?.();
  }, []);

  useEffect(() => {
    saveStringList(REACTION_EMOJIS_KEY, reactionEmojis);
  }, [reactionEmojis]);

  const toggleReactionEmoji = (emoji: string) => {
    setReactionEmojis((current) => {
      if (current.includes(emoji)) {
        // Always leave at least one quick reaction available.
        return current.length > 1 ? current.filter((item) => item !== emoji) : current;
      }

      return current.length >= REACTION_EMOJIS_MAX ? current : [...current, emoji];
    });
  };

  const changePassword = async () => {
    setPasswordStatus("");

    if (newPassword.length < 6) {
      setPasswordStatus(t("Password must be at least 6 characters."));
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordStatus(t("Passwords do not match."));
      return;
    }

    setPasswordSaving(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setPasswordSaving(false);

    if (error) {
      setPasswordStatus(error.message);
      return;
    }

    setNewPassword("");
    setConfirmPassword("");
    setPasswordStatus("Password updated.");
  };

  const checkForUpdatesFromSettings = async () => {
    const desktop = (
      window as unknown as { elelany?: { checkForUpdates?: () => Promise<{ status: string; message?: string }> } }
    ).elelany;

    if (!desktop?.checkForUpdates) {
      setUpdateStatusText(t("Updates apply to the desktop app only."));
      return;
    }

    setUpdateStatusText(t("Checking for updates…"));
    const result = await desktop.checkForUpdates();
    if (result?.status === "error") setUpdateStatusText(result.message || t("Could not check for updates."));
  };

  // Android's back button: close what is open, then the chat, then leave the app.
  // Open files and chats are steps in the history, so for them "back" is enough.
  const goBackRef = useRef<(canGoBack: boolean) => void>(() => undefined);
  goBackRef.current = (canGoBack) => {
    if (openPicker) setOpenPicker(null);
    else if (leaveNewest()) return;
    else if (canGoBack) window.history.back();
    else if (phoneTab !== "messages") setPhoneTab("messages");
    else void PhoneApp.minimizeApp();
  };

  useEffect(() => {
    if (!isPhoneApp) return;
    const listener = PhoneApp.addListener("backButton", ({ canGoBack }) => goBackRef.current(canGoBack));
    return () => void listener.then((handle) => handle.remove());
  }, []);

  // Search the whole conversation history on the server, so results aren't
  // limited to the messages currently loaded in the flow.
  useEffect(() => {
    const conversationId = activeConversation?.id;
    const term = chatSearchQuery.trim();

    if (!chatSearchOpen || !conversationId || term.length < 2) {
      setChatSearchResults([]);
      setChatSearchLoading(false);
      return;
    }

    let cancelled = false;
    setChatSearchLoading(true);

    const timer = window.setTimeout(async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("*, profiles!messages_sender_id_fkey(display_name, avatar_url)")
        .eq("conversation_id", conversationId)
        .ilike("body_text", `%${term}%`)
        .order("created_at", { ascending: false })
        .limit(50);

      if (cancelled) return;
      setChatSearchLoading(false);

      if (error) {
        console.error("chat search failed", error);
        setChatSearchResults([]);
        return;
      }

      setChatSearchResults((data || []) as unknown as MessageRow[]);
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [chatSearchQuery, chatSearchOpen, activeConversation?.id]);

  // Clear search state when switching conversations.
  useEffect(() => {
    setChatSearchOpen(false);
    setChatSearchQuery("");
    setChatSearchResults([]);
  }, [activeConversation?.id]);

  // Images/screenshots have zero height until they finish loading, so the
  // auto-scroll that runs when a message arrives lands short and the picture is
  // cut off. Re-pin to the bottom once each image actually loads (only when the
  // user is already near the bottom, so we never yank them out of history).
  useEffect(() => {
    const scroller = messagesScrollRef.current;
    if (!scroller || !activeConversation) return;

    const handleMediaLoad = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLImageElement || (target instanceof HTMLElement && target.dataset.linkPreview))) return;
      if (isOpeningAtMessage() || pinnedAtMessageRef.current) return;

      const distanceFromBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      if (onPhoneLayout() ? newestRef.current?.follows() : distanceFromBottom < 600) {
        // The picture of a new message makes room for itself gently. One further up has pushed everything away.
        const isNew = newestRef.current?.canGlide() && messagesEndRef.current?.previousElementSibling?.contains(target);
        scrollToConversationBottom(isNew ? "smooth" : "auto");
      }
    };

    // "load" doesn't bubble, so listen in the capture phase.
    scroller.addEventListener("load", handleMediaLoad, true);
    return () => scroller.removeEventListener("load", handleMediaLoad, true);
  }, [activeConversation?.id]);

  // Cmd/Ctrl + F opens the in-chat search (same as the magnifier button).
  useEffect(() => {
    const handleFindShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "f") return;
      if (!activeConversationIdRef.current) return;

      event.preventDefault();
      setChatSearchOpen(true);
      window.setTimeout(() => chatSearchInputRef.current?.focus(), 40);
    };

    window.addEventListener("keydown", handleFindShortcut);
    return () => window.removeEventListener("keydown", handleFindShortcut);
  }, []);

  const openChatSearchResult = async (message: MessageRow) => {
    const conversationId = activeConversation?.id;
    if (!conversationId) return;

    const messageId = String(message.id);
    setChatSearchOpen(false);
    setSuppressUnreadSeparatorConversationId(conversationId);

    await ensureActivityMessageLoaded(conversationId, messageId, message);
    centerAndHighlightActivityMessage(messageId);
  };

  useEffect(() => {
    window.localStorage.setItem("elelany-accent-effect", accentEffect);
  }, [accentEffect]);


  useEffect(() => {
    window.localStorage.setItem("elelany-text-size", uiTextSize);
  }, [uiTextSize]);

  useEffect(() => {
    window.localStorage.setItem("elelany-rich-text-icon-size", richTextIconSize);
  }, [richTextIconSize]);

  useEffect(() => {
    window.localStorage.setItem("elelany-unread-badge-color", unreadBadgeColor);
  }, [unreadBadgeColor]);

  useEffect(() => {
    window.localStorage.setItem("elelany-rich-text-toolbar-mode", richTextToolbarMode);

    if (richTextToolbarMode === "hidden" || richTextToolbarMode === "emoji") {
      setRichTextPicker(null);
    }

    if (richTextToolbarMode === "hidden" || richTextToolbarMode === "text") {
      setOpenPicker(null);
    }
  }, [richTextToolbarMode]);


  const ensureProfile = async () => {
    if (!session) return;

    const { data: profile } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", session.user.id)
      .maybeSingle();

    if (!profile) {
      const { data: createdProfile } = await supabase
        .from("profiles")
        .insert({
          id: session.user.id,
          display_name: session.user.user_metadata?.display_name || session.user.email?.split("@")[0] || "User",
        })
        .select()
        .single();

      const nextProfile = (createdProfile || null) as ProfileWithAvatar | null;
      setCurrentProfile(nextProfile);
      setProfileNameDraft(nextProfile?.display_name || "");
      return;
    }

    setCurrentProfile(profile as ProfileWithAvatar);
    setProfileNameDraft((profile as ProfileWithAvatar).display_name || "");
  };

  // Wipes every trace of the signed-in person's chats from memory.
  //
  // This MUST run on sign-out and whenever the signed-in account changes.
  // The desktop app never reloads the page (closing the window only hides it),
  // so without this, one account's chat list, messages and contacts stayed in
  // React state and were shown to whoever signed in next on the same machine.
  const resetChatWorkspace = () => {
    setContacts([]);
    setProfileContactId("");
    setOwnDetails(null);
    setIncomingContactRequests([]);
    setOutgoingContactRequests([]);
    setContactRequestBusyId("");
    setContactRequestError("");
    setInviteEmail("");
    setInviteStatus("");
    setConversations([]);
    setChatsLoadedAt(0);
    setActiveConversation(null);
    setActiveOtherUser(null);
    setActiveMembers([]);
    setMessages([]);
    setMessageCache({});
    setMessagesFullyLoaded({});
    setMessagesLoadingOlder({});
    setReactions([]);
    setSeenSummaries({});
    setSeenSummariesCache({});
    setActivityFeed([]);
    setPendingUploads([]);
    setUnreadSeparatorMessageId(null);
    setManualUnreadConversationIds([]);
    setMutedConversationIds([]);
    setHiddenConversationIds([]);
    setFavoriteConversationIds([]);
    setBlockedUserIds([]);
    setChatSearchOpen(false);
    setChatSearchQuery("");
    setChatSearchResults([]);
    setChatSearchLoading(false);

    messageCacheRef.current = {};
    localOutgoingMessagesRef.current = {};
    reactionsCacheRef.current = {};
    deletedMessageIdsRef.current = new Set();
    loadedConversationIdsRef.current = new Set();
    messageScrollPositionsRef.current = {};
    messageRefs.current = {};
    activeConversationIdRef.current = null;

    // Don't leave the previous account's unread count on the app icon.
    const desktop = window as unknown as { elelany?: DesktopBridge; electronAPI?: DesktopBridge };
    (desktop.elelany?.setUnreadBadge || desktop.electronAPI?.setUnreadBadge)?.(0);
  };

  // Belt and braces: sign-out clears the workspace above, but if a session is
  // ever swapped for a different account without passing through a signed-out
  // state, this catches it. Declared before the effect that loads chats, so the
  // clear always lands first.
  useEffect(() => {
    const previousUserId = signedInUserIdRef.current;
    signedInUserIdRef.current = currentUserId;

    if (previousUserId && previousUserId !== currentUserId) {
      resetChatWorkspace();
    }
  }, [currentUserId]);

  // ---- Contact requests -------------------------------------------------
  // Adding someone no longer drops you straight into their chat list: they get
  // a pending request and choose Accept or Ignore. RLS limits these rows to the
  // two people involved.
  const fetchContactRequests = async () => {
    if (!session) return;

    const { data, error } = await supabase
      .from("contact_requests")
      .select(
        "*, requester:profiles!contact_requests_requester_id_fkey(id, display_name, avatar_url), recipient:profiles!contact_requests_recipient_id_fkey(id, display_name, avatar_url)"
      )
      .eq("status", "pending")
      .order("created_at", { ascending: false });

    if (error) {
      // Before contact-requests.sql has been run the table does not exist yet.
      // That is not fatal — the rest of the app carries on as before.
      if (error.code !== "42P01") console.warn("fetchContactRequests failed", error);
      return;
    }

    const rows = (data || []) as unknown as ContactRequestRow[];
    setIncomingContactRequests(rows.filter((row) => row.recipient_id === session.user.id));
    setOutgoingContactRequests(rows.filter((row) => row.requester_id === session.user.id));
  };

  const sendContactRequest = async () => {
    if (!session) return;

    const email = inviteEmail.trim();
    if (!email) {
      setInviteStatus(t("Enter an email address first."));
      return;
    }

    setInviteStatus(t("Sending request…"));

    const { data, error } = await supabase.rpc("send_contact_request", { target_email: email });

    if (error) {
      setInviteStatus(
        error.code === "42883" || error.code === "PGRST202"
          ? t("Contact requests are not set up on the server yet.")
          : error.message || t("Could not send the request.")
      );
      return;
    }

    const result = (data || {}) as { status?: string; display_name?: string | null };
    const who = result.display_name || t("That person");

    switch (result.status) {
      case "sent":
        setInviteEmail("");
        setInviteStatus(t("Request sent to {name}. You'll see the chat once they accept.", { name: who }));
        void fetchContactRequests();
        break;
      case "already_sent":
        setInviteStatus(t("You already have a request waiting with {name}.", { name: who }));
        break;
      case "incoming_pending":
        setInviteStatus(t("{name} already sent you a request — accept it above.", { name: who }));
        break;
      case "already_contacts":
        setInviteStatus(t("You and {name} already have a chat.", { name: who }));
        break;
      case "self":
        setInviteStatus(t("That's your own email address."));
        break;
      case "no_account":
        setInviteStatus(t('No Elelany account uses that email. Use "Email invite" to invite them.'));
        break;
      default:
        setInviteStatus(t("Could not send the request."));
    }
  };

  const respondToContactRequest = async (request: ContactRequestRow, accept: boolean) => {
    if (!session || contactRequestBusyId) return;

    setContactRequestBusyId(request.id);

    // Take it off the list straight away; it is restored if the call fails.
    setIncomingContactRequests((current) => current.filter((item) => item.id !== request.id));

    const { data, error } = await supabase.rpc("respond_to_contact_request", {
      request_id: request.id,
      accept,
    });

    setContactRequestBusyId("");

    // Never fail silently here: a request that quietly reappears looks like a
    // broken button. Say what went wrong instead.
    if (error) {
      console.error("respond_to_contact_request failed", error);
      setContactRequestError(error.message || t("Could not answer the request. Please try again."));
      void fetchContactRequests();
      return;
    }

    const result = (data || {}) as { status?: string; conversation_id?: string };

    if (result.status === "accepted") {
      setContactRequestError("");
      await fetchContacts();
      const listItems = await fetchConversations();

      // Drop straight into the new chat, so accepting visibly does something.
      const opened = (listItems || []).find(
        (item) => item.conversation.id === result.conversation_id
      );
      if (opened) openConversation(opened);
    } else if (result.status === "ignored") {
      setContactRequestError("");
    } else if (result.status === "already_answered") {
      setContactRequestError(t("That request was already answered."));
    } else if (result.status === "not_found" || result.status === "not_yours") {
      setContactRequestError(t("That request is no longer available."));
    } else {
      setContactRequestError(t("Could not answer the request. Please try again."));
    }

    void fetchContactRequests();
  };

  const fetchContacts = async () => {
    if (!session) return;

    // Privacy-safe contact list:
    // Do NOT search every profile in the database.
    // A user is considered a contact only if they already share at least one conversation
    // with the current user. This prevents New Chat from exposing unknown users.
    const { data: myMemberships, error: membershipError } = await supabase
      .from("conversation_members")
      .select("conversation_id")
      .eq("user_id", session.user.id);

    if (membershipError) {
      console.error("fetchContacts memberships failed", membershipError);
      setContacts([]);
      return;
    }

    const conversationIds = Array.from(
      new Set((myMemberships || []).map((item) => item.conversation_id).filter(Boolean))
    );

    if (!conversationIds.length) {
      setContacts([]);
      return;
    }

    const { data: memberRows, error: membersError } = await supabase
      .from("conversation_members")
      .select("user_id, profiles(*)")
      .in("conversation_id", conversationIds)
      .neq("user_id", session.user.id);

    if (membersError) {
      console.error("fetchContacts shared members failed", membersError);
      setContacts([]);
      return;
    }

    const byId = new Map<string, Profile>();

    for (const row of (memberRows || []) as unknown as Array<{ user_id: string; profiles: Profile | Profile[] | null }>) {
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      if (!profile?.id || profile.id === session.user.id) continue;
      byId.set(profile.id, profile);
    }

    const nextContacts = Array.from(byId.values()).sort((a, b) =>
      (a.display_name || "User").localeCompare(b.display_name || "User")
    );

    setContacts(nextContacts);
  };

  // Everyone's chats with their members and newest message. One request, however
  // many chats there are.
  const fetchChatRows = async (userId: string): Promise<{ rows: ChatRow[]; error: unknown }> => {
    type Member = ChatRow["members"][number];
    type Membership = {
      conversation_id: string;
      created_at?: string | null;
      conversations: (Conversation & { conversation_members?: Member[]; messages?: MessageRow[] }) | null;
    };

    let combinedRefused = false;

    if (!chatListNeedsSeparateRequestsRef.current) {
      const { data, error } = await supabase
        .from("conversation_members")
        .select(
          "conversation_id, created_at, conversations(*, conversation_members(user_id, profiles(*)), messages(*, profiles!messages_sender_id_fkey(display_name, avatar_url)))"
        )
        .eq("user_id", userId)
        .order("created_at", { referencedTable: "conversations.messages", ascending: false })
        .limit(1, { referencedTable: "conversations.messages" });

      if (!error) {
        const rows = ((data || []) as unknown as Membership[]).flatMap((row) => {
          if (!row.conversations) return [];
          const { conversation_members: members = [], messages = [], ...conversation } = row.conversations;
          return [{ conversation, joinedAt: row.created_at || null, members, lastMessage: messages[0] || null }];
        });
        return { rows, error: null };
      }

      // Only an answer from the database has a code; a lost connection has none.
      combinedRefused = Boolean(error.code);
      console.warn("Loading the chat list in one request failed, loading each chat separately", error);
    }

    const { data, error } = await supabase
      .from("conversation_members")
      .select("conversation_id, created_at, conversations(*)")
      .eq("user_id", userId);

    if (error) return { rows: [], error };

    // The server is reachable but refuses the combined request: stop trying it.
    if (combinedRefused) chatListNeedsSeparateRequestsRef.current = true;

    const memberships = ((data || []) as unknown as Membership[]).filter((row) => row.conversations);
    const rows = await Promise.all(
      memberships.map(async (row) => {
        const conversation = row.conversations as Conversation;
        const [{ data: members }, { data: lastMessage }] = await Promise.all([
          supabase
            .from("conversation_members")
            .select("user_id, profiles(*)")
            .eq("conversation_id", conversation.id),
          supabase
            .from("messages")
            .select("*, profiles!messages_sender_id_fkey(display_name, avatar_url)")
            .eq("conversation_id", conversation.id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);

        return {
          conversation,
          joinedAt: row.created_at || null,
          members: (members || []) as unknown as Member[],
          lastMessage: (lastMessage || null) as MessageRow | null,
        };
      })
    );
    return { rows, error: null };
  };

  const fetchConversations = async () => {
    if (!session) return;

    if (conversationsFetchInFlightRef.current) {
      conversationsFetchQueuedRef.current = true;
      return;
    }

    conversationsFetchInFlightRef.current = true;
    const startedAt = Date.now();
    const requestId = conversationsFetchRequestIdRef.current + 1;
    conversationsFetchRequestIdRef.current = requestId;

    try {
      const [{ rows, error }, { data: unreadRows, error: unreadError }] = await Promise.all([
        fetchChatRows(session.user.id),
        supabase.rpc("get_unread_conversation_counts"),
      ]);

      if (error) {
        console.error(error);
        return;
      }

      if (unreadError) {
        console.error("get_unread_conversation_counts failed", unreadError);
      }

      const unreadByConversation = ((unreadRows || []) as Array<{ conversation_id: string; unread_count: number }>).reduce<Record<string, number>>(
        (acc, row) => {
          acc[row.conversation_id] = Number(row.unread_count || 0);
          return acc;
        },
        {}
      );

      const listItems = rows.map(({ conversation, joinedAt, members: typedMembers, lastMessage }) => {
        const memberProfiles = typedMembers
          .map((member) => member.profiles)
          .filter((profile): profile is Profile => Boolean(profile));

        const otherMember = typedMembers.find((member) => member.user_id !== session.user.id);
        const otherUser = otherMember?.profiles || null;
        const isGroup = conversation.type === "group";

        const displayName = isGroup
          ? conversation.title || t("Group chat")
          : otherUser?.display_name || t("Private chat");

        return {
          conversation,
          otherUser: isGroup ? null : otherUser,
          members: memberProfiles,
          lastMessage,
          displayName,
          memberCount: memberProfiles.length || typedMembers.length || 1,
          avatar: initials(displayName),
          avatarUrl: isGroup ? getConversationAvatarUrl(conversation) : getAvatarUrl(otherUser),
          isGroup,
          unreadCount: unreadByConversation[conversation.id] || 0,
          joinedAt,
        } as ChatListItem;
      });

      if (requestId !== conversationsFetchRequestIdRef.current) {
        return;
      }

      listItems.sort((a, b) => {
        const aDate = a.lastMessage?.created_at || a.conversation.created_at;
        const bDate = b.lastMessage?.created_at || b.conversation.created_at;
        return new Date(bDate).getTime() - new Date(aDate).getTime();
      });

      setConversations((current) => (chatListSignature(current) === chatListSignature(listItems) ? current : listItems));
      if (isPhoneApp && !unreadError) setChatsLoadedAt(startedAt);

      const currentActiveId = activeConversationIdRef.current;

      // No auto-selecting the first chat: on launch (and after an update) the
      // app opens with no chat open, so the user picks one — like WhatsApp.

      if (currentActiveId) {
        const refreshedActive = listItems.find((item) => item.conversation.id === currentActiveId);
        if (refreshedActive) {
          setActiveConversation((current) => (current?.id === refreshedActive.conversation.id ? current : refreshedActive.conversation));
          setActiveOtherUser((current) => (current?.id === refreshedActive.otherUser?.id ? current : refreshedActive.otherUser));
          setActiveMembers((current) => {
            const currentSignature = current.map((member) => `${member.id}:${member.display_name || ""}:${getAvatarUrl(member) || ""}`).join("|");
            const nextSignature = refreshedActive.members.map((member) => `${member.id}:${member.display_name || ""}:${getAvatarUrl(member) || ""}`).join("|");
            return currentSignature === nextSignature ? current : refreshedActive.members;
          });
        }
      }

      // Returned so callers can act on the fresh list right away (accepting a
      // contact request opens the new chat). Existing callers ignore it.
      return listItems;
    } catch (error) {
      console.error("fetchConversations failed", error);
    } finally {
      conversationsFetchInFlightRef.current = false;

      if (conversationsFetchQueuedRef.current) {
        conversationsFetchQueuedRef.current = false;
        scheduleConversationsRefresh(180);
      }
    }
  };

  const scheduleConversationsRefresh = (delayMs = 220) => {
    if (conversationsRefreshTimerRef.current) {
      window.clearTimeout(conversationsRefreshTimerRef.current);
    }

    conversationsRefreshTimerRef.current = window.setTimeout(() => {
      conversationsRefreshTimerRef.current = null;
      void fetchConversations();
    }, delayMs);
  };

  useEffect(() => {
    if (!session) return;

    const boot = async () => {
      await ensureProfile();
      await fetchContacts();
      await fetchContactRequests();
    };

    void boot();
    // Not after the others: whoever tapped a notification is waiting for a chat.
    void fetchConversations();

    const channel = supabase
      .channel("private-list-refresh")
      .on("postgres_changes", { event: "*", schema: "public", table: "conversation_members" }, () => scheduleConversationsRefresh(250))
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => scheduleConversationsRefresh(250))
      // A contact request should land while the app is open, not on next launch.
      .on("postgres_changes", { event: "*", schema: "public", table: "contact_requests" }, () => {
        void fetchContactRequests();
      })
      // Again after a lost connection, such as when a computer wakes up. What
      // came meanwhile is not sent later, so the list has to be asked for.
      .subscribe((status) => {
        if (status === "SUBSCRIBED") scheduleConversationsRefresh(250);
      });

    return () => {
      if (conversationsRefreshTimerRef.current) {
        window.clearTimeout(conversationsRefreshTimerRef.current);
        conversationsRefreshTimerRef.current = null;
      }
      supabase.removeChannel(channel);
    };
  }, [session?.user.id]);

  useEffect(() => {
    if (!session) return;

    fetchActivityFeed();

    const channel = supabase
      .channel(`activity-feed-reactions-${session.user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "reactions",
        },
        () => fetchActivityFeed()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.user.id, conversations.length]);


  useEffect(() => {
    if (!activityStorageKey) return;
    setActivityViewedAt(window.localStorage.getItem(activityStorageKey) || "");
  }, [activityStorageKey]);

  useEffect(() => {
    if (!chatSortStorageKey || !manualUnreadStorageKey) return;

    const savedSort = window.localStorage.getItem(chatSortStorageKey) as ChatSortOption | null;
    const validSorts: ChatSortOption[] = ["recent", "unread", "az", "groups", "private"];
    if (savedSort && validSorts.includes(savedSort)) {
      setChatSortOption(savedSort);
    }

    const loadList = (key: string) => {
      try {
        const saved = window.localStorage.getItem(key);
        return saved ? (JSON.parse(saved) as string[]) : [];
      } catch (error) {
        console.error(error);
        return [];
      }
    };

    setManualUnreadConversationIds(loadList(manualUnreadStorageKey));
    if (favoriteChatsStorageKey) setFavoriteConversationIds(loadList(favoriteChatsStorageKey));
    if (mutedChatsStorageKey) setMutedConversationIds(loadList(mutedChatsStorageKey));
    if (hiddenChatsStorageKey) setHiddenConversationIds(loadList(hiddenChatsStorageKey));
    if (blockedUsersStorageKey) setBlockedUserIds(loadList(blockedUsersStorageKey));
  }, [chatSortStorageKey, manualUnreadStorageKey, favoriteChatsStorageKey, mutedChatsStorageKey, hiddenChatsStorageKey, blockedUsersStorageKey]);

  usePressOutside(chatActionMenuId !== null, (target) => target.closest("[data-chat-menu]"), () => setChatActionMenuId(null));

  useEffect(() => {
    if (!chatActionMenuId) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setChatActionMenuId(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [chatActionMenuId]);

  const composerWindowOpen = openPicker !== null || richTextPicker !== null || richTextToolbarMenuOpen;
  const closeFloatingWindows = () => {
    setSettingsOpen(false);
    setOpenPicker(null);
    setRichTextPicker(null);
    setRichTextToolbarMenuOpen(false);
    setStickerManagerOpen(false);
  };

  usePressOutside(settingsOpen, (target) => settingsWindowRef.current?.contains(target), closeFloatingWindows);
  const phonePickerOpen = phoneLayout && openPicker !== null;
  usePressOutside(composerWindowOpen && !phonePickerOpen, (target) => pickerToolbarRef.current?.contains(target), closeFloatingWindows);
  // On a phone the picker is no window over the chat but part of writing, like the keyboard.
  usePressOutside(phonePickerOpen, (target) => target.closest(".composer-shell, .phone-picker"), closeFloatingWindows, { alsoTaps: true });

  useEffect(() => {
    if (!settingsOpen && !composerWindowOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeFloatingWindows();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [settingsOpen, composerWindowOpen]);

  useEffect(() => {
    if (!profileContactId) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setProfileContactId("");
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [profileContactId]);
  // Or the profile would take the tap on "Accept" for one outside of it.
  useEffect(() => {
    if (callStatus !== "idle") setProfileContactId("");
  }, [callStatus]);

  usePressOutside(profileNameEditing, (target) => profileEditPopupRef.current?.contains(target), () => cancelEditingProfileName());

  useEffect(() => {
    if (!profileNameEditing) return;

    const closeProfilePopupOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancelEditingProfileName();
    };

    document.addEventListener("keydown", closeProfilePopupOnEscape);
    return () => document.removeEventListener("keydown", closeProfilePopupOnEscape);
  }, [profileNameEditing, currentProfile?.display_name]);

  useEffect(() => {
    if (!chatSortStorageKey) return;
    window.localStorage.setItem(chatSortStorageKey, chatSortOption);
  }, [chatSortStorageKey, chatSortOption]);

  useEffect(() => {
    if (!manualUnreadStorageKey) return;
    window.localStorage.setItem(manualUnreadStorageKey, JSON.stringify(manualUnreadConversationIds));
  }, [manualUnreadStorageKey, manualUnreadConversationIds]);

  useEffect(() => {
    if (!favoriteChatsStorageKey) return;
    window.localStorage.setItem(favoriteChatsStorageKey, JSON.stringify(favoriteConversationIds));
  }, [favoriteChatsStorageKey, favoriteConversationIds]);

  useEffect(() => {
    if (!mutedChatsStorageKey) return;
    window.localStorage.setItem(mutedChatsStorageKey, JSON.stringify(mutedConversationIds));
  }, [mutedChatsStorageKey, mutedConversationIds]);

  useEffect(() => {
    if (!hiddenChatsStorageKey) return;
    window.localStorage.setItem(hiddenChatsStorageKey, JSON.stringify(hiddenConversationIds));
  }, [hiddenChatsStorageKey, hiddenConversationIds]);

  useEffect(() => {
    if (!blockedUsersStorageKey) return;
    window.localStorage.setItem(blockedUsersStorageKey, JSON.stringify(blockedUserIds));
  }, [blockedUsersStorageKey, blockedUserIds]);

  const isChatManuallyUnread = (conversationId: string) => manualUnreadConversationIds.includes(conversationId);

  const markChatAsUnread = (conversationId: string) => {
    setManualUnreadConversationIds((current) =>
      current.includes(conversationId) ? current : [conversationId, ...current]
    );
  };

  const markChatAsReadLocally = (conversationId: string) => {
    setManualUnreadConversationIds((current) => current.filter((id) => id !== conversationId));
  };

  const toggleFavoriteChat = (conversationId: string) => {
    setFavoriteConversationIds((current) =>
      current.includes(conversationId) ? current.filter((id) => id !== conversationId) : [conversationId, ...current]
    );
  };

  const toggleMuteChat = (conversationId: string) => {
    setMutedConversationIds((current) =>
      current.includes(conversationId) ? current.filter((id) => id !== conversationId) : [conversationId, ...current]
    );
  };

  const hideChat = (conversationId: string) => {
    setHiddenConversationIds((current) =>
      current.includes(conversationId) ? current : [conversationId, ...current]
    );

    if (activeConversation?.id === conversationId) {
      activeConversationIdRef.current = null;
      setActiveConversation(null);
      setActiveOtherUser(null);
      setActiveMembers([]);
      setMessages([]);
    }
  };

  const blockChatUser = (item: ChatListItem) => {
    if (item.isGroup || !item.otherUser?.id) {
      hideChat(item.conversation.id);
      return;
    }

    setBlockedUserIds((current) =>
      current.includes(item.otherUser!.id) ? current : [item.otherUser!.id, ...current]
    );
    hideChat(item.conversation.id);
  };

  const unblockUser = (userId: string) => {
    setBlockedUserIds((current) => current.filter((id) => id !== userId));
    setHiddenConversationIds((current) =>
      current.filter((conversationId) => {
        const chat = conversations.find((item) => item.conversation.id === conversationId);
        return chat?.otherUser?.id !== userId;
      })
    );
  };

  const unhideChat = (conversationId: string) => {
    setHiddenConversationIds((current) => current.filter((id) => id !== conversationId));
  };

  const blockedUsers = useMemo(
    () =>
      blockedUserIds.map((userId) => ({
        id: userId,
        profile: contacts.find((contact) => contact.id === userId) || conversations.find((item) => item.otherUser?.id === userId)?.otherUser || null,
      })),
    [blockedUserIds, contacts, conversations]
  );

  const hiddenChats = useMemo(
    () => hiddenConversationIds.map((conversationId) => conversations.find((item) => item.conversation.id === conversationId)).filter(Boolean) as ChatListItem[],
    [hiddenConversationIds, conversations]
  );

  const getChatUnreadCount = (item: ChatListItem) => {
    if (item.unreadCount > 0) return item.unreadCount;
    return isChatManuallyUnread(item.conversation.id) ? 1 : 0;
  };

  // Total unread across every chat, mirrored onto the desktop icon so a new
  // message is visible without the window being open. Muted chats are skipped,
  // matching the grey (rather than green) badge they get in the chat list, and
  // so are hidden ones, where nobody could find the unread message.
  const totalUnreadCount = useMemo(
    () =>
      conversations.reduce((total, item) => {
        if (mutedConversationIds.includes(item.conversation.id) || hiddenConversationIds.includes(item.conversation.id)) return total;
        const count = item.unreadCount > 0 ? item.unreadCount : manualUnreadConversationIds.includes(item.conversation.id) ? 1 : 0;
        return total + count;
      }, incomingContactRequests.length),
    [conversations, mutedConversationIds, hiddenConversationIds, manualUnreadConversationIds, incomingContactRequests.length]
  );

  const { calls, callsFailed, isNewMissedCall } = useCalls(onPhoneLayout() ? currentUserId : "", {
    inCall: callStatus !== "idle",
    pageOpen: phoneTab === "calls",
  });
  // Hidden and deleted chats keep their calls to themselves.
  const callRows = useMemo(
    () =>
      calls &&
      calls.flatMap((call) => {
        const chat = conversations.find((item) => item.conversation.id === call.conversationId);
        return chat && !hiddenConversationIds.includes(call.conversationId) ? [{ call, chat }] : [];
      }),
    [calls, conversations, hiddenConversationIds]
  );
  // On a phone the Calls and Contacts pages take the place of the chat list.
  const messagesPageOnly = phoneTab === "messages" ? "" : "max-md:hidden";
  // Contacts is a tab of the list on a computer and a page of its own on a phone.
  const listMode = phoneLayout && leftPanelMode === "contacts" ? "chats" : leftPanelMode;

  // Taken from the chats, which are kept up to date, so somebody new appears at once.
  const contactsAtoZ = useMemo(() => {
    const byId = new Map<string, Profile>();
    for (const item of conversations) for (const member of item.members) if (member.id !== currentUserId && !blockedUserIds.includes(member.id)) byId.set(member.id, member);
    return [...byId.values()].sort((a, b) => (a.display_name || "User").localeCompare(b.display_name || "User"));
  }, [conversations, currentUserId, blockedUserIds]);

  const callOnPhone = usePhoneCall({
    active: callStatus !== "idle" && callStatus !== "ringing" && Boolean(localStreamRef.current),
    name: callRemoteName || callConversation?.title || "Elelany",
    video: Boolean(localStreamRef.current?.getVideoTracks().length) && !callCameraOff,
    since: callSince,
    audio: remoteAudioRef,
    onHangUp: () => void endCall(true),
  });

  const somethingInFront = settingsOpen || Boolean(profileContactId) || (callStatus !== "idle" && !(callSmall && phoneLayout));
  const chatOnScreen = !somethingInFront && (!phoneLayout || mobilePane === "chat");
  const listOnScreen = !somethingInFront && (!phoneLayout || mobilePane === "list");
  const notifications = usePhoneNotifications({
    userId: currentUserId,
    quietChats: [...mutedConversationIds, ...hiddenConversationIds],
    blockedPeople: blockedUserIds,
    screen: {
      chat: (chatOnScreen && activeConversation?.id) || "",
      chatList: listOnScreen && phoneTab === "messages",
      calls: listOnScreen && phoneTab === "calls",
    },
    unread: {
      count: totalUnreadCount,
      chats: conversations.filter((item) => item.unreadCount > 0).map((item) => item.conversation.id),
      asOf: chatsLoadedAt,
    },
    onTapped: (news) => {
      setTappedNews({ ...news, at: Date.now() });
      if (!news.call) scheduleConversationsRefresh(0);
    },
    onArrived: (news) => {
      // Usually live updates have brought it already.
      if (news.call) void fetchRecentCallSignals();
      else if (news.kind === "reaction") void fetchActivityFeed();
      else {
        scheduleConversationsRefresh();
        if (news.chat === activeConversationIdRef.current) syncActiveChatNowRef.current?.();
      }
    },
  });

  const macChats = useMemo(
    () =>
      !hasMacNotifications
        ? []
        : conversations.map((item) => {
            const { id } = item.conversation;
            const newest = item.lastMessage;
            const from = newest && item.members.find((member) => member.id === newest.sender_id);
            return {
              id,
              name: item.displayName,
              isGroup: item.isGroup,
              quiet: mutedConversationIds.includes(id) || hiddenConversationIds.includes(id),
              unread: item.unreadCount,
              newest: newest && {
                id: String(newest.id),
                from: newest.sender_id,
                fromName: from?.display_name || (item.isGroup ? t("User") : item.displayName),
                at: newest.created_at,
                preview: getMessagePreviewText(newest),
              },
            };
          }),
    [conversations, mutedConversationIds, hiddenConversationIds]
  );
  const macReactions = useMemo(
    () =>
      !hasMacNotifications
        ? []
        : activityFeed
            .filter((item) => item.target_message?.sender_id === currentUserId)
            .map((item) => ({
              id: item.id,
              chat: item.conversation_id,
              message: String(item.message_id),
              from: item.actor_id,
              fromName: item.actor_name,
              emoji: item.emoji,
              at: item.created_at,
              preview: item.message_preview,
            })),
    [activityFeed, currentUserId]
  );
  useMacNotifications({
    userId: currentUserId,
    chats: macChats,
    reactions: macReactions,
    ringing: callStatus === "ringing" && callId ? { id: callId, chat: callConversation?.id || "", from: callRemoteName, video: callMode === "video" } : null,
    blockedPeople: blockedUserIds,
    isInFront: isMessengerTabActive,
    // A call that rings is on the screen already.
    onTapped: (news) => news.kind !== "incoming-call" && setTappedNews({ ...news, at: Date.now() }),
  });

  // Live updates stop while a phone has the app in the background or a computer sleeps.
  const catchUpRef = useRef(() => undefined as void);
  catchUpRef.current = () => {
    if (document.visibilityState === "hidden") return;
    scheduleConversationsRefresh(0);
    void fetchContactRequests();
    void fetchActivityFeed();
  };
  useEffect(() => {
    const catchUp = () => catchUpRef.current();
    document.addEventListener("visibilitychange", catchUp);
    return () => document.removeEventListener("visibilitychange", catchUp);
  }, []);

  // A tap on a notification. At the start of the app it has to wait for the account and the chats.
  useEffect(() => {
    if (!tappedNews || !currentUserId) return;

    const open = () => {
      setTappedNews(null);
      setProfileContactId("");
      setSettingsOpen(false);
      if (window.history.state?.[VIEWER_STEP]) window.history.back();
      if (tappedNews.call) return void openTappedCall(tappedNews);

      setPhoneTab("messages");
      const chat = conversations.find((item) => item.conversation.id === tappedNews.chat);
      if (!chat) return showListPane();
      if (tappedNews.kind === "reaction") void openChatAtMessage(chat, tappedNews.message);
      else void openConversation(chat);
    };

    // A fresh list knows how much is unread, and with it where to begin reading.
    if (tappedNews.call || !isPhoneApp || chatsLoadedAt > tappedNews.at - 500) return open();
    if (!chatsLoadedAt) return;
    const timer = window.setTimeout(open, 2500);
    return () => window.clearTimeout(timer);
  }, [tappedNews, currentUserId, chatsLoadedAt]);

  useEffect(() => {
    const desktop = window as unknown as {
      elelany?: DesktopBridge;
      electronAPI?: DesktopBridge;
    };
    const bridge = desktop.elelany || desktop.electronAPI;
    if (!bridge?.setUnreadBadge) return;

    // macOS/Linux use the native dock badge (no image needed). Windows can't,
    // so we hand it PNGs drawn here — nativeImage in the main process can't
    // rasterize SVG.
    if (totalUnreadCount > 0 && bridge.platform === "win32") {
      bridge.setUnreadBadge(totalUnreadCount, {
        overlayDataUrl: drawUnreadOverlayPng(totalUnreadCount),
        trayDataUrl: drawUnreadTrayPng(totalUnreadCount),
      });
    } else {
      bridge.setUnreadBadge(totalUnreadCount);
    }
  }, [totalUnreadCount]);

  const deleteChatFromList = async (item: ChatListItem) => {
    if (!session) return;

    const confirmed = window.confirm(t('Delete "{name}" from your chat list?', { name: item.displayName }));
    if (!confirmed) return;

    setChatActionMenuId(null);

    const conversationId = item.conversation.id;
    const ownerId = String(
      ((item.conversation as Conversation & { owner_id?: string | null; created_by?: string | null; created_by_id?: string | null }).owner_id ||
        (item.conversation as Conversation & { owner_id?: string | null; created_by?: string | null; created_by_id?: string | null }).created_by ||
        (item.conversation as Conversation & { owner_id?: string | null; created_by?: string | null; created_by_id?: string | null }).created_by_id ||
        "")
    );

    if (item.isGroup && ownerId && ownerId === session.user.id) {
      const { data: groupMessages } = await supabase
        .from("messages")
        .select("id")
        .eq("conversation_id", conversationId);

      const messageIds = ((groupMessages || []) as Array<{ id: string }>).map((message) => message.id);

      if (messageIds.length) {
        await supabase.from("reactions").delete().in("message_id", messageIds);
        await supabase.from("message_reads").delete().in("message_id", messageIds);
      }

      await supabase.from("messages").delete().eq("conversation_id", conversationId);
      await supabase.from("conversation_members").delete().eq("conversation_id", conversationId);
      const { error } = await supabase
        .from("conversations")
        .delete()
        .eq("id", conversationId)
        .eq("owner_id", session.user.id);

      if (error) {
        console.error(error);
        setMessageActionStatus(error.message || t("Could not delete this group."));
        return;
      }
    } else {
      const { error } = await supabase
        .from("conversation_members")
        .delete()
        .eq("conversation_id", conversationId)
        .eq("user_id", session.user.id);

      if (error) {
        console.error(error);
        setMessageActionStatus(error.message || t("Could not delete this chat."));
        return;
      }
    }

    setManualUnreadConversationIds((current) => current.filter((id) => id !== conversationId));
    setFavoriteConversationIds((current) => current.filter((id) => id !== conversationId));
    setMutedConversationIds((current) => current.filter((id) => id !== conversationId));
    setHiddenConversationIds((current) => current.filter((id) => id !== conversationId));

    if (activeConversation?.id === conversationId) {
      activeConversationIdRef.current = null;
      setActiveConversation(null);
      setActiveOtherUser(null);
      setActiveMembers([]);
      setMessages([]);
    }

    await fetchConversations();
  };

  const rememberActivityViewedNow = () => {
    const now = new Date().toISOString();
    setActivityViewedAt(now);
    if (activityStorageKey) {
      window.localStorage.setItem(activityStorageKey, now);
    }
  };

  const fetchActivityFeed = async () => {
    if (!session) return;

    const myConversationIds = new Set(conversations.map((item) => item.conversation.id));
    const titleByConversation = conversations.reduce<Record<string, ChatListItem>>((acc, item) => {
      acc[item.conversation.id] = item;
      return acc;
    }, {});

    if (!myConversationIds.size) {
      setActivityFeed([]);
      return;
    }

    const { data, error } = await supabase
      .from("reactions")
      .select("id, message_id, user_id, emoji, created_at, profiles!reactions_user_id_fkey(display_name, avatar_url), messages!inner(id, conversation_id, sender_id, body_text, body_html, created_at)")
      .in("messages.conversation_id", Array.from(myConversationIds))
      .neq("user_id", session.user.id)
      .order("created_at", { ascending: false })
      .limit(80);

    if (error) {
      console.error("fetchActivityFeed failed", error);
      return;
    }

    const items = ((data || []) as unknown as Array<ReactionRow & {
      profiles?: ProfileWithAvatar | ProfileWithAvatar[] | null;
      messages?: MessageRow | MessageRow[] | null;
    }>)
      .map((reaction) => {
        const message = Array.isArray(reaction.messages) ? reaction.messages[0] : reaction.messages;
        const actorProfile = Array.isArray(reaction.profiles) ? reaction.profiles[0] : reaction.profiles;
        if (!message) return null;

        const chat = titleByConversation[message.conversation_id];
        if (!chat) return null;

        const isMyMessage = message.sender_id === session.user.id;
        const isGroup = chat.conversation.type === "group";

        // Keep personal reactions to my messages, and group reactions in my groups.
        if (!isMyMessage && !isGroup) return null;

        return {
          id: reaction.id,
          type: "reaction" as const,
          created_at: reaction.created_at,
          conversation_id: message.conversation_id,
          message_id: message.id,
          actor_id: reaction.user_id,
          actor_name: actorProfile?.display_name || t("User"),
          actor_avatar_url: getAvatarUrl(actorProfile as ProfileWithAvatar | null),
          emoji: reaction.emoji,
          message_preview: getMessagePreviewText(message),
          conversation_title: chat.displayName,
          is_group: isGroup,
          target_message: message,
        };
      })
      .filter(Boolean) as ActivityFeedItem[];

    setActivityFeed(items);
  };

  const activityUnreadCount = useMemo(() => {
    if (!activityViewedAt) return activityFeed.length;
    const viewedMs = new Date(activityViewedAt).getTime();
    return activityFeed.filter((item) => new Date(item.created_at).getTime() > viewedMs).length;
  }, [activityFeed, activityViewedAt]);

  const formatActivityText = (item: ActivityFeedItem) => {
    const values = { name: item.actor_name, emoji: item.emoji, chat: item.conversation_title };
    return item.is_group ? t("{name} reacted {emoji} in {chat}", values) : t("{name} reacted {emoji} to your message in {chat}", values);
  };

  const openActivityItem = async (item: ActivityFeedItem) => {
    const chat = conversations.find((conversation) => conversation.conversation.id === item.conversation_id);
    if (!chat) {
      setMessageActionStatus(t("Could not open this activity because the chat is not available in your chat list."));
      return;
    }

    setLeftPanelMode("activity");
    setSelectedActivityId(item.id);
    await openChatAtMessage(chat, String(item.message_id), item);
  };

  // Shows one message of a chat, wherever it is, instead of the newest ones.
  const openChatAtMessage = async (chat: ChatListItem, messageId: string, item?: ActivityFeedItem) => {
    showChatPane();

    const conversationId = chat.conversation.id;
    const cachedMessages = messageCache[conversationId] || [];
    const instantActivityMessage = item?.target_message || null;
    const targetAlreadyVisible =
      activeConversationIdRef.current === conversationId &&
      messages.some((message) => String(message.id) === messageId);
    const targetInCache = cachedMessages.some((message) => String(message.id) === messageId);

    setSuppressUnreadSeparatorConversationId(conversationId);
    setDisplayedUnreadSeparatorMessageId(null);
    setUnreadSeparatorLeaving(false);
    setHighlightedMessageId(messageId);
    stopConversationOpenPin();
    pendingActivityFocusRef.current = {
      conversationId,
      messageId,
      activityId: item?.id || "",
    };

    // Fast path: when the message is already rendered, focus it immediately.
    if (targetAlreadyVisible) {
      centerAndHighlightActivityMessage(messageId);
      void fetchReactions(conversationId);
      void fetchSeenSummaries(conversationId).then((nextSeen) => {
        if (activeConversationIdRef.current === conversationId && nextSeen) setSeenSummaries(nextSeen);
      });
      void markConversationAsSeen(conversationId);
      return;
    }

    // Open the target chat without doing the normal bottom/unread scrolling flow.
    // Activity navigation should prioritize the target message, not the newest message.
    setNewChatOpen(false);
    markChatAsReadLocally(conversationId);
    activeConversationIdRef.current = conversationId;
    skipNextActiveConversationLoadRef.current = true;
    setActiveConversation(chat.conversation);
    setActiveOtherUser(chat.otherUser);
    setActiveMembers(chat.members);
    setGroupEditOpen(false);
    setGroupNameDraft(chat.conversation.title || "");
    setGroupEditStatus("");
    clearEditor();
    setUnreadSeparatorMessageId(null);

    let instantMessages = cachedMessages;
    if (instantActivityMessage && !cachedMessages.some((message) => String(message.id) === messageId)) {
      instantMessages = mergeMessages(cachedMessages, [instantActivityMessage]);
      loadedConversationIdsRef.current.add(conversationId);
      setMessageCache((current) => ({ ...current, [conversationId]: instantMessages }));
    }

    if (instantMessages.length) {
      setMessages(renderMessagesForConversation(conversationId, instantMessages));
      setMessageFlowLoading(false);
      window.setTimeout(() => centerAndHighlightActivityMessage(messageId), 25);
    } else {
      setMessages([]);
      setMessageFlowLoading(true);
    }

    void fetchReactions(conversationId);
    void fetchSeenSummaries(conversationId).then((nextSeen) => {
      if (activeConversationIdRef.current === conversationId && nextSeen) setSeenSummaries(nextSeen);
    });
    void markConversationAsSeen(conversationId);

    if (targetInCache) {
      window.requestAnimationFrame(() => centerAndHighlightActivityMessage(messageId));
      return;
    }

    const loadedMessages = await ensureActivityMessageLoaded(conversationId, messageId, instantActivityMessage);

    if (activeConversationIdRef.current !== conversationId) return;

    setMessageFlowLoading(false);

    const targetStillLoaded = loadedMessages.some((message) => String(message.id) === messageId);

    if (!targetStillLoaded) {
      pendingActivityFocusRef.current = null;
      setMessageActionStatus(t("This message could not be loaded. It may have been deleted."));
      window.setTimeout(() => setMessageActionStatus(""), 3200);
      return;
    }

    window.requestAnimationFrame(() => centerAndHighlightActivityMessage(messageId));
  };

  const getPendingTextMessages = (conversationId: string) => {
    return localOutgoingMessagesRef.current[conversationId] || pendingTextMessages[conversationId] || [];
  };

  const setLocalOutgoingMessages = (conversationId: string, nextMessages: LocalPendingMessage[]) => {
    localOutgoingMessagesRef.current = {
      ...localOutgoingMessagesRef.current,
      [conversationId]: nextMessages,
    };

    setPendingTextMessages((current) => ({
      ...current,
      [conversationId]: nextMessages,
    }));
  };

  const visibleMessagesForConversation = (conversationId: string) => {
    const cached = messageCacheRef.current[conversationId] || [];
    return renderMessagesForConversation(conversationId, cached);
  };

  // Resolve a sender's display name/avatar from local state so an incoming
  // realtime message can render instantly without a network round-trip.
  const resolveSenderProfileLocally = (conversationId: string, senderId: string) => {
    if (senderId === currentUserId) {
      return {
        id: currentUserId,
        display_name:
          currentProfile?.display_name ||
          session?.user.user_metadata?.display_name ||
          session?.user.email?.split("@")[0] ||
          "You",
        avatar_url: getAvatarUrl(currentProfile),
      };
    }

    const cachedFromMessage = (messageCacheRef.current[conversationId] || []).find(
      (message) => message.sender_id === senderId && message.profiles
    );
    if (cachedFromMessage?.profiles) return cachedFromMessage.profiles;

    const member = activeMembers.find((profile) => profile.id === senderId);
    if (member) {
      return { id: member.id, display_name: member.display_name, avatar_url: getAvatarUrl(member) };
    }

    if (activeOtherUser?.id === senderId) {
      return { id: activeOtherUser.id, display_name: activeOtherUser.display_name, avatar_url: getAvatarUrl(activeOtherUser) };
    }

    return null;
  };

  const addPendingTextMessage = (conversationId: string, message: LocalPendingMessage) => {
    const existing = localOutgoingMessagesRef.current[conversationId] || [];
    const messageLocalClientId = String((message as MessageRow & { local_client_id?: string }).local_client_id || "");
    const withoutDuplicate = existing.filter((item) => {
      const itemLocalClientId = String((item as MessageRow & { local_client_id?: string }).local_client_id || "");
      return String(item.id) !== String(message.id) && (!messageLocalClientId || itemLocalClientId !== messageLocalClientId);
    });

    setLocalOutgoingMessages(conversationId, [...withoutDuplicate, message]);
  };

  const removePendingTextMessage = (conversationId: string, tempId: string) => {
    const nextPending = (localOutgoingMessagesRef.current[conversationId] || []).filter(
      (message) =>
        String(message.id) !== String(tempId) &&
        String((message as MessageRow & { local_client_id?: string }).local_client_id || "") !== String(tempId)
    );

    setLocalOutgoingMessages(conversationId, nextPending);
  };

  const removeLocalPendingFromMessageCache = (conversationId: string, localClientId: string) => {
    const cleaned = (messageCacheRef.current[conversationId] || []).filter((message) => {
      const messageLocalClientId = String(
        (message as MessageRow & { local_client_id?: string }).local_client_id || ""
      );
      return String(message.id) !== localClientId && messageLocalClientId !== localClientId;
    });

    messageCacheRef.current = { ...messageCacheRef.current, [conversationId]: cleaned };
    setMessageCache((current) => ({ ...current, [conversationId]: cleaned }));

    if (activeConversationIdRef.current === conversationId) {
      setMessages(renderMessagesForConversation(conversationId, cleaned));
    }
  };

  const reconcileServerMessageWithPending = (conversationId: string, serverMessage: MessageRow): MessageRow => {
    if (serverMessage.sender_id !== currentUserId) return serverMessage;

    const serverCreatedAt = new Date(serverMessage.created_at).getTime();
    const matchingPending = (localOutgoingMessagesRef.current[conversationId] || []).find((pending) => {
      const pendingCreatedAt = new Date(pending.created_at).getTime();
      const closeInTime = Math.abs(serverCreatedAt - pendingCreatedAt) < 60_000;
      return (
        closeInTime &&
        pending.sender_id === serverMessage.sender_id &&
        (pending.body_text || "") === (serverMessage.body_text || "") &&
        (pending.body_html || "") === (serverMessage.body_html || "")
      );
    });

    if (!matchingPending) return serverMessage;

    const localClientId = String(
      (matchingPending as MessageRow & { local_client_id?: string }).local_client_id || matchingPending.id
    );
    removePendingTextMessage(conversationId, localClientId);
    removeLocalPendingFromMessageCache(conversationId, localClientId);

    return {
      ...serverMessage,
      local_client_id: localClientId,
      is_local_pending: false,
    } as MessageRow & { local_client_id?: string; is_local_pending?: boolean };
  };

  const markLocalPendingMessageFailed = (conversationId: string, tempId: string, errorText: string) => {
    const markFailed = (message: MessageRow) =>
      String(message.id) === String(tempId) || String((message as MessageRow & { local_client_id?: string }).local_client_id || "") === String(tempId)
        ? ({ ...message, local_status: "failed" } as LocalPendingMessage)
        : message;

    const nextPending = (localOutgoingMessagesRef.current[conversationId] || []).map((message) =>
      String(message.id) === String(tempId) || String((message as MessageRow & { local_client_id?: string }).local_client_id || "") === String(tempId)
        ? ({ ...message, local_status: "failed" } as LocalPendingMessage)
        : message
    );

    setLocalOutgoingMessages(conversationId, nextPending);

    setMessageCache((current) => ({
      ...current,
      [conversationId]: (current[conversationId] || []).map(markFailed),
    }));

    if (activeConversationIdRef.current === conversationId) {
      setMessages((current) => current.map(markFailed));
    }

    setMessageActionStatus(errorText);
  };

  const scrollToMessageById = (messageId: string, block: ScrollLogicalPosition = "center", behavior: ScrollBehavior = "smooth") => {
    const node = messageRefs.current[String(messageId)];
    const scroller = messagesScrollRef.current;

    if (!node) return false;
    newestRef.current?.leave();

    if (scroller && block === "center") {
      const scrollerRect = scroller.getBoundingClientRect();
      const nodeRect = node.getBoundingClientRect();
      const targetTop =
        scroller.scrollTop +
        (nodeRect.top - scrollerRect.top) -
        scroller.clientHeight / 2 +
        nodeRect.height / 2;

      scroller.scrollTo({ top: Math.max(0, targetTop), behavior });
      return true;
    }

    node.scrollIntoView({ behavior, block });
    return true;
  };

  /** What comes in meanwhile must not take the chat to its end. */
  const isOpeningAtMessage = () => {
    const pending = pendingActivityFocusRef.current;
    return pending !== null && pending.conversationId === activeConversationIdRef.current;
  };

  const scrollToConversationBottom = (behavior: ScrollBehavior = "smooth") => {
    if (pinnedAtMessageRef.current) stopConversationOpenPin();
    newestRef.current?.follow();
    window.requestAnimationFrame(() => {
      if (newestRef.current) {
        void newestRef.current.toEnd(behavior === "smooth");
        return;
      }

      const scroller = messagesScrollRef.current;
      if (!scroller) {
        messagesEndRef.current?.scrollIntoView({ behavior, block: "end" });
        return;
      }

      scroller.scrollTo({
        top: scroller.scrollHeight,
        behavior,
      });
    });
  };

  const restoreConversationScroll = (conversationId: string) => {
    window.setTimeout(() => {
      if (activeConversationIdRef.current !== conversationId) return;
      const savedTop = messageScrollPositionsRef.current[conversationId];
      if (typeof savedTop === "number" && messagesScrollRef.current) {
        newestRef.current?.leave();
        messagesScrollRef.current.scrollTop = savedTop;
      }
    }, 40);
  };


  const mergeMessages = (oldMessages: MessageRow[], newMessages: MessageRow[]) => {
    const byId = new Map<string, MessageRow>();

    for (const message of oldMessages) {
      byId.set(String(message.id), message);
    }

    for (const message of newMessages) {
      // What was sent from here keeps its name from before the server knew it, or it would be drawn anew.
      const localClientId = (byId.get(String(message.id)) as LocalPendingMessage | undefined)?.local_client_id;
      byId.set(String(message.id), localClientId ? ({ local_client_id: localClientId, ...message } as MessageRow) : message);
    }

    const merged = Array.from(byId.values()) as LocalPendingMessage[];
    const time = (message: MessageRow) => new Date(message.created_at).getTime();
    const isOnItsWay = (message: LocalPendingMessage) => message.local_status === "sending";
    // The server gives a message its own time, which is later. The next one, still on its way, stays below it.
    const lastSent = Math.max(0, ...merged.filter((message) => message.local_client_id && !isOnItsWay(message)).map(time));
    const place = (message: LocalPendingMessage) => (isOnItsWay(message) ? Math.max(time(message), lastSent + 1) : time(message));

    return merged.sort((a, b) => place(a) - place(b));
  };

  /** For what is being sent. It comes last even if this device's clock is behind the server's. */
  const timeOfNewMessage = (conversationId: string) => {
    const [newest] = (messageCacheRef.current[conversationId] || []).slice(-1);
    return new Date(Math.max(Date.now(), newest ? new Date(newest.created_at).getTime() + 1 : 0)).toISOString();
  };

  const renderMessagesForConversation = (conversationId: string, sourceMessages: MessageRow[]) => {
    const pending = getPendingTextMessages(conversationId);
    const sourceIds = new Set(sourceMessages.map((message) => String(message.id)));
    const sourceClientIds = new Set(
      sourceMessages
        .map((message) => String((message as MessageRow & { local_client_id?: string }).local_client_id || ""))
        .filter(Boolean)
    );
    const remainingPending = pending.filter((message) => {
      const messageId = String(message.id);
      const localClientId = String((message as MessageRow & { local_client_id?: string }).local_client_id || "");
      return !sourceIds.has(messageId) && (!localClientId || !sourceClientIds.has(localClientId));
    });

    const merged = mergeMessages(sourceMessages, remainingPending);

    // A message deleted in this session must never come back through a merge.
    if (deletedMessageIdsRef.current.size === 0) return merged;
    return merged.filter((message) => {
      const localClientId = String((message as MessageRow & { local_client_id?: string }).local_client_id || "");
      return (
        !deletedMessageIdsRef.current.has(String(message.id)) &&
        (!localClientId || !deletedMessageIdsRef.current.has(localClientId))
      );
    });
  };

  const setConversationMessages = (
    conversationId: string,
    nextMessages: MessageRow[],
    options?: { replace?: boolean }
  ) => {
    const cached = options?.replace ? [] : messageCacheRef.current[conversationId] || [];
    const merged = mergeMessages(cached, nextMessages);
    const visibleMessages = renderMessagesForConversation(conversationId, merged);

    messageCacheRef.current = { ...messageCacheRef.current, [conversationId]: visibleMessages };
    setMessageCache((current) => ({ ...current, [conversationId]: visibleMessages }));

    if (activeConversationIdRef.current === conversationId) {
      setMessages(visibleMessages);
    }

    return visibleMessages;
  };

  // Removes a message from the local cache and the visible list. Essential for
  // deletion: mergeMessages() unions old + new, so a message left in the cache
  // would be re-added on the next refetch. Used by the delete action and by the
  // realtime DELETE / broadcast handlers.
  const purgeMessageLocally = (conversationId: string, messageId: string) => {
    const id = String(messageId);

    // Also match the optimistic copy of our own message, which carries the
    // server id on local_client_id (or vice versa) once reconciled.
    const localClientIdsForMessage = new Set<string>();
    for (const list of [messageCacheRef.current[conversationId] || [], localOutgoingMessagesRef.current[conversationId] || []]) {
      for (const message of list) {
        const localClientId = String((message as MessageRow & { local_client_id?: string }).local_client_id || "");
        if (localClientId && String(message.id) === id) localClientIdsForMessage.add(localClientId);
      }
    }

    deletedMessageIdsRef.current.add(id);
    for (const localClientId of localClientIdsForMessage) deletedMessageIdsRef.current.add(localClientId);

    const isDeleted = (message: MessageRow) => {
      const localClientId = String((message as MessageRow & { local_client_id?: string }).local_client_id || "");
      return String(message.id) === id || (Boolean(localClientId) && localClientIdsForMessage.has(localClientId));
    };
    const drop = (list: MessageRow[]) => list.filter((message) => !isDeleted(message));

    messageCacheRef.current = {
      ...messageCacheRef.current,
      [conversationId]: drop(messageCacheRef.current[conversationId] || []),
    };
    setMessageCache((current) => ({ ...current, [conversationId]: drop(current[conversationId] || []) }));

    // Drop any lingering optimistic copy too, or renderMessagesForConversation
    // would re-inject it once the server row is gone from the source list.
    const pendingForConversation = localOutgoingMessagesRef.current[conversationId];
    if (pendingForConversation?.length) {
      const nextPending = pendingForConversation.filter((message) => !isDeleted(message));
      if (nextPending.length !== pendingForConversation.length) {
        setLocalOutgoingMessages(conversationId, nextPending);
      }
    }

    if (activeConversationIdRef.current === conversationId) {
      setMessages((current) => drop(current));
    }
  };

  const getUnreadSeparatorMessageId = (loadedMessages: MessageRow[], unreadCount: number) => {
    if (unreadCount < 1) return null;

    const incomingMessages = loadedMessages.filter((message) => message.sender_id !== currentUserId);
    const firstUnreadIndex = Math.max(0, incomingMessages.length - unreadCount);
    return incomingMessages[firstUnreadIndex]?.id || null;
  };

  const stopConversationOpenPin = () => {
    pinnedAtMessageRef.current = false;
    if (conversationOpenPinRef.current !== null) {
      window.clearInterval(conversationOpenPinRef.current);
      conversationOpenPinRef.current = null;
    }
    if (conversationOpenPinAbortRef.current) {
      conversationOpenPinAbortRef.current();
      conversationOpenPinAbortRef.current = null;
    }
  };

  const scrollConversationOnOpen = (conversationId: string, _loadedMessages: MessageRow[], _targetMessageId?: string | null) => {
    initialScrollTargetRef.current = "bottom";
    holdConversation(conversationId, (scroller) => {
      scroller.scrollTop = scroller.scrollHeight;
    });
  };

  // A freshly opened chat keeps growing after the first paint — webfonts swap in,
  // avatars and images decode. Scrolling once (as we used to) lands on a height that
  // is already stale, which is why the very first chat after sign-in stayed at the top.
  // Instead, hold the view until the height stops changing. At a message, hold it for a
  // fixed time: later on, nothing else would bring it back when a picture pushes it away.
  const holdConversation = (conversationId: string, goThere: (scroller: HTMLElement) => void, atMessageFor?: number) => {
    stopConversationOpenPin();
    pinnedAtMessageRef.current = Boolean(atMessageFor);

    const startedAt = Date.now();
    let lastHeight = -1;
    let stableTicks = 0;

    const pin = () => {
      if (activeConversationIdRef.current !== conversationId) {
        stopConversationOpenPin();
        return;
      }

      const scroller = messagesScrollRef.current;
      if (!scroller) return;

      goThere(scroller);

      if (scroller.scrollHeight === lastHeight) stableTicks += 1;
      else stableTicks = 0;
      lastHeight = scroller.scrollHeight;

      const held = Date.now() - startedAt;
      if (atMessageFor ? held > atMessageFor : stableTicks >= 4 || held > 2500) stopConversationOpenPin();
    };

    // The moment the reader scrolls themselves, stop fighting them.
    const releaseOnUserScroll = () => stopConversationOpenPin();
    const readerEvents = ["wheel", "touchstart", "keydown", ...(atMessageFor ? ["pointerdown"] : [])];
    readerEvents.forEach((name) => window.addEventListener(name, releaseOnUserScroll, { passive: true }));
    conversationOpenPinAbortRef.current = () => {
      readerEvents.forEach((name) => window.removeEventListener(name, releaseOnUserScroll));
    };

    window.requestAnimationFrame(pin);
    conversationOpenPinRef.current = window.setInterval(pin, 60);
  };

  const ensureActivityMessageLoaded = async (conversationId: string, messageId: string, knownTargetMessage?: MessageRow | null) => {
    const cached = messageCache[conversationId] || [];

    if (cached.some((message) => String(message.id) === String(messageId))) {
      return cached;
    }

    let targetMessage = knownTargetMessage || null;

    if (!targetMessage) {
      const { data: targetData, error: targetError } = await supabase
        .from("messages")
        .select("*, profiles!messages_sender_id_fkey(display_name, avatar_url)")
        .eq("id", messageId)
        .eq("conversation_id", conversationId)
        .single();

      if (targetError || !targetData) {
        if (targetError) console.error("Could not load activity target message", targetError);
        return cached;
      }

      targetMessage = targetData as unknown as MessageRow;
    }

    const [beforeResult, afterResult] = await Promise.all([
      supabase
        .from("messages")
        .select("*, profiles!messages_sender_id_fkey(display_name, avatar_url)")
        .eq("conversation_id", conversationId)
        .lt("created_at", targetMessage.created_at)
        .order("created_at", { ascending: false })
        .limit(28),
      supabase
        .from("messages")
        .select("*, profiles!messages_sender_id_fkey(display_name, avatar_url)")
        .eq("conversation_id", conversationId)
        .gt("created_at", targetMessage.created_at)
        .order("created_at", { ascending: true })
        .limit(28),
    ]);

    if (beforeResult.error) console.warn("Could not load messages before activity target", beforeResult.error);
    if (afterResult.error) console.warn("Could not load messages after activity target", afterResult.error);

    const nearbyMessages = [
      ...(((beforeResult.data || []) as unknown as MessageRow[]).sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      )),
      targetMessage,
      ...((afterResult.data || []) as unknown as MessageRow[]),
    ];

    const merged = mergeMessages(cached, nearbyMessages);
    loadedConversationIdsRef.current.add(conversationId);
    setMessagesFullyLoaded((current) => ({
      ...current,
      [conversationId]: false,
    }));
    setConversationMessages(conversationId, merged);

    return merged;
  };

  const centerAndHighlightActivityMessage = (messageId: string) => {
    const targetId = String(messageId);
    setHighlightedMessageId(targetId);

    let attempts = 0;
    let focused = false;

    const arrived = () => {
      if (activeConversationIdRef.current && pendingActivityFocusRef.current?.messageId === targetId) {
        pendingActivityFocusRef.current = null;
      }
    };

    const tryFocus = () => {
      const goThere = () => scrollToMessageById(targetId, "center", "auto");

      if (goThere()) {
        arrived();
        focused = true;
        setHighlightedMessageId(targetId);
        if (activeConversationIdRef.current) holdConversation(activeConversationIdRef.current, goThere, 8000);
        return;
      }

      attempts += 1;
      if (attempts < 45) {
        window.setTimeout(tryFocus, attempts < 12 ? 35 : 90);
        return;
      }

      arrived();

      if (!focused) {
        setMessageActionStatus(t("Could not focus this activity message. It may have been deleted or is still loading."));
        window.setTimeout(() => setMessageActionStatus(""), 3200);
      }
    };

    window.requestAnimationFrame(tryFocus);

    window.setTimeout(() => {
      setHighlightedMessageId((current) => (String(current) === targetId ? null : current));
    }, 11000);
  };


  useEffect(() => {
    const pending = pendingActivityFocusRef.current;
    if (!pending || pending.found || activeConversationIdRef.current !== pending.conversationId) return;

    const targetVisible = messages.some((message) => String(message.id) === String(pending.messageId));
    if (!targetVisible) return;

    pending.found = true;
    if (pending.activityId) setSelectedActivityId(pending.activityId);
    centerAndHighlightActivityMessage(pending.messageId);
  }, [messages, activeConversation?.id]);

  const fetchMessages = async (conversationId: string, options?: { forceFull?: boolean; replaceCache?: boolean }) => {
    const recentSince = new Date(Date.now() - INITIAL_MESSAGE_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const messageSelect = "*, profiles!messages_sender_id_fkey(display_name, avatar_url)";

    const loadLatestPage = async () => {
      const { data, error } = await supabase
        .from("messages")
        .select(messageSelect)
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(OLDER_MESSAGE_PAGE_SIZE);

      if (error) {
        console.error("Latest message fallback failed", error);
        return [] as MessageRow[];
      }

      return ((data || []) as unknown as MessageRow[]).sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );
    };

    const { data: recentData, error: recentError } = await supabase
      .from("messages")
      .select(messageSelect)
      .eq("conversation_id", conversationId)
      .gte("created_at", recentSince)
      .order("created_at", { ascending: true });

    if (recentError) {
      // Do not leave the conversation blank if the date-window query fails.
      // Fall back to the latest page so the message flow still has history.
      console.warn("Recent messages failed, loading latest page instead", recentError);
    }

    let unreadMessages: MessageRow[] = [];

    if (currentUserId) {
      const { data: unreadData, error: unreadError } = await supabase
        .from("messages")
        .select(messageSelect)
        .eq("conversation_id", conversationId)
        .neq("sender_id", currentUserId)
        .is("seen_at", null)
        .order("created_at", { ascending: true })
        .limit(80);

      if (unreadError) {
        // Some schemas/RLS rules may not expose seen_at. Recent/latest history should still load.
        console.warn("Unread preload failed, continuing with normal history only", unreadError);
      } else {
        unreadMessages = (unreadData || []) as unknown as MessageRow[];
      }
    }

    let nextMessages = recentError
      ? []
      : mergeMessages([], [
          ...((recentData || []) as unknown as MessageRow[]),
          ...unreadMessages,
        ]);

    // If a conversation has no messages in the last INITIAL_MESSAGE_DAYS,
    // still show the latest page instead of an empty chat.
    if (!nextMessages.length) {
      nextMessages = await loadLatestPage();
    }

    // Important: do not mark a conversation as fully loaded just because the last 3 days
    // contain fewer than OLDER_MESSAGE_PAGE_SIZE messages. Quiet chats can still have older
    // history, so we probe for one message older than the oldest loaded message.
    let hasOlderMessages = false;

    if (nextMessages.length) {
      const oldestLoaded = nextMessages[0];
      const { data: olderProbe, error: olderProbeError } = await supabase
        .from("messages")
        .select("id")
        .eq("conversation_id", conversationId)
        .lt("created_at", oldestLoaded.created_at)
        .limit(1);

      if (olderProbeError) {
        console.warn("Could not check for older messages; keeping older-scroll enabled", olderProbeError);
        hasOlderMessages = true;
      } else {
        hasOlderMessages = Boolean((olderProbe || []).length);
      }
    }

    setMessagesFullyLoaded((current) => ({
      ...current,
      [conversationId]: options?.forceFull ? false : !hasOlderMessages,
    }));

    loadedConversationIdsRef.current.add(conversationId);
    setConversationMessages(conversationId, nextMessages, { replace: Boolean(options?.replaceCache) });

    return nextMessages;
  };

  const loadOlderMessages = async (conversationId: string) => {
    if (loadingOlderRef.current.has(conversationId) || messagesFullyLoaded[conversationId]) return;

    const oldestMessage = messageCacheRef.current[conversationId]?.[0];

    if (!oldestMessage) return;

    loadingOlderRef.current.add(conversationId);
    setMessagesLoadingOlder((current) => ({ ...current, [conversationId]: true }));

    const { data, error } = await supabase
      .from("messages")
      .select("*, profiles!messages_sender_id_fkey(display_name, avatar_url)")
      .eq("conversation_id", conversationId)
      .lt("created_at", oldestMessage.created_at)
      .order("created_at", { ascending: false })
      .limit(OLDER_MESSAGE_PAGE_SIZE);

    if (error) console.error(error);

    const olderMessages = ((data || []) as unknown as MessageRow[]).sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
    if (phoneLayout) {
      // An iPhone would push down what is being read whenever a picture above it arrives.
      await picturesLoaded(olderMessages.map((message) => message.body_html || ""));
      await newestRef.current?.atRest();
    }

    const list = activeConversationIdRef.current === conversationId ? messagesScrollRef.current : null;
    const height = list?.scrollHeight || 0;
    const fromEnd = list ? list.scrollHeight - list.scrollTop : 0;
    // Out of sight there is no place to keep. They load again when somebody scrolls up to them.
    const outOfSight = phoneLayout && !list?.clientHeight;

    loadingOlderRef.current.delete(conversationId);
    flushSync(() => {
      setMessagesLoadingOlder((current) => ({ ...current, [conversationId]: false }));
      if (error || outOfSight) return;

      if (olderMessages.length < OLDER_MESSAGE_PAGE_SIZE) {
        setMessagesFullyLoaded((current) => ({ ...current, [conversationId]: true }));
      }

      loadedConversationIdsRef.current.add(conversationId);
      setConversationMessages(conversationId, olderMessages);
    });

    // What is being read stays where it is: older messages only add to what lies above it.
    if (!list || outOfSight) return;
    list.scrollTop = list.scrollHeight - fromEnd;
    void newestRef.current?.olderCame(list.scrollHeight - height);
  };

  const handleMessagesScroll = () => {
    if (!activeConversation || !messagesScrollRef.current) return;

    messageScrollPositionsRef.current[activeConversation.id] = messagesScrollRef.current.scrollTop;
    // Without a mouse wheel, older messages load when scrolling gets near them.
    if (phoneLayout && messagesScrollRef.current.scrollTop < messagesScrollRef.current.clientHeight * 5) void loadOlderMessages(activeConversation.id);
  };

  // And by themselves as long as a chat is too short to scroll far.
  useEffect(() => {
    const list = messagesScrollRef.current;
    if (!phoneLayout || !activeConversation || !list?.clientHeight) return;
    if (list.scrollHeight - list.clientHeight < 600) void loadOlderMessages(activeConversation.id);
  }, [messages, messagesFullyLoaded, phoneLayout, mobilePane]);

  const handleMessagesWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (!activeConversation || !messagesScrollRef.current) return;
    if (event.deltaY >= 0) return;
    if (messagesFullyLoaded[activeConversation.id] || messagesLoadingOlder[activeConversation.id]) return;

    if (messagesScrollRef.current.scrollTop <= 8) {
      void loadOlderMessages(activeConversation.id);
    }
  };

  const markConversationAsSeen = async (conversationId: string) => {
    if (!session) return;

    // Important: do not mark as seen when the browser tab is hidden/inactive.
    // A message should become "seen" only when the user actually views the messenger.
    if (!isMessengerTabActive()) return;

    // On a phone the last chat stays loaded behind the chat list, out of sight.
    if (onPhoneLayout() && mobilePaneRef.current === "list") return;

    const { error } = await supabase.rpc("mark_conversation_seen", {
      target_conversation_id: conversationId,
    });

    if (error) {
      console.error("mark_conversation_seen failed", error);
      return;
    }

    await fetchConversations();
  };

  const fetchReactions = async (conversationId?: string) => {
    let query = supabase
      .from("reactions")
      .select("id, message_id, user_id, emoji, created_at, profiles!reactions_user_id_fkey(display_name, avatar_url), messages!inner(conversation_id)")
      .order("created_at", { ascending: true });

    if (conversationId) {
      query = query.eq("messages.conversation_id", conversationId);
    }

    const { data, error } = await query;

    if (error) {
      console.error(error);
      return;
    }

    const deduped = new Map<string, ReactionRow>();

    ((data || []) as unknown as Array<ReactionRow & { messages?: { conversation_id: string } | Array<{ conversation_id: string }> }>).forEach((item) => {
      const profile = Array.isArray(item.profiles) ? item.profiles[0] : item.profiles;
      const key = `${item.message_id}:${item.user_id}`;

      deduped.set(key, {
        id: item.id,
        message_id: item.message_id,
        user_id: item.user_id,
        emoji: item.emoji,
        created_at: item.created_at,
        profiles: profile || { display_name: null },
      } as ReactionRow);
    });

    const list = Array.from(deduped.values());
    if (conversationId) reactionsCacheRef.current[conversationId] = list;
    // Don't let a late fetch for a conversation the user already left overwrite
    // the reactions of the one they're now looking at.
    if (!conversationId || activeConversationIdRef.current === conversationId) {
      setReactions(list);
    }
  };

  // Renders a reaction change straight from the realtime payload, with no round trip,
  // so a reaction another user adds shows up on this side immediately.
  const applyReactionRealtimeEvent = (payload: {
    eventType: string;
    new?: Partial<ReactionRow> | null;
    old?: Partial<ReactionRow> | null;
  }) => {
    const conversationId = activeConversationIdRef.current;
    if (!conversationId) return;

    const messagesHere = messageCacheRef.current[conversationId] || [];
    const belongsHere = (messageId?: string | null) =>
      !!messageId && messagesHere.some((message) => String(message.id) === String(messageId));

    if (payload.eventType === "DELETE") {
      const removed = payload.old;
      if (!removed?.id && !removed?.message_id) return;

      setReactions((current) =>
        current.filter((reaction) =>
          removed.id
            ? String(reaction.id) !== String(removed.id)
            : !(
                String(reaction.message_id) === String(removed.message_id) &&
                String(reaction.user_id) === String(removed.user_id)
              )
        )
      );
      return;
    }

    const row = payload.new;
    if (!row?.message_id || !row.user_id || !row.emoji) return;
    if (!belongsHere(row.message_id)) return;

    const nextReaction = {
      id: String(row.id || `realtime-${row.message_id}-${row.user_id}`),
      message_id: String(row.message_id),
      user_id: String(row.user_id),
      emoji: row.emoji,
      created_at: row.created_at || new Date().toISOString(),
      profiles: resolveSenderProfileLocally(conversationId, String(row.user_id)),
    } as ReactionRow;

    // One reaction per user per message, matching what the server enforces.
    setReactions((current) => [
      ...current.filter(
        (reaction) =>
          !(
            String(reaction.message_id) === nextReaction.message_id &&
            String(reaction.user_id) === nextReaction.user_id
          )
      ),
      nextReaction,
    ]);
  };

  const fetchSeenSummaries = async (conversationId: string) => {
    if (!session) return seenSummariesCache[conversationId] || {};

    const { data, error } = await supabase.rpc("get_message_seen_summaries", {
      target_conversation_id: conversationId,
    });

    if (error) {
      console.error("get_message_seen_summaries failed", error);
      return seenSummariesCache[conversationId] || {};
    }

    const next = ((data || []) as Array<{ message_id: string; seen_count: number; total_other_members: number; seen_names: string[] | null }>).reduce<Record<string, SeenSummary>>(
      (acc, row) => {
        acc[row.message_id] = {
          seen_count: Number(row.seen_count || 0),
          total_other_members: Number(row.total_other_members || 0),
          seen_names: Array.isArray(row.seen_names) ? row.seen_names.filter(Boolean) : [],
        };
        return acc;
      },
      {}
    );

    setSeenSummariesCache((current) => ({ ...current, [conversationId]: next }));

    if (activeConversationIdRef.current === conversationId) {
      setSeenSummaries(next);
    }

    return next;
  };

  const getSeenLabel = (message: MessageRow) => {
    if (!activeIsGroup || message.sender_id !== currentUserId) return undefined;

    const summary = seenSummaries[message.id];
    if (!summary || summary.seen_count < 1) return undefined;

    if (summary.total_other_members > 0 && summary.seen_count >= summary.total_other_members) {
      return t("Seen by all");
    }

    if (summary.seen_names.length === 1) {
      return t("Seen by {names}", { names: summary.seen_names[0] });
    }

    if (summary.seen_names.length <= 2) {
      return t("Seen by {names}", { names: summary.seen_names.join(", ") });
    }

    const visibleNames = summary.seen_names.slice(0, 2).join(", ");
    const remainingCount = summary.seen_names.length - 2;
    return t("Seen by {names}", { names: `${visibleNames} +${remainingCount}` });
  };

  const hasMessageBeenSeenByOther = (message: MessageRow) => {
    if (message.sender_id !== currentUserId) return false;

    const summary = seenSummaries[message.id];
    if (summary && summary.seen_count > 0) return true;

    return Boolean((message as MessageRow & { seen_at?: string | null }).seen_at);
  };

  const isSeenComplete = (message: MessageRow) => {
    if (message.sender_id !== currentUserId) return false;

    const summary = seenSummaries[message.id];
    if (summary && summary.total_other_members > 0) {
      return summary.seen_count >= summary.total_other_members;
    }

    if (summary && !activeIsGroup) {
      return summary.seen_count > 0;
    }

    return Boolean((message as MessageRow & { seen_at?: string | null }).seen_at);
  };

  useEffect(() => {
    if (!activeConversation) {
      messageLoadRequestIdRef.current += 1;
      setMessages([]);
      setMessageFlowLoading(false);
      return;
    }

    activeConversationIdRef.current = activeConversation.id;

    const skipLoadBecauseOpenedManually = skipNextActiveConversationLoadRef.current;
    skipNextActiveConversationLoadRef.current = false;

    const activeListItemAtOpen = conversations.find((item) => item.conversation.id === activeConversation.id);
    const unreadCountAtOpen = activeListItemAtOpen?.unreadCount || 0;
    const cachedMessages = messageCacheRef.current[activeConversation.id] || [];
    const cachedSeen = seenSummariesCache[activeConversation.id];
    const wasLoadedThisSession = loadedConversationIdsRef.current.has(activeConversation.id);
    const shouldUseCache = wasLoadedThisSession && cachedMessages.length > 0;

    if (skipLoadBecauseOpenedManually) {
      setMessageFlowLoading(false);
      setReactions(reactionsCacheRef.current[activeConversation.id] || []);
      fetchReactions(activeConversation.id);
    } else if (shouldUseCache) {
      setMessageFlowLoading(false);
      const separatorId = getUnreadSeparatorMessageId(cachedMessages, unreadCountAtOpen);
      setUnreadSeparatorMessageId(separatorId);
      if (cachedSeen) setSeenSummaries(cachedSeen);
      // Show cached reactions in the same render as the cached messages so they
      // don't pop in afterwards and jump the layout; the fetch below refreshes.
      setReactions(reactionsCacheRef.current[activeConversation.id] || []);
      setMessages(renderMessagesForConversation(activeConversation.id, cachedMessages));

      if (unreadCountAtOpen > 0 && separatorId) {
        scrollConversationOnOpen(activeConversation.id, cachedMessages, separatorId);
      } else {
        restoreConversationScroll(activeConversation.id);
      }

      fetchReactions(activeConversation.id);
    } else {
      const requestId = messageLoadRequestIdRef.current + 1;
      messageLoadRequestIdRef.current = requestId;
      setMessageFlowLoading(true);
      setMessages([]);
      setReactions([]);
      setSeenSummaries({});
      setUnreadSeparatorMessageId(null);
      messageRefs.current = {};

      const loadActiveConversationFlow = async () => {
        const conversationId = activeConversation.id;
        const loaded = await fetchMessages(conversationId);
        const nextSeen = await fetchSeenSummaries(conversationId);
        // Fetch reactions before revealing the flow so they render with the
        // messages in one pass — no late pop-in, no layout jump.
        await fetchReactions(conversationId);
        const separatorId = getUnreadSeparatorMessageId(loaded, unreadCountAtOpen);

        if (messageLoadRequestIdRef.current === requestId && activeConversationIdRef.current === conversationId) {
          setUnreadSeparatorMessageId(separatorId);
          setSeenSummaries(nextSeen || {});
          setConversationMessages(conversationId, loaded);
          setMessageFlowLoading(false);
          scrollConversationOnOpen(conversationId, loaded, separatorId);
        }
      };

      loadActiveConversationFlow();
    }

    let seenRefreshTimer: number | undefined;

    const channel = supabase
      .channel(`direct-${activeConversation.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${activeConversation.id}`,
        },
        async (payload) => {
          const conversationId = activeConversation.id;
          if (activeConversationIdRef.current !== conversationId) return;

          const changedMessage = (payload.new || payload.old || null) as Partial<MessageRow> | null;
          const changedMessageId = changedMessage?.id ? String(changedMessage.id) : "";
          if (!changedMessageId) return;

          const scroller = messagesScrollRef.current;
          const shouldStayAtBottom =
            !isOpeningAtMessage() &&
            (scroller ? scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 180 : true);

          if (payload.eventType === "DELETE") {
            purgeMessageLocally(conversationId, changedMessageId);
            return;
          }

          // Show the incoming/echoed message immediately from the realtime
          // payload. The payload already carries every message column; only the
          // joined profile is missing, which we fill from local state. No network
          // round-trip blocks the message from becoming visible.
          const payloadMessage = {
            ...(changedMessage as MessageRow),
            profiles:
              (changedMessage as MessageRow).profiles ||
              resolveSenderProfileLocally(conversationId, String((changedMessage as MessageRow).sender_id)),
          } as MessageRow;

          const reconciledMessage = reconcileServerMessageWithPending(conversationId, payloadMessage);
          setConversationMessages(conversationId, [reconciledMessage]);

          if (shouldStayAtBottom) {
            window.requestAnimationFrame(() => {
              if (activeConversationIdRef.current === conversationId) {
                scrollToConversationBottom("smooth");
              }
            });
          }

          if (payloadMessage.sender_id !== currentUserId) {
            void markConversationAsSeen(conversationId);
          }

          // Background work — never blocks the visible update:
          // (1) hydrate the joined profile only if we couldn't resolve it locally,
          // (2) refresh seen summaries only for our own messages (read receipts).
          void (async () => {
            if (!payloadMessage.profiles) {
              const { data: hydratedMessage } = await supabase
                .from("messages")
                .select("*, profiles!messages_sender_id_fkey(display_name, avatar_url)")
                .eq("id", changedMessageId)
                .maybeSingle();

              if (hydratedMessage && activeConversationIdRef.current === conversationId) {
                setConversationMessages(conversationId, [
                  reconcileServerMessageWithPending(conversationId, hydratedMessage as unknown as MessageRow),
                ]);
              }
            }

            if (payloadMessage.sender_id === currentUserId) {
              const nextSeen = await fetchSeenSummaries(conversationId);
              if (activeConversationIdRef.current === conversationId) setSeenSummaries(nextSeen || {});
            }
          })();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "reactions",
        },
        (payload) => {
          // Paint the change from the payload first so the receiver sees it at once,
          // then reconcile in the background (the payload carries no profile name).
          applyReactionRealtimeEvent(payload);
          void fetchReactions(activeConversation.id);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "message_reads",
        },
        () => {
          // Opening a chat marks every unread message at once, which arrives as
          // one event per message. Refresh once for the whole burst.
          window.clearTimeout(seenRefreshTimer);
          seenRefreshTimer = window.setTimeout(() => void fetchSeenSummaries(activeConversation.id), 200);
          scheduleConversationsRefresh(250);
        }
      )
      // Reliable delete signal: postgres_changes DELETE events can be dropped by
      // realtime RLS, so the deleter also broadcasts here. Every open client
      // (including the deleter's other tabs) removes the message on receipt.
      .on("broadcast", { event: "message-deleted" }, (payload) => {
        const deletedId = String((payload?.payload as { id?: string } | undefined)?.id || "");
        if (deletedId) purgeMessageLocally(activeConversation.id, deletedId);
      });

    directChannelRef.current = channel;
    channel.subscribe((status) => {
      // A closed chat's channel reports late; only the open chat's one counts.
      if (directChannelRef.current !== channel) return;
      directChannelLiveRef.current = status === "SUBSCRIBED";
      // Fetch whatever arrived while live updates were off.
      syncActiveChatNowRef.current?.();
    });

    return () => {
      window.clearTimeout(seenRefreshTimer);
      directChannelRef.current = null;
      directChannelLiveRef.current = false;
      supabase.removeChannel(channel);
    };
  }, [activeConversation?.id]);

  // Realtime is primary. This sync asks only which messages are new or changed, then loads those,
  // so a missed websocket event cannot make a message disappear while the UI remains stable.
  useEffect(() => {
    if (!session || !activeConversation) return;

    const conversationId = activeConversation.id;
    let cancelled = false;
    let inFlight = false;
    let runAgain = false;
    let lastSyncAt = 0;
    let cautiousUntil = 0;

    const syncLatestMessages = async (routine = false) => {
      if (cancelled || document.visibilityState === "hidden") return;
      if (inFlight) {
        runAgain = runAgain || !routine;
        return;
      }
      if (activeConversationIdRef.current !== conversationId) return;

      inFlight = true;
      lastSyncAt = Date.now();
      try {
        const { data: latest, error } = await supabase
          .from("messages")
          .select("id, edited_at, seen_at")
          .eq("conversation_id", conversationId)
          .order("created_at", { ascending: false })
          .limit(LATEST_MESSAGE_SYNC_SIZE);

        if (cancelled || activeConversationIdRef.current !== conversationId) return;
        if (error) {
          console.warn("Active chat sync failed", error);
          return;
        }

        const cachedById = new Map(
          (messageCacheRef.current[conversationId] || []).map((message) => [String(message.id), message])
        );
        const changedIds = ((latest || []) as Array<Pick<MessageRow, "id" | "edited_at" | "seen_at">>)
          .filter((row) => {
            const existing = cachedById.get(String(row.id));
            return !existing || existing.edited_at !== row.edited_at || existing.seen_at !== row.seen_at;
          })
          .map((row) => row.id);

        if (!changedIds.length) return;

        const { data: changedData, error: changedError } = await supabase
          .from("messages")
          .select("*, profiles!messages_sender_id_fkey(display_name, avatar_url)")
          .in("id", changedIds)
          .order("created_at", { ascending: true });

        if (cancelled || activeConversationIdRef.current !== conversationId) return;
        if (changedError) {
          console.warn("Active chat sync failed", changedError);
          return;
        }

        const changedRows = (changedData || []) as unknown as MessageRow[];
        if (!changedRows.length) return;

        // Read again: live updates may have added some of these meanwhile.
        const currentIds = new Set((messageCacheRef.current[conversationId] || []).map((message) => String(message.id)));
        const hasNewIncoming = changedRows.some(
          (message) => !currentIds.has(String(message.id)) && message.sender_id !== currentUserId
        );

        const reconciledRows = changedRows.map((message) =>
          reconcileServerMessageWithPending(conversationId, message)
        );
        setConversationMessages(conversationId, reconciledRows);

        if (hasNewIncoming) {
          if (routine) cautiousUntil = Date.now() + MISSED_MESSAGE_CAUTION_MS;
          void markConversationAsSeen(conversationId);
          const scroller = messagesScrollRef.current;
          const nearBottom =
            !isOpeningAtMessage() &&
            (scroller ? scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 180 : true);
          if (nearBottom) {
            window.setTimeout(() => {
              if (activeConversationIdRef.current === conversationId) scrollToConversationBottom("smooth");
            }, 35);
          }
        }
      } finally {
        inFlight = false;
        // Asked for while this one was running: let the next tick do it.
        if (runAgain) lastSyncAt = 0;
        runAgain = false;
      }
    };

    const syncNow = () => void syncLatestMessages();
    const syncWhenVisible = () => {
      if (document.visibilityState === "visible") syncNow();
    };

    const intervalId = window.setInterval(() => {
      const liveUpdatesWork = directChannelLiveRef.current && Date.now() > cautiousUntil;
      const wait = liveUpdatesWork ? MESSAGE_CHECK_MS : MESSAGE_CHECK_FAST_MS;
      if (Date.now() - lastSyncAt >= wait) void syncLatestMessages(true);
    }, 1000);
    window.setTimeout(syncNow, 250);
    syncActiveChatNowRef.current = syncNow;
    document.addEventListener("visibilitychange", syncWhenVisible);
    window.addEventListener("online", syncNow);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      syncActiveChatNowRef.current = null;
      document.removeEventListener("visibilitychange", syncWhenVisible);
      window.removeEventListener("online", syncNow);
    };
  }, [session?.user.id, activeConversation?.id]);

  useEffect(() => {
    if (!session || !activeConversation) {
      setOtherUserTyping(false);
      setTypingUserName("");
      return;
    }

    const channel = supabase.channel(`typing-${activeConversation.id}`);

    typingChannelRef.current = channel;

    channel.on("broadcast", { event: "typing" }, ({ payload }) => {
      if (!payload || payload.user_id === session.user.id) return;

      setOtherUserTyping(Boolean(payload.typing));

      if (payload.typing) {
        setTypingUserName(payload.name || "User");
      } else {
        setTypingUserName("");
      }

      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }

      if (payload.typing) {
        typingTimeoutRef.current = setTimeout(() => {
          setOtherUserTyping(false);
          setTypingUserName("");
        }, 4500);
      }
    });

    channel.subscribe();

    return () => {
      setOtherUserTyping(false);
      setTypingUserName("");

      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }

      if (typingSendTimerRef.current) {
        clearTimeout(typingSendTimerRef.current);
        typingSendTimerRef.current = null;
      }

      supabase.removeChannel(channel);
      typingChannelRef.current = null;
    };
  }, [session?.user.id, activeConversation?.id]);

  useEffect(() => {
    if (initialScrollTargetRef.current) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [composerHeight]);

  useEffect(() => {
    const list = messagesScrollRef.current;
    const content = messagesEndRef.current?.parentElement;
    if (!list || !content) return;
    const newest = (phoneLayout ? followNewest : watchNewest)(list, content);
    newestRef.current = newest;
    return () => {
      newest.stop();
      newestRef.current = null;
    };
  }, [activeConversation?.id, phoneLayout]);

  useEffect(() => {
    if (!activeConversation || !session) return;

    const markSeenIfActive = () => {
      if (isMessengerTabActive()) {
        markConversationAsSeen(activeConversation.id);
        fetchSeenSummaries(activeConversation.id);
      }
    };

    document.addEventListener("visibilitychange", markSeenIfActive);
    window.addEventListener("focus", markSeenIfActive);

    // Also check once after switching/opening chats, but only if active.
    markSeenIfActive();

    return () => {
      document.removeEventListener("visibilitychange", markSeenIfActive);
      window.removeEventListener("focus", markSeenIfActive);
    };
  }, [activeConversation?.id, session?.user.id]);

  useEffect(() => {
    if (!isResizingSidebar) return;

    const handlePointerMove = (event: PointerEvent) => {
      const nextWidth = Math.min(
        Math.max(sidebarResizeStartWidthRef.current + event.clientX - sidebarResizeStartXRef.current, 78),
        560
      );
      setSidebarWidth(nextWidth);
    };

    const stopResizing = () => {
      setIsResizingSidebar(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      document.body.style.webkitUserSelect = "";
    };

    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    document.body.style.webkitUserSelect = "none";
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", stopResizing);
    window.addEventListener("pointercancel", stopResizing);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopResizing);
      window.removeEventListener("pointercancel", stopResizing);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      document.body.style.webkitUserSelect = "";
    };
  }, [isResizingSidebar]);

  useEffect(() => {
    if (!isResizingComposer) return;

    const keepMessageFlowStable = () => {
      const scroller = messagesScrollRef.current;
      if (!scroller) return;

      const savedDistance = composerResizeStartDistanceFromBottomRef.current;
      if (savedDistance === null) return;

      const nextTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight - savedDistance);
      scroller.scrollTop = nextTop;
    };

    const handlePointerMove = (event: PointerEvent) => {
      const nextHeight = Math.min(Math.max(composerResizeStartHeightRef.current - (event.clientY - composerResizeStartYRef.current), 140), 840);
      setComposerHeight(nextHeight);
      window.requestAnimationFrame(keepMessageFlowStable);
    };

    const stopResizing = () => {
      setIsResizingComposer(false);
      composerResizeStartDistanceFromBottomRef.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      document.body.style.webkitUserSelect = "";
    };

    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
    document.body.style.webkitUserSelect = "none";
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", stopResizing);
    window.addEventListener("pointercancel", stopResizing);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopResizing);
      window.removeEventListener("pointercancel", stopResizing);
      composerResizeStartDistanceFromBottomRef.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      document.body.style.webkitUserSelect = "";
    };
  }, [isResizingComposer]);

  const setTypingStatus = async (typing: boolean) => {
    if (!session || !activeConversation || !typingChannelRef.current) return;

    await typingChannelRef.current.send({
      type: "broadcast",
      event: "typing",
      payload: {
        user_id: session.user.id,
        name: session.user.user_metadata?.display_name || session.user.email?.split("@")[0] || "User",
        conversation_id: activeConversation.id,
        typing,
      },
    });
  };

  const refreshEditorActiveFormats = () => {
    const readCommandState = (command: string) => {
      try {
        return Boolean(document.queryCommandState(command));
      } catch {
        return false;
      }
    };

    setEditorActiveFormats({
      bold: readCommandState("bold"),
      italic: readCommandState("italic"),
      underline: readCommandState("underline"),
      bulletList: readCommandState("insertUnorderedList"),
      orderedList: readCommandState("insertOrderedList"),
    });
  };

  const richEditorActiveClass = (active: boolean) => (active ? "rich-editor-active" : "");

  const syncEditorState = () => {
    // Keep typing instant: do not mirror the contentEditable HTML into React state
    // and do not send typing broadcasts directly inside the keypress event.
    // Send reads directly from editorRef.
    const now = Date.now();

    if (now - lastTypingSentRef.current > 2500 && !typingSendTimerRef.current) {
      typingSendTimerRef.current = setTimeout(() => {
        typingSendTimerRef.current = null;
        lastTypingSentRef.current = Date.now();
        void setTypingStatus(true);
      }, 140);
    }

    // Keep typing visible during short pauses between words.
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    typingTimeoutRef.current = setTimeout(() => {
      if (typingSendTimerRef.current) {
        clearTimeout(typingSendTimerRef.current);
        typingSendTimerRef.current = null;
      }
      void setTypingStatus(false);
      lastTypingSentRef.current = 0;
    }, 3500);
  };

  const handleComposerPaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();

    const rawHtml = event.clipboardData.getData("text/html") || "";
    const plainText = event.clipboardData.getData("text/plain") || "";

    focusEditor();

    // Keep formatting/line breaks/emojis when the clipboard carries HTML (e.g.
    // copying a message), after sanitising it to a safe whitelist.
    const safeHtml = rawHtml ? sanitizePastedHtml(rawHtml).trim() : "";
    if (safeHtml) {
      try {
        document.execCommand("insertHTML", false, safeHtml);
      } catch {
        insertHtmlIntoEditor(safeHtml);
        return;
      }
      syncEditorState();
      return;
    }

    if (!plainText) return;

    try {
      document.execCommand("insertText", false, plainText);
    } catch {
      const escaped = escapeHtml(plainText).replace(/\n/g, "<br>");
      insertHtmlIntoEditor(escaped);
      return;
    }

    syncEditorState();
  };

  useEffect(() => {
    const handleSelectionChange = () => {
      const selection = window.getSelection();
      const editor = editorRef.current;

      if (!editor || !selection || selection.rangeCount === 0) return;

      const anchor = selection.anchorNode;
      const focus = selection.focusNode;
      const selectionIsInsideEditor = Boolean(anchor && focus && editor.contains(anchor) && editor.contains(focus));

      // Important: selecting/copying text from sent messages must not update
      // rich-editor toolbar state. That root state update can re-render the
      // message flow and make the visible browser selection disappear.
      if (!selectionIsInsideEditor) return;

      savedEditorRangeRef.current = selection.getRangeAt(0).cloneRange();
      refreshEditorActiveFormats();
    };

    document.addEventListener("selectionchange", handleSelectionChange);
    return () => document.removeEventListener("selectionchange", handleSelectionChange);
  }, []);


  useEffect(() => {
    let isCancelled = false;

    const loadAnimatedEmojis = async () => {
      setAnimatedEmojiLoading(true);

      try {
        const response = await fetch(ANIMATED_EMOJI_MANIFEST_URL);
        if (!response.ok) throw new Error(t("Could not load animated emojis."));
        const data = (await response.json()) as AnimatedEmojiItem[];
        if (!isCancelled) {
          setAnimatedEmojiItems(Array.isArray(data) ? data.map(enrichAnimatedEmoji).sort((a, b) => animatedEmojiPlace(a) - animatedEmojiPlace(b)) : []);
        }
      } catch (error) {
        console.error(error);
      } finally {
        if (!isCancelled) {
          setAnimatedEmojiLoading(false);
        }
      }
    };

    loadAnimatedEmojis();

    return () => {
      isCancelled = true;
    };
  }, []);

  // Warm the animated koala into the cache so the first hover plays instantly
  // instead of waiting on a fetch.
  useEffect(() => {
    const image = new Image();
    image.src = koalaAnimated;
  }, []);

  // Phones load these hundreds of pictures only as they come into view.
  useEffect(() => {
    if (!animatedEmojiItems.length || onPhoneLayout()) {
      preloadedAnimatedEmojiImagesRef.current = [];
      return;
    }

    preloadedAnimatedEmojiImagesRef.current = animatedEmojiItems.map((item) => {
      const image = new Image();
      image.src = animatedEmojiUrl(item);
      return image;
    });
  }, [animatedEmojiItems]);

  useEffect(() => {
    try {
      const savedFavorites = window.localStorage.getItem(ANIMATED_EMOJI_FAVORITES_KEY);
      const savedRecents = window.localStorage.getItem(ANIMATED_EMOJI_RECENTS_KEY);
      if (savedFavorites) setAnimatedEmojiFavorites(JSON.parse(savedFavorites));
      if (savedRecents) setAnimatedEmojiRecents(JSON.parse(savedRecents));
    } catch (error) {
      console.error(error);
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(ANIMATED_EMOJI_FAVORITES_KEY, JSON.stringify(animatedEmojiFavorites));
  }, [animatedEmojiFavorites]);

  useEffect(() => {
    window.localStorage.setItem(ANIMATED_EMOJI_RECENTS_KEY, JSON.stringify(animatedEmojiRecents));
  }, [animatedEmojiRecents]);

  const focusEditor = () => {
    editorRef.current?.focus({ preventScroll: makesRoomForKeyboard() });
  };

  const runEditorCommand = (command: string) => {
    focusEditor();

    try {
      document.execCommand(command, false);
    } catch {
      return;
    }

    syncEditorState();
    refreshEditorActiveFormats();
  };

  const selectionBelongsToEditor = (selection: Selection | null) => {
    const editor = editorRef.current;
    if (!editor || !selection || selection.rangeCount === 0) return false;

    const anchor = selection.anchorNode;
    const focus = selection.focusNode;
    return Boolean(anchor && focus && editor.contains(anchor) && editor.contains(focus));
  };

  const restoreSavedEditorSelection = () => {
    const editor = editorRef.current;
    const savedRange = savedEditorRangeRef.current;
    const selection = window.getSelection();

    if (!editor || !savedRange || !selection) return null;

    try {
      const restoredRange = savedRange.cloneRange();
      const container = restoredRange.commonAncestorContainer;

      if (!editor.contains(container)) return null;

      editor.focus({ preventScroll: true });
      selection.removeAllRanges();
      selection.addRange(restoredRange);
      return selection;
    } catch {
      return null;
    }
  };

  const getEditorSelection = () => {
    const selection = window.getSelection();
    if (selectionBelongsToEditor(selection)) return selection;
    return restoreSavedEditorSelection();
  };

  const rememberEditorSelection = () => {
    const selection = window.getSelection();
    if (selectionBelongsToEditor(selection) && selection && selection.rangeCount > 0) {
      savedEditorRangeRef.current = selection.getRangeAt(0).cloneRange();
    }
  };

  const applyInlineEditorStyle = (style: Partial<CSSStyleDeclaration>) => {
    const editor = editorRef.current;
    if (!editor) return;

    const selection = getEditorSelection();
    if (!selection) focusEditor();
    const span = document.createElement("span");

    Object.entries(style).forEach(([key, value]) => {
      if (typeof value === "string" && value) {
        span.style.setProperty(key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`), value);
      }
    });

    if (!selectionBelongsToEditor(selection)) {
      span.appendChild(document.createTextNode("\u200B"));
      editor.appendChild(span);

      const caretRange = document.createRange();
      caretRange.setStart(span.firstChild || span, 1);
      caretRange.collapse(true);
      selection?.removeAllRanges();
      selection?.addRange(caretRange);
      syncEditorState();
      return;
    }

    const range = selection!.getRangeAt(0);

    if (range.collapsed) {
      span.appendChild(document.createTextNode("\u200B"));
      range.insertNode(span);

      const caretRange = document.createRange();
      caretRange.setStart(span.firstChild || span, 1);
      caretRange.collapse(true);
      selection!.removeAllRanges();
      selection!.addRange(caretRange);
    } else {
      const selectedContent = range.extractContents();
      span.appendChild(selectedContent);
      range.insertNode(span);

      const caretRange = document.createRange();
      caretRange.selectNodeContents(span);
      caretRange.collapse(false);
      selection!.removeAllRanges();
      selection!.addRange(caretRange);
    }

    syncEditorState();
  };

  const removeInlineEditorStyle = (properties: string[], _fallbackStyle: Partial<CSSStyleDeclaration>) => {
    const editor = editorRef.current;
    if (!editor) return;

    const selection = getEditorSelection();

    const normalizeProperty = (property: string) => property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
    const normalizedProperties = Array.from(new Set(properties.map(normalizeProperty)));
    const removesBackground = normalizedProperties.some((property) => property === "background" || property === "background-color" || property === "background-image");
    const removesColor = normalizedProperties.includes("color");

    const elementHasTargetStyle = (element: HTMLElement) => {
      if (removesBackground) {
        const inlineBackground = [
          element.style.background,
          element.style.backgroundColor,
          element.style.backgroundImage,
        ].some((value) => Boolean(value && value.trim()));

        if (inlineBackground) return true;
      }

      if (removesColor && element.style.color?.trim()) return true;

      return false;
    };

    const removePropertiesFromElement = (element: HTMLElement) => {
      normalizedProperties.forEach((property) => {
        element.style.removeProperty(property);

        if (property === "background-color" || property === "background") {
          element.style.removeProperty("background-color");
          element.style.removeProperty("background");
          element.style.removeProperty("background-image");
        }

        if (property === "background-image") {
          element.style.removeProperty("background-image");
        }

        if (property === "color") {
          element.style.removeProperty("color");
        }
      });

      if (!element.getAttribute("style")?.trim()) {
        element.removeAttribute("style");
      }
    };

    const cleanFragment = (fragment: DocumentFragment) => {
      const cleanNode = (node: Node) => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const element = node as HTMLElement;
          removePropertiesFromElement(element);
          Array.from(element.childNodes).forEach(cleanNode);
        }
      };

      Array.from(fragment.childNodes).forEach(cleanNode);
    };

    const fragmentHasVisibleContent = (fragment: DocumentFragment) => {
      return Array.from(fragment.childNodes).some((node) => {
        if (node.nodeType === Node.TEXT_NODE) return Boolean(node.textContent);
        if (node.nodeType === Node.ELEMENT_NODE) return Boolean((node as HTMLElement).textContent || (node as HTMLElement).querySelector("img,br"));
        return true;
      });
    };

    const findNearestTargetStyledAncestor = (node: Node | null) => {
      let current: Node | null = node;

      if (current?.nodeType === Node.TEXT_NODE) current = current.parentNode;

      while (current && current !== editor) {
        if (current.nodeType === Node.ELEMENT_NODE && elementHasTargetStyle(current as HTMLElement)) {
          return current as HTMLElement;
        }
        current = current.parentNode;
      }

      return null;
    };

    if (!selectionBelongsToEditor(selection) || !selection || selection.rangeCount === 0) {
      setRichTextPicker(null);
      return;
    }

    const range = selection.getRangeAt(0);

    if (range.collapsed) {
      setRichTextPicker(null);
      return;
    }

    // If the selected text is only part of a highlighted/color span, do not
    // remove the style from the whole parent span. Split that parent into:
    // styled-before + clean-selected + styled-after.
    const startAncestor = findNearestTargetStyledAncestor(range.startContainer);
    const endAncestor = findNearestTargetStyledAncestor(range.endContainer);

    if (startAncestor && startAncestor === endAncestor && startAncestor.parentNode) {
      try {
        const ancestor = startAncestor;
        const beforeRange = document.createRange();
        beforeRange.setStart(ancestor, 0);
        beforeRange.setEnd(range.startContainer, range.startOffset);

        const selectedRange = range.cloneRange();

        const afterRange = document.createRange();
        afterRange.setStart(range.endContainer, range.endOffset);
        afterRange.setEnd(ancestor, ancestor.childNodes.length);

        const beforeFragment = beforeRange.cloneContents();
        const selectedFragment = selectedRange.cloneContents();
        const afterFragment = afterRange.cloneContents();
        cleanFragment(selectedFragment);

        const replacement = document.createDocumentFragment();
        const insertedSelectedNodes: Node[] = [];

        const appendStyledClone = (fragment: DocumentFragment) => {
          if (!fragmentHasVisibleContent(fragment)) return;
          const clone = ancestor.cloneNode(false) as HTMLElement;
          clone.appendChild(fragment);
          replacement.appendChild(clone);
        };

        appendStyledClone(beforeFragment);

        while (selectedFragment.firstChild) {
          const node = selectedFragment.firstChild;
          insertedSelectedNodes.push(node);
          replacement.appendChild(node);
        }

        appendStyledClone(afterFragment);

        ancestor.parentNode!.replaceChild(replacement, ancestor);

        const nextRange = document.createRange();
        if (insertedSelectedNodes.length) {
          nextRange.setStartBefore(insertedSelectedNodes[0]);
          nextRange.setEndAfter(insertedSelectedNodes[insertedSelectedNodes.length - 1]);
        } else {
          nextRange.selectNodeContents(editor);
          nextRange.collapse(false);
        }
        selection.removeAllRanges();
        selection.addRange(nextRange);
        savedEditorRangeRef.current = nextRange.cloneRange();

        syncEditorState();
        setRichTextPicker(null);
        return;
      } catch {
        // Fall through to the generic selected-fragment cleanup below.
      }
    }

    // Generic selected-only cleanup. This keeps the reset limited to the user's
    // selection instead of clearing all highlight/color in the composer.
    try {
      const selectedContent = range.extractContents();
      cleanFragment(selectedContent);
      const insertedNodes = Array.from(selectedContent.childNodes);
      range.insertNode(selectedContent);

      const nextRange = document.createRange();
      if (insertedNodes.length) {
        nextRange.setStartBefore(insertedNodes[0]);
        nextRange.setEndAfter(insertedNodes[insertedNodes.length - 1]);
        selection.removeAllRanges();
        selection.addRange(nextRange);
        savedEditorRangeRef.current = nextRange.cloneRange();
      } else {
        selection.removeAllRanges();
      }
    } catch {
      selection.removeAllRanges();
    }

    syncEditorState();
    setRichTextPicker(null);
  };

  const applyEditorTextColor = (color: string) => {
    applyInlineEditorStyle({ color });
    setRichTextPicker(null);
  };

  const applyEditorOverlayColor = (backgroundColor: string) => {
    applyInlineEditorStyle({ backgroundColor });
    setRichTextPicker(null);
  };

  const removeEditorTextColor = () => {
    removeInlineEditorStyle(["color"], { color: "inherit" });
  };

  const removeEditorOverlayColor = () => {
    removeInlineEditorStyle(["backgroundColor", "background", "backgroundImage"], { backgroundColor: "transparent" });
  };

  const applyEditorTextSize = (fontSize: string) => {
    applyInlineEditorStyle({ fontSize, lineHeight: "1.35" });
    setRichTextPicker(null);
  };

  const insertHtmlIntoEditor = (value: string) => {
    const editor = editorRef.current;
    if (phonePickerOpen && editor) {
      savedEditorRangeRef.current = insertHtmlAt(editor, savedEditorRangeRef.current, value);
      syncEditorState();
      return;
    }

    focusEditor();

    try {
      document.execCommand("insertHTML", false, value);
    } catch {
      if (editorRef.current) editorRef.current.innerHTML += value;
    }

    syncEditorState();
  };

  const insertTwemojiIntoEditor = (emoji: string) => {
    registerRecentEmoji(emoji);
    insertHtmlIntoEditor(buildTwemojiImgHtml(emoji, "twemoji-composer"));
  };

  const deleteInEditor = () => {
    const editor = editorRef.current;
    if (!editor) return;
    savedEditorRangeRef.current = deleteBefore(editor, savedEditorRangeRef.current);
    syncEditorState();
  };

  const showPicker = (tab: PickerTab | null) => {
    setRichTextToolbarMenuOpen(false);
    setRichTextPicker(null);
    setOpenPicker(tab);
  };
  const togglePicker = (tab: PickerTab) => showPicker(openPicker === tab ? null : tab);

  const lastPhonePickerTabRef = useRef<PickerTab>("emojis");
  const showPhonePicker = (tab: PickerTab) => {
    lastPhonePickerTabRef.current = tab;
    setStickerManagerOpen(false);
    showPicker(tab);
  };

  // One button changes between the keyboard and the picker, which takes its place.
  const keepPickerRef = useRef(() => {});
  const togglePhonePicker = () => {
    if (isRepeatedTap()) return;
    if (openPicker) {
      openKeyboard(() => restoreSavedEditorSelection() || focusEditor());
      return;
    }
    keepPickerRef.current();
    showPhonePicker(lastPhonePickerTabRef.current);
    (document.activeElement as HTMLElement | null)?.blur();
  };
  const closePickerForKeyboard = ({ relatedTarget }: React.FocusEvent) => {
    if (!phonePickerOpen) return;
    // Coming from the picker's search, the keyboard is up already.
    if (relatedTarget?.matches("input")) setOpenPicker(null);
    else keepPickerRef.current = afterKeyboardCame(() => setOpenPicker(null));
  };

  // While something is searched for in the picker, a tap on a button there or on Send must not take
  // the cursor away: the page would move under the finger, and the tap would miss.
  const keepPickerSearch = (event: React.MouseEvent) => {
    if (phonePickerOpen && !(event.target as Element).closest("input, .composer-copy")) event.preventDefault();
  };

  const setEditorContent = (html: string) => {
    if (editorRef.current) editorRef.current.innerHTML = html;
    setComposerHtml(html);
  };

  const clearEditor = () => {
    setEditorContent("");
    setEditingMessage(null);
    setComposerContext(null);
    setMessageActionStatus("");
    setAttachmentStatus("");
    // On a phone the picker stays, like the keyboard, for writing the next message.
    if (!phoneLayout) setOpenPicker(null);
    setRichTextPicker(null);
    setStickerManagerOpen(false);
    setNewStickerPackStatus("");
  };

  const openConversation = async (item: ChatListItem, options?: { keepLeftPanelMode?: boolean; suppressAutoScroll?: boolean }) => {
    // On a phone, opening a chat swaps the single visible pane. No effect on desktop.
    showChatPane();

    if (!options?.keepLeftPanelMode) {
      setLeftPanelMode("chats");
      setSuppressUnreadSeparatorConversationId(null);
    }

    const conversationId = item.conversation.id;
    const requestId = messageLoadRequestIdRef.current + 1;
    messageLoadRequestIdRef.current = requestId;
    const alreadyActive = activeConversationIdRef.current === conversationId;
    pendingActivityFocusRef.current = null;
    const cachedMessages = messageCacheRef.current[conversationId] || [];
    const cachedSeen = seenSummariesCache[conversationId];
    const hasCachedMessages = cachedMessages.length > 0;

    setNewChatOpen(false);
    markChatAsReadLocally(conversationId);
    activeConversationIdRef.current = conversationId;
    skipNextActiveConversationLoadRef.current = true;
    setActiveConversation(item.conversation);
    setActiveOtherUser(item.otherUser);
    setActiveMembers(item.members);
    setGroupEditOpen(false);
    setGroupNameDraft(item.conversation.title || "");
    setGroupEditStatus("");
    // Whoever only looked at the chat list finds their unsent text again.
    if (!alreadyActive) clearEditor();

    fetchReactions(conversationId);

    if (hasCachedMessages) {
      setMessageFlowLoading(false);
      if (cachedSeen) setSeenSummaries(cachedSeen);
      const separatorId = getUnreadSeparatorMessageId(cachedMessages, item.unreadCount || 0);
      setUnreadSeparatorMessageId(separatorId);
      setMessages(renderMessagesForConversation(conversationId, cachedMessages));

      if (!alreadyActive && !options?.suppressAutoScroll) {
        if (item.unreadCount > 0 && separatorId) {
          scrollConversationOnOpen(conversationId, cachedMessages, separatorId);
        } else {
          restoreConversationScroll(conversationId);
        }
      }

      // Refresh quietly in the background when there are unread messages, but never empty the flow.
      if (item.unreadCount > 0) {
        fetchMessages(conversationId).then(async (loadedMessages) => {
          const nextSeen = await fetchSeenSummaries(conversationId);
          if (messageLoadRequestIdRef.current !== requestId || activeConversationIdRef.current !== conversationId) return;

          const nextSeparatorId = getUnreadSeparatorMessageId(loadedMessages, item.unreadCount || 0);
          setUnreadSeparatorMessageId(nextSeparatorId);
          setSeenSummaries(nextSeen || {});
          setConversationMessages(conversationId, loadedMessages);
          if (!options?.suppressAutoScroll) {
            scrollConversationOnOpen(conversationId, loadedMessages, nextSeparatorId);
          }
        });
      }

      void markConversationAsSeen(conversationId);
      return;
    }

    setMessageFlowLoading(true);
    setMessages([]);
    setReactions([]);
    setSeenSummaries({});
    setUnreadSeparatorMessageId(null);
    messageRefs.current = {};

    const loadedMessages = await fetchMessages(conversationId);
    const separatorId = getUnreadSeparatorMessageId(loadedMessages, item.unreadCount || 0);
    const nextSeen = await fetchSeenSummaries(conversationId);

    if (messageLoadRequestIdRef.current === requestId && activeConversationIdRef.current === conversationId) {
      setUnreadSeparatorMessageId(separatorId);
      setSeenSummaries(nextSeen || {});
      setConversationMessages(conversationId, loadedMessages);
      setMessageFlowLoading(false);
      if (!options?.suppressAutoScroll) {
        scrollConversationOnOpen(conversationId, loadedMessages, separatorId);
      }
    }

    void markConversationAsSeen(conversationId);
  };

  // The private chat with this person, made now if there is none yet.
  const getDirectChat = async (contact: Profile) => {
    if (!session) return null;

    const directKey = makeDirectKey(session.user.id, contact.id);

    const { data: existing } = await supabase
      .from("conversations")
      .select("*")
      .eq("direct_key", directKey)
      .maybeSingle();

    let conversation = existing as Conversation | null;

    if (!conversation) {
      const { data: created, error: createError } = await supabase
        .from("conversations")
        .insert({
          title: contact.display_name || "Direct chat",
          type: "direct",
          is_public: false,
          direct_key: directKey,
        })
        .select()
        .single();

      if (createError) {
        console.error(createError);
        return null;
      }

      conversation = created as Conversation;
    }

    const { error: membersError } = await supabase
      .from("conversation_members")
      .upsert([
        { conversation_id: conversation.id, user_id: session.user.id },
        { conversation_id: conversation.id, user_id: contact.id },
      ]);

    if (membersError) {
      console.error(membersError);
      return null;
    }

    await fetchConversations();
    return conversation;
  };

  const startDirectChat = async (contact: Profile) => {
    setNewChatOpen(false);
    const conversation = await getDirectChat(contact);
    if (!conversation) return;

    // Not earlier, or a phone would show the chat that was open before.
    showChatPane();
    activeConversationIdRef.current = conversation.id;
    skipNextActiveConversationLoadRef.current = true;
    setActiveConversation(conversation);
    setActiveOtherUser(contact);
    setActiveMembers([contact]);
    setGroupEditOpen(false);
    setGroupNameDraft("");
    setGroupEditStatus("");
    clearEditor();

    const requestId = messageLoadRequestIdRef.current + 1;
    messageLoadRequestIdRef.current = requestId;
    const cachedMessages = messageCache[conversation.id] || [];
    setMessages(cachedMessages.length ? visibleMessagesForConversation(conversation.id) : []);
    setMessageFlowLoading(!cachedMessages.length);
    setReactions(reactionsCacheRef.current[conversation.id] || []);
    fetchReactions(conversation.id);
    const loadedMessages = cachedMessages.length ? cachedMessages : await fetchMessages(conversation.id);
    setUnreadSeparatorMessageId(null);
    const nextSeen = await fetchSeenSummaries(conversation.id);
    if (messageLoadRequestIdRef.current === requestId && activeConversationIdRef.current === conversation.id) {
      setSeenSummaries(nextSeen || {});
      setConversationMessages(conversation.id, loadedMessages);
      setMessageFlowLoading(false);
      scrollConversationOnOpen(conversation.id, loadedMessages);
    }
    void markConversationAsSeen(conversation.id);
  };

  // In "Edit profile" while that is open, which would cover half of it under the name.
  const profileStatus = profileNameSaving ? t("Saving name...") : avatarUploading ? t("Uploading avatar...") : profileNameStatus || avatarStatus;

  const startEditingProfileName = () => {
    setProfileNameDraft(currentProfile?.display_name || session?.user.email?.split("@")[0] || "User");
    setProfileNameStatus("");
    setAvatarStatus("");
    setProfileNameEditing(true);
    setOwnDetails(null);
    void loadContactDetails(currentUserId).then(setOwnDetails);
  };

  const cancelEditingProfileName = () => {
    setProfileNameDraft(currentProfile?.display_name || "");
    setProfileNameStatus("");
    setProfileNameEditing(false);
  };

  const saveProfileName = async () => {
    if (!session) return;

    const nextName = profileNameDraft.trim();

    if (!nextName) {
      setProfileNameStatus(t("Name cannot be empty."));
      return;
    }

    setProfileNameSaving(true);
    setProfileNameStatus("");

    const { data, error } = await supabase
      .from("profiles")
      .update({ display_name: nextName })
      .eq("id", session.user.id)
      .select()
      .single();

    if (error) {
      console.error(error);
      setProfileNameStatus(error.message);
      setProfileNameSaving(false);
      return;
    }

    const detailsError = ownDetails ? await saveContactDetails(session.user.id, ownDetails) : "";
    if (detailsError) {
      setProfileNameStatus(detailsError);
      setProfileNameSaving(false);
      return;
    }

    setCurrentProfile((data || null) as ProfileWithAvatar | null);
    setProfileNameDraft(((data as ProfileWithAvatar | null)?.display_name || nextName));
    setProfileNameEditing(false);
    setProfileNameStatus(t("Profile updated."));

    await fetchContacts();
    await fetchConversations();

    setProfileNameSaving(false);
  };

  const startEditingGroup = () => {
    if (!activeConversation || !activeIsGroup) return;

    setGroupNameDraft(activeConversation.title || "Group chat");
    setGroupEditStatus("");
    setGroupEditOpen(true);
  };

  const cancelEditingGroup = () => {
    setGroupNameDraft(activeConversation?.title || "");
    setGroupEditStatus("");
    setGroupEditOpen(false);
  };

  // Adds one of your contacts to the group you have open. Any member may do
  // this, which is what the members_insert policy already allows — so this
  // needs no schema change.
  const addMemberToGroup = async (contact: Profile) => {
    if (!session || !activeConversation || !activeIsGroup) return;
    if (groupAddBusyId) return;

    setGroupAddBusyId(contact.id);
    setGroupAddStatus("");

    const { error } = await supabase
      .from("conversation_members")
      .upsert(
        { conversation_id: activeConversation.id, user_id: contact.id },
        { onConflict: "conversation_id,user_id" }
      );

    setGroupAddBusyId("");

    if (error) {
      console.error("addMemberToGroup failed", error);
      setGroupAddStatus(error.message || t("Could not add {name}.", { name: contact.display_name || t("that person") }));
      return;
    }

    setGroupAddStatus(t("{name} added to the group.", { name: contact.display_name || t("Contact") }));

    // Show them in the member strip straight away, then reconcile.
    setActiveMembers((current) =>
      current.some((member) => member.id === contact.id) ? current : [...current, contact]
    );

    await fetchConversations();
  };

  const removeMemberFromGroup = async (member: Profile) => {
    if (!session || !activeConversation || !activeIsGroup) return;
    if (!isActiveGroupOwner || member.id === session.user.id) return;
    if (groupAddBusyId) return;

    if (!window.confirm(t("Remove {name} from the group?", { name: member.display_name || t("this person") }))) return;

    setGroupAddBusyId(member.id);
    setGroupAddStatus("");

    const { error } = await supabase
      .from("conversation_members")
      .delete()
      .eq("conversation_id", activeConversation.id)
      .eq("user_id", member.id);

    setGroupAddBusyId("");

    if (error) {
      console.error("removeMemberFromGroup failed", error);
      setGroupAddStatus(error.message || t("Could not remove that person."));
      return;
    }

    setGroupAddStatus(t("{name} removed from the group.", { name: member.display_name || t("Contact") }));
    setActiveMembers((current) => current.filter((item) => item.id !== member.id));

    await fetchConversations();
  };

  const saveGroupName = async () => {
    if (!session || !activeConversation || !activeIsGroup) return;

    const nextName = groupNameDraft.trim();

    if (!nextName) {
      setGroupEditStatus(t("Group name cannot be empty."));
      return;
    }

    setGroupEditSaving(true);
    setGroupEditStatus("");

    const { data, error } = await supabase
      .from("conversations")
      .update({ title: nextName })
      .eq("id", activeConversation.id)
      .select()
      .single();

    if (error) {
      console.error(error);
      setGroupEditStatus(error.message);
      setGroupEditSaving(false);
      return;
    }

    const updatedConversation = data as Conversation;
    setActiveConversation(updatedConversation);
    setGroupNameDraft(updatedConversation.title || nextName);
    setGroupEditStatus(t("Group name updated."));
    setGroupEditOpen(false);

    await fetchConversations();

    setGroupEditSaving(false);
  };

  const resetActiveConversationAfterGroupChange = async () => {
    showListPane();
    activeConversationIdRef.current = null;
    setActiveConversation(null);
    setActiveOtherUser(null);
    setActiveMembers([]);
    setMessages([]);
    setReactions([]);
    setSeenSummaries({});
    setGroupEditOpen(false);
    setGroupEditStatus("");
    clearEditor();
    await fetchConversations();
  };

  const leaveGroupChat = async () => {
    if (!session || !activeConversation || !activeIsGroup) return;

    if (isActiveGroupOwner) {
      setGroupEditStatus(t("You are the group owner. Delete the group instead of leaving it."));
      return;
    }

    const confirmed = window.confirm(t('Leave "{name}"?', { name: activeConversation.title || t("this group") }));
    if (!confirmed) return;

    setGroupEditSaving(true);
    setGroupEditStatus("");

    const { error } = await supabase
      .from("conversation_members")
      .delete()
      .eq("conversation_id", activeConversation.id)
      .eq("user_id", session.user.id);

    if (error) {
      console.error(error);
      setGroupEditStatus(error.message || t("Could not leave this group."));
      setGroupEditSaving(false);
      return;
    }

    setGroupEditSaving(false);
    await resetActiveConversationAfterGroupChange();
  };

  const deleteGroupChat = async () => {
    if (!session || !activeConversation || !activeIsGroup) return;

    if (!activeGroupHasOwner) {
      setGroupEditStatus(t("This group has no owner saved yet. Please add owner_id in Supabase for old groups."));
      return;
    }

    if (!isActiveGroupOwner) {
      setGroupEditStatus(t("Only the group owner can delete this group."));
      return;
    }

    const confirmed = window.confirm(t('Delete "{name}" for everyone? This cannot be undone.', { name: activeConversation.title || t("this group") }));
    if (!confirmed) return;

    setGroupEditSaving(true);
    setGroupEditStatus("");

    const conversationId = activeConversation.id;

    const { data: groupMessages, error: messageListError } = await supabase
      .from("messages")
      .select("id")
      .eq("conversation_id", conversationId);

    if (messageListError) {
      console.error(messageListError);
      setGroupEditStatus(messageListError.message || t("Could not prepare group deletion."));
      setGroupEditSaving(false);
      return;
    }

    const messageIds = ((groupMessages || []) as Array<{ id: string }>).map((message) => message.id);

    if (messageIds.length) {
      const { error: reactionDeleteError } = await supabase.from("reactions").delete().in("message_id", messageIds);
      if (reactionDeleteError) console.warn("Could not delete reactions before group deletion", reactionDeleteError);

      const { error: readDeleteError } = await supabase.from("message_reads").delete().in("message_id", messageIds);
      if (readDeleteError) console.warn("Could not delete read receipts before group deletion", readDeleteError);
    }

    const { error: messagesDeleteError } = await supabase
      .from("messages")
      .delete()
      .eq("conversation_id", conversationId);

    if (messagesDeleteError) {
      console.error(messagesDeleteError);
      setGroupEditStatus(messagesDeleteError.message || t("Could not delete group messages."));
      setGroupEditSaving(false);
      return;
    }

    const { error: membersDeleteError } = await supabase
      .from("conversation_members")
      .delete()
      .eq("conversation_id", conversationId);

    if (membersDeleteError) {
      console.error(membersDeleteError);
      setGroupEditStatus(membersDeleteError.message || t("Could not delete group members."));
      setGroupEditSaving(false);
      return;
    }

    const { error: groupDeleteError } = await supabase
      .from("conversations")
      .delete()
      .eq("id", conversationId)
      .eq("owner_id", session.user.id);

    if (groupDeleteError) {
      console.error(groupDeleteError);
      setGroupEditStatus(groupDeleteError.message || t("Could not delete this group."));
      setGroupEditSaving(false);
      return;
    }

    setGroupEditSaving(false);
    await resetActiveConversationAfterGroupChange();
  };

  const handleGroupAvatarFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!session || !activeConversation || !activeIsGroup) return;

    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setGroupEditStatus(t("Please choose an image file."));
      event.target.value = "";
      return;
    }

    setGroupAvatarUploading(true);
    setGroupEditStatus("");

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const filePath = `${session.user.id}/groups/${activeConversation.id}-${Date.now()}-${safeName}`;

    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(filePath, await shrinkImage(file, PROFILE_PICTURE), {
        cacheControl: "3600",
        upsert: true,
      });

    if (uploadError) {
      console.error(uploadError);
      setGroupEditStatus(uploadError.message);
      setGroupAvatarUploading(false);
      event.target.value = "";
      return;
    }

    const { data: publicUrlData } = supabase.storage
      .from("avatars")
      .getPublicUrl(filePath);

    const avatarUrl = publicUrlData.publicUrl;

    const { data, error: updateError } = await supabase
      .from("conversations")
      .update({ avatar_url: avatarUrl })
      .eq("id", activeConversation.id)
      .select()
      .single();

    if (updateError) {
      console.error(updateError);
      setGroupEditStatus(updateError.message);
      setGroupAvatarUploading(false);
      event.target.value = "";
      return;
    }

    setActiveConversation(data as Conversation);
    setGroupEditStatus(t("Group avatar updated."));

    await fetchConversations();

    setGroupAvatarUploading(false);
    event.target.value = "";
  };

  const handleAvatarFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!session) return;

    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setAvatarStatus(t("Please choose an image file."));
      event.target.value = "";
      return;
    }

    setAvatarUploading(true);
    setAvatarStatus("");

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const filePath = `${session.user.id}/${Date.now()}-${safeName}`;

    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(filePath, await shrinkImage(file, PROFILE_PICTURE), {
        cacheControl: "3600",
        upsert: true,
      });

    if (uploadError) {
      console.error(uploadError);
      setAvatarStatus(uploadError.message);
      setAvatarUploading(false);
      event.target.value = "";
      return;
    }

    const { data: publicUrlData } = supabase.storage
      .from("avatars")
      .getPublicUrl(filePath);

    const avatarUrl = publicUrlData.publicUrl;

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ avatar_url: avatarUrl })
      .eq("id", session.user.id);

    if (updateError) {
      console.error(updateError);
      setAvatarStatus(updateError.message);
      setAvatarUploading(false);
      event.target.value = "";
      return;
    }

    setCurrentProfile((prev) => prev ? { ...prev, avatar_url: avatarUrl } : prev);
    setAvatarStatus(t("Avatar updated."));

    await fetchContacts();
    await fetchConversations();

    setAvatarUploading(false);
    event.target.value = "";
  };

  const toggleGroupMember = (contactId: string) => {
    setSelectedGroupMemberIds((prev) =>
      prev.includes(contactId)
        ? prev.filter((id) => id !== contactId)
        : [...prev, contactId]
    );
  };

  const createGroupChat = async () => {
    if (!session) return;

    const title = groupTitle.trim();
    if (!title) {
      setGroupStatus(t("Please enter a group name."));
      return;
    }

    if (selectedGroupMemberIds.length < 1) {
      setGroupStatus(t("Please select at least one member."));
      return;
    }

    setGroupStatus("");

    const { data: conversation, error: createError } = await supabase
      .from("conversations")
      .insert({
        title,
        type: "group",
        is_public: false,
        direct_key: null,
        owner_id: session.user.id,
      } as Record<string, unknown>)
      .select()
      .single();

    if (createError || !conversation) {
      console.error(createError);
      setGroupStatus(createError?.message || t("Could not create group."));
      return;
    }

    const uniqueMemberIds = Array.from(new Set([session.user.id, ...selectedGroupMemberIds]));

    const { error: membersError } = await supabase
      .from("conversation_members")
      .insert(
        uniqueMemberIds.map((userId) => ({
          conversation_id: conversation.id,
          user_id: userId,
        }))
      );

    if (membersError) {
      console.error(membersError);
      setGroupStatus(membersError.message);
      return;
    }

    const selectedMembers = contacts.filter((contact) => selectedGroupMemberIds.includes(contact.id));

    setGroupTitle("");
    setSelectedGroupMemberIds([]);
    setGroupComposerOpen(false);
    setGroupStatus("");
    setGroupNameDraft((conversation as Conversation).title || title);
    setGroupEditOpen(false);
    setGroupEditStatus("");
    clearEditor();

    await fetchConversations();

    const targetConversation: ChatListItem = {
      conversation: conversation as Conversation,
      otherUser: null,
      members: selectedMembers,
      lastMessage: null,
      displayName: (conversation as Conversation).title || title,
      memberCount: selectedMembers.length + 1,
      avatar: initials((conversation as Conversation).title || title),
      avatarUrl: getConversationAvatarUrl(conversation as Conversation),
      isGroup: true,
      unreadCount: 0,
    };

    await openConversation(targetConversation);
  };

  const openAttachmentPicker = () => {
    attachmentInputRef.current?.click();
  };

  const resetAttachmentDragState = () => {
    attachmentDragDepthRef.current = 0;
    setIsAttachmentDragOver(false);
  };

  const handleAttachmentDragEnter = (event: React.DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    attachmentDragDepthRef.current += 1;
    setIsAttachmentDragOver(true);
  };

  const handleAttachmentDragOver = (event: React.DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
    setIsAttachmentDragOver(true);
  };

  const handleAttachmentDragLeave = (event: React.DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    attachmentDragDepthRef.current = Math.max(0, attachmentDragDepthRef.current - 1);
    if (attachmentDragDepthRef.current === 0) {
      setIsAttachmentDragOver(false);
    }
  };

  const revokePendingPreview = (item: PendingUpload) => {
    if (item.previewUrl?.startsWith("blob:")) {
      URL.revokeObjectURL(item.previewUrl);
    }
  };

  const removePendingUpload = (pendingId: string) => {
    setPendingUploads((current) => {
      const target = current.find((item) => item.id === pendingId);
      if (target) {
        revokePendingPreview(target);
      }
      return current.filter((item) => item.id !== pendingId);
    });
  };

  const updatePendingUpload = (pendingId: string, patch: Partial<PendingUpload>) => {
    setPendingUploads((current) => current.map((item) => (item.id === pendingId ? { ...item, ...patch } : item)));
  };

  const isPlayableVideo = (file: File) => attachmentKind(file.name) === "video" && file.size <= MAX_ATTACHMENT_SIZE_BYTES;

  const previewOfVideoFile = async (file: File) => {
    const url = URL.createObjectURL(file);
    try {
      return await takeVideoPreview(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  /** The preview lies beside its video. Without it the video is sent all the same. */
  const uploadVideoPreview = async (preview: VideoPreview, videoPath: string) => {
    const path = videoPath.replace(/[^/]+$/, "preview.jpg");
    const { error } = await supabase.storage.from(CHAT_UPLOAD_BUCKET).upload(path, preview.picture, { cacheControl: "3600", upsert: false, contentType: "image/jpeg" });
    if (error) {
      console.warn("The preview could not be uploaded", error);
      return undefined;
    }
    return videoPreviewAttributes(preview, supabase.storage.from(CHAT_UPLOAD_BUCKET).getPublicUrl(path).data.publicUrl);
  };

  const sendFiles = async (incomingFiles: File[]) => {
    if (!activeConversation || !session) return;
    const files = incomingFiles.filter((file) => file.size > 0);
    if (!files.length) return;

    const conversationId = activeConversation.id;
    setAttachmentStatus("");
    resetAttachmentDragState();
    setOpenPicker(null);
    setStickerManagerOpen(false);

    const batch: PendingUpload[] = files.map((file) => ({
      id: crypto.randomUUID(),
      conversationId,
      fileName: file.name,
      fileType: file.type || "application/octet-stream",
      fileSize: file.size,
      previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
      status: "uploading",
    }));

    const videoPreviews = files.map((file) => (isPlayableVideo(file) ? previewOfVideoFile(file) : null));
    // The preview glides in, so it has to know its size. A slow video begins with the plain card.
    const inTime = new Promise<null>((done) => window.setTimeout(() => done(null), 1500));
    await Promise.all(videoPreviews.map(async (coming, i) => {
      const preview = coming && (await Promise.race([coming, inTime]));
      if (preview) Object.assign(batch[i], { previewUrl: URL.createObjectURL(preview.picture), previewSize: shownSize(preview.width, preview.height) });
    }));
    await picturesLoaded(batch.map((pending) => (pending.previewUrl ? `<img src="${pending.previewUrl}">` : "")));
    setPendingUploads((current) => [...current, ...batch]);

    let sentCount = 0;
    const problems: string[] = [];

    for (let i = 0; i < files.length; i += 1) {
      const pending = batch[i];
      const file = await shrinkImage(files[i], CHAT_PHOTO);
      if (file !== files[i]) updatePendingUpload(pending.id, { fileSize: file.size });

      if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
        updatePendingUpload(pending.id, {
          status: "error",
          error: t("Too large. Max {size}.", { size: formatFileSize(MAX_ATTACHMENT_SIZE_BYTES) }),
        });
        problems.push(t("{file} is larger than {size}.", { file: file.name, size: formatFileSize(MAX_ATTACHMENT_SIZE_BYTES) }));
        continue;
      }

      const filePath = `${conversationId}/${session.user.id}/${Date.now()}-${crypto.randomUUID()}/${sanitizeStorageFileName(file.name)}`;
      const { error: uploadError } = await supabase.storage
        .from(CHAT_UPLOAD_BUCKET)
        .upload(filePath, file, {
          cacheControl: "3600",
          upsert: false,
          contentType: file.type || undefined,
        });

      if (uploadError) {
        console.error(uploadError);
        updatePendingUpload(pending.id, {
          status: "error",
          error: uploadError.message || t("Upload failed."),
        });
        problems.push(`${file.name}: ${uploadError.message}`);
        continue;
      }

      const { data: publicUrlData } = supabase.storage.from(CHAT_UPLOAD_BUCKET).getPublicUrl(filePath);
      const fileUrl = publicUrlData.publicUrl;
      updatePendingUpload(pending.id, { fileUrl });
      const videoPreview = await videoPreviews[i];
      const videoAttributes = videoPreview ? await uploadVideoPreview(videoPreview, filePath) : undefined;

      const { data: createdMessage, error: insertError } = await supabase
        .from("messages")
        .insert({
          conversation_id: conversationId,
          sender_id: session.user.id,
          body_text: buildAttachmentText(file.name),
          body_html: buildAttachmentHtml({
            fileUrl,
            fileName: file.name,
            fileType: file.type || "application/octet-stream",
            fileSize: file.size,
            videoAttributes,
          }),
        })
        .select("*, profiles!messages_sender_id_fkey(display_name, avatar_url)")
        .single();

      if (insertError) {
        console.error(insertError);
        updatePendingUpload(pending.id, {
          status: "error",
          error: insertError.message || t("Send failed."),
        });
        problems.push(`${file.name}: ${insertError.message}`);
        continue;
      }

      sentCount += 1;
      // The preview stays until the message can take its place.
      const message = createdMessage as unknown as MessageRow;
      await picturesLoaded([message.body_html || ""]);
      const preview = messagesScrollRef.current?.querySelector<HTMLElement>(`[data-upload="${pending.id}"] .message-copy`);
      if (preview) takeOffRef.current = { id: message.id, from: takeOff(preview) };
      removePendingUpload(pending.id);
      setConversationMessages(conversationId, [message]);
    }

    if (sentCount > 0) {
      await fetchMessages(conversationId);
      await fetchConversations();
      await fetchSeenSummaries(conversationId);
    }

    // What was sent shows in the chat. A line that says so would only push it up and down.
    if (problems.length) setAttachmentStatus(problems.join(" "));
  };

  const handleAttachmentDrop = async (event: React.DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const files = Array.from(event.dataTransfer.files || []);
    resetAttachmentDragState();
    await sendFiles(files);
  };

  const handleAttachmentInputChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    await sendFiles(files);
    event.target.value = "";
  };


  const loadScreenshotImage = async (source: string) => {
    return new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(t("Could not load screenshot image.")));
      img.src = source;
    });
  };

  const normalizeScreenshotRect = (startX: number, startY: number, endX: number, endY: number): ScreenshotRect => ({
    x: Math.min(startX, endX),
    y: Math.min(startY, endY),
    width: Math.abs(endX - startX),
    height: Math.abs(endY - startY),
  });

  const drawScreenshotSelectionOverlay = (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, rect: ScreenshotRect) => {
    if (rect.width <= 2 || rect.height <= 2) return;

    ctx.save();
    ctx.fillStyle = "rgba(15,23,42,0.38)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.clearRect(rect.x, rect.y, rect.width, rect.height);
    ctx.strokeStyle = "#fb923c";
    ctx.lineWidth = Math.max(2, Math.round(Math.min(canvas.width, canvas.height) * 0.002));
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(rect.x + 1, rect.y + 1, rect.width - 2, rect.height - 2);
    ctx.fillStyle = "rgba(251,146,60,0.95)";
    ctx.fillRect(rect.x, Math.max(0, rect.y - 30), 146, 24);
    ctx.font = "700 14px Lato, Arial, sans-serif";
    ctx.fillStyle = "white";
    ctx.fillText(`${Math.round(rect.width)} × ${Math.round(rect.height)}`, rect.x + 10, Math.max(18, rect.y - 13));
    ctx.restore();
  };

  const drawScreenshotArrow = (ctx: CanvasRenderingContext2D, fromX: number, fromY: number, toX: number, toY: number, color: string, width: number) => {
    const angle = Math.atan2(toY - fromY, toX - fromX);
    const headLength = Math.max(18, width * 5);

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.lineTo(toX, toY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(toX, toY);
    ctx.lineTo(toX - headLength * Math.cos(angle - Math.PI / 6), toY - headLength * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(toX - headLength * Math.cos(angle + Math.PI / 6), toY - headLength * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const rememberScreenshotHistory = (dataUrl?: string) => {
    const current = dataUrl || screenshotCanvasRef.current?.toDataURL("image/png") || screenshotImage;
    if (!current) return;
    setScreenshotHistory((history) => [...history.slice(-17), current]);
  };

  const renderScreenshotCanvas = async (source = screenshotImage, crop?: ScreenshotRect | null) => {
    const canvas = screenshotCanvasRef.current;
    if (!canvas || !source) return;

    const image = await loadScreenshotImage(source);
    canvas.width = Math.max(1, image.width);
    canvas.height = Math.max(1, image.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

    if (crop && crop.width > 6 && crop.height > 6) {
      drawScreenshotSelectionOverlay(ctx, canvas, crop);
    }
  };

  useEffect(() => {
    if (!screenshotEditorOpen || !screenshotImage) return;
    void renderScreenshotCanvas();
  }, [screenshotEditorOpen, screenshotImage]);

  const waitForNextPaint = () =>
    new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
    });

  const captureAppDomSnapshotDataUrl = async () => {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const scale = Math.max(1, window.devicePixelRatio || 1);
    const clone = document.documentElement.cloneNode(true) as HTMLElement;

    clone.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
    clone.querySelectorAll("script, .screenshot-window-snipper, .screenshot-editor-canvas").forEach((node) => node.remove());

    const clonedBody = clone.querySelector("body") as HTMLElement | null;
    if (clonedBody) {
      clonedBody.style.margin = "0";
      clonedBody.style.width = `${width}px`;
      clonedBody.style.height = `${height}px`;
      clonedBody.style.overflow = "hidden";
      clonedBody.style.background = getComputedStyle(document.body).background || "#ffffff";
    }

    const clonedRoot = clone.querySelector("#root") as HTMLElement | null;
    if (clonedRoot) {
      clonedRoot.style.width = `${width}px`;
      clonedRoot.style.height = `${height}px`;
      clonedRoot.style.overflow = "hidden";
    }

    const serialized = new XMLSerializer().serializeToString(clone);
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
      <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <foreignObject width="100%" height="100%">${serialized}</foreignObject>
      </svg>`;
    const blobUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));

    try {
      const image = await loadScreenshotImage(blobUrl);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error(t("Could not prepare app-window screenshot."));
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.scale(scale, scale);
      ctx.drawImage(image, 0, 0, width, height);
      return canvas.toDataURL("image/png");
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  };

  const captureScreenFallbackDataUrl = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error(t("Screenshot capture is not available in this environment."));
    }

    setScreenshotStatus(t("Choose the Elelany window if the system asks for screen permission."));
    let stream: MediaStream | null = null;

    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          displaySurface: "window",
          width: { ideal: Math.round(window.innerWidth * Math.max(1, window.devicePixelRatio || 1)) },
          height: { ideal: Math.round(window.innerHeight * Math.max(1, window.devicePixelRatio || 1)) },
        } as MediaTrackConstraints,
        audio: false,
      });
      const video = document.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      await video.play();

      await new Promise<void>((resolve) => {
        if (video.videoWidth && video.videoHeight) {
          resolve();
          return;
        }
        video.onloadedmetadata = () => resolve();
      });
      await new Promise<void>((resolve) => window.setTimeout(resolve, 140));

      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || Math.round(window.innerWidth * Math.max(1, window.devicePixelRatio || 1));
      canvas.height = video.videoHeight || Math.round(window.innerHeight * Math.max(1, window.devicePixelRatio || 1));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error(t("Could not prepare screenshot canvas."));
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png");
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
    }
  };

  const captureWholeScreenDataUrl = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error(t("Full-screen screenshot capture is not available in this environment."));
    }

    setScreenshotStatus(t("Choose Entire Screen to snip outside the Elelany window."));
    let stream: MediaStream | null = null;

    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          displaySurface: "monitor",
          logicalSurface: true,
          width: { ideal: Math.round(window.screen.width * Math.max(1, window.devicePixelRatio || 1)) },
          height: { ideal: Math.round(window.screen.height * Math.max(1, window.devicePixelRatio || 1)) },
          frameRate: { ideal: 1, max: 5 },
        } as MediaTrackConstraints,
        audio: false,
      });

      const video = document.createElement("video");
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();

      await new Promise<void>((resolve) => {
        if (video.videoWidth && video.videoHeight) {
          resolve();
          return;
        }
        video.onloadedmetadata = () => resolve();
      });
      await new Promise<void>((resolve) => window.setTimeout(resolve, 160));

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, video.videoWidth || Math.round(window.screen.width * Math.max(1, window.devicePixelRatio || 1)));
      canvas.height = Math.max(1, video.videoHeight || Math.round(window.screen.height * Math.max(1, window.devicePixelRatio || 1)));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error(t("Could not prepare full-screen screenshot canvas."));
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png");
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
    }
  };
  void captureWholeScreenDataUrl;

  const captureVisibleWindowDataUrl = async () => {
    const electronWindow = window as unknown as {
      elelany?: { captureWindow?: () => Promise<string | { dataUrl?: string }> };
      electronAPI?: { captureWindow?: () => Promise<string | { dataUrl?: string }>; captureCurrentWindow?: () => Promise<string | { dataUrl?: string }> };
    };

    const nativeCapture = electronWindow.elelany?.captureWindow || electronWindow.electronAPI?.captureWindow || electronWindow.electronAPI?.captureCurrentWindow;
    if (nativeCapture) {
      const result = await nativeCapture();
      const dataUrl = typeof result === "string" ? result : result?.dataUrl;
      if (dataUrl?.startsWith("data:image/")) return dataUrl;
    }

    try {
      return await captureAppDomSnapshotDataUrl();
    } catch (error) {
      console.warn("App-window DOM screenshot failed; falling back to screen capture.", error);
      return captureScreenFallbackDataUrl();
    }
  };
  void captureVisibleWindowDataUrl;

  const cropScreenshotDataUrl = async (source: string, crop: ScreenshotRect, sourceCssWidth: number, sourceCssHeight: number) => {
    const image = await loadScreenshotImage(source);
    const scaleX = image.width / Math.max(1, sourceCssWidth);
    const scaleY = image.height / Math.max(1, sourceCssHeight);
    const sourceX = Math.max(0, Math.round(crop.x * scaleX));
    const sourceY = Math.max(0, Math.round(crop.y * scaleY));
    const sourceWidth = Math.max(1, Math.round(crop.width * scaleX));
    const sourceHeight = Math.max(1, Math.round(crop.height * scaleY));

    const outputCanvas = document.createElement("canvas");
    outputCanvas.width = Math.min(sourceWidth, Math.max(1, image.width - sourceX));
    outputCanvas.height = Math.min(sourceHeight, Math.max(1, image.height - sourceY));
    const outputCtx = outputCanvas.getContext("2d");
    if (!outputCtx) throw new Error(t("Could not crop screenshot."));
    outputCtx.imageSmoothingEnabled = true;
    outputCtx.imageSmoothingQuality = "high";
    outputCtx.drawImage(image, sourceX, sourceY, outputCanvas.width, outputCanvas.height, 0, 0, outputCanvas.width, outputCanvas.height);
    return outputCanvas.toDataURL("image/png");
  };

  const openScreenshotCapture = async () => {
    if (!activeConversation) {
      setMessageActionStatus(t("Select a chat first before adding a screenshot."));
      return;
    }

    setOpenPicker(null);
    setRichTextPicker(null);
    setScreenshotEditorOpen(false);
    setScreenshotImage("");
    setScreenshotBaseImage("");
    setScreenshotHistory([]);
    setScreenshotCrop(null);
    setScreenshotTool("pen");
    setScreenshotSnipRect(null);
    setScreenshotSnipSourceImage("");
    setScreenshotSnippingActive(false);
    editingPhotoRef.current = false;

    const nativeSnippingWindow = window as unknown as {
      elelany?: { startScreenSnip?: () => Promise<string | { dataUrl?: string } | null> };
      electronAPI?: { startScreenSnip?: () => Promise<string | { dataUrl?: string } | null> };
    };
    const nativeScreenSnip = nativeSnippingWindow.elelany?.startScreenSnip || nativeSnippingWindow.electronAPI?.startScreenSnip;

    if (!nativeScreenSnip) {
      try {
        setScreenshotStatus(t("Choose a screen or window, then drag-select the area to capture."));
        const fallbackImage = await captureWholeScreenDataUrl();
        setScreenshotSnipSourceImage(fallbackImage);
        setScreenshotSnipRect(null);
        setScreenshotSnippingActive(true);
        setScreenshotStatus(t("Drag to select the screenshot area."));
      } catch (error) {
        console.error(error);
        const message = error instanceof Error ? error.message : t("Screenshot capture could not start in this browser preview.");
        setScreenshotStatus("");
        setMessageActionStatus(message);
        window.setTimeout(() => setMessageActionStatus(""), 5200);
      }
      return;
    }

    try {
      setScreenshotStatus(t("Select any area of your screen. Press Esc to cancel."));
      const result = await nativeScreenSnip();
      const selectedImage = typeof result === "string" ? result : result?.dataUrl;

      if (!selectedImage?.startsWith("data:image/")) {
        setScreenshotStatus(t("Screenshot cancelled."));
        window.setTimeout(() => setScreenshotStatus(""), 2200);
        return;
      }

      setScreenshotImage(selectedImage);
      setScreenshotBaseImage(selectedImage);
      setScreenshotHistory([]);
      setScreenshotCrop(null);
      setScreenshotTool("pen");
      setScreenshotEditorOpen(true);
      setScreenshotStatus(t("Selected area captured. Use the Paint-style tools, then paste it into the composer."));
    } catch (error) {
      console.error(error);
      const message = error instanceof Error ? error.message : t("Could not start native screen snipping.");
      setScreenshotStatus("");
      setMessageActionStatus(message);
      window.setTimeout(() => setMessageActionStatus(""), 5200);
    }
  };

  const getScreenshotSnipPoint = (event: React.PointerEvent<HTMLElement>) => {
    const stage = screenshotSnipStageRef.current;
    const bounds = stage?.getBoundingClientRect();

    if (!bounds) {
      return { x: Math.min(Math.max(event.clientX, 0), window.innerWidth), y: Math.min(Math.max(event.clientY, 0), window.innerHeight) };
    }

    return {
      x: Math.min(Math.max(event.clientX - bounds.left, 0), bounds.width),
      y: Math.min(Math.max(event.clientY - bounds.top, 0), bounds.height),
    };
  };

  const finishScreenshotWindowSnip = async (selection: ScreenshotRect) => {
    if (selection.width < 10 || selection.height < 10) {
      setScreenshotSnipRect(null);
      setScreenshotStatus(t("Drag a larger area to take a screenshot."));
      return;
    }

    const stageBounds = screenshotSnipStageRef.current?.getBoundingClientRect();
    const sourceImage = screenshotSnipSourceImage;
    const sourceCssWidth = stageBounds?.width || window.innerWidth;
    const sourceCssHeight = stageBounds?.height || window.innerHeight;

    setScreenshotSnippingActive(false);
    setScreenshotSnipRect(null);
    setScreenshotSnipSourceImage("");
    setScreenshotStatus(t("Preparing selected screenshot area…"));
    await waitForNextPaint();

    try {
      if (!sourceImage) throw new Error(t("No screen image was captured. Try the screenshot button again."));
      const selectedImage = await cropScreenshotDataUrl(sourceImage, selection, sourceCssWidth, sourceCssHeight);
      setScreenshotImage(selectedImage);
      setScreenshotBaseImage(selectedImage);
      setScreenshotHistory([]);
      setScreenshotCrop(null);
      setScreenshotTool("pen");
      setScreenshotEditorOpen(true);
      setScreenshotStatus(t("Selected area captured. Use the Paint-style tools, then paste it into the composer."));
    } catch (error) {
      console.error(error);
      setScreenshotEditorOpen(false);
      const message = error instanceof Error ? error.message : t("Could not capture the selected area.");
      setMessageActionStatus(message);
      window.setTimeout(() => setMessageActionStatus(""), 3600);
    }
  };

  const handleScreenshotSnipPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!screenshotSnippingActive) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const point = getScreenshotSnipPoint(event);
    screenshotSnipPointerRef.current = { active: true, startX: point.x, startY: point.y };
    setScreenshotSnipRect({ x: point.x, y: point.y, width: 0, height: 0 });
  };

  const handleScreenshotSnipPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = screenshotSnipPointerRef.current;
    if (!screenshotSnippingActive || !state?.active) return;
    event.preventDefault();
    const point = getScreenshotSnipPoint(event);
    setScreenshotSnipRect(normalizeScreenshotRect(state.startX, state.startY, point.x, point.y));
  };

  const handleScreenshotSnipPointerUp = async (event: React.PointerEvent<HTMLDivElement>) => {
    const state = screenshotSnipPointerRef.current;
    if (!screenshotSnippingActive || !state?.active) return;
    event.preventDefault();
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    const point = getScreenshotSnipPoint(event);
    screenshotSnipPointerRef.current = null;
    await finishScreenshotWindowSnip(normalizeScreenshotRect(state.startX, state.startY, point.x, point.y));
  };

  const cancelScreenshotSnip = () => {
    screenshotSnipPointerRef.current = null;
    setScreenshotSnippingActive(false);
    setScreenshotSnipRect(null);
    setScreenshotSnipSourceImage("");
    setScreenshotStatus("");
  };

  useEffect(() => {
    if (!screenshotSnippingActive) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancelScreenshotSnip();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [screenshotSnippingActive]);

  const getScreenshotCanvasPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = screenshotCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.min(Math.max(((event.clientX - rect.left) / rect.width) * canvas.width, 0), canvas.width),
      y: Math.min(Math.max(((event.clientY - rect.top) / rect.height) * canvas.height, 0), canvas.height),
    };
  };

  const applyScreenshotCropFromRect = async (crop: ScreenshotRect, options: { makeBaseImage?: boolean; resetHistory?: boolean } = {}) => {
    const { makeBaseImage = true, resetHistory = true } = options;
    if (!screenshotImage || crop.width < 8 || crop.height < 8) {
      setScreenshotStatus(t("Drag with your mouse first to choose an area."));
      return;
    }

    const image = await loadScreenshotImage(screenshotImage);
    const canvas = screenshotCanvasRef.current;
    const scaleX = canvas ? image.width / canvas.width : 1;
    const scaleY = canvas ? image.height / canvas.height : 1;
    const sourceX = Math.max(0, Math.round(crop.x * scaleX));
    const sourceY = Math.max(0, Math.round(crop.y * scaleY));
    const sourceWidth = Math.max(1, Math.round(crop.width * scaleX));
    const sourceHeight = Math.max(1, Math.round(crop.height * scaleY));

    const outputCanvas = document.createElement("canvas");
    outputCanvas.width = sourceWidth;
    outputCanvas.height = sourceHeight;
    const outputCtx = outputCanvas.getContext("2d");
    if (!outputCtx) return;

    outputCtx.imageSmoothingEnabled = true;
    outputCtx.imageSmoothingQuality = "high";
    outputCtx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, sourceWidth, sourceHeight);

    const nextImage = outputCanvas.toDataURL("image/png");
    setScreenshotImage(nextImage);
    if (makeBaseImage) setScreenshotBaseImage(nextImage);
    if (resetHistory) setScreenshotHistory([]);
    setScreenshotCrop(null);
    setScreenshotTool("pen");
    setScreenshotStatus(t("Selected area is ready. Use the Paint-style tools, then paste it into the composer."));
  };

  const handleScreenshotPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!screenshotImage) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const canvas = screenshotCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    const point = getScreenshotCanvasPoint(event);

    if (!canvas || !ctx) return;

    if (screenshotTool === "text") {
      const text = window.prompt(t("Text to add on the screenshot:"));
      if (!text?.trim()) return;
      rememberScreenshotHistory(canvas.toDataURL("image/png"));
      ctx.save();
      ctx.font = `800 ${Math.max(18, screenshotBrushSize * 5)}px Lato, Arial, sans-serif`;
      ctx.lineWidth = Math.max(3, screenshotBrushSize);
      ctx.strokeStyle = "rgba(255,255,255,0.92)";
      ctx.fillStyle = screenshotPaintColor;
      ctx.strokeText(text.trim(), point.x, point.y);
      ctx.fillText(text.trim(), point.x, point.y);
      ctx.restore();
      setScreenshotImage(canvas.toDataURL("image/png"));
      setScreenshotStatus(t("Text added. You can keep editing or paste it into the composer."));
      return;
    }

    const shouldRemember = !["select", "crop"].includes(screenshotTool);
    if (shouldRemember) rememberScreenshotHistory(canvas.toDataURL("image/png"));

    screenshotPointerRef.current = {
      active: true,
      mode: screenshotTool,
      startX: point.x,
      startY: point.y,
      lastX: point.x,
      lastY: point.y,
      baseImageData: ctx.getImageData(0, 0, canvas.width, canvas.height),
    };

    if (screenshotTool === "select" || screenshotTool === "crop") {
      setScreenshotCrop({ x: point.x, y: point.y, width: 0, height: 0 });
    }
  };

  const handleScreenshotPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const state = screenshotPointerRef.current;
    const canvas = screenshotCanvasRef.current;
    if (!state?.active || !canvas) return;
    const point = getScreenshotCanvasPoint(event);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (state.mode === "select" || state.mode === "crop") {
      const nextCrop = normalizeScreenshotRect(state.startX, state.startY, point.x, point.y);
      setScreenshotCrop(nextCrop);
      if (state.baseImageData) ctx.putImageData(state.baseImageData, 0, 0);
      drawScreenshotSelectionOverlay(ctx, canvas, nextCrop);
      return;
    }

    if (["line", "rectangle", "arrow"].includes(state.mode)) {
      if (state.baseImageData) ctx.putImageData(state.baseImageData, 0, 0);
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = screenshotBrushSize;
      ctx.strokeStyle = screenshotPaintColor;

      if (state.mode === "line") {
        ctx.beginPath();
        ctx.moveTo(state.startX, state.startY);
        ctx.lineTo(point.x, point.y);
        ctx.stroke();
      }

      if (state.mode === "rectangle") {
        const rect = normalizeScreenshotRect(state.startX, state.startY, point.x, point.y);
        ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
      }

      ctx.restore();

      if (state.mode === "arrow") {
        drawScreenshotArrow(ctx, state.startX, state.startY, point.x, point.y, screenshotPaintColor, screenshotBrushSize);
      }

      return;
    }

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = state.mode === "highlight" ? Math.max(14, screenshotBrushSize * 4) : state.mode === "eraser" ? Math.max(14, screenshotBrushSize * 5) : screenshotBrushSize;
    ctx.strokeStyle = state.mode === "highlight" ? "rgba(251,191,36,0.5)" : state.mode === "eraser" ? "#ffffff" : screenshotPaintColor;
    ctx.beginPath();
    ctx.moveTo(state.lastX, state.lastY);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    ctx.restore();

    state.lastX = point.x;
    state.lastY = point.y;
  };

  const handleScreenshotPointerUp = async (event: React.PointerEvent<HTMLCanvasElement>) => {
    const state = screenshotPointerRef.current;
    const canvas = screenshotCanvasRef.current;
    if (!state?.active || !canvas) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    screenshotPointerRef.current = null;

    if (state.mode === "select") {
      const point = getScreenshotCanvasPoint(event);
      const finalCrop = normalizeScreenshotRect(state.startX, state.startY, point.x, point.y);
      await applyScreenshotCropFromRect(finalCrop, { makeBaseImage: true, resetHistory: true });
      return;
    }

    if (state.mode === "crop") {
      const point = getScreenshotCanvasPoint(event);
      const finalCrop = normalizeScreenshotRect(state.startX, state.startY, point.x, point.y);
      setScreenshotCrop(finalCrop);
      setScreenshotStatus(t("Crop area selected. Click Apply crop, or keep editing without applying it."));
      return;
    }

    setScreenshotImage(canvas.toDataURL("image/png"));
    setScreenshotStatus(t("Edit applied. You can keep editing or paste it into the composer."));
  };

  const applyScreenshotCrop = async () => {
    if (!screenshotCrop || screenshotCrop.width < 8 || screenshotCrop.height < 8) {
      setScreenshotStatus(t("Drag on the screenshot first to choose a crop area."));
      return;
    }

    rememberScreenshotHistory();
    await applyScreenshotCropFromRect(screenshotCrop, { makeBaseImage: false, resetHistory: false });
  };

  const undoScreenshotEdit = () => {
    setScreenshotHistory((history) => {
      const previous = history[history.length - 1];
      if (!previous) return history;
      setScreenshotImage(previous);
      setScreenshotStatus(t("Last edit undone."));
      return history.slice(0, -1);
    });
    setScreenshotCrop(null);
  };

  const clearScreenshotEdits = () => {
    if (!screenshotBaseImage) return;
    rememberScreenshotHistory();
    setScreenshotImage(screenshotBaseImage);
    setScreenshotCrop(null);
    setScreenshotStatus(t("Edits cleared. The selected screenshot area is back to its original state."));
  };

  const pasteScreenshotToComposer = () => {
    const canvas = screenshotCanvasRef.current;
    if (!canvas || !screenshotImage) return;
    // Photos stay JPEG: as PNG they would be many times larger.
    const isPhoto = editingPhotoRef.current;
    const dataUrl = isPhoto ? canvas.toDataURL("image/jpeg", 0.88) : canvas.toDataURL("image/png");
    const fileName = `${isPhoto ? "photo" : "screenshot"}-${new Date().toISOString().replace(/[:.]/g, "-")}.${isPhoto ? "jpg" : "png"}`;
    insertHtmlIntoEditor(buildScreenshotComposerHtml(dataUrl, fileName));
    setScreenshotEditorOpen(false);
    setScreenshotImage("");
    setScreenshotBaseImage("");
    setScreenshotHistory([]);
    setScreenshotCrop(null);
    setScreenshotStatus("");
    setAttachmentStatus(isPhoto ? t("Photo added to composer. Click Send when ready.") : t("Screenshot added to composer. Click Send when ready."));
    window.setTimeout(() => setAttachmentStatus(""), 2400);
  };

  const uploadComposerScreenshots = async (html: string, conversationId: string, userId: string) => {
    if (!html.includes("data-screenshot-composer")) return html;

    // A template is inert: nothing in it loads or runs while it is edited.
    const container = document.createElement("template");
    container.innerHTML = html;
    const screenshots = Array.from(container.content.querySelectorAll<HTMLImageElement>("img[data-screenshot-composer='true']"));

    for (const image of screenshots) {
      const src = image.getAttribute("src") || "";
      if (!src.startsWith("data:image/")) continue;
      const fileName = image.getAttribute("data-file-name") || `screenshot-${Date.now()}.png`;
      const response = await fetch(src);
      const blob = await response.blob();

      if (blob.size > MAX_ATTACHMENT_SIZE_BYTES) {
        throw new Error(t("Screenshot is larger than {size}.", { size: formatFileSize(MAX_ATTACHMENT_SIZE_BYTES) }));
      }

      const filePath = `${conversationId}/${userId}/${Date.now()}-${crypto.randomUUID()}/${sanitizeStorageFileName(fileName)}`;
      const { error: uploadError } = await supabase.storage
        .from(CHAT_UPLOAD_BUCKET)
        .upload(filePath, blob, {
          cacheControl: "3600",
          upsert: false,
          contentType: blob.type || "image/png",
        });

      if (uploadError) throw uploadError;
      const { data: publicUrlData } = supabase.storage.from(CHAT_UPLOAD_BUCKET).getPublicUrl(filePath);
      const wrapper = image.closest("[data-screenshot-composer-wrapper]");
      const attachmentHtml = buildAttachmentHtml({
        fileUrl: publicUrlData.publicUrl,
        fileName,
        fileType: blob.type || "image/png",
        fileSize: blob.size,
      });

      if (wrapper) {
        wrapper.outerHTML = attachmentHtml;
      } else {
        image.outerHTML = attachmentHtml;
      }
    }

    return container.innerHTML;
  };

  const sendMessage = async () => {
    if (!activeConversation || !session) return;

    const activeConversationId = activeConversation.id;
    let rawHtml = cleanComposerHtml(editorRef.current?.innerHTML || composerHtml);

    if (rawHtml.includes("data-screenshot-composer")) {
      try {
        setAttachmentStatus(t("Preparing screenshot..."));
        rawHtml = await uploadComposerScreenshots(rawHtml, activeConversationId, session.user.id);
        setAttachmentStatus("");
      } catch (error) {
        console.error(error);
        setAttachmentStatus(error instanceof Error ? error.message : t("Could not prepare screenshot."));
        return;
      }
    }

    const text = htmlToText(rawHtml).trim();
    const hasContent = hasMeaningfulComposerContent(rawHtml);
    const isPlainEmojiOnlyComposerMessage = !composerContext && isPlainEmojiOnlyText(text);
    const messageBodyHtml = hasContent
      ? isPlainEmojiOnlyComposerMessage
        ? buildPlainEmojiHtml(text)
        : rawHtml
      : "";
    const finalHtml = composerContext
      ? `${buildContextBannerHtml(composerContext)}${messageBodyHtml}`
      : messageBodyHtml;
    const fallbackText = composerContext
      ? `${composerContext.kind === "answer" ? "Answer" : "Quote"}: ${composerContext.senderName}\n${shortenText(composerContext.previewText, 180)}${text ? `\n\n${text}` : ""}`
      : rawHtml.includes("data-animated-emoji=")
        ? "Animated emoji"
        : rawHtml.includes("data-attachment=")
          ? "Attachment"
          : text;

    if (!hasContent && !composerContext) return;

    if (editingMessage) {
      if (!canEditSentMessage(editingMessage, session.user.id)) {
        setMessageActionStatus(t("Only your own text messages can be edited."));
        return;
      }

      const { error } = await supabase
        .from("messages")
        .update({
          body_text: fallbackText,
          body_html: finalHtml,
          edited_at: new Date().toISOString(),
        })
        .eq("id", editingMessage.id)
        .eq("sender_id", session.user.id);

      if (error) {
        console.error(error);
        setMessageActionStatus(error.message || t("Could not edit this message."));
        return;
      }

      clearEditor();
      setTypingStatus(false);
      lastTypingSentRef.current = 0;
      void fetchMessages(activeConversationId);
      void fetchConversations();
      void fetchSeenSummaries(activeConversationId);
      return;
    }

    const tempId = `temp-${crypto.randomUUID()}`;
    const optimisticMessage = {
      id: tempId,
      conversation_id: activeConversationId,
      sender_id: session.user.id,
      body_text: fallbackText,
      body_html: finalHtml,
      created_at: timeOfNewMessage(activeConversationId),
      edited_at: null,
      profiles: {
        display_name:
          currentProfile?.display_name ||
          session.user.user_metadata?.display_name ||
          session.user.email?.split("@")[0] ||
          "You",
        avatar_url: getAvatarUrl(currentProfile),
      },
      seen_at: null,
      is_local_pending: true,
      local_status: "sending",
      local_client_id: tempId,
    } as LocalPendingMessage;

    if (editorRef.current) takeOffRef.current = { id: tempId, from: takeOff(editorRef.current) };
    addPendingTextMessage(activeConversationId, optimisticMessage);
    setConversationMessages(activeConversationId, [optimisticMessage]);
    scrollToConversationBottom();

    clearEditor();
    setTypingStatus(false);
    lastTypingSentRef.current = 0;

    let createdMessage: MessageRow | null = null;
    let sendError: unknown = null;

    try {
      const { data, error } = await supabase
        .from("messages")
        .insert({
          conversation_id: activeConversationId,
          sender_id: session.user.id,
          body_text: fallbackText,
          body_html: finalHtml,
        })
        .select("*, profiles!messages_sender_id_fkey(display_name, avatar_url)")
        .single();

      if (error) sendError = error;
      else if (data) createdMessage = data as unknown as MessageRow;
    } catch (error) {
      sendError = error;
    }

    // If the HTTP response was lost after the database accepted the message, verify against
    // the sender's newest rows before showing a failure. There is no blind retry, so duplicates
    // cannot be created by a timed-out response.
    if (!createdMessage && sendError) {
      try {
        const { data: recentOwnMessages } = await supabase
          .from("messages")
          .select("*, profiles!messages_sender_id_fkey(display_name, avatar_url)")
          .eq("conversation_id", activeConversationId)
          .eq("sender_id", session.user.id)
          .order("created_at", { ascending: false })
          .limit(10);

        const optimisticCreatedAt = new Date(optimisticMessage.created_at).getTime();
        const matched = ((recentOwnMessages || []) as unknown as MessageRow[]).find((message) =>
          Math.abs(new Date(message.created_at).getTime() - optimisticCreatedAt) < 60_000 &&
          (message.body_text || "") === (optimisticMessage.body_text || "") &&
          (message.body_html || "") === (optimisticMessage.body_html || "")
        );

        if (matched) {
          createdMessage = matched;
          sendError = null;
        }
      } catch {
        // Keep the original error; the local failed message remains visible for the user.
      }
    }

    if (sendError || !createdMessage) {
      console.error(sendError);
      markLocalPendingMessageFailed(
        activeConversationId,
        tempId,
        (sendError as { message?: string } | null)?.message || t("Could not send this message.")
      );
      return;
    }

    const nextMessage = createdMessage;
    removePendingTextMessage(activeConversationId, tempId);
    removeLocalPendingFromMessageCache(activeConversationId, tempId);

    const confirmedMessage = ({
      ...(nextMessage as MessageRow),
      local_client_id: tempId,
      is_local_pending: false,
    } as MessageRow & { local_client_id?: string; is_local_pending?: boolean });

    setConversationMessages(activeConversationId, [confirmedMessage]);

    if (activeConversationIdRef.current === activeConversationId) {
      window.setTimeout(() => {
        if (activeConversationIdRef.current === activeConversationId) scrollToConversationBottom("smooth");
      }, 30);
    }

    void fetchSeenSummaries(activeConversationId);
    void fetchConversations();
  };

  const startEditingMessage = (message: MessageRow) => {
    if (!session || !canEditSentMessage(message, session.user.id)) {
      setMessageActionStatus(t("Only your own text messages can be edited."));
      return;
    }

    setEditingMessage(message);
    setComposerContext(null);
    setMessageActionStatus("");
    setOpenPicker(null);
    setStickerManagerOpen(false);
    setEditorContent(safeMessageHtml(message.body_html || textToHtml(message.body_text)));

    window.setTimeout(() => openKeyboard(focusEditor), 0);
  };

  const deleteMessage = async (message: MessageRow) => {
    if (!activeConversation || !session) return;

    if (!canDeleteSentMessage(message, session.user.id)) {
      setMessageActionStatus(t("Messages can only be deleted within {count} minutes.", { count: Math.round(DELETE_MESSAGE_WINDOW_MS / 60000) }));
      return;
    }

    const confirmed = window.confirm(t("Delete this message for everyone?"));
    if (!confirmed) return;

    const conversationId = activeConversation.id;

    // messages has ON DELETE CASCADE for reactions and message_reads, so deleting
    // the message is enough. .select() returns the deleted rows, which lets us
    // tell a real deletion from an RLS no-op (0 rows, no error).
    const { data: deletedRows, error } = await supabase
      .from("messages")
      .delete()
      .eq("id", message.id)
      .eq("sender_id", session.user.id)
      .select();

    if (error) {
      console.error(error);
      setMessageActionStatus(error.message || t("Could not delete this message."));
      return;
    }

    if (!deletedRows || deletedRows.length === 0) {
      setMessageActionStatus(t("This message could not be deleted."));
      window.setTimeout(() => setMessageActionStatus(""), 2600);
      return;
    }

    if (editingMessage?.id === message.id) {
      clearEditor();
    }

    // Remove it from our own view now (a plain refetch would merge it back from
    // the cache), and tell everyone else over the channel so their copy goes too.
    purgeMessageLocally(conversationId, String(message.id));
    directChannelRef.current?.send({
      type: "broadcast",
      event: "message-deleted",
      payload: { id: String(message.id) },
    });

    setMessageActionStatus("");
    await fetchConversations();
    await fetchReactions();
    await fetchSeenSummaries(conversationId);
  };

  const toggleFavoriteSticker = (stickerId: string) => {
    setFavoriteStickerIds((current) =>
      current.includes(stickerId) ? current.filter((id) => id !== stickerId) : [stickerId, ...current].slice(0, 40)
    );
  };

  const registerRecentSticker = (stickerId: string) => {
    setRecentStickerIds((current) => [stickerId, ...current.filter((id) => id !== stickerId)].slice(0, 24));
  };

  const handleStickerPackFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []).filter((file) => file.type.startsWith("image/"));
    setNewStickerPackFiles(files);
    setNewStickerPackStatus(files.length ? t("{count} sticker file(s) selected.", { count: files.length }) : t("No sticker images selected."));
  };

  const saveNewStickerPack = async () => {
    const packName = newStickerPackName.trim();
    if (!packName) {
      setNewStickerPackStatus(t("Please enter a pack name."));
      return;
    }

    if (!newStickerPackFiles.length) {
      setNewStickerPackStatus(t("Please select sticker image files."));
      return;
    }

    try {
      const packId = `pack-${Date.now()}`;
      const stickers: CustomSticker[] = await Promise.all(
        newStickerPackFiles.map(
          (file, index) =>
            new Promise<CustomSticker>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () =>
                resolve({
                  id: `${packId}-${index}-${file.name.replace(/[^a-zA-Z0-9_-]/g, "-")}`,
                  label: file.name.replace(/\.[^.]+$/, "").slice(0, 40) || `Sticker ${index + 1}`,
                  src: String(reader.result || ""),
                  packId,
                  packName,
                  accent: DEFAULT_STICKER_THEME.accent,
                  bg: DEFAULT_STICKER_THEME.bg,
                });
              reader.onerror = () => reject(new Error(t("Could not read {file}", { file: file.name })));
              reader.readAsDataURL(file);
            })
        )
      );

      const nextPack: StickerPack = { id: packId, name: packName, stickers };
      setCustomStickerPacks((current) => [...current, nextPack]);
      setActiveStickerPackId(packId);
      setNewStickerPackName("");
      setNewStickerPackFiles([]);
      if (stickerPackInputRef.current) stickerPackInputRef.current.value = "";
      setNewStickerPackStatus(t('Sticker pack "{name}" created.', { name: packName }));
    } catch (error) {
      setNewStickerPackStatus(error instanceof Error ? error.message : t("Could not create sticker pack."));
    }
  };

  const deleteStickerPack = (packId: string) => {
    const pack = customStickerPacks.find((item) => item.id === packId);
    if (!pack) return;

    const stickerIds = new Set(pack.stickers.map((sticker) => sticker.id));
    setCustomStickerPacks((current) => current.filter((item) => item.id !== packId));
    setFavoriteStickerIds((current) => current.filter((id) => !stickerIds.has(id)));
    setRecentStickerIds((current) => current.filter((id) => !stickerIds.has(id)));
    setActiveStickerPackId("builtin");
  };

  const sendSticker = async (sticker: AnySticker) => {
    if (!activeConversation || !session) return;

    const activeConversationId = activeConversation.id;
    const stickerText = buildStickerText(sticker);
    const stickerHtml = buildStickerHtml(sticker);
    const tempId = `temp-sticker-${Date.now()}`;
    const optimisticMessage = {
      id: tempId,
      conversation_id: activeConversationId,
      sender_id: session.user.id,
      body_text: stickerText,
      body_html: stickerHtml,
      created_at: timeOfNewMessage(activeConversationId),
      edited_at: null,
      profiles: {
        display_name:
          currentProfile?.display_name ||
          session.user.user_metadata?.display_name ||
          session.user.email?.split("@")[0] ||
          "You",
        avatar_url: getAvatarUrl(currentProfile),
      },
      seen_at: null,
      is_local_pending: true,
      local_status: "sending",
      local_client_id: tempId,
    } as LocalPendingMessage;

    addPendingTextMessage(activeConversationId, optimisticMessage);

    // Reliability rule: the sender must see their own outgoing message immediately,
    // and it must remain visible even if the chat list refreshes while the insert is in flight.
    setMessageCache((current) => {
      const cleaned = (current[activeConversationId] || []).filter(
        (message) =>
          String(message.id) !== String(tempId) &&
          String((message as MessageRow & { local_client_id?: string }).local_client_id || "") !== String(tempId)
      );
      return { ...current, [activeConversationId]: mergeMessages(cleaned, [optimisticMessage]) };
    });

    if (activeConversationIdRef.current === activeConversationId) {
      setMessages((current) => {
        const cleaned = current.filter(
          (message) =>
            String(message.id) !== String(tempId) &&
            String((message as MessageRow & { local_client_id?: string }).local_client_id || "") !== String(tempId)
        );
        return mergeMessages(cleaned, [optimisticMessage]);
      });
    }

    scrollToConversationBottom("smooth");

    registerRecentSticker(sticker.id);
    if (!phoneLayout) setOpenPicker(null);
    setStickerManagerOpen(false);
    setTypingStatus(false);
    lastTypingSentRef.current = 0;

    const { data: createdMessage, error } = await supabase
      .from("messages")
      .insert({
        conversation_id: activeConversationId,
        sender_id: session.user.id,
        body_text: stickerText,
        body_html: stickerHtml,
      })
      .select("*, profiles!messages_sender_id_fkey(display_name, avatar_url)")
      .single();

    if (error) {
      console.error(error);
      markLocalPendingMessageFailed(activeConversationId, tempId, error.message || t("Could not send this sticker."));
      return;
    }

    const nextMessage = createdMessage as unknown as MessageRow;
    const confirmedMessage = ({ ...(nextMessage as MessageRow), local_client_id: tempId } as MessageRow & { local_client_id?: string });
    removePendingTextMessage(activeConversationId, tempId);

    // Reliability rule: server-confirmed messages replace the temporary local copy,
    // but if the temporary copy was already removed by a refresh, the confirmed one is appended.
    setMessageCache((current) => {
      const cleaned = (current[activeConversationId] || []).filter(
        (message) =>
          String(message.id) !== String(tempId) &&
          String(message.id) !== String(nextMessage.id) &&
          String((message as MessageRow & { local_client_id?: string }).local_client_id || "") !== String(tempId)
      );
      return { ...current, [activeConversationId]: mergeMessages(cleaned, [confirmedMessage]) };
    });

    if (activeConversationIdRef.current === activeConversationId) {
      setMessages((current) => {
        const cleaned = current.filter(
          (message) =>
            String(message.id) !== String(tempId) &&
            String(message.id) !== String(nextMessage.id) &&
            String((message as MessageRow & { local_client_id?: string }).local_client_id || "") !== String(tempId)
        );
        return mergeMessages(cleaned, [confirmedMessage]);
      });
      window.setTimeout(() => {
        if (activeConversationIdRef.current === activeConversationId) scrollToConversationBottom("smooth");
      }, 30);
    }

    void fetchConversations();
    void fetchSeenSummaries(activeConversationId);
  };

  const toggleAnimatedEmojiFavorite = (itemId: string) => {
    setAnimatedEmojiFavorites((current) =>
      current.includes(itemId) ? current.filter((id) => id !== itemId) : [itemId, ...current].slice(0, 200)
    );
  };

  const registerAnimatedEmojiRecent = (itemId: string) => {
    setAnimatedEmojiRecents((current) => [itemId, ...current.filter((id) => id !== itemId)].slice(0, 80));
  };

  const insertAnimatedEmoji = (item: AnimatedEmojiItem) => {
    // Several animated emojis can go in one message, so the picker stays open
    // to let you keep adding them.
    insertHtmlIntoEditor(buildAnimatedEmojiHtml(item));
    registerAnimatedEmojiRecent(item.id);
    setMessageActionStatus("");
  };

  const pickInPhonePicker = (tab: PickerTab, id: string) => {
    const animatedEmoji = animatedEmojiItems.find((item) => item.id === id);
    if (tab === "emojis") insertTwemojiIntoEditor(id);
    else if (tab === "stickers") void sendSticker(stickerById[id]);
    else if (animatedEmoji) insertAnimatedEmoji(animatedEmoji);
  };

  const toggleFavoriteInPhonePicker = (tab: PickerTab, id: string) => {
    if (tab === "stickers") toggleFavoriteSticker(id);
    else toggleAnimatedEmojiFavorite(id);
    return !(tab === "stickers" ? favoriteStickerIds : animatedEmojiFavorites).includes(id);
  };

  const startComposerContext = (kind: "answer" | "quote", message: MessageRow) => {
    const thumbnailUrl = getMessageThumbnailUrl(message);
    const preview = getMessagePreviewToSave(message);

    setEditingMessage(null);
    setComposerContext({
      kind,
      sourceMessageId: message.id,
      senderName: message.profiles?.display_name || (message.sender_id === currentUserId ? "You" : "User"),
      previewText: thumbnailUrl && preview === "Attachment" ? "Photo" : preview,
      previewImageUrl: thumbnailUrl,
    });
    setOpenPicker(null);
    setStickerManagerOpen(false);

    window.setTimeout(() => openKeyboard(focusEditor), 0);
  };

  const startAnswerMessage = (message: MessageRow) => startComposerContext("answer", message);
  const startQuoteMessage = (message: MessageRow) => startComposerContext("quote", message);

  const startForwardMessage = (message: MessageRow) => {
    setForwardingMessage(message);
    setOpenPicker(null);
    setStickerManagerOpen(false);
  };

  const forwardMessageToConversation = async (targetConversationId: string) => {
    if (!session || !forwardingMessage) return;

    const originalHtml = safeMessageHtml(forwardingMessage.body_html || textToHtml(forwardingMessage.body_text));
    const originalText = htmlToText(originalHtml).trim() || forwardingMessage.body_text || "Message";

    const { error } = await supabase.from("messages").insert({
      conversation_id: targetConversationId,
      sender_id: session.user.id,
      body_text: `Forwarded\n${originalText}`,
      body_html: `${buildForwardedBannerHtml()}${originalHtml}`,
    });

    if (error) {
      console.error(error);
      setMessageActionStatus(error.message || t("Could not forward this message."));
      return;
    }

    setForwardingMessage(null);
    setMessageActionStatus(t("Message forwarded."));
    await fetchConversations();

    if (activeConversationIdRef.current === targetConversationId) {
      await fetchMessages(targetConversationId);
      await fetchSeenSummaries(targetConversationId);
    }

    window.setTimeout(() => setMessageActionStatus(""), 1800);
  };

  const getActiveCallRecipientIds = () => {
    if (!session || !activeConversation) return [];

    if (!activeIsGroup && activeOtherUser?.id) {
      return [activeOtherUser.id];
    }

    return activeMembers
      .map((member) => member.id)
      .filter((id) => id && id !== session.user.id);
  };

  const setCallActiveContext = (nextCallId: string | null, nextConversation: Conversation | null, nextMode: CallMode) => {
    setCallId(nextCallId);
    setCallConversation(nextConversation);
    setCallMode(nextMode);
    callIdRef.current = nextCallId;
    callConversationRef.current = nextConversation;
    callModeRef.current = nextMode;
  };

  const stopCallMedia = () => {
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    remoteStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    setLocalStreamVersion((value) => value + 1);
    setRemoteStreamVersion((value) => value + 1);
  };

  const stopCallTone = () => {
    if (callToneTimerRef.current) {
      window.clearInterval(callToneTimerRef.current);
      callToneTimerRef.current = null;
    }

    if (callToneContextRef.current) {
      callToneContextRef.current.close().catch(() => undefined);
      callToneContextRef.current = null;
    }
  };

  const playCallToneBurst = (kind: "incoming" | "outgoing") => {
    const AudioContextClass = window.AudioContext || (window as Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    const context = callToneContextRef.current || new AudioContextClass();
    callToneContextRef.current = context;
    context.resume?.().catch(() => undefined);

    const now = context.currentTime;
    const sequence = kind === "incoming" ? [740, 920, 740] : [520, 620];

    sequence.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, now + index * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.055, now + index * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.18 + 0.14);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now + index * 0.18);
      oscillator.stop(now + index * 0.18 + 0.16);
    });
  };

  const startCallTone = (kind: "incoming" | "outgoing") => {
    stopCallTone();
    playCallToneBurst(kind);
    callToneTimerRef.current = window.setInterval(() => playCallToneBurst(kind), kind === "incoming" ? 1550 : 1900);
  };

  const resetCallUi = () => {
    endedCallsRef.current += 1;
    stopCallTone();
    stopCallRepair();
    callStateChannelRef.current = null;
    peerConnectionRef.current?.close();
    peerConnectionRef.current = null;
    earlyIceCandidatesRef.current = [];
    callPeerIdRef.current = null;
    stopCallMedia();
    setCallActiveContext(null, null, "voice");
    setCallStatus("idle");
    callStatusRef.current = "idle";
    setCallRemoteName("");
    setCallError("");
    setCallMuted(false);
    setCallCameraOff(false);
    setCallFacing("user");
    callFacingRef.current = "user";
    setCallSmall(false);
    setRemoteCameraOff(false);
  };

  const sendCallSignal = async (
    type: CallSignalRow["type"],
    payload: Record<string, unknown> = {},
    recipientId?: string | null,
    override?: { callId?: string | null; conversationId?: string | null }
  ) => {
    if (!session) return;

    const activeCallId = override?.callId || callIdRef.current;
    const activeConversationId = override?.conversationId || callConversationRef.current?.id || activeConversation?.id;

    if (!activeCallId || !activeConversationId) return;

    const { error } = await supabase.from("call_signals").insert({
      call_id: activeCallId,
      conversation_id: activeConversationId,
      sender_id: session.user.id,
      recipient_id: (recipientId === undefined ? callPeerIdRef.current : recipientId) || null,
      type,
      payload,
    } as Record<string, unknown>);

    if (error) {
      console.error("sendCallSignal failed", error);
      if (activeCallId === callIdRef.current && !callRepairTimersRef.current.length) setCallError(error.message || t("Could not send call signal."));
    }
  };

  const ensureLocalCallStream = async (mode: CallMode) => {
    if (localStreamRef.current) return localStreamRef.current;

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(t("This browser does not support microphone/camera calls."));
    }

    const endedCalls = endedCallsRef.current;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: mode === "video" ? { ...CALL_VIDEO, facingMode: "user" } : false,
    });

    if (endedCalls !== endedCallsRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error(t("The call has ended."));
    }

    localStreamRef.current = stream;
    stream.getTracks().forEach(reopenWhenTaken);
    setLocalStreamVersion((value) => value + 1);
    setCallMuted(false);
    setCallCameraOff(mode === "voice");

    return stream;
  };

  const createCallPeerConnection = async (nextCallId: string, mode: CallMode) => {
    if (peerConnectionRef.current) return peerConnectionRef.current;

    const pc = new RTCPeerConnection({ iceServers: CALL_ICE_SERVERS, iceCandidatePoolSize: 8 });
    peerConnectionRef.current = pc;

    const stream = await ensureLocalCallStream(mode);
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    // Tells whether the camera is on. Versions before 1.1.61 take no notice.
    const stateChannel = pc.createDataChannel("state", { negotiated: true, id: 1 });
    callStateChannelRef.current = stateChannel;
    stateChannel.onopen = sendCallState;
    // The other side has hung up. This arrives at once, also in the background, where the page looks for signals once a minute only.
    stateChannel.onclose = () => {
      if (peerConnectionRef.current === pc) resetCallUi();
    };
    stateChannel.onmessage = (event) => {
      try {
        setRemoteCameraOff(JSON.parse(String(event.data)).camera === false);
      } catch {
        // Something newer than this version knows.
      }
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        void sendCallSignal("ice-candidate", { candidate: event.candidate.toJSON() }, undefined, {
          callId: nextCallId,
          conversationId: callConversationRef.current?.id,
        });
      }
    };

    pc.ontrack = (event) => {
      const [streamFromRemote] = event.streams;

      // The other side has switched its camera on during a voice call.
      if (event.track.kind === "video") {
        setCallMode("video");
        callModeRef.current = "video";
      }

      if (streamFromRemote && !remoteStreamRef.current) {
        remoteStreamRef.current = streamFromRemote;
      } else {
        if (!remoteStreamRef.current) {
          remoteStreamRef.current = new MediaStream();
        }
        // The sound stays when a picture comes later. A track that is there already is not added twice.
        remoteStreamRef.current.addTrack(event.track);
      }

      setRemoteStreamVersion((value) => value + 1);
    };

    pc.onconnectionstatechange = () => {
      if (peerConnectionRef.current !== pc) return;

      if (pc.connectionState === "connected") {
        stopCallRepair();
        setCallError("");
        setCallStatus("in-call");
        callStatusRef.current = "in-call";
      }

      if (["failed", "disconnected"].includes(pc.connectionState)) repairCall(pc);
    };

    return pc;
  };

  const addIceCandidate = async (pc: RTCPeerConnection, candidate: RTCIceCandidateInit) => {
    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (error) {
      console.warn("ICE candidate failed", error);
      // It may belong to a new offer that has not arrived yet.
      if (pc === peerConnectionRef.current) earlyIceCandidatesRef.current.push(candidate);
    }
  };

  const sendCallState = () => {
    const channel = callStateChannelRef.current;
    if (channel?.readyState !== "open") return;
    const camera = localStreamRef.current?.getVideoTracks()[0];
    // In the background a phone takes the camera away.
    channel.send(JSON.stringify({ camera: Boolean(camera?.enabled) && document.visibilityState !== "hidden" }));
  };

  /** Offers the connection anew in the middle of a call, for a camera that has come on or for another way to the other side. */
  const offerAgain = async (pc: RTCPeerConnection, iceRestart = false) => {
    // Still being set up: the answer or offer on its way looks after it (offerWhatIsMissing).
    if (!pc.remoteDescription || (pc.signalingState !== "stable" && !iceRestart)) return;
    const offer = await pc.createOffer({ iceRestart });
    if (pc !== peerConnectionRef.current || (pc.signalingState !== "stable" && pc.signalingState !== "have-local-offer")) return;
    await pc.setLocalDescription(offer);
    await sendCallSignal("offer", { description: pc.localDescription });
  };

  /** A camera that came on while an offer or answer was on its way. */
  const offerWhatIsMissing = async (pc: RTCPeerConnection) => {
    if (pc.signalingState !== "stable") return;
    const missing = pc.getTransceivers().some((one) => one.sender.track && !one.currentDirection?.includes("send"));
    if (missing) await offerAgain(pc);
  };

  const stopCallRepair = () => {
    callRepairTimersRef.current.forEach((timer) => window.clearInterval(timer));
    callRepairTimersRef.current = [];
    setCallReconnecting(false);
  };

  // From Wi-Fi to mobile data, or through a tunnel.
  const repairCall = (pc: RTCPeerConnection) => {
    if (callRepairTimersRef.current.length) return;
    setCallReconnecting(true);
    const again = () => {
      if (ownCallRef.current) offerAgain(pc, true).catch((error) => console.warn("The call could not be offered again", error));
    };
    callRepairTimersRef.current = [
      window.setTimeout(() => giveUpCall(t("Connection lost.")), CALL_LOST_MS),
      window.setTimeout(again, 2_000),
      window.setInterval(again, 9_000),
    ];
  };

  const setRemoteDescription = async (pc: RTCPeerConnection, description: unknown) => {
    await pc.setRemoteDescription(new RTCSessionDescription(description as RTCSessionDescriptionInit));
    for (const candidate of earlyIceCandidatesRef.current.splice(0)) await addIceCandidate(pc, candidate);
  };

  const markCallEnded = async (callId: string) => {
    await supabase.from("calls").update({ status: "ended", ended_at: new Date().toISOString() } as Record<string, unknown>).eq("id", callId);
  };

  // Calls the open chat, or the given one from the Calls or Contacts page.
  const startCall = async (mode: CallMode, chat?: Pick<ChatListItem, "conversation" | "displayName" | "otherUser">) => {
    const conversation = chat?.conversation || activeConversation;
    const title = chat?.displayName || activeTitle;
    if (!session || !conversation) return;

    if (callStatusRef.current !== "idle") {
      setCallError(t("Another call is already active."));
      return;
    }

    const recipients = !chat ? getActiveCallRecipientIds() : chat.otherUser ? [chat.otherUser.id] : [];

    if (!recipients.length) {
      setCallError(t("No available user to call."));
      return;
    }

    if (conversation.type === "group") {
      setCallError(t("Group calls need a multi-user call room. This first version supports private voice/video calls."));
      return;
    }

    ownCallRef.current = true;
    callPeerIdRef.current = recipients[0] || null;
    setCallStatus("calling");
    callStatusRef.current = "calling";
    setCallMode(mode);
    setCallConversation(conversation);
    setCallRemoteName(title);
    setCallError("");

    const endedCalls = endedCallsRef.current;
    const { data, error } = await supabase
      .from("calls")
      .insert({
        conversation_id: conversation.id,
        caller_id: session.user.id,
        mode,
        status: "ringing",
      } as Record<string, unknown>)
      .select()
      .single();

    if (endedCalls !== endedCallsRef.current) {
      if (data) await markCallEnded((data as CallRow).id);
      return;
    }

    if (error) {
      console.error(error);
      setCallError(error.message || t("Could not start the call. Did you run the call SQL in Supabase?"));
      setCallStatus("idle");
      callStatusRef.current = "idle";
      return;
    }

    const call = data as CallRow;
    setCallActiveContext(call.id, conversation, mode);

    try {
      await ensureLocalCallStream(mode);
    } catch (mediaError) {
      if (endedCalls !== endedCallsRef.current) return;
      console.error(mediaError);
      setCallError(mediaError instanceof Error ? mediaError.message : t("Could not access microphone/camera."));
      await markCallEnded(call.id);
      resetCallUi();
      return;
    }

    await Promise.all(
      recipients.map((recipientId) =>
        sendCallSignal(
          "incoming-call",
          {
            mode,
            callerName: currentProfile?.display_name || session.user.email?.split("@")[0] || "User",
            conversationTitle: title,
          },
          recipientId,
          { callId: call.id, conversationId: conversation.id }
        )
      )
    );
  };

  const findDirectChat = (contact: Profile) => conversations.find((item) => !item.isGroup && item.otherUser?.id === contact.id);

  const openContact = (contact: Profile) => {
    const chat = findDirectChat(contact);
    if (!chat) return startDirectChat(contact);
    setSuppressUnreadSeparatorConversationId(null);
    return openConversation(chat, { keepLeftPanelMode: true });
  };

  const callContact = async (contact: Profile, mode: CallMode) => {
    const conversation = findDirectChat(contact)?.conversation || (await getDirectChat(contact));
    if (conversation) await startCall(mode, { conversation, displayName: contact.display_name || "User", otherUser: contact });
  };

  const acceptCall = async () => {
    if (!session || !callIdRef.current || !callConversationRef.current) return;

    setCallStatus("connecting");
    callStatusRef.current = "connecting";
    setCallError("");

    const endedCalls = endedCallsRef.current;
    try {
      await createCallPeerConnection(callIdRef.current, callModeRef.current);
      await supabase.from("calls").update({ status: "active" } as Record<string, unknown>).eq("id", callIdRef.current);
      await sendCallSignal("call-accepted");
    } catch (error) {
      if (endedCalls !== endedCallsRef.current) return;
      console.error(error);
      setCallError(error instanceof Error ? error.message : t("Could not accept the call."));
      await sendCallSignal("call-declined", { reason: "media-error" });
      resetCallUi();
    }
  };

  // Closes at once, microphone and camera included, and tells the other side afterwards. On a bad connection that can take a while.
  const endCall = async (notify = true) => {
    const callId = callIdRef.current;
    const conversationId = callConversationRef.current?.id;
    const peerId = callPeerIdRef.current;
    const signal = callStatusRef.current === "ringing" ? "call-declined" : "call-ended";

    resetCallUi();
    if (!notify || !callId) return;

    await sendCallSignal(signal, {}, peerId, { callId, conversationId });
    await markCallEnded(callId);
  };

  // Tells the other side that it is over, and stays for a moment to say why.
  const giveUpCall = (reason = t("No answer.")) => {
    const callId = callIdRef.current;
    if (!callId) return resetCallUi();

    void sendCallSignal("call-ended");
    void markCallEnded(callId);
    stopCallTone();
    stopCallRepair();
    closeCallSoon(reason);
  };

  const closeCallSoon = (reason: string, delayMs = 2000) => {
    const endedCalls = endedCallsRef.current;
    setCallError(reason);
    window.setTimeout(() => {
      if (endedCalls === endedCallsRef.current) resetCallUi();
    }, delayMs);
  };

  // Tapped on a call's notification, on "Accept" or elsewhere.
  const openTappedCall = async (news: PhoneNews) => {
    if (news.kind === "incoming-call") {
      if (news.accept) acceptedCallIdRef.current = news.call;
      if (news.accept && callStatusRef.current === "ringing" && callIdRef.current === news.call) return acceptCall();
      await fetchRecentCallSignals();
      if (callStatusRef.current !== "idle") return;
    }
    // Missed, or over by now: the Calls page has it.
    setPhoneTab("calls");
    showListPane();
  };

  const handleCallSignal = async (signal: CallSignalRow) => {
    if (!session) return;
    if (processedCallSignalIdsRef.current.has(signal.id)) return;
    processedCallSignalIdsRef.current.add(signal.id);

    const payload = signal.payload || {};

    if (signal.sender_id === session.user.id) {
      if (signal.call_id !== callIdRef.current) return;
      // Answered or declined on another device of this account.
      if (callStatusRef.current === "ringing") resetCallUi();
      // The server gave up in the name of this app, which had been out of reach.
      else if (payload.reason === "no-answer") closeCallSoon(t("No answer."));
      return;
    }
    if (signal.recipient_id && signal.recipient_id !== session.user.id) return;

    if (signal.type === "incoming-call") {
      // As with messages, blocked people do not learn that they are blocked.
      if (blockedUserIdsRef.current.includes(signal.sender_id)) return;

      if (callStatusRef.current !== "idle") {
        await sendCallSignal("call-declined", { reason: "busy" }, signal.sender_id, {
          callId: signal.call_id,
          conversationId: signal.conversation_id,
        });
        return;
      }

      const chat = conversations.find((item) => item.conversation.id === signal.conversation_id);
      const incomingConversation = chat?.conversation || ({
        id: signal.conversation_id,
        title: String(payload.conversationTitle || "Call"),
        type: "direct",
        created_at: new Date().toISOString(),
      } as Conversation);

      const incomingMode = payload.mode === "video" ? "video" : "voice";

      ownCallRef.current = false;
      callPeerIdRef.current = signal.sender_id;
      setCallActiveContext(signal.call_id, incomingConversation, incomingMode);
      setCallRemoteName(String(payload.callerName || t("User")));
      setCallStatus("ringing");
      callStatusRef.current = "ringing";
      setCallError("");
      if (acceptedCallIdRef.current === signal.call_id) void acceptCall();
      return;
    }

    if (signal.call_id !== callIdRef.current) return;

    if (signal.type === "call-declined") {
      closeCallSoon(t("Call declined."), 900);
      return;
    }

    if (signal.type === "call-ended") {
      if (callStatusRef.current === "ringing" && !isMessengerTabActive()) {
        tellMissedCall({
          id: signal.call_id,
          chat: signal.conversation_id,
          from: callRemoteNameRef.current,
          video: callModeRef.current === "video",
        });
      }
      resetCallUi();
      return;
    }

    if (signal.type === "call-accepted") {
      if (callStatusRef.current !== "calling") return;

      setCallStatus("connecting");
      callStatusRef.current = "connecting";

      try {
        const pc = await createCallPeerConnection(signal.call_id, callModeRef.current);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendCallSignal("offer", { description: pc.localDescription });
      } catch (error) {
        console.error(error);
        setCallError(error instanceof Error ? error.message : t("Could not connect the call."));
        await endCall(true);
      }

      return;
    }

    if (signal.type === "offer") {
      const again = callStatusRef.current === "in-call";
      try {
        const pc = await createCallPeerConnection(signal.call_id, callModeRef.current);
        // Both offered at the same moment. The caller's offer counts, the other one is taken back by the browser.
        if (pc.signalingState === "have-local-offer" && ownCallRef.current) return;
        await setRemoteDescription(pc, payload.description);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await sendCallSignal("answer", { description: pc.localDescription });
        if (signal.call_id !== callIdRef.current) return;
        await offerWhatIsMissing(pc);
        setCallStatus("in-call");
        callStatusRef.current = "in-call";
      } catch (error) {
        console.error(error);
        if (again) return; // the talk goes on as it was
        setCallError(error instanceof Error ? error.message : t("Could not answer the call."));
        await endCall(true);
      }

      return;
    }

    if (signal.type === "answer") {
      try {
        // An answer to an offer that no longer counts comes when none is open.
        if (peerConnectionRef.current?.signalingState === "have-local-offer") {
          await setRemoteDescription(peerConnectionRef.current, payload.description);
          if (signal.call_id !== callIdRef.current) return;
          await offerWhatIsMissing(peerConnectionRef.current);
          setCallStatus("in-call");
          callStatusRef.current = "in-call";
        }
      } catch (error) {
        console.error(error);
        setCallError(error instanceof Error ? error.message : t("Could not finish connecting."));
      }

      return;
    }

    if (signal.type === "ice-candidate" && payload.candidate) {
      const candidate = payload.candidate as RTCIceCandidateInit;
      const pc = peerConnectionRef.current;
      if (pc?.remoteDescription) await addIceCandidate(pc, candidate);
      else earlyIceCandidatesRef.current.push(candidate);
    }
  };

  const fetchRecentCallSignals = async () => {
    if (!session) return;

    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();

    const { data, error } = await supabase
      .from("call_signals")
      .select("*")
      .or(`recipient_id.is.null,recipient_id.eq.${session.user.id},and(sender_id.eq.${session.user.id},type.in.(${CALL_SETTLED.join()}))`)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(120);

    if (error) {
      console.warn("call signal polling failed", error);
      return;
    }

    const signals = ((data || []) as unknown as CallSignalRow[]).reverse();
    const settledCallIds = new Set(signals.filter((signal) => CALL_SETTLED.includes(signal.type)).map((signal) => signal.call_id));

    for (const signal of signals) {
      if (signal.type === "incoming-call" && settledCallIds.has(signal.call_id)) processedCallSignalIdsRef.current.add(signal.id);
      else await handleCallSignal(signal);
    }
  };

  const toggleCallMute = () => {
    const nextMuted = !callMuted;
    localStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setCallMuted(nextMuted);
  };

  /** Switches to the other camera, or one on in a voice call. */
  const openCallCamera = async (facing: "user" | "environment") => {
    const stream = localStreamRef.current;
    if (!stream || openingCameraRef.current) return;
    openingCameraRef.current = true;
    const endedCalls = endedCallsRef.current;
    const before = stream.getVideoTracks()[0];
    const open = async (wanted: "user" | "environment") =>
      (await navigator.mediaDevices.getUserMedia({ video: { ...CALL_VIDEO, facingMode: wanted } })).getVideoTracks()[0];
    try {
      before?.stop(); // many phones open only one camera at a time
      let shown = facing;
      const track = await open(facing).catch((error) => {
        if (!before) throw error;
        shown = callFacingRef.current;
        return open(shown);
      });
      if (endedCalls !== endedCallsRef.current) return track.stop();
      if (before) stream.removeTrack(before);
      stream.addTrack(track);
      reopenWhenTaken(track);
      callFacingRef.current = shown;
      setCallFacing(shown);
      setCallCameraOff(false);
      setCallMode("video");
      callModeRef.current = "video";
      setLocalStreamVersion((value) => value + 1);

      const pc = peerConnectionRef.current;
      const sender = before && pc?.getSenders().find((one) => one.track === before);
      if (sender) await sender.replaceTrack(track);
      else if (pc) {
        // The same stream as the sound: older versions show and play only the newest stream.
        pc.addTrack(track, stream);
        await offerAgain(pc);
      }
    } catch (error) {
      console.error(error);
      if (endedCalls !== endedCallsRef.current) return;
      setCallError(t("The camera could not be opened."));
      window.setTimeout(() => endedCalls === endedCallsRef.current && setCallError(""), 4000);
    } finally {
      openingCameraRef.current = false;
    }
  };

  /** Opens the microphone again when the phone has taken it away, and carries on with it in the same call. */
  const reopenMicrophone = async (before: MediaStreamTrack) => {
    const stream = localStreamRef.current;
    if (!stream?.getTracks().includes(before)) return;
    const endedCalls = endedCallsRef.current;
    const track = (await navigator.mediaDevices.getUserMedia({ audio: true })).getAudioTracks()[0];
    if (endedCalls !== endedCallsRef.current || !stream.getTracks().includes(before)) return track.stop();
    track.enabled = before.enabled;
    stream.removeTrack(before);
    stream.addTrack(track);
    reopenWhenTaken(track);
    setLocalStreamVersion((value) => value + 1);
    await peerConnectionRef.current?.getSenders().find((one) => one.track === before)?.replaceTrack(track);
  };

  /** A phone may end the microphone or camera while the app is in the background, or for another app. A track says nothing when the app ends it itself. */
  const reopenWhenTaken = (track: MediaStreamTrack) => {
    const reopen = async () => {
      if (track.kind === "audio") return reopenMicrophone(track);
      // The camera waits until the app is in front. If it is switched off, its button opens it.
      if (document.visibilityState === "hidden") throw new Error("In the background");
      if (track.enabled && localStreamRef.current?.getTracks().includes(track)) await openCallCamera(callFacingRef.current);
    };
    track.addEventListener("ended", () => {
      reopen().catch((error) => {
        console.warn(`The ${track.kind === "audio" ? "microphone" : "camera"} comes back with the app`, error);
        const onVisible = () => {
          if (document.visibilityState === "hidden") return;
          document.removeEventListener("visibilitychange", onVisible);
          reopen().catch((failure) => console.error(failure));
        };
        document.addEventListener("visibilitychange", onVisible);
      });
    });
  };

  const toggleCallCamera = () => {
    if (localStreamRef.current?.getVideoTracks()[0]?.readyState !== "live") return void openCallCamera(callFacingRef.current);
    const nextOff = !callCameraOff;
    localStreamRef.current?.getVideoTracks().forEach((track) => {
      track.enabled = !nextOff;
    });
    setCallCameraOff(nextOff);
  };

  const removeOwnReaction = async (messageId: string) => {
    if (!session) return;

    const previousReactions = reactions;
    setReactions((current) => current.filter((reaction) => !(String(reaction.message_id) === String(messageId) && reaction.user_id === session.user.id)));

    const { error } = await supabase
      .from("reactions")
      .delete()
      .eq("message_id", messageId)
      .eq("user_id", session.user.id);

    if (error) {
      console.error(error);
      setReactions(previousReactions);
      setMessageActionStatus(error.message || t("Could not remove reaction."));
      window.setTimeout(() => setMessageActionStatus(""), 2200);
      return;
    }

    void fetchReactions(activeConversation?.id);
  };

  const addReaction = async (messageId: string, emoji: string) => {
    if (!session) return;

    const optimisticReaction: ReactionRow = {
      id: `local-reaction-${messageId}-${session.user.id}`,
      message_id: messageId,
      user_id: session.user.id,
      emoji,
      created_at: new Date().toISOString(),
      profiles: {
        id: session.user.id,
        display_name:
          currentProfile?.display_name ||
          session.user.user_metadata?.display_name ||
          session.user.email?.split("@")[0] ||
          "Me",
        avatar_url: getAvatarUrl(currentProfile),
      } as ProfileWithAvatar,
    } as ReactionRow;

    const previousReactions = reactions;

    // Instant UI: one user = one reaction per message.
    setReactions((current) => [
      ...current.filter((reaction) => !(reaction.message_id === messageId && reaction.user_id === session.user.id)),
      optimisticReaction,
    ]);

    // Database-safe version: remove my previous reaction to this message, then insert the new one.
    const { error: deleteError } = await supabase
      .from("reactions")
      .delete()
      .eq("message_id", messageId)
      .eq("user_id", session.user.id);

    if (deleteError) {
      console.error(deleteError);
      setReactions(previousReactions);
      return;
    }

    const { error: insertError } = await supabase.from("reactions").insert({
      message_id: messageId,
      user_id: session.user.id,
      emoji,
    });

    if (insertError) {
      console.error(insertError);
      setReactions(previousReactions);
      return;
    }

    void fetchReactions(activeConversation?.id);
    void fetchActivityFeed();
  };

  const reactionsByMessage = useMemo(() => {
    const byMessageAndUser = new Map<string, ReactionRow>();

    for (const reaction of reactions) {
      byMessageAndUser.set(`${reaction.message_id}:${reaction.user_id}`, reaction);
    }

    return Array.from(byMessageAndUser.values()).reduce<Record<string, ReactionRow[]>>((acc, reaction) => {
      acc[reaction.message_id] ||= [];
      acc[reaction.message_id].push(reaction);
      return acc;
    }, {});
  }, [reactions]);

  useEffect(() => {
    setStarredMessageIds(starredMessagesStorageKey ? loadStringList(starredMessagesStorageKey) : []);
  }, [starredMessagesStorageKey]);

  const toggleStarredMessage = (messageId: string) => {
    const next = starredMessageIds.includes(messageId)
      ? starredMessageIds.filter((id) => id !== messageId)
      : [...starredMessageIds, messageId];
    setStarredMessageIds(next);
    saveStringList(starredMessagesStorageKey, next);
  };

  const viewerItems = (rows: MessageRow[]) =>
    rows
      .filter((message) => (message.body_html || "").includes("data-attachment="))
      .flatMap((message) => attachmentItems(message, safeMessageHtml(enhanceMessageHtml(message.body_html))));

  const openViewerItems = useMemo(() => {
    if (!openAttachmentKey) return [];
    const byId = new Map([...olderAttachmentMessages, ...messages].map((message) => [String(message.id), message]));
    const rows = Array.from(byId.values())
      .filter((message) => message.conversation_id === activeConversation?.id && !deletedMessageIdsRef.current.has(String(message.id)))
      .sort((a, b) => getMessageCreatedMs(a) - getMessageCreatedMs(b));
    return viewerItems(rows);
  }, [openAttachmentKey, olderAttachmentMessages, messages, activeConversation?.id]);

  const openAttachmentViewer = async (key: string) => {
    const conversationId = activeConversation?.id;
    if (!conversationId) return;

    lastAttachmentKeyRef.current = key;
    setOlderAttachmentMessages([]);
    setOlderAttachmentsLoading(true);
    setOpenAttachmentKey(key);

    const { data, error } = await supabase
      .from("messages")
      .select("*, profiles!messages_sender_id_fkey(display_name, avatar_url)")
      .eq("conversation_id", conversationId)
      .like("body_html", "%data-attachment=%")
      .order("created_at", { ascending: false })
      .limit(VIEWER_FILE_LIMIT);

    setOlderAttachmentsLoading(false);
    // The files already on screen still work without the older ones.
    if (error) console.warn("Older files could not be loaded", error);
    else setOlderAttachmentMessages((data || []) as unknown as MessageRow[]);
  };

  const goToHistoryStepRef = useRef<(step: Record<string, unknown> | null) => void>(() => undefined);
  goToHistoryStepRef.current = (step) => {
    const conversationId = activeConversationIdRef.current;

    if (step?.[VIEWER_STEP]) {
      // Forward to the file that was just closed, unless it is gone by now.
      const key = lastAttachmentKeyRef.current;
      if (viewerItems(messages).some((item) => item.key === key)) void openAttachmentViewer(key);
      else window.history.back();
    } else if (!step?.[CHAT_STEP]) {
      showPane("list");
    } else if (!conversationId) {
      // The chat was left or deleted meanwhile.
      window.history.back();
    } else if (mobilePaneRef.current === "list") {
      showPane("chat");
      markChatAsReadLocally(conversationId);
      if (conversations.some((item) => item.conversation.id === conversationId && item.unreadCount > 0)) {
        scrollConversationOnOpen(conversationId, []);
      }
      void markConversationAsSeen(conversationId);
    }
  };

  useEffect(() => {
    // After a reload nothing is open, whatever step the browser remembers.
    if (window.history.state) window.history.replaceState(null, "");
    const onStep = (event: PopStateEvent) => goToHistoryStepRef.current(event.state);
    window.addEventListener("popstate", onStep);
    return () => window.removeEventListener("popstate", onStep);
  }, []);

  // Draw on a photo from the chat. The result goes into the message box as a new
  // picture; the original message stays as it is.
  const openPhotoEditor = async (picture: Blob) => {
    const source = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(picture);
    });
    editingPhotoRef.current = true;
    setScreenshotImage(source);
    setScreenshotBaseImage(source);
    setScreenshotHistory([]);
    setScreenshotCrop(null);
    setScreenshotTool("pen");
    setScreenshotEditorOpen(true);
    setScreenshotStatus(t("Draw on the photo, then paste it into the composer to send it."));
  };

  const pendingUploadsForActiveConversation = useMemo(
    () => pendingUploads.filter((item) => item.conversationId === activeConversation?.id),
    [pendingUploads, activeConversation?.id]
  );

  // A file that is already in the chat waits there until its preview makes way.
  const shownMessages = useMemo(() => {
    const previewed = pendingUploadsForActiveConversation.flatMap((upload) => (upload.fileUrl ? escapeHtml(upload.fileUrl) : []));
    return previewed.length ? messages.filter((message) => !previewed.some((url) => message.body_html?.includes(url))) : messages;
  }, [messages, pendingUploadsForActiveConversation]);


  const earliestUnreadMessageId = useMemo(() => {
    if (activeConversation?.id && suppressUnreadSeparatorConversationId === activeConversation.id) {
      return null;
    }

    if (unreadSeparatorMessageId && messages.some((message) => message.id === unreadSeparatorMessageId)) {
      return unreadSeparatorMessageId;
    }

    const unread = messages.find(
      (message) =>
        message.sender_id !== currentUserId &&
        !Boolean((message as MessageRow & { seen_at?: string | null }).seen_at)
    );

    return unread?.id || null;
  }, [messages, currentUserId, unreadSeparatorMessageId, activeConversation?.id, suppressUnreadSeparatorConversationId]);

  useEffect(() => {
    if (earliestUnreadMessageId) {
      // Whoever is looking at the newest message sees the next one come in, so the line would only push the chat up and down.
      const cameWhileReading = earliestUnreadMessageId !== unreadSeparatorMessageId && Boolean(messagesScrollRef.current?.clientHeight);
      if (cameWhileReading && (phoneLayout || isMessengerTabActive()) && newestRef.current?.canGlide()) return;
      setDisplayedUnreadSeparatorMessageId(earliestUnreadMessageId);
      setUnreadSeparatorLeaving(false);
      return;
    }

    if (!displayedUnreadSeparatorMessageId) return;

    setUnreadSeparatorLeaving(true);
    const timeout = window.setTimeout(() => {
      setDisplayedUnreadSeparatorMessageId(null);
      setUnreadSeparatorLeaving(false);
    }, 260);

    return () => window.clearTimeout(timeout);
  }, [earliestUnreadMessageId, displayedUnreadSeparatorMessageId]);

  // The chat glides up for whatever comes, and what is sent sets out from the message box.
  useLayoutEffect(() => {
    const before = shownRef.current;
    const message = shownMessages[shownMessages.length - 1] as LocalPendingMessage | undefined;
    const upload = pendingUploadsForActiveConversation[pendingUploadsForActiveConversation.length - 1];
    const shown = {
      chat: upload?.conversationId || message?.conversation_id || "",
      count: shownMessages.length + pendingUploadsForActiveConversation.length,
      newest: upload?.id || message?.local_client_id || message?.id || "",
      separator: displayedUnreadSeparatorMessageId || "",
    };
    shownRef.current = shown;

    const list = messagesScrollRef.current;
    const newest = newestRef.current;
    const start = takeOffRef.current;
    const sent = start && messageRefs.current[start.id];
    if (sent) takeOffRef.current = null;
    if (!list?.clientHeight || !newest?.follows()) return;
    if (sent) {
      fly(start.from, list, sent, newest.toEnd());
    } else if (shown.chat === before.chat && newest.canGlide() && (shown.count !== before.count || shown.separator !== before.separator)) {
      const last = messagesEndRef.current?.previousElementSibling;
      if (last && shown.count > before.count && shown.newest !== before.newest) appear(list, last);
      void newest.toEnd();
    }
  }, [shownMessages, pendingUploadsForActiveConversation, displayedUnreadSeparatorMessageId]);


  const animatedEmojiCategories = useMemo(() => {
    const categories = Array.from(new Set(animatedEmojiItems.map((item) => getAnimatedEmojiCategory(item))));
    return categories.sort((a, b) => a.localeCompare(b));
  }, [animatedEmojiItems]);

  const filteredAnimatedEmojiItems = useMemo(() => {
    let items = animatedEmojiItems;
    if (animatedEmojiTab === "favorites") {
      const favoriteIds = new Set(animatedEmojiFavorites);
      items = items.filter((item) => favoriteIds.has(item.id));
    } else if (animatedEmojiTab === "recent") {
      items = animatedEmojiRecents
        .map((id) => items.find((item) => item.id === id))
        .filter(Boolean) as AnimatedEmojiItem[];
    } else if (animatedEmojiTab !== "all") {
      items = items.filter((item) => getAnimatedEmojiCategory(item) === animatedEmojiTab);
    }

    const query = animatedEmojiSearch.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) =>
      `${item.emoji || ""} ${item.label || ""} ${item.id || ""} ${(item.tags || []).join(" ")}`.toLowerCase().includes(query)
    );
  }, [animatedEmojiItems, animatedEmojiSearch, animatedEmojiTab, animatedEmojiFavorites, animatedEmojiRecents]);

  const groupedAnimatedEmojiItems = useMemo(() => {
    const groups = new Map<string, AnimatedEmojiItem[]>();
    for (const item of filteredAnimatedEmojiItems) {
      const category = animatedEmojiTab === "all" ? getAnimatedEmojiCategory(item) : "";
      const key = animatedEmojiTab === "all" ? category : "Results";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(item);
    }
    return Array.from(groups.entries());
  }, [filteredAnimatedEmojiItems, animatedEmojiTab]);


  const directChatUserIds = useMemo(() => {
    return new Set(
      conversations
        .filter((item) => item.conversation.type === "direct" && item.otherUser?.id)
        .map((item) => item.otherUser!.id)
    );
  }, [conversations]);

  useEffect(() => {
    if (!session) return;

    const channel = supabase
      .channel(`elelany-call-signals-${session.user.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "call_signals",
        },
        (payload) => {
          void handleCallSignal(payload.new as CallSignalRow);
        }
      );

    let closed = false;
    channel.subscribe((status) => {
      if (!closed) callChannelLiveRef.current = status === "SUBSCRIBED";
    });

    return () => {
      closed = true;
      callChannelLiveRef.current = false;
      supabase.removeChannel(channel);
    };
  }, [session?.user.id, conversations.length, currentProfile?.display_name]);

  useEffect(() => {
    if (!session) return;

    let stopped = false;
    let running = false;
    let lastCheckAt = 0;

    const run = async () => {
      if (stopped || running) return;
      running = true;
      lastCheckAt = Date.now();

      try {
        await fetchRecentCallSignals();
      } finally {
        running = false;
      }
    };

    void run();
    const interval = window.setInterval(() => {
      // Check often during a call, and whenever live updates are off.
      const canWait = callStatusRef.current === "idle" && callChannelLiveRef.current;
      if (Date.now() - lastCheckAt >= (canWait ? CALL_CHECK_MS : CALL_CHECK_FAST_MS)) void run();
    }, 1000);

    return () => {
      stopped = true;
      window.clearInterval(interval);
    };
  }, [session?.user.id, conversations.length, currentProfile?.display_name]);

  const openInviteEmail = () => {
    const email = inviteEmail.trim();

    if (!email) {
      setInviteStatus(t("Enter an email address first."));
      return;
    }

    const appLink = publicAppUrl;
    const inviterName = currentProfile?.display_name || session?.user.email?.split("@")[0] || "me";
    const subject = t("Join me on Elelany");
    const body = [
      t("Hi,"),
      ``,
      t("{name} invited you to chat on Elelany Messenger.", { name: inviterName }),
      t("Open Elelany here: {link}", { link: appLink }),
      ``,
      t("After you sign in, please message me there."),
    ].join("\n");

    window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setInviteStatus(t("Invite email opened in your mail app."));
  };

  const activeChatItem = useMemo(
    () => conversations.find((item) => item.conversation.id === activeConversation?.id) || null,
    [conversations, activeConversation?.id]
  );

  // True only for someone added to an existing chat, so founding members never
  // see the notice. A small margin absorbs the gap between a conversation row
  // and its first membership row being written.
  const joinedAfterConversationStarted = useMemo(() => {
    if (!activeChatItem?.joinedAt || !activeConversation) return false;
    const joined = new Date(activeChatItem.joinedAt).getTime();
    const started = new Date(activeConversation.created_at).getTime();
    return Number.isFinite(joined) && Number.isFinite(started) && joined - started > 60_000;
  }, [activeChatItem?.joinedAt, activeConversation?.created_at, activeConversation]);

  // Contacts who are not already in the open group.
  const addableGroupContacts = useMemo(() => {
    const memberIds = new Set(activeMembers.map((member) => member.id));
    memberIds.add(currentUserId);
    return contacts.filter((contact) => !memberIds.has(contact.id));
  }, [contacts, activeMembers, currentUserId]);

  const visibleContacts = contacts.filter((contact) => {
    const name = contact.display_name || "";
    const matchesSearch = name.toLowerCase().includes(query.toLowerCase());

    // If a direct chat already exists with this user, do not show them in Start chat.
    // They will already appear in the Chats list below.
    return matchesSearch && !directChatUserIds.has(contact.id);
  });

  const addContactCard = (
    <div className="mb-3 rounded-2xl border border-slate-200 bg-white/80 p-3">
      <div className="mb-2 text-[13px] font-semibold text-slate-600">{t("Add a contact")}</div>
      <div className="flex gap-2">
        <input
          type="email"
          className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-[14px] outline-none focus:border-orange-200"
          placeholder={t("Their email address")}
          value={inviteEmail}
          onChange={(event) => {
            setInviteEmail(event.target.value);
            setInviteStatus("");
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void sendContactRequest();
            }
          }}
        />
        <button
          type="button"
          className="shrink-0 rounded-xl bg-emerald-400 px-3 py-2 text-[13px] font-semibold text-white transition hover:bg-emerald-500"
          onClick={() => void sendContactRequest()}
        >
          {t("Send request")}
        </button>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="text-[12px] text-slate-500">{t("They choose whether to accept.")}</div>
        <button
          type="button"
          className="shrink-0 text-[12px] font-semibold text-slate-500 underline decoration-slate-300 underline-offset-2 transition hover:text-slate-700"
          onClick={openInviteEmail}
          title={t("For people who don't have an Elelany account yet")}
        >
          {t("Email invite")}
        </button>
      </div>

      {inviteStatus ? <div className="mt-2 text-[12px] font-medium text-slate-600">{inviteStatus}</div> : null}

      {outgoingContactRequests.length ? (
        <div className="mt-3 border-t border-slate-100 pt-2">
          <div className="mb-1 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">{t("Waiting for a reply")}</div>
          {outgoingContactRequests.map((request) => (
            <div key={request.id} className="flex items-center gap-2 py-1">
              <AvatarCircle imageUrl={getAvatarUrl(request.recipient as ProfileWithAvatar | null)} label={request.recipient?.display_name} size="sm" />
              <div className="min-w-0 truncate text-[13px] font-medium text-slate-600">
                {request.recipient?.display_name || t("User")}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );

  const contactRequestsBand = incomingContactRequests.length ? (
    <div className="border-b border-emerald-100 bg-emerald-50/70 px-4 py-3">
      <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">
        {incomingContactRequests.length === 1 ? t("Contact request") : t("{count} contact requests", { count: incomingContactRequests.length })}
      </div>

      <div className="space-y-2">
        {incomingContactRequests.map((request) => (
          <div key={request.id} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm">
            <AvatarCircle imageUrl={getAvatarUrl(request.requester as ProfileWithAvatar | null)} label={request.requester?.display_name} size="sm" />

            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-semibold text-slate-900">
                {request.requester?.display_name || t("Someone")}
              </div>
              <div className="leading-tight text-[12px] text-slate-500">{t("wants to connect with you")}</div>
            </div>

            <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                className="rounded-xl bg-emerald-400 px-3 py-1.5 text-[13px] font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                onClick={() => void respondToContactRequest(request, true)}
                disabled={contactRequestBusyId === request.id}
              >
                {t("Accept")}
              </button>
              <button
                type="button"
                className="rounded-xl bg-slate-100 px-3 py-1.5 text-[13px] font-semibold text-slate-600 transition hover:bg-slate-200 disabled:opacity-50"
                onClick={() => void respondToContactRequest(request, false)}
                disabled={contactRequestBusyId === request.id}
              >
                {t("Ignore")}
              </button>
            </div>
          </div>
        ))}
      </div>

      {contactRequestError ? (
        <div className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-[12px] font-medium text-rose-600">
          {contactRequestError}
        </div>
      ) : null}
    </div>
  ) : null;

  const contactsList = (
    <ContactsList
      contacts={contactsAtoZ}
      waiting={outgoingContactRequests.map((request) => ({ id: request.id, profile: request.recipient as Profile | null }))}
      search={phoneLayout ? contactSearch : query}
      activeId={!phoneLayout && activeConversation?.type === "direct" ? activeOtherUser?.id : undefined}
      calling={callStatus !== "idle"}
      isOnline={(contact) => isUserOnline(contact.id)}
      renderAvatar={(contact, showPresence) => <AvatarCircle imageUrl={getAvatarUrl(contact)} label={contact?.display_name} online={isUserOnline(contact?.id)} showPresence={showPresence} />}
      onOpen={(contact) => setProfileContactId(contact.id)}
      onCall={(contact, mode) => void callContact(contact, mode)}
    />
  );

  const profileContact = contactsAtoZ.find((contact) => contact.id === profileContactId);
  const leaveProfile = (then: () => unknown) => {
    setProfileContactId("");
    void then();
  };
  const contactProfile = profileContact ? (
    <ContactProfile
      contact={profileContact}
      online={isUserOnline(profileContact.id)}
      groups={conversations.filter((item) => item.isGroup && !hiddenConversationIds.includes(item.conversation.id) && item.members.some((member) => member.id === profileContact.id))}
      calling={callStatus !== "idle"}
      avatar={<AvatarCircle imageUrl={getAvatarUrl(profileContact)} label={profileContact.display_name} size="xl" online={isUserOnline(profileContact.id)} showPresence />}
      renderGroupAvatar={(group) => <AvatarCircle imageUrl={group.avatarUrl} label={group.displayName} />}
      onMessage={() => leaveProfile(() => openContact(profileContact))}
      onCall={(mode) => leaveProfile(() => callContact(profileContact, mode))}
      onOpenGroup={(group) => leaveProfile(() => openConversation(group, { keepLeftPanelMode: true }))}
      onClose={() => setProfileContactId("")}
    />
  ) : null;

  if (!authChecked) return <SplashScreen />;
  if (!session) return <AuthScreen />;

  const stickerManager = stickerManagerOpen ? (
    <div className="mb-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3">
      <div className="mb-2 text-[14px] font-semibold text-slate-700">{t("Create custom sticker pack")}</div>
      <div className="grid gap-2">
        <input
          value={newStickerPackName}
          onChange={(event) => setNewStickerPackName(event.target.value)}
          placeholder={t("Sticker pack name")}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[14px] outline-none focus:border-emerald-300 max-md:text-[16px]"
        />
        <input ref={stickerPackInputRef} type="file" accept="image/*" multiple onChange={handleStickerPackFiles} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px]" />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={saveNewStickerPack} className="rounded-xl bg-emerald-500 px-3 py-2 text-[13px] font-semibold text-white transition hover:bg-emerald-600">{t("Save pack")}</button>
          {newStickerPackStatus ? <span className="text-[12px] text-slate-500">{newStickerPackStatus}</span> : null}
        </div>
      </div>

      {customStickerPacks.length ? (
        <div className="mt-3 border-t border-slate-200 pt-3">
          <div className="mb-2 text-[13px] font-semibold text-slate-700">{t("Existing custom packs")}</div>
          <div className="flex flex-wrap gap-2">
            {customStickerPacks.map((pack) => (
              <div key={pack.id} className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-[12px] shadow-sm">
                <span className="font-semibold text-slate-700">{pack.name}</span>
                <span className="text-slate-400">{pack.stickers.length}</span>
                <button type="button" onClick={() => deleteStickerPack(pack.id)} className="text-rose-500 hover:text-rose-700">✕</button>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  ) : null;

  return (
    <>
      <style>{`
        .elelany-lato,
        .elelany-lato * {
          font-family: 'Lato', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        }

        @keyframes elelanyUnreadRibbonIn {
          0% {
            opacity: 0;
            transform: translateY(4px);
          }
          100% {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes elelanyUnreadRibbonOut {
          0% {
            opacity: 1;
            transform: translateY(0);
          }
          100% {
            opacity: 0;
            transform: translateY(-4px);
          }
        }

        @keyframes elelanyUnreadRibbonFold {
          0% {
            max-height: 34px;
          }
          100% {
            max-height: 0;
            margin-block: 0;
          }
        }

        .elelany-unread-separator {
          transform-origin: center;
          will-change: opacity, transform;
        }

        .elelany-unread-separator-enter {
          animation: elelanyUnreadRibbonIn 260ms ease-out both;
        }

        .elelany-unread-separator-exit {
          animation: elelanyUnreadRibbonOut 240ms ease-in both;
          pointer-events: none;
        }

        /* Coming back to the window: the line gives its room away little by little, so the chat does not jump. */
        @media (min-width: 768px) {
          .elelany-unread-separator-exit {
            overflow: hidden;
            animation: elelanyUnreadRibbonOut 240ms ease-in both, elelanyUnreadRibbonFold 240ms ease-in-out both;
          }
        }

        .elelany-typing-dots i {
          width: 5px;
          height: 5px;
          border-radius: 9999px;
          background: var(--accent-400, #94a3b8);
          display: inline-block;
          animation: elelanyTypingDot 1.1s ease-in-out infinite;
        }
        .elelany-typing-dots i:nth-child(2) { animation-delay: 0.16s; }
        .elelany-typing-dots i:nth-child(3) { animation-delay: 0.32s; }

        @keyframes elelanyTypingDot {
          0%, 70%, 100% { opacity: 0.32; transform: translateY(0); }
          35% { opacity: 1; transform: translateY(-2px); }
        }

        .elelany-lato .message-copy {
          font-size: 18px;
          line-height: 30px;
          user-select: text !important;
          -webkit-user-select: text !important;
          cursor: text;
          -webkit-user-drag: none;
        }

        .elelany-lato .message-copy *,
        .elelany-lato .mine-message-bubble,
        .elelany-lato .other-message-bubble,
        .elelany-lato .animated-emoji-message-content,
        .elelany-lato .sticker-message-content,
        .elelany-lato .attachment-message-content,
        .elelany-lato .plain-emoji-message-content {
          user-select: text !important;
          -webkit-user-select: text !important;
          cursor: text;
          -webkit-user-drag: none;
        }

        .elelany-lato .message-copy::selection,
        .elelany-lato .message-copy *::selection {
          background: color-mix(in srgb, var(--accent-200) 72%, rgb(var(--surface)));
          color: rgb(var(--slate-900));
        }

        .elelany-lato .message-copy img,
        .elelany-lato .message-copy svg {
          user-select: none !important;
          -webkit-user-select: none !important;
          -webkit-user-drag: none !important;
        }

        .elelany-lato .composer-copy {
          font-size: 18px;
          line-height: 30px;
        }

        .elelany-lato .composer-toolbar button,
        .elelany-lato .message-action-button {
          font-family: 'Lato', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
          -webkit-font-smoothing: antialiased;
          text-rendering: geometricPrecision;
        }

        .elelany-lato .composer-toolbar {
          --rich-tool-button: 40px;
          --rich-tool-icon: 22px;
          --media-tool-button: 40px;
          --media-tool-icon: 23px;
        }

        .elelany-lato .composer-toolbar.elelany-rich-icons-small {
          --rich-tool-button: 36px;
          --rich-tool-icon: 20px;
          --media-tool-button: 36px;
          --media-tool-icon: 21px;
        }

        .elelany-lato .composer-toolbar.elelany-rich-icons-large {
          --rich-tool-button: 46px;
          --rich-tool-icon: 25px;
          --media-tool-button: 46px;
          --media-tool-icon: 26px;
        }

        .elelany-lato .composer-toolbar svg {
          width: 18px;
          height: 18px;
          stroke-width: 1.15;
        }

        .elelany-lato .composer-toolbar .rich-editor-tool {
          width: var(--rich-tool-button) !important;
          height: var(--rich-tool-button) !important;
        }

        .elelany-lato .composer-toolbar .composer-media-tool {
          width: var(--media-tool-button) !important;
          height: var(--media-tool-button) !important;
        }

        .elelany-lato .composer-toolbar .rich-editor-tool svg,
        .elelany-lato .composer-toolbar .rich-editor-svg {
          width: var(--rich-tool-icon) !important;
          height: var(--rich-tool-icon) !important;
          stroke-width: 1.4 !important;
          shape-rendering: geometricPrecision;
          vector-effect: non-scaling-stroke;
          transform: translateZ(0);
        }

        .elelany-lato .composer-toolbar .composer-media-tool svg,
        .elelany-lato .composer-toolbar .composer-media-svg {
          width: var(--media-tool-icon) !important;
          height: var(--media-tool-icon) !important;
          shape-rendering: geometricPrecision;
          vector-effect: non-scaling-stroke;
          transform: translateZ(0);
        }

        .elelany-lato .composer-toolbar .rich-editor-tool svg *,
        .elelany-lato .composer-toolbar .composer-media-tool svg * {
          vector-effect: non-scaling-stroke;
        }

        .elelany-lato .composer-toolbar .rich-editor-tool,
        .elelany-lato .composer-toolbar .composer-media-tool {
          position: relative;
        }

        .elelany-lato .composer-toolbar .rich-editor-active {
          background-color: color-mix(in srgb, var(--accent-50) 78%, rgb(var(--surface))) !important;
          color: var(--accent-700) !important;
          box-shadow: 0 8px 20px rgba(15, 23, 42, 0.08) !important;
        }

        /* Only where there is a mouse: after a tap, a touch screen leaves the button looking hovered. */
        @media (hover: hover) and (pointer: fine) {
          .elelany-lato .composer-toolbar .rich-editor-tool:hover,
          .elelany-lato .composer-toolbar .composer-media-tool:hover {
            background-color: color-mix(in srgb, var(--accent-50) 78%, rgb(var(--surface))) !important;
            color: var(--accent-700) !important;
            box-shadow: 0 8px 20px rgba(15, 23, 42, 0.08) !important;
          }
        }

        .elelany-lato .composer-toolbar .rich-editor-tool[aria-label]::after,
        .elelany-lato .composer-toolbar .composer-media-tool[aria-label]::after {
          content: attr(aria-label);
          position: absolute;
          left: 50%;
          bottom: calc(100% + 8px);
          z-index: 60;
          max-width: 170px;
          transform: translateX(-50%) translateY(4px);
          white-space: nowrap;
          border-radius: 999px;
          border: 1px solid color-mix(in srgb, var(--accent-100) 75%, rgb(var(--surface)));
          background: rgb(var(--surface) / 0.96);
          color: rgb(var(--slate-700));
          box-shadow: 0 12px 30px rgba(15,23,42,0.14);
          padding: 6px 10px;
          font-size: 12px;
          font-weight: 800;
          line-height: 1;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.16s ease, transform 0.16s ease;
          transition-delay: 0s;
        }

        .elelany-lato .composer-toolbar .rich-editor-tool[aria-label]:hover::after,
        .elelany-lato .composer-toolbar .composer-media-tool[aria-label]:hover::after {
          opacity: 1;
          transform: translateX(-50%) translateY(0);
          transition-delay: 1s;
        }

        /* On a touch screen a tap counts as hovering, and the name would stay. */
        @media not all and (hover: hover) and (pointer: fine) {
          .elelany-lato .composer-toolbar [aria-label]::after {
            display: none;
          }
        }

        .elelany-lato .rich-editor-popover {
          border-color: color-mix(in srgb, var(--accent-100) 82%, rgb(var(--surface))) !important;
          box-shadow: 0 24px 68px rgba(15,23,42,0.16), 0 0 0 1px rgb(var(--surface) / 0.78) inset !important;
        }

        .elelany-lato .rich-editor-popover-header {
          background: linear-gradient(135deg, color-mix(in srgb, var(--accent-50) 92%, rgb(var(--surface))), rgb(var(--surface) / 0.96), rgb(var(--orange-50))) !important;
          border-color: color-mix(in srgb, var(--accent-100) 55%, rgb(var(--surface))) !important;
        }

        @media (hover: hover) and (pointer: fine) {
          .elelany-lato .rich-editor-popover-action:hover,
          .elelany-lato .rich-editor-popover-close:hover,
          .elelany-lato .rich-editor-size-choice:hover,
          .elelany-lato .rich-editor-mode-choice:hover {
            background-color: color-mix(in srgb, var(--accent-50) 72%, rgb(var(--surface))) !important;
            border-color: color-mix(in srgb, var(--accent-100) 92%, rgb(var(--surface))) !important;
          }
        }

        .elelany-lato .rich-editor-popover-body {
          background:
            radial-gradient(circle at top left, color-mix(in srgb, var(--accent-50) 70%, transparent), transparent 38%),
            linear-gradient(180deg, rgb(var(--surface) / 0.98), rgb(var(--slate-50) / 0.92)) !important;
        }

        .elelany-lato .rich-editor-swatch-grid {
          grid-template-columns: repeat(3, minmax(0, 1fr));
        }

        .elelany-lato .rich-editor-swatch-card {
          background:
            linear-gradient(145deg, rgb(var(--surface) / 0.9), rgb(var(--surface) / 0.42)),
            var(--swatch-color) !important;
          border-color: rgb(var(--surface) / 0.78) !important;
          box-shadow: 0 10px 24px rgba(15, 23, 42, 0.10), inset 0 1px 0 rgb(var(--surface) / 0.65) !important;
        }

        @media (hover: hover) and (pointer: fine) {
          .elelany-lato .rich-editor-swatch-card:hover {
            transform: translateY(-2px) scale(1.02);
            box-shadow: 0 16px 34px rgba(15, 23, 42, 0.14), 0 0 0 3px color-mix(in srgb, var(--accent-100) 70%, rgb(var(--surface))) !important;
          }
        }

        .elelany-lato .rich-editor-swatch-sample {
          background: rgb(var(--surface) / 0.78);
          color: rgb(var(--slate-900));
          box-shadow: inset 0 0 0 1px rgb(var(--surface) / 0.65);
        }



        .elelany-lato .rich-editor-palette-grid {
          display: grid;
          grid-template-columns: repeat(6, minmax(0, 1fr));
          gap: 5px;
          align-items: stretch;
        }

        .elelany-lato .rich-editor-palette-choice {
          position: relative;
          display: flex;
          min-height: 42px;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          overflow: hidden;
          border-radius: 14px;
          border: 1px solid rgb(var(--surface) / 0.9);
          background:
            radial-gradient(circle at 28% 18%, rgb(var(--surface) / 0.96), rgb(var(--surface) / 0.50) 38%, transparent 64%),
            linear-gradient(145deg, color-mix(in srgb, var(--swatch-color) 20%, rgb(var(--surface))), rgb(var(--surface) / 0.94));
          box-shadow: 0 7px 16px rgba(15,23,42,0.08), inset 0 1px 0 rgb(var(--surface) / 0.9);
          padding: 4px 3px 6px;
          text-align: center;
          transition: transform 0.14s ease, box-shadow 0.14s ease, border-color 0.14s ease;
        }

        .elelany-lato .rich-editor-palette-choice::after {
          content: "";
          position: absolute;
          left: 9px;
          right: 9px;
          bottom: 4px;
          height: 2px;
          border-radius: 999px;
          background: var(--swatch-color);
          opacity: 0.65;
        }

        @media (hover: hover) and (pointer: fine) {
          .elelany-lato .rich-editor-palette-choice:hover {
            transform: translateY(-1px);
            border-color: color-mix(in srgb, var(--swatch-color) 48%, rgb(var(--surface)));
            box-shadow: 0 12px 26px rgba(15,23,42,0.13), 0 0 0 2px color-mix(in srgb, var(--swatch-color) 18%, rgb(var(--surface)));
          }
        }

        .elelany-lato .rich-editor-palette-orb {
          position: relative;
          display: inline-flex;
          height: 22px;
          width: 22px;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          border-radius: 999px;
          border: 1.5px solid rgb(var(--surface) / 0.96);
          color: rgb(var(--slate-900));
          box-shadow: 0 4px 9px rgba(15,23,42,0.12), inset 0 1px 0 rgb(var(--surface) / 0.6);
          font-size: 8px;
          font-weight: 950;
        }

        .elelany-lato .rich-editor-palette-orb::before {
          content: "";
          position: absolute;
          inset: 0;
          background: radial-gradient(circle at 28% 24%, rgb(var(--surface) / 0.88), transparent 34%);
          pointer-events: none;
        }

        .elelany-lato .rich-editor-highlight-preview {
          position: relative;
          z-index: 1;
          border-radius: 5px;
          background: rgb(var(--surface) / 0.72);
          padding: 0 1px;
          color: rgb(var(--slate-700));
          line-height: 1.1;
        }

        .elelany-lato .rich-editor-palette-name {
          position: relative;
          z-index: 1;
          display: block !important;
          max-width: 43px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          color: rgb(var(--slate-600));
          font-size: 7.5px;
          font-weight: 900;
          letter-spacing: -0.02em;
          line-height: 1;
        }


        /* Simple compact cubic palette: same cubic idea, only smaller and without shine/radiant effects */
        .elelany-lato .rich-editor-palette-grid,
        .elelany-lato .rich-editor-swatch-grid {
          display: grid !important;
          grid-template-columns: repeat(6, minmax(0, 1fr)) !important;
          gap: 6px !important;
        }

        .elelany-lato .rich-editor-palette-choice,
        .elelany-lato .rich-editor-swatch-card,
        .elelany-lato .rich-editor-swatch {
          height: 34px !important;
          min-height: 34px !important;
          width: 100% !important;
          padding: 0 !important;
          border-radius: 9px !important;
          overflow: hidden !important;
          border: 1px solid rgba(15,23,42,0.10) !important;
          background: var(--swatch-color, currentColor) !important;
          box-shadow: 0 3px 8px rgba(15,23,42,0.08) !important;
        }

        @media (hover: hover) and (pointer: fine) {
          .elelany-lato .rich-editor-palette-choice:hover,
          .elelany-lato .rich-editor-swatch-card:hover,
          .elelany-lato .rich-editor-swatch:hover {
            transform: translateY(-1px) !important;
            border-color: color-mix(in srgb, var(--accent-200) 72%, rgba(15,23,42,0.16)) !important;
            box-shadow: 0 6px 13px rgba(15,23,42,0.12) !important;
          }
        }

        .elelany-lato .rich-editor-palette-choice::after,
        .elelany-lato .rich-editor-palette-orb::before {
          display: none !important;
        }

        .elelany-lato .rich-editor-palette-orb {
          height: 100% !important;
          width: 100% !important;
          border: 0 !important;
          border-radius: 9px !important;
          background: transparent !important;
          box-shadow: none !important;
          font-size: 10px !important;
        }

        .elelany-lato .rich-editor-palette-orb > span,
        .elelany-lato .rich-editor-highlight-preview {
          display: inline-flex !important;
          min-width: 23px !important;
          height: 17px !important;
          align-items: center !important;
          justify-content: center !important;
          border-radius: 5px !important;
          background: rgb(var(--surface) / 0.82) !important;
          color: rgb(var(--slate-900)) !important;
          font-size: 9px !important;
          font-weight: 950 !important;
          line-height: 1 !important;
          padding: 0 2px !important;
          box-shadow: none !important;
        }

        .elelany-lato .rich-editor-palette-name {
          display: none !important;
        }

        .elelany-lato .rich-editor-reset-card {
          background: linear-gradient(135deg, rgb(var(--surface) / 0.98), color-mix(in srgb, var(--accent-50) 68%, rgb(var(--surface)))) !important;
        }

        .elelany-lato .rich-editor-mode-selected {
          background-color: color-mix(in srgb, var(--accent-50) 72%, rgb(var(--surface))) !important;
          border-color: color-mix(in srgb, var(--accent-200) 76%, rgb(var(--surface))) !important;
        }

        .elelany-lato .rich-editor-reset-label,
        .elelany-lato .rich-editor-accent-text {
          color: var(--accent-700) !important;
        }

        .elelany-lato .rich-editor-swatch:focus {
          --tw-ring-color: color-mix(in srgb, var(--accent-200) 85%, transparent) !important;
        }

        @media (hover: hover) and (pointer: fine) {
          .elelany-lato .rich-editor-swatch:hover {
            --tw-ring-color: color-mix(in srgb, var(--accent-200) 85%, transparent) !important;
          }
        }


        /* Final plain compact color cubes: no text, no border, no shine */
        .elelany-lato .rich-editor-palette-grid,
        .elelany-lato .rich-editor-swatch-grid {
          display: grid !important;
          grid-template-columns: repeat(8, 26px) !important;
          justify-content: center !important;
          gap: 6px !important;
        }

        .elelany-lato .rich-editor-palette-choice,
        .elelany-lato .rich-editor-swatch-card,
        .elelany-lato .rich-editor-swatch {
          width: 26px !important;
          height: 26px !important;
          min-height: 26px !important;
          max-height: 26px !important;
          padding: 0 !important;
          border: 0 !important;
          border-radius: 7px !important;
          background: var(--swatch-color, currentColor) !important;
          box-shadow: 0 2px 5px rgba(15,23,42,0.12) !important;
          overflow: hidden !important;
        }

        .elelany-lato .rich-editor-palette-choice::before,
        .elelany-lato .rich-editor-palette-choice::after,
        .elelany-lato .rich-editor-swatch-card::before,
        .elelany-lato .rich-editor-swatch-card::after,
        .elelany-lato .rich-editor-swatch::before,
        .elelany-lato .rich-editor-swatch::after {
          display: none !important;
          content: none !important;
        }

        .elelany-lato .rich-editor-palette-choice:focus-visible,
        .elelany-lato .rich-editor-swatch-card:focus-visible,
        .elelany-lato .rich-editor-swatch:focus-visible {
          transform: translateY(-1px) !important;
          box-shadow: 0 5px 12px rgba(15,23,42,0.16), 0 0 0 3px color-mix(in srgb, var(--accent-100) 82%, rgb(var(--surface))) !important;
          outline: none !important;
        }

        @media (hover: hover) and (pointer: fine) {
          .elelany-lato .rich-editor-palette-choice:hover,
          .elelany-lato .rich-editor-swatch-card:hover,
          .elelany-lato .rich-editor-swatch:hover {
            transform: translateY(-1px) !important;
            box-shadow: 0 5px 12px rgba(15,23,42,0.16), 0 0 0 3px color-mix(in srgb, var(--accent-100) 82%, rgb(var(--surface))) !important;
            outline: none !important;
          }
        }

        .elelany-lato .rich-editor-palette-orb,
        .elelany-lato .rich-editor-palette-name,
        .elelany-lato .rich-editor-highlight-preview,
        .elelany-lato .rich-editor-swatch-sample,
        .elelany-lato .rich-editor-swatch-label {
          display: none !important;
        }

        .elelany-lato .composer-action-banner {
          background: linear-gradient(135deg, color-mix(in srgb, var(--accent-50) 86%, rgb(var(--surface))), rgb(var(--surface) / 0.96)) !important;
          border-color: color-mix(in srgb, var(--accent-100) 82%, rgb(var(--surface))) !important;
          color: rgb(var(--slate-600)) !important;
          box-shadow: 0 12px 34px rgba(15,23,42,0.08), inset 0 1px 0 rgb(var(--surface) / 0.76);
        }

        .elelany-lato .composer-action-banner-title {
          color: rgb(var(--slate-700)) !important;
        }

        @media (hover: hover) and (pointer: fine) {
          .elelany-lato .composer-action-banner-close:hover {
            background-color: color-mix(in srgb, var(--accent-100) 62%, rgb(var(--surface))) !important;
          }
        }

        .elelany-lato .message-forward-dialog {
          background: linear-gradient(145deg, rgb(var(--surface)), color-mix(in srgb, var(--accent-50) 70%, rgb(var(--surface)))) !important;
          border-color: color-mix(in srgb, var(--accent-100) 84%, rgb(var(--surface))) !important;
          color: rgb(var(--slate-600)) !important;
        }

        .elelany-lato .message-forward-preview {
          background-color: color-mix(in srgb, var(--accent-50) 78%, rgb(var(--surface))) !important;
          border-color: color-mix(in srgb, var(--accent-100) 76%, rgb(var(--surface))) !important;
          color: rgb(var(--slate-600)) !important;
        }

        .elelany-lato .message-forward-chat {
          border-color: color-mix(in srgb, var(--accent-100) 64%, rgb(var(--slate-200))) !important;
        }

        @media (hover: hover) and (pointer: fine) {
          .elelany-lato .message-forward-chat:hover {
            background-color: color-mix(in srgb, var(--accent-50) 76%, rgb(var(--surface))) !important;
            border-color: color-mix(in srgb, var(--accent-200) 86%, rgb(var(--surface))) !important;
          }
        }

        .elelany-lato .screenshot-editor-canvas {
          touch-action: none;
          cursor: crosshair;
          image-rendering: auto;
        }

        .elelany-lato img[data-twemoji="true"],
        .elelany-lato .twemoji-inline {
          display: inline-block;
          width: 1em;
          height: 1em;
          vertical-align: -0.12em;
          object-fit: contain;
          background: transparent !important;
          border: 0 !important;
          box-shadow: none !important;
          image-rendering: auto;
        }

        .elelany-lato .twemoji-message {
          display: inline-block;
          width: 0.95em;
          height: 0.95em;
          vertical-align: -0.08em;
          object-fit: contain;
          margin: 0 0.035em;
        }

        .elelany-lato .twemoji-composer {
          display: inline-block;
          width: 1.1em;
          height: 1.1em;
          vertical-align: -0.16em;
          object-fit: contain;
          margin: 0 0.04em;
          background: transparent !important;
          border: 0 !important;
          box-shadow: none !important;
        }

        .elelany-lato .plain-emoji-message-content .message-copy {
          font-size: 84px !important;
          line-height: 1 !important;
        }

        .elelany-lato .plain-emoji-message-content img[data-twemoji="true"],
        .elelany-lato .plain-emoji-message-content .twemoji-message {
          display: inline-block;
          width: 0.95em !important;
          height: 0.95em !important;
          vertical-align: -0.08em !important;
          object-fit: contain;
          margin: 0 0.035em;
          background: transparent !important;
          border: 0 !important;
          box-shadow: none !important;
        }

        .elelany-lato .composer-copy img[data-twemoji="true"] {
          display: inline-block;
          width: 1.1em;
          height: 1.1em;
          vertical-align: -0.16em;
          object-fit: contain;
          margin: 0 0.04em;
          background: transparent !important;
          border: 0 !important;
          box-shadow: none !important;
        }

        .elelany-lato .message-copy span[style*="background-color"],
        .elelany-lato .composer-copy span[style*="background-color"] {
          border-radius: 0.32em;
          padding: 0.02em 0.16em;
          -webkit-box-decoration-break: clone;
          box-decoration-break: clone;
        }

        .elelany-lato .message-copy span[style*="background-color: transparent"],
        .elelany-lato .composer-copy span[style*="background-color: transparent"] {
          border-radius: 0;
          padding: 0;
        }

        .elelany-lato aside .text-[15px],
        .elelany-lato aside .text-[17px],
        .elelany-lato aside input,
        .elelany-lato aside button {
          font-size: 16px;
          line-height: 23px;
        }

        .elelany-lato aside .text-[13px] {
          font-size: 13px;
          line-height: 17px;
        }

        .elelany-lato.elelany-size-compact {
          --message-font-size: 17px;
          --message-line-height: 29px;
          --sidebar-font-size: 15px;
          --sidebar-line-height: 22px;
          --header-font-size: 15px;
        }

        .elelany-lato.elelany-size-normal {
          --message-font-size: 18px;
          --message-line-height: 30px;
          --sidebar-font-size: 16px;
          --sidebar-line-height: 23px;
          --header-font-size: 16px;
        }

        .elelany-lato.elelany-size-large {
          --message-font-size: 19px;
          --message-line-height: 32px;
          --sidebar-font-size: 17px;
          --sidebar-line-height: 25px;
          --header-font-size: 17px;
        }

        .elelany-lato .message-copy {
          font-size: var(--message-font-size) !important;
          line-height: var(--message-line-height) !important;
        }

        .elelany-lato .composer-copy {
          font-size: var(--message-font-size) !important;
          line-height: var(--message-line-height) !important;
        }

        .elelany-lato aside .text-[15px],
        .elelany-lato aside .text-[16px],
        .elelany-lato aside .text-[17px],
        .elelany-lato aside input,
        .elelany-lato aside button {
          font-size: var(--sidebar-font-size) !important;
          line-height: var(--sidebar-line-height) !important;
        }

        .elelany-lato.app-bg,
        .elelany-lato .app-bg {
          background: rgb(var(--page)) !important;
          transition: background 0.24s ease;
        }

        .elelany-lato.app-bg > div {
          /* Same gray as the sidebar, so the floating message card sits on one
             even gray ground. */
          background: rgb(var(--ground)) !important;
          transition: background 0.24s ease, border-color 0.24s ease, box-shadow 0.24s ease;
        }

        .elelany-lato:not(.accent-effect-plain) .mine-message-bubble {
          background:
            linear-gradient(135deg,
              color-mix(in srgb, var(--app-gradient-a) 76%, rgb(var(--surface))),
              color-mix(in srgb, var(--app-gradient-b) 58%, rgb(var(--surface))),
              color-mix(in srgb, var(--app-gradient-c) 62%, rgb(var(--surface)))
            ) !important;
          border: 1px solid color-mix(in srgb, var(--app-gradient-b) 34%, rgb(var(--surface))) !important;
          box-shadow: 0 4px 14px rgba(15, 23, 42, 0.055) !important;
        }

        .elelany-lato:not(.accent-effect-plain) .other-message-bubble {
          border-color: color-mix(in srgb, var(--app-gradient-b) 30%, rgb(var(--surface))) !important;
          /* Received bubbles: a very light gray instead of white. */
          background: rgb(var(--bubble)) !important;
        }

        .elelany-lato:not(.accent-effect-plain) .composer-surface {
          background: rgb(var(--surface)) !important;
          border-color: rgb(var(--frame)) !important;
        }

        .elelany-lato:not(.accent-effect-plain) .composer-toolbar {
          /* The icons row stays white whatever theme colour is selected. */
          background: transparent !important;
          border-color: transparent !important;
        }

        .elelany-lato:not(.accent-effect-plain) .composer-toolbar button[data-open="true"] {
          background: color-mix(in srgb, var(--app-gradient-b) 38%, rgb(var(--surface))) !important;
          color: var(--accent-700) !important;
        }

        @media (hover: hover) and (pointer: fine) {
          .elelany-lato:not(.accent-effect-plain) .composer-toolbar button:hover {
            background: color-mix(in srgb, var(--app-gradient-b) 38%, rgb(var(--surface))) !important;
            color: var(--accent-700) !important;
          }
        }

        .elelany-lato:not(.accent-effect-plain) .activity-message-highlight {
          outline-color: color-mix(in srgb, var(--app-gradient-b) 72%, rgb(var(--surface))) !important;
          box-shadow:
            0 0 0 13px color-mix(in srgb, var(--app-gradient-a) 66%, rgb(var(--surface))),
            0 18px 42px rgba(15, 23, 42, 0.20) !important;
        }

        .elelany-lato .message-flow-surface {
          background-color: rgb(var(--surface)) !important;
        }

        .elelany-lato .message-flow-surface {
          background: rgb(var(--surface)) !important;
          background-image: none !important;
        }

        .elelany-lato .message-flow-surface::before {
          content: none !important;
          display: none !important;
          background: none !important;
        }

        .elelany-lato .message-flow-surface > * {
          position: relative;
          z-index: 1;
        }

        .elelany-lato .bg-emerald-400 {
          background-color: var(--accent-400) !important;
        }

        @media (hover: hover) and (pointer: fine) {
          .elelany-lato .hover\:bg-emerald-500:hover {
            background-color: var(--accent-500) !important;
          }
        }

        .elelany-lato .bg-emerald-50,
        .elelany-lato .bg-emerald-50\/35 {
          background-color: var(--accent-50) !important;
        }

        .elelany-lato .bg-emerald-100\/60 {
          background-color: color-mix(in srgb, var(--accent-100) 60%, transparent) !important;
        }

        .elelany-lato .bg-emerald-200\/70 {
          background-color: color-mix(in srgb, var(--accent-200) 70%, transparent) !important;
        }

        .elelany-lato .border-emerald-50,
        .elelany-lato .border-emerald-100,
        .elelany-lato .border-emerald-200 {
          border-color: var(--accent-100) !important;
        }

        .elelany-lato .text-emerald-500 {
          color: var(--accent-500) !important;
        }

        .elelany-lato .text-emerald-700,
        .elelany-lato .text-emerald-800 {
          color: var(--accent-700) !important;
        }

        .elelany-lato .bg-emerald-50\/90 {
          background-color: color-mix(in srgb, var(--accent-50) 90%, rgb(var(--surface))) !important;
        }

        .elelany-lato .active-chat-row {
          /* Same colour as the Send button (accent-400). */
          background-color: var(--accent-400) !important;
        }
        /* Text on the accent-coloured active row is white for contrast. */
        .elelany-lato .active-chat-row .active-chat-title,
        .elelany-lato .active-chat-row .active-chat-preview {
          color: #ffffff !important;
        }

        @media (hover: hover) and (pointer: fine) {
          .elelany-lato .hover\:border-emerald-100:hover {
            border-color: var(--accent-100) !important;
          }
        }

        .elelany-lato .ring-emerald-200\/70 {
          --tw-ring-color: color-mix(in srgb, var(--accent-200) 70%, transparent) !important;
        }

        .elelany-lato .focus\:border-emerald-200:focus,
        .elelany-lato .focus\:border-emerald-300:focus {
          border-color: var(--accent-300) !important;
        }

        .elelany-lato .message-copy {
          color: rgb(var(--slate-700));
        }
        .elelany-lato .mine-message-bubble {
          background-color: color-mix(in srgb, var(--accent-50) 55%, rgb(var(--surface))) !important;
          border-color: transparent !important;
          border-width: 0 !important;
          box-shadow: 0 1px 2px rgb(15 23 42 / 0.045) !important;
        }

        .elelany-lato .other-message-bubble {
          border-color: var(--accent-50) !important;
          /* Received bubbles: a very light gray instead of white. */
          background-color: rgb(var(--bubble)) !important;
        }

        .elelany-lato .composer-surface {
          background-color: rgb(var(--surface)) !important;
          /* Very thin, very light gray frame with little rounded corners. */
          border: 1px solid rgb(var(--frame)) !important;
          border-radius: 12px !important;
        }

        .elelany-lato [aria-label="Resize composer"],
        .elelany-lato [aria-label="Resize composer"]:hover,
        .elelany-lato [aria-label="Resize composer"]:active,
        .elelany-lato [aria-label="Resize composer"]:focus,
        .elelany-lato [aria-label="Drag to resize left panel"],
        .elelany-lato [aria-label="Drag to resize left panel"]:hover,
        .elelany-lato [aria-label="Drag to resize left panel"]:active,
        .elelany-lato [aria-label="Drag to resize left panel"]:focus {
          background: transparent !important;
          outline: none !important;
          box-shadow: none !important;
          -webkit-tap-highlight-color: transparent;
        }

        @media (hover: hover) and (pointer: fine) {
          .elelany-lato .composer-toolbar button:hover,
          .elelany-lato .reaction-hover:hover {
            background-color: var(--accent-50) !important;
            color: var(--accent-700) !important;
          }
        }

        .elelany-lato .mine-message-bubble.ring-2 {
          --tw-ring-color: color-mix(in srgb, var(--accent-200) 40%, transparent) !important;
        }
        .elelany-lato .sticker-message-content,
        .elelany-lato .sticker-message-content * {
          background-color: transparent !important;
          border-color: transparent !important;
          box-shadow: none !important;
        }

        .elelany-lato .sticker-message-content [data-sticker] {
          background: transparent !important;
          border: 0 !important;
          box-shadow: none !important;
          padding: 0 !important;
          margin: 0 !important;
        }

        .elelany-lato .sticker-message-content img[data-sticker] {
          max-width: 220px !important;
          max-height: 220px !important;
          width: 220px !important;
          height: 220px !important;
          object-fit: contain !important;
          display: block !important;
        }

        .elelany-lato .message-copy a:not([data-attachment]) {
          color: inherit;
          text-decoration: underline;
          text-underline-offset: 3px;
          overflow-wrap: anywhere;
          cursor: pointer;
        }

        .elelany-lato .attachment-message-content,
        .elelany-lato .attachment-message-content * {
          box-sizing: border-box;
        }

        .elelany-lato .attachment-message-content [data-attachment="image"] a,
        .elelany-lato .attachment-message-content [data-attachment="file"] {
          text-decoration: none !important;
        }

        .elelany-lato .attachment-message-content [data-attachment-icon] {
          flex-shrink: 0;
        }

        .elelany-lato .attachment-message-content img[data-attachment-image] {
          max-width: 320px !important;
          max-height: 320px !important;
          width: auto !important;
          height: auto !important;
          display: block !important;
          object-fit: cover !important;
          border-radius: 20px !important;
        }

        .elelany-lato .attachment-message-content [data-video-label] {
          position: relative;
          display: block;
          max-width: 100%;
          overflow: hidden;
          border-radius: 20px;
          background: #334155;
          cursor: pointer;
        }

        .elelany-lato .attachment-message-content [data-video-label] img {
          display: block;
          width: 100%;
          height: auto;
          object-fit: cover;
        }

        /* A white triangle on a dark disc, and the video's length below. */
        .elelany-lato .attachment-message-content [data-video-label]::before {
          content: "";
          position: absolute;
          top: 50%;
          left: 50%;
          width: 56px;
          height: 56px;
          transform: translate(-50%, -50%);
          border-radius: 999px;
          background: rgba(15, 23, 42, 0.55) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='white'%3E%3Cpath d='M8 5.500v13l10.500-6.500z'/%3E%3C/svg%3E") center / 32px no-repeat;
        }

        .elelany-lato .attachment-message-content [data-video-label]::after {
          content: attr(data-video-label);
          position: absolute;
          bottom: 10px;
          left: 10px;
          max-width: calc(100% - 20px);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          border-radius: 999px;
          padding: 2px 9px;
          background: rgba(15, 23, 42, 0.6);
          color: #ffffff;
          font-size: 13px;
          font-weight: 700;
          line-height: 18px;
        }

        .elelany-lato .activity-message-highlight {
          position: relative !important;
          z-index: 2 !important;
          outline: 4px solid color-mix(in srgb, var(--accent-400) 86%, #ffffff) !important;
          outline-offset: 7px !important;
          box-shadow:
            0 0 0 13px color-mix(in srgb, var(--accent-100) 78%, rgb(var(--surface))),
            0 18px 42px rgba(15, 23, 42, 0.22) !important;
          animation: elelany-activity-pulse 1.05s ease-in-out 5;
        }

        @keyframes elelany-activity-pulse {
          0%, 100% {
            transform: scale(1);
            filter: brightness(1);
          }
          50% {
            transform: scale(1.025);
            filter: brightness(1.06);
          }
        }

        /* On dark ground the mix with the surface would leave hardly any colour. */
        [data-theme="dark"] .elelany-lato .mine-message-bubble {
          background: var(--accent-100) !important;
        }

        [data-theme="dark"] .elelany-lato:not(.accent-effect-plain) .mine-message-bubble {
          background: linear-gradient(135deg, var(--app-gradient-a), var(--app-gradient-b), var(--app-gradient-c)) !important;
          border-color: transparent !important;
        }

        /* Words in the message box keep the colour that is sent. Here they only look lighter, as in messageColorsOnDark. */
        [data-theme="dark"] .composer-copy [style*="background-color: rgb"] {
          color: #1f2937;
        }
        ${COMPOSER_COLORS_ON_DARK}

      `}</style>

      <div className={`elelany-lato ${textSizeClass} accent-effect-${accentEffect} app-bg min-h-[var(--screen-height)] p-0 sm:p-4 md:p-6`} style={themeStyle}>
      {/* Full bleed on a phone; the floating card look starts at sm. "dvh"
          rather than vh so the browser's own chrome doesn't crop the composer.
          Nor may the page around it be any taller, or the keyboard would push
          the composer up too far. */}
      <div data-phone-view={settingsOpen ? "settings" : mobilePane} className="mx-auto flex h-[var(--screen-height)] max-w-7xl overflow-hidden rounded-none max-sm:pt-[env(safe-area-inset-top)] border-0 bg-ground [contain:layout] sm:h-[92vh] sm:shadow-2xl sm:rounded-[28px] sm:border sm:border-slate-100">
        <aside
          className={`group/list relative shrink-0 overflow-hidden bg-ground md:flex ${
            mobilePane === "list" ? "flex w-full max-md:!w-full" : "hidden"
          }`}
          style={{ width: `${sidebarWidth}px` }}
        >
          <div className="flex h-full w-full min-w-0 flex-col md:w-[390px] md:min-w-[390px]">
            <div className={`border-b border-slate-200 p-5 ${messagesPageOnly}`}>
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  className="relative rounded-full outline-none ring-0 transition hover:opacity-90"
                  onClick={() => avatarInputRef.current?.click()}
                  title={t("Change profile photo")}
                >
                  <AvatarCircle imageUrl={getAvatarUrl(currentProfile)} label={currentProfile?.display_name || session?.user.email} size="lg" online showPresence />
                </button>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarFileChange}
                />
                <div className="relative min-w-0 flex-1">
                  <h1 className="truncate text-[25px] font-semibold tracking-tight text-slate-900">Elelany</h1>

                  <div className="mt-1 flex min-w-0 items-center gap-2">
                    <p className="truncate text-[17px] font-medium text-slate-600">
                      {currentProfile?.display_name || session?.user.email?.split("@")[0] || t("User")}
                    </p>
                    <button
                      type="button"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[14px] font-semibold text-slate-500 transition hover:bg-slate-200 hover:text-slate-700"
                      onClick={(event) => {
                        event.stopPropagation();
                        startEditingProfileName();
                      }}
                      title={t("Edit profile name and avatar")}
                      aria-label={t("Edit profile name and avatar")}
                    >
                      ✎
                    </button>
                  </div>

                  {profileNameEditing ? (
                    <div
                      ref={profileEditPopupRef}
                      className="fixed left-[22px] top-[calc(104px+env(safe-area-inset-top))] z-50 flex w-[320px] max-h-[calc(var(--screen-height)-130px-env(safe-area-inset-top))] max-w-[calc(100vw-44px)] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
                    >
                      <div className="min-h-0 overflow-y-auto px-4 pt-4">
                        <div className="mb-3 flex items-center justify-between">
                          <div>
                            <div className="text-[16px] font-bold text-slate-900">{t("Edit profile")}</div>
                            <div className="text-[13px] text-slate-500">{t("Name, avatar and contact info")}</div>
                          </div>
                          <button
                            type="button"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-slate-200"
                            onClick={cancelEditingProfileName}
                            aria-label={t("Close profile editor")}
                          >
                            ✕
                          </button>
                        </div>

                        <div className="mb-3 flex items-center gap-3">
                          <AvatarCircle imageUrl={getAvatarUrl(currentProfile)} label={currentProfile?.display_name || session?.user.email} size="lg" online showPresence />
                          <button
                            type="button"
                            className="rounded-xl bg-slate-100 px-3 py-2 text-[14px] font-semibold text-slate-600 transition hover:bg-slate-200"
                            onClick={() => avatarInputRef.current?.click()}
                          >
                            {t("Change photo")}
                          </button>
                        </div>

                        <label className="mb-1 block text-[13px] font-semibold text-slate-500">{t("Display name")}</label>
                        <input
                          className="mb-3 w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-[15px] outline-none focus:border-emerald-300"
                          value={profileNameDraft}
                          onChange={(event) => setProfileNameDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.nativeEvent.isComposing) return; // Enter and Escape belong to the Japanese, Korean or Chinese keyboard
                            if (event.key === "Enter") saveProfileName();
                            if (event.key === "Escape") cancelEditingProfileName();
                          }}
                          // On a phone the keyboard would hide the other fields at once.
                          autoFocus={!onTouchScreen()}
                        />

                        {ownDetails ? (
                          <div className="mb-3 border-t border-slate-100 pt-3">
                            <div className="text-[13px] font-semibold text-slate-500">{t("Contact info (optional)")}</div>
                            <p className="mb-2 text-[12px] text-slate-500">{t("People you share a chat or group with can see what you enter here.")}</p>
                            {([
                              ["about", t("About you"), "text", 200],
                              ["phone", t("Phone number"), "tel", 40],
                              ["email", t("Email address"), "email", 254],
                            ] as const).map(([field, label, type, maxLength]) => (
                              <input
                                key={field}
                                type={type}
                                maxLength={maxLength}
                                placeholder={label}
                                aria-label={label}
                                className="mb-2 w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-[15px] outline-none focus:border-emerald-300"
                                value={ownDetails[field]}
                                onChange={(event) => setOwnDetails({ ...ownDetails, [field]: event.target.value })}
                                onKeyDown={(event) => {
                                  if (event.nativeEvent.isComposing) return; // Enter and Escape belong to the Japanese, Korean or Chinese keyboard
                                  if (event.key === "Enter") saveProfileName();
                                  if (event.key === "Escape") cancelEditingProfileName();
                                }}
                              />
                            ))}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-2 px-4 pb-4">
                        <p className="line-clamp-3 min-w-0 flex-1 break-words text-[13px] text-slate-500">{profileStatus}</p>
                        <button
                          type="button"
                          className="rounded-xl bg-slate-100 px-3 py-2 text-[14px] font-semibold text-slate-600 hover:bg-slate-200"
                          onClick={cancelEditingProfileName}
                        >
                          {t("Cancel")}
                        </button>
                        <button
                          type="button"
                          className="rounded-xl bg-emerald-400 px-3 py-2 text-[14px] font-semibold text-white hover:bg-emerald-500 disabled:bg-slate-300"
                          onClick={saveProfileName}
                          disabled={profileNameSaving}
                        >
                          {t("Save")}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {profileStatus && !profileNameEditing ? <p className="truncate text-[15px] text-slate-500">{profileStatus}</p> : null}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-[15px]" onClick={() => { clearRememberedLogin(); supabase.auth.signOut({ scope: "local" }); }}>
                  {t("Sign out")}
                </button>
              </div>
            </div>

            <div className="relative">
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.2-3.2" />
                </svg>
              </span>
              <input
                className="w-full rounded-2xl border border-slate-200 bg-white pl-3 pr-10 py-2 outline-none focus:border-orange-200"
                placeholder=""
                aria-label={t("Search chats")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>

            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center justify-between gap-1 rounded-2xl bg-slate-50/95 px-3 py-2 text-[14px] font-semibold text-slate-500 transition hover:bg-white/70"
                onClick={() => {
                  setNewChatOpen((value) => !value);
                  setInviteStatus("");
                  setGroupComposerOpen(false);
                  setGroupStatus("");
                }}
              >
                <span className="truncate">{newChatOpen ? t("Close") : t("Add contact")}</span>
                <span className="shrink-0 text-[18px] leading-none">{newChatOpen ? "✕" : "+"}</span>
              </button>

              <button
                type="button"
                className="flex min-w-0 flex-1 items-center justify-between gap-1 rounded-2xl bg-slate-50/95 px-3 py-2 text-[14px] font-semibold text-slate-500 transition hover:bg-white/70"
                onClick={() => {
                  setGroupComposerOpen((value) => !value);
                  setGroupStatus("");
                }}
              >
                <span className="truncate">{groupComposerOpen ? t("Close") : t("Create group")}</span>
                <span className="shrink-0 text-[18px] leading-none">{groupComposerOpen ? "✕" : "+"}</span>
              </button>
            </div>

            {groupComposerOpen ? (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-3">
                <input
                  className="mb-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-[15px] outline-none focus:border-orange-200"
                  placeholder={t("Group name")}
                  value={groupTitle}
                  onChange={(event) => setGroupTitle(event.target.value)}
                />

                <div className="mb-2 text-[13px] font-semibold uppercase tracking-[0.16em] text-slate-400">{t("Members")}</div>
                <div className="max-h-[170px] space-y-1 overflow-y-auto pr-1">
                  {contacts.length ? contacts.map((contact) => {
                    const selected = selectedGroupMemberIds.includes(contact.id);

                    return (
                      <button
                        key={contact.id}
                        type="button"
                        className={`flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-[15px] transition ${selected ? "bg-emerald-50 text-emerald-800" : "hover:bg-slate-50"}`}
                        onClick={() => toggleGroupMember(contact.id)}
                      >
                        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[13px] ${selected ? "border-emerald-400 bg-emerald-400 text-white" : "border-slate-300 text-transparent"}`}>✓</span>
                        <AvatarCircle imageUrl={getAvatarUrl(contact)} label={contact.display_name} size="sm" online={isUserOnline(contact.id)} showPresence />
                        <span className="min-w-0 truncate">{contact.display_name || t("User")}</span>
                      </button>
                    );
                  }) : (
                    <div className="rounded-xl bg-slate-50 p-3 text-[15px] text-slate-500">{t("No contacts yet. Contacts appear after you already share a chat with someone.")}</div>
                  )}
                </div>

                {groupStatus ? <div className="mt-2 text-[15px] text-red-500">{groupStatus}</div> : null}

                <button
                  type="button"
                  className="mt-3 w-full rounded-xl bg-slate-800 px-3 py-2 text-[15px] font-semibold text-white transition hover:bg-slate-700"
                  onClick={createGroupChat}
                >
                  {t("Create group")}
                </button>
              </div>
            ) : null}
          </div>

          {newChatOpen ? (
            <div className={`border-b border-slate-200 p-4 ${messagesPageOnly}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="text-[13px] font-semibold uppercase tracking-[0.18em] text-slate-400">{t("New message")}</div>
                <button
                  type="button"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100"
                  onClick={() => setNewChatOpen(false)}
                  aria-label={t("Close new message")}
                  title={t("Close")}
                >
                  ✕
                </button>
              </div>

              {addContactCard}

              <div className="max-h-[220px] space-y-2 overflow-y-auto pr-1">
                {visibleContacts.length ? (
                  visibleContacts.map((contact) => (
                    <button
                      key={contact.id}
                      className="flex w-full items-center gap-3 rounded-2xl bg-white/85 px-3 py-3 text-left transition hover:bg-white"
                      onClick={() => startDirectChat(contact)}
                    >
                      <AvatarCircle imageUrl={getAvatarUrl(contact)} label={contact.display_name} size="sm" online={isUserOnline(contact.id)} showPresence />
                      <div className="min-w-0">
                        <div className="truncate text-[15px] font-semibold text-slate-900">{contact.display_name || t("User")}</div>
                        <div className="text-[13px] text-slate-500">{t("Start a new private message")}</div>
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="rounded-2xl bg-white p-4 text-[15px] text-slate-500">
                    {t("No contacts available for a new chat.")}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {/* Someone wants to be a contact. Sits above the chat list so it is
              the first thing seen, and cannot be missed the way a tab badge can. */}
          <div className={messagesPageOnly}>{contactRequestsBand}</div>

          <div className={`flex min-h-0 flex-1 flex-col p-4 max-md:pb-0 ${messagesPageOnly}`}>
            <div className="z-30 mb-3 grid shrink-0 grid-cols-3 gap-2 rounded-2xl bg-slate-50/95 md:grid-cols-4 md:gap-1 px-1 py-1">
              <button
                type="button"
                onClick={() => {
                  setLeftPanelMode("chats");
                  setSelectedActivityId(null);
                  setChatActionMenuId(null);
                }}
                className={`rounded-2xl px-3 py-2 text-[14px] font-semibold transition ${listMode === "chats" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:bg-white/70"}`}
              >
                {t("Chats")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLeftPanelMode("contacts");
                  setChatActionMenuId(null);
                }}
                className={`rounded-2xl px-1 py-2 text-[14px] font-semibold transition max-md:hidden ${listMode === "contacts" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:bg-white/70"}`}
              >
                {t("Contacts")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLeftPanelMode("activity");
                  rememberActivityViewedNow();
                  fetchActivityFeed();
                }}
                className={`relative rounded-2xl px-3 py-2 text-[14px] font-semibold transition ${listMode === "activity" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:bg-white/70"}`}
              >
                {t("Activity")}
                {activityUnreadCount > 0 ? (
                  <span className="absolute right-2 top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-400 px-1.5 text-[11px] font-bold text-white">
                    {activityUnreadCount > 99 ? "99+" : activityUnreadCount}
                  </span>
                ) : null}
              </button>

              {/* Third button: the chat-sort selector, opening a small menu. */}
              <div ref={chatSortRef} className="relative">
                <button
                  type="button"
                  onClick={() => setChatSortMenuOpen((open) => !open)}
                  className={`w-full rounded-2xl px-3 py-2 text-[14px] font-semibold transition ${chatSortMenuOpen ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:bg-white/70"}`}
                  title={t("Sort chats")}
                >
                  {t(CHAT_SORT_OPTIONS.find((option) => option.value === chatSortOption)?.short || "Recent")}
                </button>
                {chatSortMenuOpen ? (
                  <div className="absolute right-0 top-full z-40 mt-1 w-[150px] overflow-hidden rounded-2xl border border-slate-100 bg-white p-1 shadow-xl">
                    {CHAT_SORT_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => {
                          setChatSortOption(option.value);
                          setChatSortMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[14px] font-medium transition ${chatSortOption === option.value ? "bg-slate-50 text-slate-900" : "text-slate-600 hover:bg-slate-50"}`}
                      >
                        {t(option.label)}
                        {chatSortOption === option.value ? <span className="text-[13px] text-emerald-500">✓</span> : null}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="relative min-h-0 flex-1 overflow-hidden">
              {listMode === "contacts" ? <div className="absolute inset-0 z-10 overflow-y-auto pb-1 pr-1">{contactsList}</div> : null}
              <div
                className={`absolute inset-0 overflow-y-auto pr-1 max-md:pb-[var(--below-tab-bar)] ${listMode === "activity" ? "opacity-100" : "pointer-events-none opacity-0"}`}
                aria-hidden={listMode !== "activity"}
              >
              <div className="space-y-2">
                {activityFeed.length ? (
                  activityFeed.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openActivityItem(item)}
                      className={`flex w-full items-start gap-3 rounded-2xl border px-3 py-3 text-left transition ${
                        selectedActivityId === item.id && !phoneLayout
                          ? "border-transparent bg-[var(--accent-100)] shadow-sm ring-2 ring-[var(--accent-200)]"
                          : "border-transparent bg-white/75 hover:border-emerald-100 hover:bg-white"
                      }`}
                    >
                      <AvatarCircle imageUrl={item.actor_avatar_url} label={item.actor_name} size="sm" online={isUserOnline(item.actor_id)} showPresence />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="truncate text-[14px] font-semibold text-slate-800"><TwemojiText value={formatActivityText(item)} /></div>
                          <span className="shrink-0 text-[12px] text-slate-400">{formatDateTime(item.created_at)}</span>
                        </div>
                        <div className="mt-1 truncate text-[13px] text-slate-500">{item.message_preview}</div>
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="rounded-2xl bg-white p-4 text-[15px] text-slate-500">
                    {t("No activity yet.")}
                  </div>
                )}
              </div>
              </div>

              <div
                className={`absolute inset-0 overflow-y-auto pr-1 max-md:pb-[var(--below-tab-bar)] ${listMode === "chats" ? "opacity-100" : "pointer-events-none opacity-0"}`}
                aria-hidden={listMode !== "chats"}
              >
              <>
                <div className="space-y-2">
                  {sortedConversations.length ? (
                    sortedConversations.map((item) => {
                      // On a phone the list takes the chat's place, so no chat is open beside it.
                      const active = !phoneLayout && activeConversation?.id === item.conversation.id;
                      const unreadCount = getChatUnreadCount(item);
                      const unread = unreadCount > 0;
                      const manuallyUnread = isChatManuallyUnread(item.conversation.id);
                      const muted = mutedConversationIds.includes(item.conversation.id);
                      const lastAnimatedEmojiPreview = getAnimatedEmojiPreviewData(item.lastMessage?.body_html || "");
                      const lastStickerPreview = getStickerPreviewData(item.lastMessage?.body_html || "");

                      return (
                        <div
                          key={item.conversation.id}
                          className="group/chat relative"
                          onContextMenu={(event) => {
                            // Right-clicking a chat opens the same menu as the "⋯" button.
                            event.preventDefault();
                            setChatActionMenuId(item.conversation.id);
                          }}
                        >
                          <button
                            className={`relative flex w-full cursor-default items-center gap-3 rounded-2xl border border-transparent px-3 py-3 pr-11 text-left shadow-sm transition ${
                              active
                                ? "active-chat-row"
                                : "bg-white hover:bg-slate-50"
                            }`}
                            onClick={() => {
                              setChatActionMenuId(null);
                              openConversation(item);
                            }}
                          >
                            <AvatarCircle imageUrl={item.avatarUrl} label={item.displayName} online={item.isGroup ? undefined : isUserOnline(item.otherUser?.id)} showPresence={!item.isGroup} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <div className={`active-chat-title truncate text-[16px] font-bold leading-[21px] ${unread ? "text-slate-950" : "text-slate-900"}`}>
                                  {favoriteConversationIds.includes(item.conversation.id) ? "★ " : ""}{item.displayName}
                                </div>
                                {unread ? (
                                  <span
                                    className="shrink-0 rounded-full px-2 py-0.5 text-[13px] font-bold text-white"
                                    style={{ backgroundColor: mutedConversationIds.includes(item.conversation.id) ? "rgb(var(--slate-300))" : UNREAD_BADGE_COLOR_VALUES[unreadBadgeColor] }}
                                  >{unreadCount}</span>
                                ) : null}
                              </div>
                              <div
                                className={`active-chat-preview flex items-center overflow-hidden text-[15px] ${active ? "font-semibold text-slate-700" : unread ? "font-semibold text-slate-800" : "font-normal text-slate-500"}`}
                                style={{ height: "2.8em" }}
                              >
                                {lastAnimatedEmojiPreview ? (
                                    <span className="inline-flex items-center gap-2">
                                      {muted ? <span>{t("Muted")} •</span> : null}
                                      <img
                                        src={lastAnimatedEmojiPreview.src}
                                        alt={lastAnimatedEmojiPreview.alt}
                                        className="h-7 w-7 rounded-lg object-contain"
                                        loading="lazy"
                                      />
                                    </span>
                                  ) : lastStickerPreview ? (
                                    <span className="inline-flex items-center gap-2">
                                      {muted ? <span>{t("Muted")} •</span> : null}
                                      {lastStickerPreview.src ? (
                                        <img
                                          src={lastStickerPreview.src}
                                          alt={lastStickerPreview.alt}
                                          className="h-8 w-8 rounded-lg object-contain"
                                          loading="lazy"
                                        />
                                      ) : (
                                        <span className="text-[24px] leading-none">{lastStickerPreview.emoji}</span>
                                      )}
                                    </span>
                                  ) : (
                                    <span
                                      className="block overflow-hidden whitespace-pre-line break-words"
                                      style={{ lineHeight: "1.4em", maxHeight: "2.8em" }}
                                    >
                                      <TwemojiText value={`${muted ? `${t("Muted")} • ` : ""}${item.lastMessage ? getMessagePreviewMultiline(item.lastMessage) : statusOf(item)}`} />
                                    </span>
                                  )}
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            /* On the active chat the row is theme-coloured, so a gray
                               "⋯" barely shows — use white there instead. */
                            className={`absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-default items-center justify-center rounded-full text-[18px] font-bold transition ${
                              active
                                ? "text-white hover:bg-white/25 hover:text-white"
                                : "text-slate-400 hover:bg-white hover:text-slate-700"
                            } ${chatActionMenuId === item.conversation.id ? "opacity-100" : "opacity-0 group-hover/chat:opacity-100 touch:opacity-100"}`}
                            onClick={() => setChatActionMenuId((current) => current === item.conversation.id ? null : item.conversation.id)}
                            data-chat-menu
                            title={t("Chat options")}
                            aria-label={t("Chat options")}
                          >
                            ⋯
                          </button>

                          {chatActionMenuId === item.conversation.id ? (
                            <div
                              className="absolute right-2 top-12 z-50 min-w-[214px] overflow-hidden rounded-2xl border border-slate-100 bg-white/95 p-1 shadow-xl backdrop-blur"
                              data-chat-menu
                            >
                              <button
                                type="button"
                                className="flex w-full items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-slate-700 transition hover:bg-slate-50"
                                onClick={() => {
                                  if (manuallyUnread) {
                                    markChatAsReadLocally(item.conversation.id);
                                  } else {
                                    markChatAsUnread(item.conversation.id);
                                  }
                                  setChatActionMenuId(null);
                                }}
                              >
                                <span>{manuallyUnread ? t("Mark as read") : t("Mark as unread")}</span>
                                <span className="text-slate-400">{manuallyUnread ? <ChatMenuMiniIcon type="read" /> : <ChatMenuMiniIcon type="unread" />}</span>
                              </button>

                              <button
                                type="button"
                                className="flex w-full items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-slate-700 transition hover:bg-slate-50"
                                onClick={() => {
                                  toggleFavoriteChat(item.conversation.id);
                                  setChatActionMenuId(null);
                                }}
                              >
                                <span>{favoriteConversationIds.includes(item.conversation.id) ? t("Unfavorite") : t("Favorite")}</span>
                                <span className="text-slate-400"><ChatMenuMiniIcon type="star" /></span>
                              </button>

                              <button
                                type="button"
                                className="flex w-full items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-slate-700 transition hover:bg-slate-50"
                                onClick={() => {
                                  toggleMuteChat(item.conversation.id);
                                  setChatActionMenuId(null);
                                }}
                              >
                                <span>{mutedConversationIds.includes(item.conversation.id) ? t("Unmute") : t("Mute")}</span>
                                <span className="text-slate-400"><ChatMenuMiniIcon type="bell" /></span>
                              </button>

                              <button
                                type="button"
                                className="flex w-full items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-slate-700 transition hover:bg-slate-50"
                                onClick={() => {
                                  hideChat(item.conversation.id);
                                  setChatActionMenuId(null);
                                }}
                              >
                                <span>{t("Hide")}</span>
                                <span className="text-slate-400"><ChatMenuMiniIcon type="eyeOff" /></span>
                              </button>

                              <button
                                type="button"
                                className="flex w-full items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-slate-700 transition hover:bg-slate-50"
                                onClick={() => {
                                  blockChatUser(item);
                                  setChatActionMenuId(null);
                                }}
                              >
                                <span>{t("Block")}</span>
                                <span className="text-slate-400"><ChatMenuMiniIcon type="ban" /></span>
                              </button>

                              <button
                                type="button"
                                className="flex w-full items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-rose-500 transition hover:bg-rose-50"
                                onClick={() => deleteChatFromList(item)}
                              >
                                <span>{t("Delete")}</span>
                                <span className="text-rose-300"><ChatMenuMiniIcon type="trash" /></span>
                              </button>
                            </div>
                          ) : null}
                        </div>
                      );
                    })
                  ) : (
                    <div className="rounded-2xl bg-white p-4 text-[15px] text-slate-500">
                      {t("No private chats yet.")}
                    </div>
                  )}
                </div>
              </>
              </div>
            </div>
          </div>

          {phoneTab === "calls" ? (
            <CallsPanel
              rows={callRows}
              failed={callsFailed}
              calling={callStatus !== "idle"}
              renderAvatar={(chat) => <AvatarCircle imageUrl={chat.avatarUrl} label={chat.displayName} online={isUserOnline(chat.otherUser?.id)} showPresence={!chat.isGroup} />}
              onOpenChat={openConversation}
              onCall={(chat, mode) => void startCall(mode, chat)}
            />
          ) : null}

          {phoneTab === "contacts" ? (
            <div className="flex min-h-0 flex-1 flex-col md:hidden">
              <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5">
                <h1 className="text-[25px] font-semibold tracking-tight text-slate-900">{t("Contacts")}</h1>
                <button
                  type="button"
                  className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-[15px]"
                  onClick={() => {
                    setNewChatOpen((value) => !value);
                    setInviteStatus("");
                  }}
                >
                  {newChatOpen ? `${t("Close")} ✕` : `${t("Add contact")} +`}
                </button>
              </div>
              {newChatOpen ? <div className="px-4">{addContactCard}</div> : null}
              {contactRequestsBand}
              <div className="px-4 py-2">
                <input
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 outline-none focus:border-orange-200"
                  placeholder={t("Search")}
                  aria-label={t("Search contacts")}
                  value={contactSearch}
                  onChange={(event) => setContactSearch(event.target.value)}
                />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[var(--below-tab-bar)]">{contactsList}</div>
            </div>
          ) : null}

          <div className="relative bg-ground p-4 max-md:p-0">
            <button
              type="button"
              className="elelany-settings-koala flex h-14 w-14 items-center justify-center transition max-md:hidden"
              onClick={() => setSettingsOpen((value) => !value)}
              onMouseEnter={() => {
                // Remount the animated image (new key) so its single play starts
                // from the first frame on every hover.
                setKoalaAnimationReady(false);
                setKoalaPlayCount((count) => count + 1);
                setKoalaHovered(true);
              }}
              onMouseLeave={() => setKoalaHovered(false)}
              title={t("Settings")}
              aria-label={t("Settings")}
            >
              {/* Only one koala is ever visible: the grayscale still frame is
                  hidden the moment the animation is ready to paint, so the
                  moving koala never ghosts against a static copy behind it.
                  Hiding it only once ready (the file is preloaded, so that is
                  immediate) keeps the swap from leaving a blank frame. */}
              <span className="relative block h-[42px] w-[42px]">
                <img
                  src={koalaStatic}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  className="absolute inset-0 h-[42px] w-[42px] object-contain grayscale"
                  style={{ opacity: koalaHovered && koalaAnimationReady ? 0 : 1 }}
                />
                {koalaHovered ? (
                  <img
                    key={koalaPlayCount}
                    ref={(node) => {
                      // A cached image can finish loading before onLoad is wired
                      // up, so check completeness on mount too.
                      if (node?.complete) setKoalaAnimationReady(true);
                    }}
                    onLoad={() => setKoalaAnimationReady(true)}
                    src={koalaAnimated}
                    alt=""
                    aria-hidden="true"
                    draggable={false}
                    className="absolute inset-0 h-[42px] w-[42px] object-contain"
                  />
                ) : null}
              </span>
            </button>

            {contactProfile}
            {settingsOpen ? (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/25 p-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-[max(16px,env(safe-area-inset-top))]">
                <div ref={settingsWindowRef} className="flex max-h-[min(86vh,100%)] w-full max-w-[520px] flex-col overflow-hidden rounded-[30px] border border-slate-200 bg-white shadow-2xl">
                {/* Header is a real flex row outside the scroll area, so scrolled
                    content can never show through or under it. */}
                <div className="flex shrink-0 items-center justify-between border-b border-slate-100 bg-white px-5 py-4">
                  <div>
                    <div className="text-[17px] font-bold text-slate-900">{t("Settings")}</div>
                    <div className="text-[13px] text-slate-500">{t("Customize your interface")}</div>
                  </div>
                  <button
                    type="button"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200"
                    onClick={() => setSettingsOpen(false)}
                    aria-label={t("Close settings")}
                  >
                    ✕
                  </button>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto p-5">
                <LanguageSetting />
                <AppearanceSetting />

                <div className="mb-4">
                  <div className="mb-2 text-[13px] font-bold uppercase tracking-[0.16em] text-slate-400">{t("Theme color")}</div>
                  <div className="grid max-h-[190px] grid-cols-4 gap-2 overflow-y-auto pr-1">
                    {ACCENT_THEMES.map((theme) => (
                      <button
                        key={theme.id}
                        type="button"
                        className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-center transition ${accentTheme === theme.id ? "border-slate-300 bg-slate-50 shadow-sm" : "border-slate-100 hover:bg-slate-50"}`}
                        onClick={() => setAccentTheme(theme.id)}
                        title={t(theme.label)}
                      >
                        <span className="h-5 w-5 shrink-0 rounded-full" style={{ backgroundColor: theme.swatch }} />
                        <span className="truncate text-[12px] font-semibold text-slate-600">{t(theme.label)}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mb-4 border-t border-slate-100 pt-4">
                  <div className="mb-2 text-[13px] font-bold uppercase tracking-[0.16em] text-slate-400">{t("Color style")}</div>
                  <div className="grid max-h-[238px] grid-cols-2 gap-2 overflow-y-auto pr-1">
                    {ACCENT_EFFECTS.map((effect) => (
                      <button
                        key={effect.id}
                        type="button"
                        className={`flex items-center gap-3 rounded-xl border px-3 py-2 text-left transition ${accentEffect === effect.id ? "border-slate-300 bg-slate-50 shadow-sm" : "border-slate-100 hover:bg-slate-50"}`}
                        onClick={() => setAccentEffect(effect.id)}
                        title={t(effect.helper)}
                      >
                        <span className="h-8 w-8 shrink-0 rounded-xl shadow-inner" style={{ background: dark ? effect.swatch.replace(/#[0-9a-f]{6}/g, (color) => darkTint(color, 0.42)) : effect.swatch }} />
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-bold text-slate-700">{t(effect.label)}</span>
                          <span className="block truncate text-[11px] text-slate-500">{t(effect.helper)}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[13px] font-bold uppercase tracking-[0.16em] text-slate-400">{t("Text size")}</div>
                  <div className="space-y-2">
                    {TEXT_SIZE_OPTIONS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition ${uiTextSize === option.id ? "border-slate-300 bg-slate-50 shadow-sm" : "border-slate-100 hover:bg-slate-50"}`}
                        onClick={() => setUiTextSize(option.id)}
                      >
                        <span>
                          <span className="block font-semibold text-slate-700">{t(option.label)}</span>
                          <span className="block text-[13px] text-slate-500">{t(option.helper)}</span>
                        </span>
                        {uiTextSize === option.id ? <span className="font-bold text-emerald-500">✓</span> : null}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-4">
                  <div className="mb-2 text-[13px] font-bold uppercase tracking-[0.16em] text-slate-400">{t("Rich text icons")}</div>
                  <div className="grid grid-cols-3 gap-2">
                    {RICH_TEXT_ICON_SIZE_OPTIONS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        className={`rounded-xl border px-3 py-2 text-center transition ${richTextIconSize === option.id ? "border-slate-300 bg-slate-50 shadow-sm" : "border-slate-100 hover:bg-slate-50"}`}
                        onClick={() => setRichTextIconSize(option.id)}
                        title={t(option.helper)}
                      >
                        <span className="block font-semibold text-slate-700">{t(option.label)}</span>
                        <span className="block text-[11px] text-slate-500">{option.id === "small" ? "Aa" : option.id === "large" ? "Aa+" : "Aa"}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-4">
                  <div className="mb-2 text-[13px] font-bold uppercase tracking-[0.16em] text-slate-400">{t("Unread badge color")}</div>
                  <div className="grid grid-cols-4 gap-2">
                    {UNREAD_BADGE_COLOR_OPTIONS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-2 text-center transition ${unreadBadgeColor === option.id ? "border-slate-300 bg-slate-50 shadow-sm" : "border-slate-100 hover:bg-slate-50"}`}
                        onClick={() => setUnreadBadgeColor(option.id)}
                        title={t(option.label)}
                      >
                        <span
                          className="flex h-6 min-w-[24px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white"
                          style={{ backgroundColor: UNREAD_BADGE_COLOR_VALUES[option.id] }}
                        >
                          3
                        </span>
                        <span className="truncate text-[11px] font-semibold text-slate-600">{t(option.label)}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-4">
                  <div className="mb-2 text-[13px] font-bold uppercase tracking-[0.16em] text-slate-400">{t("Hidden chats")}</div>
                  <div className="space-y-2">
                    {hiddenChats.length ? (
                      hiddenChats.map((item) => (
                        <div key={item.conversation.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2">
                          <div className="min-w-0">
                            <div className="truncate text-[14px] font-semibold text-slate-700">{item.displayName}</div>
                            <div className="truncate text-[12px] text-slate-400">{t("Hidden from chat list")}</div>
                          </div>
                          <button
                            type="button"
                            className="rounded-lg bg-slate-100 px-2 py-1 text-[12px] font-semibold text-slate-600 transition hover:bg-slate-200"
                            onClick={() => unhideChat(item.conversation.id)}
                          >
                            {t("Unhide")}
                          </button>
                        </div>
                      ))
                    ) : (
                      <div className="rounded-xl bg-slate-50 px-3 py-2 text-[13px] text-slate-500">{t("No hidden chats.")}</div>
                    )}
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-4">
                  <div className="mb-2 text-[13px] font-bold uppercase tracking-[0.16em] text-slate-400">{t("Blocked users")}</div>
                  <div className="space-y-2">
                    {blockedUsers.length ? (
                      blockedUsers.map((item) => (
                        <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2">
                          <div className="min-w-0">
                            <div className="truncate text-[14px] font-semibold text-slate-700">{item.profile?.display_name || t("Blocked user")}</div>
                            <div className="truncate text-[12px] text-slate-400">{t("Blocked private chat")}</div>
                          </div>
                          <button
                            type="button"
                            className="rounded-lg bg-slate-100 px-2 py-1 text-[12px] font-semibold text-slate-600 transition hover:bg-slate-200"
                            onClick={() => unblockUser(item.id)}
                          >
                            {t("Unblock")}
                          </button>
                        </div>
                      ))
                    ) : (
                      <div className="rounded-xl bg-slate-50 px-3 py-2 text-[13px] text-slate-500">{t("No blocked users.")}</div>
                    )}
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-4">
                  <div className="mb-2 text-[13px] font-bold uppercase tracking-[0.16em] text-slate-400">{t("Account")}</div>

                  <div className="mb-3 rounded-xl bg-slate-50 px-3 py-2">
                    <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-400">{t("Signed in as")}</div>
                    <div className="truncate text-[14px] font-semibold text-slate-700">{session?.user.email}</div>
                    <div className="mt-1 text-[12px] text-slate-500">
                      {t("To change your name or photo, use the pencil button next to your name in the left panel.")}
                    </div>
                  </div>

                  <div className="text-[13px] font-semibold text-slate-600">{t("Change password")}</div>
                  <input
                    type="password"
                    className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[14px] outline-none focus:border-emerald-300"
                    placeholder={t("New password (at least 6 characters)")}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                  <input
                    type="password"
                    className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[14px] outline-none focus:border-emerald-300"
                    placeholder={t("Confirm new password")}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") changePassword();
                    }}
                  />
                  <button
                    type="button"
                    className="mt-2 w-full rounded-xl bg-emerald-400 px-3 py-2 text-[14px] font-semibold text-white transition hover:bg-emerald-500 disabled:bg-slate-300"
                    onClick={changePassword}
                    disabled={passwordSaving}
                  >
                    {passwordSaving ? t("Updating…") : t("Update password")}
                  </button>

                  {passwordStatus ? (
                    <div className={`mt-2 text-[13px] font-medium ${passwordStatus === "Password updated." ? "text-emerald-600" : "text-rose-500"}`}>
                      {tAny(passwordStatus)}
                    </div>
                  ) : null}
                </div>

                <div className="mt-4 border-t border-slate-100 pt-4">
                  <div className="mb-2 text-[13px] font-bold uppercase tracking-[0.16em] text-slate-400">{t("App")}</div>
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2">
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-slate-700">Elelany{appVersion ? ` ${appVersion}` : ""}</div>
                      <div className="leading-snug text-[12px] text-slate-500">{isPhoneApp ? t(phoneUpdatesText) : updateStatusText || t("Updates install automatically.")}</div>
                    </div>
                    {isPhoneApp ? null : (
                      <button
                        type="button"
                        className="shrink-0 rounded-lg bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-100"
                        onClick={checkForUpdatesFromSettings}
                      >
                        {t("Check for updates")}
                      </button>
                    )}
                  </div>
                  {hasMacNotifications ? (
                    <div className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2">
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-slate-700">{t("Notifications")}</div>
                        <div className="leading-snug text-[12px] text-slate-500">
                          {t("For messages, reactions and calls. Your Mac's settings must allow them, also for the number on the icon.")}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="shrink-0 rounded-lg bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-100"
                        onClick={openMacNotificationSettings}
                      >
                        {t("Change")}
                      </button>
                    </div>
                  ) : null}
                  {notifications === null ? null : (
                    <div className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2">
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-slate-700">{t("Notifications")}</div>
                        <div className="text-[12px] text-slate-500">{t(notificationsText[notifications])}</div>
                      </div>
                      {notifications === "unreachable" ? null : (
                        <button
                          type="button"
                          className="shrink-0 rounded-lg bg-white px-3 py-1.5 text-[12px] font-semibold text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-100"
                          onClick={openNotificationSettings}
                        >
                          {notifications === "on" ? t("Change") : t("Allow")}
                        </button>
                      )}
                    </div>
                  )}
                </div>
                </div>
              </div>
            </div>
            ) : null}
          </div>

          </div>

          <MacNotificationsHint />

          <PhoneTabBar
            tab={phoneTab}
            unreadMessages={totalUnreadCount - incomingContactRequests.length}
            contactRequests={incomingContactRequests.length}
            missedCalls={callRows?.filter(({ call }) => isNewMissedCall(call)).length || 0}
            settingsOpen={settingsOpen}
            onTab={setPhoneTab}
            onSettings={() => setSettingsOpen(true)}
          />

          <div
            className="absolute right-0 top-0 hidden h-full w-2 cursor-col-resize touch-none select-none bg-transparent outline-none md:block"
            onPointerDown={(event) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture?.(event.pointerId);
              sidebarResizeStartXRef.current = event.clientX;
              sidebarResizeStartWidthRef.current = sidebarWidth;
              setIsResizingSidebar(true);
            }}
            title={t("Drag to resize left panel")}
            aria-label={t("Drag to resize left panel")}
          />
        </aside>

        <main className={`relative min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white md:flex md:my-4 md:ml-1.5 md:mr-4 md:rounded-[22px] md:shadow-[0_6px_22px_rgba(15,23,42,0.10),0_2px_6px_rgba(15,23,42,0.05)] ${mobilePane === "chat" ? "flex" : "hidden"}`}>
          {/* Nothing selected: a clean prompt instead of an empty chat frame. */}
          {!activeConversation ? (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-white px-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-slate-50 text-slate-300">
                <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                </svg>
              </div>
              <div className="text-[17px] font-semibold text-slate-700">{t("No chat open")}</div>
              <div className="max-w-[280px] text-[14px] text-slate-400">{t("Choose a conversation from the left to start messaging.")}</div>
            </div>
          ) : null}

          <div className="shrink-0 border-b border-slate-200 px-4 py-4 max-md:px-3 max-md:py-2 sm:px-6">
            <div className="flex items-center justify-between">
              <div className="flex min-w-0 items-center gap-3">
                {/* Phones show one pane at a time, so they need a way back. */}
                <button
                  type="button"
                  className="relative z-30 -ml-1 shrink-0 rounded-full p-1.5 text-slate-500 transition hover:bg-slate-100 md:hidden"
                  onClick={showListPane}
                  aria-label={t("Back to chats")}
                  title={t("Back to chats")}
                >
                  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M15 5 8 12l7 7" />
                  </svg>
                </button>

                <button
                  type="button"
                  className={`${activeIsGroup ? "cursor-pointer" : "cursor-default"}`}
                  onClick={() => {
                    if (activeIsGroup) groupAvatarInputRef.current?.click();
                  }}
                  title={activeIsGroup ? t("Change group avatar") : activeTitle}
                >
                  <AvatarCircle imageUrl={activeAvatarUrl} label={activeTitle} online={activeIsGroup ? undefined : isUserOnline(activeOtherUser?.id)} showPresence={!activeIsGroup && Boolean(activeConversation)} />
                </button>

                <input
                  ref={groupAvatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleGroupAvatarFileChange}
                />

                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="open-chat-title truncate text-[18px] font-bold leading-[24px] text-slate-900">{activeTitle}</div>
                    {activeIsGroup ? (
                      <button
                        type="button"
                        className="shrink-0 rounded-lg bg-slate-100 px-1.5 py-0.5 text-[12px] font-semibold text-slate-500 hover:bg-slate-200"
                        onClick={groupEditOpen ? cancelEditingGroup : startEditingGroup}
                      >
                        {groupEditOpen ? t("Close") : t("Edit group")}
                      </button>
                    ) : null}
                  </div>
                  {activeIsGroup ? (
                    <div
                      ref={groupMembersRef}
                      className="group/members relative inline-block max-w-full"
                      onClick={() => {
                        if (onTouchScreen()) setGroupMembersShown((shown) => !shown);
                      }}
                    >
                      <div className="truncate text-[17px] text-slate-500">
                        {groupAvatarUploading ? t("Uploading group avatar...") : groupEditSaving ? t("Saving group...") : groupEditStatus || activeStatus}
                      </div>
                      <div className={`absolute left-0 top-full z-40 mt-2 w-[300px] max-md:w-[250px] rounded-3xl border border-slate-100 bg-white p-3 text-left shadow-2xl group-hover/members:block ${groupMembersShown ? "" : "pointer-events-none hidden"}`}>
                        <div className="mb-2 text-[12px] font-black uppercase tracking-[0.14em] text-slate-400">{t("Group members")}</div>
                        <div className="max-h-[260px] space-y-2 overflow-y-auto pr-1">
                          {activeMembers.map((member) => (
                            <div key={member.id} className="flex items-center gap-3 rounded-2xl bg-slate-50/80 px-2.5 py-2">
                              <AvatarCircle imageUrl={getAvatarUrl(member as ProfileWithAvatar)} label={member.display_name} size="sm" online={isUserOnline(member.id)} showPresence />
                              <div className="min-w-0">
                                <div className="truncate text-[14px] font-bold text-slate-700">{member.id === currentUserId ? t("You") : member.display_name || t("Member")}</div>
                                <div className="truncate text-[12px] text-slate-400">{member.id === activeGroupOwnerId ? t("Group owner") : isUserOnline(member.id) ? t("Online") : t("Member")}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="truncate text-[17px] text-slate-500">
                      {groupAvatarUploading ? t("Uploading group avatar...") : groupEditSaving ? t("Saving group...") : groupEditStatus || activeStatus}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {activeConversation ? (
                  <>
                    <button
                      type="button"
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-2xl border bg-white text-slate-600 transition hover:border-emerald-200 hover:bg-emerald-50 ${chatSearchOpen ? "border-emerald-200 bg-emerald-50" : "border-slate-200"}`}
                      onClick={() => {
                        setChatSearchOpen((open) => !open);
                        setChatSearchQuery("");
                        setChatSearchResults([]);
                      }}
                      title={t("Search in this chat")}
                      aria-label={t("Search in this chat")}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="11" cy="11" r="6.25" />
                        <path d="m16 16 4.5 4.5" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      className={`${activeIsGroup ? "max-md:hidden" : ""} inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 transition hover:border-emerald-200 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-45`}
                      onClick={() => startCall("voice")}
                      disabled={activeIsGroup || callStatus !== "idle"}
                      title={activeIsGroup ? t("Private voice calls are available first") : t("Voice call")}
                      aria-label={t("Voice call")}
                    >
                      <CallPhoneIcon />
                    </button>
                    <button
                      type="button"
                      className={`${activeIsGroup ? "max-md:hidden" : ""} inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 transition hover:border-emerald-200 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-45`}
                      onClick={() => startCall("video")}
                      disabled={activeIsGroup || callStatus !== "idle"}
                      title={activeIsGroup ? t("Private video calls are available first") : t("Video call")}
                      aria-label={t("Video call")}
                    >
                      <CallVideoIcon />
                    </button>
                  </>
                ) : null}

              </div>
            </div>

            {chatSearchOpen && activeConversation ? (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center gap-2">
                  <input
                    autoFocus
                    ref={chatSearchInputRef}
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[15px] outline-none focus:border-emerald-300"
                    placeholder={t("Search messages in this chat…")}
                    value={chatSearchQuery}
                    onChange={(event) => setChatSearchQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") setChatSearchOpen(false);
                    }}
                  />
                  <button
                    type="button"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-white"
                    onClick={() => setChatSearchOpen(false)}
                    aria-label={t("Close search")}
                  >
                    ✕
                  </button>
                </div>

                <div className="mt-2 text-[13px] font-medium text-slate-500">
                  {chatSearchLoading
                    ? t("Searching…")
                    : chatSearchQuery.trim().length < 2
                      ? t("Type at least 2 characters")
                      : chatSearchResults.length
                        ? chatSearchResults.length === 1 ? t("1 result — click to jump") : t("{count} results — click to jump", { count: chatSearchResults.length })
                        : t("No messages found.")}
                </div>

                {chatSearchResults.length ? (
                  <div className="mt-2 max-h-[260px] space-y-1.5 overflow-y-auto pr-1">
                    {chatSearchResults.map((result) => (
                      <button
                        key={result.id}
                        type="button"
                        onClick={() => openChatSearchResult(result)}
                        className="flex w-full items-start gap-3 rounded-xl border border-transparent bg-white px-3 py-2 text-left transition hover:border-emerald-100 hover:bg-emerald-50/60"
                      >
                        <AvatarCircle
                          imageUrl={
                            result.sender_id === currentUserId
                              ? getAvatarUrl(currentProfile)
                              : getAvatarUrl(result.profiles as ProfileWithAvatar)
                          }
                          label={result.sender_id === currentUserId ? t("You") : result.profiles?.display_name || t("User")}
                          size="sm"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-[13px] font-bold text-slate-700">
                              {result.sender_id === currentUserId ? t("You") : result.profiles?.display_name || t("User")}
                            </span>
                            <span className="shrink-0 text-[12px] text-slate-400">{formatDateTime(result.created_at)}</span>
                          </span>
                          <span className="mt-0.5 block truncate text-[13px] text-slate-500">
                            {getMessagePreviewText(result)}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {activeIsGroup && groupEditOpen ? (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <div className="mb-2 text-[13px] font-semibold uppercase tracking-[0.16em] text-slate-400">{t("Edit group")}</div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[15px] outline-none focus:border-emerald-300"
                    placeholder={t("Group name")}
                    value={groupNameDraft}
                    onChange={(event) => setGroupNameDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.nativeEvent.isComposing) return; // Enter and Escape belong to the Japanese, Korean or Chinese keyboard
                      if (event.key === "Enter") saveGroupName();
                      if (event.key === "Escape") cancelEditingGroup();
                    }}
                  />

                  <button
                    type="button"
                    className="rounded-xl bg-emerald-400 px-3 py-2 text-[15px] font-semibold text-white hover:bg-emerald-500 disabled:bg-slate-300"
                    onClick={saveGroupName}
                    disabled={groupEditSaving}
                  >
                    {t("Save name")}
                  </button>

                  <button
                    type="button"
                    className="rounded-xl bg-white px-3 py-2 text-[15px] font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
                    onClick={() => groupAvatarInputRef.current?.click()}
                  >
                    {t("Change avatar")}
                  </button>
                </div>

                <div className="mt-3 rounded-2xl bg-white p-3">
                  <div className="mb-2 text-[13px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                    {t("Members")} ({activeMembers.length})
                  </div>

                  <div className="mb-3 max-h-[150px] space-y-1 overflow-y-auto pr-1">
                    {activeMembers.map((member) => (
                      <div key={member.id} className="flex items-center gap-2 rounded-xl px-1 py-1">
                        <AvatarCircle imageUrl={getAvatarUrl(member)} label={member.display_name} size="sm" online={isUserOnline(member.id)} showPresence />
                        <div className="min-w-0 flex-1 truncate text-[14px] font-medium text-slate-700">
                          {member.display_name || t("User")}
                          {member.id === session.user.id ? <span className="text-slate-400"> {t("(you)")}</span> : null}
                        </div>
                        {isActiveGroupOwner && member.id !== session.user.id ? (
                          <button
                            type="button"
                            className="shrink-0 rounded-lg px-2 py-1 text-[12px] font-semibold text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 disabled:opacity-50"
                            onClick={() => void removeMemberFromGroup(member)}
                            disabled={groupAddBusyId === member.id}
                            title={t("Remove from group")}
                          >
                            {t("Remove")}
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>

                  <div className="mb-2 text-[13px] font-semibold uppercase tracking-[0.16em] text-slate-400">{t("Add a member")}</div>

                  {addableGroupContacts.length ? (
                    <div className="max-h-[150px] space-y-1 overflow-y-auto pr-1">
                      {addableGroupContacts.map((contact) => (
                        <div key={contact.id} className="flex items-center gap-2 rounded-xl px-1 py-1">
                          <AvatarCircle imageUrl={getAvatarUrl(contact)} label={contact.display_name} size="sm" />
                          <div className="min-w-0 flex-1 truncate text-[14px] font-medium text-slate-700">
                            {contact.display_name || t("User")}
                          </div>
                          <button
                            type="button"
                            className="shrink-0 rounded-lg bg-emerald-400 px-2.5 py-1 text-[12px] font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                            onClick={() => void addMemberToGroup(contact)}
                            disabled={groupAddBusyId === contact.id}
                          >
                            {t("Add")}
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[13px] text-slate-500">
                      {t("Everyone you know is already in this group. Add someone as a contact first, from New message.")}
                    </div>
                  )}

                  {groupAddStatus ? <div className="mt-2 text-[12px] font-medium text-slate-600">{groupAddStatus}</div> : null}
                </div>

                <div className="mt-3 rounded-2xl bg-white p-3">
                  <div className="mb-2 text-[13px] font-semibold uppercase tracking-[0.16em] text-slate-400">{t("Group access")}</div>
                  <div className="mb-3 text-[14px] text-slate-500">
                    {t("Owner:")} <span className="font-semibold text-slate-700">{activeGroupHasOwner ? activeGroupOwnerName : t("Not set for this old group")}</span>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      className="rounded-xl bg-white px-3 py-2 text-[15px] font-semibold text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                      onClick={leaveGroupChat}
                      disabled={groupEditSaving || isActiveGroupOwner}
                      title={isActiveGroupOwner ? t("Group owner should delete the group instead of leaving it.") : t("Leave this group")}
                    >
                      {t("Leave group")}
                    </button>

                    <button
                      type="button"
                      className="rounded-xl bg-rose-500 px-3 py-2 text-[15px] font-semibold text-white transition hover:bg-rose-600 disabled:cursor-not-allowed disabled:bg-slate-300"
                      onClick={deleteGroupChat}
                      disabled={groupEditSaving || !isActiveGroupOwner}
                      title={!isActiveGroupOwner ? t("Only the group owner can delete this group.") : t("Delete this group for everyone")}
                    >
                      {t("Delete group")}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <div
            ref={messagesScrollRef}
            className={`message-flow-surface relative min-h-0 flex-1 overflow-y-auto bg-white px-4 pb-2 pt-5 sm:px-6 ${isAttachmentDragOver ? "bg-emerald-50/40" : ""}`}
            onScroll={handleMessagesScroll}
            onClick={(event) => {
              // Ctrl/Cmd-click keeps its usual meaning: open outside the app.
              if (event.ctrlKey || event.metaKey || event.shiftKey) return;
              const key = attachmentKeyFromClick(event.target);
              if (!key || !viewerItems(messages).some((item) => item.key === key)) return;
              event.preventDefault();
              openAttachmentViewer(key);
            }}
            onWheel={handleMessagesWheel}
            onDragEnter={handleAttachmentDragEnter}
            onDragOver={handleAttachmentDragOver}
            onDragLeave={handleAttachmentDragLeave}
            onDrop={handleAttachmentDrop}
          >
            {isAttachmentDragOver ? (
              <div className="pointer-events-none absolute inset-4 z-20 flex items-center justify-center rounded-3xl border-2 border-dashed border-emerald-300 bg-white/85 text-center text-[18px] font-semibold text-emerald-700 shadow-sm">
                {t("Drop photos or files here — upload starts immediately")}
              </div>
            ) : null}
            <div className="relative z-10 flex min-h-full w-full flex-col gap-2 pb-5">
              {activeConversation ? (
                <>
                  <div className="mb-3 text-center text-[17px] font-medium uppercase tracking-[0.2em] text-slate-400">{activeIsGroup ? t("Group chat") : t("Private chat")}</div>

                  {joinedAfterConversationStarted ? (
                    <div className="mb-3 flex justify-center">
                      <div className="rounded-full bg-slate-50 px-4 py-1.5 text-center text-[13px] font-medium text-slate-500">
                        {t("You joined on {date} — messages sent before that aren't shown.", { date: formatDateTime(activeChatItem!.joinedAt!) })}
                      </div>
                    </div>
                  ) : null}

                  {messageFlowLoading && messages.length === 0 ? (
                    <div className="my-10 flex justify-center">
                      <div className="rounded-2xl bg-slate-50 px-4 py-3 text-[15px] font-medium text-slate-500">
                        {t("Loading conversation…")}
                      </div>
                    </div>
                  ) : null}

                  {activeConversation && messagesLoadingOlder[activeConversation.id] ? (
                    <div className="mb-2 flex justify-center max-md:absolute max-md:inset-x-0 max-md:top-0">
                      <div className="rounded-full bg-slate-100 px-4 py-2 text-[13px] font-semibold text-slate-500">
                        {t("Loading earlier messages...")}
                      </div>
                    </div>
                  ) : null}

                  {shownMessages.map((message) => (
                    <Fragment key={(message as MessageRow & { local_client_id?: string }).local_client_id || message.id}>
                      {displayedUnreadSeparatorMessageId === message.id ? (
                        <div className={`elelany-unread-separator my-4 flex items-center gap-3 ${unreadSeparatorLeaving ? "elelany-unread-separator-exit" : "elelany-unread-separator-enter"}`} aria-label={t("Unread messages start here")}>
                          <div className="h-px flex-1 bg-[var(--accent-200)]" />
                          <div className="rounded-full bg-[var(--accent-100)] px-3 py-1 text-[12px] font-bold uppercase tracking-[0.14em] text-[var(--accent-700)] shadow-sm">
                            {t("Below are unread messages")}
                          </div>
                          <div className="h-px flex-1 bg-[var(--accent-200)]" />
                        </div>
                      ) : null}

                      <MessageBubble
                        message={message}
                        reactions={reactionsByMessage[message.id] || []}
                        currentUserId={currentUserId}
                        senderAvatarUrl={message.sender_id === currentUserId ? getAvatarUrl(currentProfile) : getAvatarUrl(message.profiles as ProfileWithAvatar)}
                        senderOnline={isUserOnline(message.sender_id)}
                        seenByOther={hasMessageBeenSeenByOther(message)}
                        seenComplete={isSeenComplete(message)}
                        seenLabel={getSeenLabel(message)}
                        onReact={addReaction}
                        onRemoveReaction={removeOwnReaction}
                        onStartEdit={startEditingMessage}
                        onDelete={deleteMessage}
                        onAnswer={startAnswerMessage}
                        onQuote={startQuoteMessage}
                        onForward={startForwardMessage}
                        reactionEmojis={reactionEmojis}
                        onToggleReactionEmoji={toggleReactionEmoji}
                        messageRef={(node) => {
                          messageRefs.current[String(message.id)] = node;
                        }}
                        highlighted={String(highlightedMessageId) === String(message.id)}
                      />
                    </Fragment>
                  ))}

                  

{pendingUploadsForActiveConversation.map((pending) => (
                    <div key={pending.id} data-upload={pending.id} className="flex justify-end">
                      <div className="flex flex-col items-end">
                        <div className="attachment-message-content max-w-[360px] bg-transparent p-0 shadow-none">
                          <div
                            className="message-copy break-words whitespace-pre-wrap text-[18px] leading-[30px]"
                            dangerouslySetInnerHTML={{
                              __html: buildPendingAttachmentHtml({
                                fileName: pending.fileName,
                                fileType: pending.fileType,
                                fileSize: pending.fileSize,
                                previewUrl: pending.previewUrl,
                                previewSize: pending.previewSize,
                                status: pending.status,
                                error: pending.error,
                              }),
                            }}
                          />
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 pr-3 text-[12px] leading-none text-slate-400">
                          <span>{pending.status === "error" ? t("Upload failed") : t("Uploading...")}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </>
              ) : (
                <div className="mt-16 w-full rounded-3xl bg-slate-50 p-8 text-center text-slate-500">
                  {t("Select a user or private chat from the left panel.")}
                </div>
              )}

              {/* Chrome must not hold on to what lies below the newest message, or the chat would jump to the next one. */}
              <div ref={messagesEndRef} className="h-3 shrink-0 [overflow-anchor:none]" aria-hidden="true" />
            </div>

            {/* Typing indicator, pinned to the bottom-left of the message flow.
                The sticky wrapper is zero-height and the label is absolutely
                positioned inside it, so showing or hiding it can never change
                the layout or scroll position — no jump, no flicker. */}
            <div className="pointer-events-none sticky bottom-0 z-20 h-0 [overflow-anchor:none]" aria-live="polite">
              <div
                className={`absolute bottom-1 left-0 transition-opacity duration-200 ${typingIndicatorLabel ? "opacity-100" : "opacity-0"}`}
              >
                <span className="inline-flex items-center gap-2 rounded-full border border-slate-100 bg-white px-3 py-1.5 text-[13px] font-medium text-slate-500 shadow-sm">
                  <span className="elelany-typing-dots inline-flex items-center gap-1" aria-hidden="true">
                    <i /><i /><i />
                  </span>
                  {typingIndicatorLabel || " "}
                </span>
              </div>
            </div>
          </div>

          <div
            className={`composer-shell relative flex shrink-0 flex-col border-t border-slate-100 bg-white/80 px-4 pt-4 pb-5 transition max-md:px-3 max-md:pb-1 max-md:pt-2 sm:px-6 sm:pb-20 ${isAttachmentDragOver ? "bg-emerald-50/40" : ""}`}
            onDragEnter={handleAttachmentDragEnter}
            onDragOver={handleAttachmentDragOver}
            onDragLeave={handleAttachmentDragLeave}
            onDrop={handleAttachmentDrop}
            onMouseDown={keepPickerSearch}
          >
            <div
              className="absolute left-0 top-0 hidden h-3 w-full -translate-y-1/2 cursor-row-resize touch-none select-none bg-transparent outline-none md:block"
              onPointerDown={(event) => {
                event.preventDefault();
                event.currentTarget.setPointerCapture?.(event.pointerId);
                composerResizeStartYRef.current = event.clientY;
                composerResizeStartHeightRef.current = composerHeight;
                const scroller = messagesScrollRef.current;
                composerResizeStartDistanceFromBottomRef.current = scroller
                  ? Math.max(0, scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight)
                  : 0;
                setIsResizingComposer(true);
              }}
              aria-label={t("Resize composer")}
              title={t("Drag to resize composer")}
            />

            {editingMessage ? (
              <div className="composer-action-banner mb-3 flex items-center justify-between rounded-2xl border px-3 py-2 text-[15px]">
                <span>
                  {t("Editing message:")}
                </span>
                <button
                  type="button"
                  className="composer-action-banner-close inline-flex h-7 w-7 items-center justify-center rounded-full transition"
                  onClick={clearEditor}
                  aria-label={t("Cancel editing")}
                  title={t("Cancel editing")}
                >
                  ✕
                </button>
              </div>
            ) : null}

            {messageActionStatus ? (
              <div className="mb-3 rounded-2xl bg-rose-50 px-3 py-2 text-[15px] text-rose-700">
                {messageActionStatus}
              </div>
            ) : null}

            {attachmentStatus ? (
              <div className="mb-3 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-[15px] text-slate-600">
                {attachmentStatus}
              </div>
            ) : null}

            {/* Toolbar sits BELOW the editor (order-2), on the same line as the
                Send button but outside the white composer box. */}
            <div className="order-2 mt-2 flex items-center gap-2 max-md:mt-1 max-md:items-end sm:gap-3">
              {/* Wraps to a second row on a phone rather than overflowing.
                  Wrapping (not overflow-x) keeps overflow-visible intact, which
                  the emoji, colour and sticker popups need to escape the bar. */}
              <div ref={pickerToolbarRef} className={`composer-toolbar ${toolbarIconSizeClass} relative min-w-0 flex flex-1 flex-wrap items-center gap-1.5 overflow-visible bg-transparent px-0 py-1`}>
                {showRichTextTools ? (
                  <div className={`contents ${phoneTextToolsOpen ? "max-md:flex max-md:w-full max-md:items-center max-md:overflow-x-auto max-md:[&>button]:!w-9" : "max-md:hidden"}`}>
                    <button type="button" className={`rich-editor-tool inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white/80 hover:text-slate-950 hover:shadow-sm ${richEditorActiveClass(editorActiveFormats.bold)}`} onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("bold")} aria-label={t("Bold")}>
                      <RichBoldIcon />
                    </button>
                    <button type="button" className={`rich-editor-tool inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white/80 hover:text-slate-950 hover:shadow-sm ${richEditorActiveClass(editorActiveFormats.italic)}`} onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("italic")} aria-label={t("Italic")}>
                      <RichItalicIcon />
                    </button>
                    <button type="button" className={`rich-editor-tool inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white/80 hover:text-slate-950 hover:shadow-sm ${richEditorActiveClass(editorActiveFormats.underline)}`} onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("underline")} aria-label={t("Underline")}>
                      <RichUnderlineIcon />
                    </button>
                    <button type="button" className={`rich-editor-tool inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white/80 hover:text-slate-950 hover:shadow-sm ${richEditorActiveClass(editorActiveFormats.bulletList)}`} onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("insertUnorderedList")} aria-label={t("Bullet list")}>
                      <RichBulletListIcon />
                    </button>
                    <button type="button" className={`rich-editor-tool inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white/80 hover:text-slate-950 hover:shadow-sm ${richEditorActiveClass(editorActiveFormats.orderedList)}`} onMouseDown={(event) => event.preventDefault()} onClick={() => runEditorCommand("insertOrderedList")} aria-label={t("Numeration")}>
                      <RichNumberedListIcon />
                    </button>
                    <button
                      type="button"
                      className={`rich-editor-tool inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white/80 hover:text-slate-950 hover:shadow-sm ${richTextPicker === "textColor" ? "rich-editor-active" : ""}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setRichTextToolbarMenuOpen(false);
                        setOpenPicker(null);
                        setRichTextPicker((current) => (current === "textColor" ? null : "textColor"));
                      }}
                      aria-label={t("Text coloring")}
                    >
                      <RichTextColorIcon />
                    </button>
                    <button
                      type="button"
                      className={`rich-editor-tool inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white/80 hover:text-slate-950 hover:shadow-sm ${richTextPicker === "overlayColor" ? "rich-editor-active" : ""}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setRichTextToolbarMenuOpen(false);
                        setOpenPicker(null);
                        setRichTextPicker((current) => (current === "overlayColor" ? null : "overlayColor"));
                      }}
                      aria-label={t("Text highlight color")}
                    >
                      <RichOverlayColorIcon />
                    </button>
                    <button
                      type="button"
                      className={`rich-editor-tool inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white/80 hover:text-slate-950 hover:shadow-sm ${richTextPicker === "textSize" ? "rich-editor-active" : ""}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setRichTextToolbarMenuOpen(false);
                        setOpenPicker(null);
                        setRichTextPicker((current) => (current === "textSize" ? null : "textSize"));
                      }}
                      aria-label={t("Text sizing")}
                    >
                      <RichTextSizeIcon />
                    </button>
                    <button
                      type="button"
                      disabled={!activeConversation}
                      className={`rich-editor-tool inline-flex max-md:hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white/80 hover:text-slate-950 hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-50 ${screenshotEditorOpen ? "rich-editor-active" : ""}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setRichTextToolbarMenuOpen(false);
                        setRichTextPicker(null);
                        setOpenPicker(null);
                        void openScreenshotCapture();
                      }}
                      aria-label={t("Screenshot")}
                      title={nativeScreenSnipAvailable ? t("Screenshot") : t("Screenshot")}
                    >
                      <RichScreenshotIcon />
                    </button>
                  </div>
                ) : null}

                {showRichTextTools ? (
                  <button
                    type="button"
                    className={`rich-editor-tool inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[17px] font-semibold text-slate-600 transition md:hidden ${phoneTextToolsOpen ? "rich-editor-active" : ""}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setRichTextPicker(null);
                      setPhoneTextToolsOpen((open) => !open);
                    }}
                    aria-label={t("Text tools")}
                    aria-expanded={phoneTextToolsOpen}
                  >
                    Aa
                  </button>
                ) : null}

                {showAttachmentTool ? (
                  <>
                    <button type="button" className="composer-media-tool inline-flex shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white" aria-label={t("Send files or photos")} onClick={openAttachmentPicker}><PaperclipModernIcon /></button>
                    <input ref={attachmentInputRef} type="file" multiple className="hidden" onChange={handleAttachmentInputChange} />
                  </>
                ) : (
                  <input ref={attachmentInputRef} type="file" multiple className="hidden" onChange={handleAttachmentInputChange} />
                )}

                {!showEmojiSetTools ? null : phoneLayout ? (
                  <button
                    type="button"
                    className={`composer-media-tool inline-flex items-center justify-center rounded-xl text-slate-600 ${openPicker ? "rich-editor-active" : ""}`}
                    aria-label={openPicker ? t("Keyboard") : t("Emojis and stickers")}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={togglePhonePicker}
                  >
                    {openPicker ? <KeyboardIcon /> : <EmojiModernIcon />}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={!activeConversation}
                      className={`composer-media-tool inline-flex items-center justify-center rounded-xl text-slate-600 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50 ${openPicker === "stickers" ? "rich-editor-active" : ""}`}
                      aria-label={t("Send sticker")}
                      onClick={() => togglePicker("stickers")}
                    >
                      <StickerModernIcon />
                    </button>
                    <button
                      type="button"
                      disabled={!activeConversation}
                      className={`composer-media-tool inline-flex items-center justify-center rounded-xl text-slate-600 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50 ${openPicker === "animated" ? "rich-editor-active" : ""}`}
                      aria-label={t("Animated emoji picker")}
                      onClick={() => togglePicker("animated")}
                    >
                      <AnimatedEmojiIcon />
                    </button>
                    <button
                      type="button"
                      className={`composer-media-tool inline-flex items-center justify-center rounded-xl text-slate-600 transition hover:bg-white ${openPicker === "emojis" ? "rich-editor-active" : ""}`}
                      aria-label={t("Emoji picker")}
                      onClick={() => togglePicker("emojis")}
                    >
                      <EmojiModernIcon />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  className={`${showRichTextTools && !phoneTextToolsOpen ? "max-md:hidden" : ""} rich-editor-menu-button rich-editor-tool ml-auto inline-flex shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white/80 hover:text-slate-950 hover:shadow-sm ${richTextToolbarMenuOpen ? "rich-editor-active" : ""}`}
                  aria-label={t("Rich text toolbar options")}
                  onClick={() => {
                    setRichTextPicker(null);
                    setOpenPicker(null);
                    setRichTextToolbarMenuOpen((current) => !current);
                  }}
                >
                  <RichToolbarMenuIcon />
                </button>

                {richTextToolbarMenuOpen ? (
                  <div
                    className="rich-editor-popover rich-editor-mode-popover absolute bottom-full right-0 z-40 mb-3 w-[318px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[24px] border bg-white/95 ring-1 ring-white/70 backdrop-blur-xl"
                    onMouseDown={(event) => event.preventDefault()}
                  >
                    <div className="rich-editor-popover-header border-b px-4 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-[15px] font-black tracking-tight text-slate-800">{t("Toolbar view")}</div>
                          <div className="mt-0.5 text-[12px] font-medium text-slate-500">{t("Choose what appears beside the menu.")}</div>
                        </div>
                        <button
                          type="button"
                          className="rich-editor-popover-close inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-100 bg-white/80 text-slate-500 shadow-sm transition hover:text-slate-800"
                          onClick={() => setRichTextToolbarMenuOpen(false)}
                          aria-label={t("Close toolbar view menu")}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M7 7l10 10" />
                            <path d="M17 7 7 17" />
                          </svg>
                        </button>
                      </div>
                    </div>
                    <div className="space-y-2 p-3.5">
                      {RICH_TEXT_TOOLBAR_MODE_OPTIONS.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          className={`rich-editor-mode-choice flex w-full items-center justify-between gap-3 rounded-2xl border px-3 py-2.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${richTextToolbarMode === option.id ? "rich-editor-mode-selected border-slate-100 bg-slate-50/80" : "border-slate-100 bg-slate-50/80"}`}
                          onClick={() => {
                            setRichTextToolbarMode(option.id);
                            setRichTextToolbarMenuOpen(false);
                          }}
                        >
                          <span className="min-w-0">
                            <span className="block text-[13px] font-black text-slate-700">{t(option.label)}</span>
                            <span className="block truncate text-[11px] font-medium text-slate-500">{t(option.helper)}</span>
                          </span>
                          {richTextToolbarMode === option.id ? <span className="rich-editor-accent-text text-[15px] font-black">✓</span> : null}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}


                {showRichTextTools && richTextPicker ? (
                  <div
                    className="rich-editor-popover absolute bottom-full left-0 z-30 mb-3 w-[270px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[22px] border bg-white/95 ring-1 ring-white/70 backdrop-blur-xl"
                    onMouseDown={(event) => event.preventDefault()}
                  >
                    <div className="rich-editor-popover-header border-b px-4 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-[15px] font-black tracking-tight text-slate-800">
                            {richTextPicker === "textColor" ? t("Text color") : richTextPicker === "overlayColor" ? t("Text highlight") : t("Text size")}
                          </div>
                          <div className="mt-0.5 text-[12px] font-medium text-slate-500">
                            {richTextPicker === "textColor"
                              ? t("Choose a clean message text color.")
                              : richTextPicker === "overlayColor"
                                ? t("Add or remove a soft highlight behind text.")
                                : t("Change the selected text size.")}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="rich-editor-popover-close inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-100 bg-white/80 text-slate-500 shadow-sm transition hover:text-slate-800"
                          onClick={() => setRichTextPicker(null)}
                          aria-label={t("Close rich text picker")}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M7 7l10 10" />
                            <path d="M17 7 7 17" />
                          </svg>
                        </button>
                      </div>
                    </div>

                    <div className="rich-editor-popover-body p-2.5">
                      {richTextPicker === "textSize" ? (
                        <div className="grid grid-cols-2 gap-2.5">
                          {RICH_TEXT_SIZE_OPTIONS.map((size) => (
                            <button
                              key={size.value}
                              type="button"
                              className="rich-editor-size-choice group flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50/80 px-3 py-2.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                              onClick={() => applyEditorTextSize(size.value)}
                            >
                              <span className="font-black text-slate-700 transition group-hover:text-slate-900" style={{ fontSize: size.value, lineHeight: 1.1 }}>{size.label}</span>
                              <span className="text-[12px] font-semibold text-slate-500">{t(size.helper)}</span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="rich-editor-reset-card rich-editor-popover-action mb-2 flex w-full items-center justify-between rounded-xl border border-slate-100 px-2.5 py-1.5 text-left shadow-sm transition hover:shadow-md"
                            onMouseDown={(event) => {
                              event.preventDefault();
                              rememberEditorSelection();
                            }}
                            onClick={() => {
                              if (richTextPicker === "textColor") {
                                removeEditorTextColor();
                              } else {
                                removeEditorOverlayColor();
                              }
                            }}
                          >
                            <span className="flex items-center gap-2.5">
                              <span className="relative inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white shadow-inner">
                                <span className="h-4 w-4 rounded-full border border-slate-300 bg-white" />
                                <span className="absolute h-[2px] w-5 rotate-[-35deg] rounded-full bg-slate-400" />
                              </span>
                              <span>
                                <span className="block text-[13px] font-black text-slate-700">
                                  {richTextPicker === "textColor" ? t("Default text") : t("No highlight")}
                                </span>
                                <span className="block text-[11px] font-medium text-slate-500">
                                  {richTextPicker === "textColor" ? t("Remove selected text color") : t("Remove selected highlight color")}
                                </span>
                              </span>
                            </span>
                            <span className="rich-editor-reset-label text-[12px] font-bold">{t("Reset")}</span>
                          </button>

                          <div className="rich-editor-palette-grid">
                            {(richTextPicker === "textColor" ? RICH_TEXT_COLORS : RICH_TEXT_OVERLAY_COLORS).map((color) => (
                              <button
                                key={color}
                                type="button"
                                className="rich-editor-palette-choice group"
                                style={{ "--swatch-color": color } as React.CSSProperties}
                                onMouseDown={(event) => {
                                  event.preventDefault();
                                  rememberEditorSelection();
                                }}
                                onClick={() => {
                                  if (richTextPicker === "textColor") {
                                    applyEditorTextColor(color);
                                  } else {
                                    applyEditorOverlayColor(color);
                                  }
                                }}
                                aria-label={t("Apply {name}", { name: richTextColorLabel(color) })}
                                title={richTextColorLabel(color)}
                              >
                                <span className="rich-editor-palette-orb" style={{ backgroundColor: color, "--swatch-color": color } as React.CSSProperties}>
                                  {richTextPicker === "textColor" ? <span style={{ color }}>Aa</span> : <span className="rich-editor-highlight-preview">Aa</span>}
                                </span>
                                <span className="rich-editor-palette-name">{richTextColorLabel(color)}</span>
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                ) : null}

                {phoneLayout ? null : (
                  <>
                    <div
                      ref={animatedEmojiPopover.ref}
                      style={animatedEmojiPopover.floatingStyle}
                      className={`absolute bottom-full left-0 z-30 mb-2 w-[520px] rounded-2xl border border-emerald-100 bg-white p-3 shadow-xl transition duration-150 ${openPicker === "animated" ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-1 opacity-0"}`}
                      aria-hidden={openPicker !== "animated"}
                    >
                        <div className="mb-3 flex items-center justify-between gap-3" {...animatedEmojiPopover.dragHandleProps}>
                          <div>
                            <div className="text-[15px] font-semibold text-slate-700">{t("Animated emojis")}</div>
                            <div className="text-[12px] text-slate-500">{t("Drag to move · built in for all users")}</div>
                          </div>
                          <button
                            type="button"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition hover:bg-emerald-50"
                            onClick={() => setOpenPicker(null)}
                          >
                            ✕
                          </button>
                        </div>

                        <input
                          type="text"
                          value={animatedEmojiSearch}
                          onChange={(e) => setAnimatedEmojiSearch(e.target.value)}
                          placeholder={t("Search animated emojis")}
                          className="mb-3 w-full rounded-2xl border border-slate-200 px-3 py-2 text-[14px] outline-none focus:border-orange-200"
                        />

                        <div className="mb-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setAnimatedEmojiTab("all")}
                            className={`rounded-full px-3 py-1.5 text-[12px] font-medium transition ${animatedEmojiTab === "all" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600 hover:bg-emerald-50"}`}
                          >
                            {t("All")}
                          </button>
                          <button
                            type="button"
                            onClick={() => setAnimatedEmojiTab("favorites")}
                            className={`rounded-full px-3 py-1.5 text-[12px] font-medium transition ${animatedEmojiTab === "favorites" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600 hover:bg-emerald-50"}`}
                          >
                            {t("Favorites")}
                          </button>
                          <button
                            type="button"
                            onClick={() => setAnimatedEmojiTab("recent")}
                            className={`rounded-full px-3 py-1.5 text-[12px] font-medium transition ${animatedEmojiTab === "recent" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600 hover:bg-emerald-50"}`}
                          >
                            {t("Recent")}
                          </button>
                          {animatedEmojiCategories.map((category) => (
                            <button
                              key={category}
                              type="button"
                              onClick={() => setAnimatedEmojiTab(category)}
                              className={`rounded-full px-3 py-1.5 text-[12px] font-medium transition ${animatedEmojiTab === category ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600 hover:bg-emerald-50"}`}
                            >
                              {tAny(category)}
                            </button>
                          ))}
                        </div>

                        {recentAnimatedEmojiItems.length && animatedEmojiTab !== "recent" && !animatedEmojiSearch.trim() ? (
                          <div className="mb-3 rounded-2xl border border-orange-100 bg-orange-50/45 p-2.5">
                            <div className="mb-2 text-[11px] font-black uppercase tracking-[0.14em] text-orange-500">{t("Recent")}</div>
                            <div className="flex max-w-full gap-2 overflow-x-auto pb-1">
                              {recentAnimatedEmojiItems.slice(0, 10).map((item) => (
                                <button
                                  key={`recent-animated-${item.id}`}
                                  type="button"
                                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white shadow-sm ring-1 ring-orange-100 transition hover:-translate-y-0.5 hover:bg-orange-50"
                                  onClick={() => insertAnimatedEmoji(item)}
                                  title={item.emoji || item.label || item.id}
                                >
                                  <img
                                    src={animatedEmojiUrl(item)}
                                    alt={item.emoji || item.label || item.id}
                                    className="h-8 w-8 object-contain"
                                    loading="eager"
                                  />
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : null}

                        <div className="max-h-[360px] overflow-y-auto pr-1">
                          {animatedEmojiLoading ? (
                            <div className="rounded-2xl bg-slate-50 px-3 py-4 text-[14px] text-slate-500">{t("Loading animated emojis…")}</div>
                          ) : groupedAnimatedEmojiItems.length ? (
                            <div className="space-y-4">
                              {groupedAnimatedEmojiItems.map(([groupName, items]) => (
                                <div key={groupName}>
                                  {animatedEmojiTab === "all" ? (
                                    <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-slate-400">{groupName}</div>
                                  ) : null}
                                  <div className="grid grid-cols-7 gap-2">
                                    {items.map((item) => {
                                      const isFavorite = animatedEmojiFavorites.includes(item.id);
                                      return (
                                        <div key={item.id} className="group relative">
                                          <button
                                            type="button"
                                            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-50 transition hover:bg-emerald-50"
                                            onClick={() => insertAnimatedEmoji(item)}
                                            title={item.emoji || item.label || item.id}
                                          >
                                            <img
                                              src={animatedEmojiUrl(item)}
                                              alt={item.emoji || item.label || item.id}
                                              className="h-9 w-9 object-contain"
                                              loading="eager"
                                            />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => toggleAnimatedEmojiFavorite(item.id)}
                                            className={`absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] transition ${isFavorite ? "bg-amber-100 text-amber-600 opacity-100" : "bg-white/90 text-slate-400 opacity-0 group-hover:opacity-100 touch:opacity-60"}`}
                                            title={isFavorite ? t("Remove favorite") : t("Add favorite")}
                                          >
                                            ★
                                          </button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="rounded-2xl bg-slate-50 px-3 py-4 text-[14px] text-slate-500">{t("No animated emojis found.")}</div>
                          )}
                        </div>
                      </div>

                    {openPicker === "stickers" ? (
                      <div
                        ref={stickerPopover.ref}
                        style={stickerPopover.floatingStyle}
                        className="absolute bottom-full left-0 z-30 mb-2 w-[min(460px,calc(100vw-2rem))] rounded-2xl border border-emerald-100 bg-white p-3 shadow-xl"
                      >
                        <div className="mb-3 flex items-center justify-between gap-3" {...stickerPopover.dragHandleProps}>
                          <div>
                            <div className="text-[15px] font-semibold text-slate-700">{t("Sticker picker")}</div>
                            <div className="text-[12px] text-slate-500">{t("Drag to move · built-in, custom, favorites, recent")}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              className="inline-flex items-center justify-center rounded-full bg-emerald-50 px-3 py-1.5 text-[12px] font-semibold text-emerald-700 transition hover:bg-emerald-100"
                              onClick={() => setStickerManagerOpen((prev) => !prev)}
                            >
                              {stickerManagerOpen ? t("Close manager") : t("Manage packs")}
                            </button>
                            <button type="button" className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition hover:bg-emerald-50" onClick={() => { setOpenPicker(null); setStickerManagerOpen(false); }}>✕</button>
                          </div>
                        </div>

                        <div className="mb-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveStickerPackId("builtin")}
                            className={`rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${activeStickerPackId === "builtin" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                          >
                            {t("Built-in")}
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveStickerPackId("recent")}
                            className={`rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${activeStickerPackId === "recent" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                          >
                            {t("Recent")} {recentStickers.length ? `(${recentStickers.length})` : ""}
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveStickerPackId("favorites")}
                            className={`rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${activeStickerPackId === "favorites" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                          >
                            {t("Favorites")} {favoriteStickers.length ? `(${favoriteStickers.length})` : ""}
                          </button>
                          {customStickerPacks.map((pack) => (
                            <button
                              key={pack.id}
                              type="button"
                              onClick={() => setActiveStickerPackId(pack.id)}
                              className={`rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${activeStickerPackId === pack.id ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                            >
                              {pack.name}
                            </button>
                          ))}
                        </div>

                        {recentStickers.length && activeStickerPackId !== "recent" ? (
                          <div className="mb-3 rounded-2xl border border-orange-100 bg-orange-50/45 p-2.5">
                            <div className="mb-2 text-[11px] font-black uppercase tracking-[0.14em] text-orange-500">{t("Recent")}</div>
                            <div className="flex max-w-full gap-2 overflow-x-auto pb-1">
                              {recentStickers.slice(0, 8).map((sticker) => (
                                <button
                                  key={`recent-sticker-${sticker.id}`}
                                  type="button"
                                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white p-2 shadow-sm ring-1 ring-orange-100 transition hover:-translate-y-0.5 hover:bg-orange-50"
                                  onClick={() => sendSticker(sticker)}
                                  title={sticker.label}
                                >
                                  {sticker.src ? (
                                    <img loading="lazy" src={sticker.src} alt={sticker.label} className="max-h-12 max-w-12 rounded-lg object-contain" />
                                  ) : (
                                    <span className="text-[34px] leading-none">{sticker.emoji}</span>
                                  )}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : null}

                        {stickerManager}

                        <div className="grid max-h-[320px] grid-cols-3 gap-3 overflow-y-auto pr-1">
                          {visibleStickerChoices.length ? (
                            visibleStickerChoices.map((sticker) => {
                              const isFavorite = favoriteStickerIds.includes(sticker.id);
                              return (
                                <div key={sticker.id} className="relative">
                                  <button
                                    type="button"
                                    className="flex min-h-[138px] w-full flex-col items-center justify-center rounded-2xl border border-slate-200 px-3 py-3 text-center transition hover:border-emerald-200 hover:bg-emerald-50/40"
                                    onClick={() => {
                                      sendSticker(sticker);
                                    }}
                                  >
                                    {sticker.src ? (
                                      <img loading="lazy" src={sticker.src} alt={sticker.label} className="max-h-[78px] max-w-[78px] rounded-xl object-contain" />
                                    ) : (
                                      <span className="text-[42px] leading-none">{sticker.emoji}</span>
                                    )}
                                    <span className="mt-2 text-[13px] font-semibold text-slate-700">{sticker.label}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      toggleFavoriteSticker(sticker.id);
                                    }}
                                    className={`absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full shadow-sm transition ${isFavorite ? "bg-amber-100 text-amber-600" : "bg-white/90 text-slate-400 hover:text-amber-500"}`}
                                    title={isFavorite ? t("Remove favorite") : t("Add favorite")}
                                  >
                                    ★
                                  </button>
                                </div>
                              );
                            })
                          ) : (
                            <div className="col-span-3 rounded-2xl bg-slate-50 px-4 py-8 text-center text-[14px] text-slate-500">
                              {t("No stickers in this section yet.")}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : null}

                    {/* Kept mounted (visibility toggled) like the animated-emoji
                        picker, so reopening it returns to where you last scrolled. */}
                    <div
                      ref={emojiPopover.ref}
                      style={emojiPopover.floatingStyle}
                      className={`absolute bottom-full left-0 z-30 mb-2 w-[360px] rounded-2xl border border-emerald-100 bg-white p-3 shadow-xl transition duration-150 ${openPicker === "emojis" ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-1 opacity-0"}`}
                      aria-hidden={openPicker !== "emojis"}
                    >
                        <div className="mb-2 flex items-center justify-between" {...emojiPopover.dragHandleProps}>
                          <div className="text-[15px] font-semibold text-slate-700">{t("Emoji picker")}</div>
                          <button type="button" className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-500 transition hover:bg-emerald-50" onClick={() => setOpenPicker(null)}>✕</button>
                        </div>

                        <div className="mb-3 flex max-h-[72px] flex-wrap gap-1.5 overflow-y-auto pr-1">
                          {emojiSections.filter((section) => section.id !== "recent").map((section) => (
                            <button
                              key={`jump-${section.id}`}
                              type="button"
                              className="rounded-full bg-slate-100 px-2.5 py-1.5 text-[12px] font-semibold text-slate-600 transition hover:bg-emerald-50 hover:text-emerald-700"
                              onClick={() => {
                                document.getElementById(`emoji-section-${section.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                              }}
                            >
                              {section.id === "recent" ? t("Recent") : t(section.label).replace(" & ", " / ")}
                            </button>
                          ))}
                        </div>

                        <div className="max-h-[330px] overflow-y-auto pr-2">
                          {emojiSections.map((section) => (
                            <div id={`emoji-section-${section.id}`} key={section.id} className="scroll-mt-2 mb-3 last:mb-0">
                              <div className="sticky top-0 z-10 mb-1 bg-white/95 py-1 text-[12px] font-bold uppercase tracking-[0.14em] text-slate-400">
                                {t(section.label)}
                              </div>
                              <div className="grid grid-cols-8 gap-2">
                                {section.emojis.map((emoji) => (
                                  <button
                                    key={`${section.id}-${emoji}`}
                                    type="button"
                                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-transparent leading-none transition hover:bg-emerald-50"
                                    onClick={() => {
                                      insertTwemojiIntoEditor(emoji);
                                    }}
                                  >
                                    <TwemojiImage emoji={emoji} className="h-[28px] w-[28px] shrink-0" />
                                  </button>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                    </div>
                  </>
                )}
              </div>

              <button
                disabled={!activeConversation}
                // The keyboard stays open for the next message.
                onMouseDown={(event) => onTouchScreen() && event.preventDefault()}
                onClick={sendMessage}
                className="shrink-0 rounded-2xl bg-emerald-400 px-4 py-3 text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-300"
                type="button"
              >
                <span className="flex items-center gap-2"><span>{editingMessage ? "✓" : "➤"}</span><span className="hidden sm:inline">{editingMessage ? t("Save") : t("Send")}</span></span>
              </button>
            </div>

            <div className="order-1 flex items-end gap-2 sm:gap-3">
              <div className="min-w-0 flex-1">
                {composerContext ? (
                  <div className="composer-action-banner mb-2 flex items-start justify-between gap-3 rounded-2xl border px-3 py-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      {composerContext.previewImageUrl ? (
                        <img
                          src={composerContext.previewImageUrl}
                          alt=""
                          className="h-10 w-10 shrink-0 rounded-lg object-cover"
                        />
                      ) : null}
                      <div className="min-w-0">
                        <div className="composer-action-banner-title text-[13px] font-semibold">
                          {t(composerContext.kind === "answer" ? "Answering {name}" : "Quoting {name}", { name: translateSavedName(composerContext.senderName) })}
                        </div>
                        <div className="mt-0.5 truncate text-[13px] text-slate-500">{translateSavedPreview(composerContext.previewText)}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setComposerContext(null)}
                      className="composer-action-banner-close inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:text-slate-700"
                      aria-label={t("Clear answer or quote")}
                      title={t("Clear")}
                    >
                      ✕
                    </button>
                  </div>
                ) : null}

                <div
                  className={`composer-surface relative h-[var(--composer-height)] overflow-hidden rounded-xl max-md:h-auto max-md:rounded-3xl border border-slate-200 bg-white ${isAttachmentDragOver ? "ring-2 ring-emerald-200/70" : ""}`}
                  style={{ "--composer-height": `${composerHeight}px` } as React.CSSProperties}
                >
                  <div
                    ref={editorRef}
                    contentEditable
                    spellCheck
                    suppressContentEditableWarning
                    onFocus={closePickerForKeyboard}
                    onInput={syncEditorState}
                    onPaste={handleComposerPaste}
                    onMouseUp={refreshEditorActiveFormats}
                    onKeyUp={(event) => {
                      if (event.ctrlKey || event.metaKey || ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) {
                        refreshEditorActiveFormats();
                      }
                    }}
                    onKeyDown={(event) => {
                      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                        event.preventDefault();
                        sendMessage();
                      }
                    }}
                    data-placeholder={editingMessage ? t("Edit your message") : activeConversation ? t("Type a message") : t("Select a chat first")}
                    className="composer-copy h-full w-full overflow-y-auto px-4 py-3 max-md:h-auto max-md:max-h-[136px] max-md:min-h-[46px] max-md:py-2 text-[18px] leading-[30px] text-slate-700 outline-none empty:before:pointer-events-none empty:before:text-slate-300 empty:before:content-[attr(data-placeholder)] [&_b]:font-bold [&_strong]:font-bold [&_i]:italic [&_em]:italic [&_u]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                  />
                </div>
              </div>
            </div>
          </div>

          {phoneLayout ? (
            <PhonePicker
              tab={openPicker}
              sections={phonePickerSections}
              loading={animatedEmojiLoading}
              packManager={stickerManager}
              renderEmoji={renderPickerEmoji}
              onTab={showPhonePicker}
              onPick={pickInPhonePicker}
              onHold={toggleFavoriteInPhonePicker}
              onManagePacks={() => setStickerManagerOpen((current) => !current)}
              onMouseDown={keepPickerSearch}
              onBackspace={deleteInEditor}
            />
          ) : null}
        </main>

        {/* The sound comes from here alone. With the picture's sound on top, the other person was twice as loud in video calls. */}
        {callStatus !== "idle" ? <audio ref={remoteAudioRef} autoPlay className="hidden" /> : null}

        {callStatus !== "idle" && phoneLayout ? (
          <CallScreen
            status={callStatus}
            video={callMode === "video"}
            name={callRemoteName || callConversation?.title || "Elelany"}
            picture={getAvatarUrl(conversations.find((item) => item.conversation.id === callConversation?.id)?.otherUser)}
            problem={callError}
            reconnecting={callReconnecting}
            since={callSince}
            myTrack={(!callCameraOff && localStreamRef.current?.getVideoTracks()[0]) || null}
            mirrored={callFacing === "user"}
            theirTrack={(!remoteCameraOff && remoteStreamRef.current?.getVideoTracks()[0]) || null}
            muted={callMuted}
            sound={callOnPhone.sound}
            small={callSmall}
            miniature={callOnPhone.miniature}
            onSmall={setCallSmall}
            onAccept={() => void acceptCall()}
            onEnd={() => void endCall(true)}
            onMute={toggleCallMute}
            onCamera={toggleCallCamera}
            onFlip={() => void openCallCamera(callFacing === "user" ? "environment" : "user")}
            onSound={(id) => void callOnPhone.chooseSound(id)}
          />
        ) : callStatus !== "idle" ? (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4 max-md:pb-[max(16px,env(safe-area-inset-bottom))] max-md:pt-[max(16px,env(safe-area-inset-top))]">
            {/* The pictures get what the screen leaves, and show the upper part, where the face is. A phone's camera is upright, and
                its picture used to push the buttons off the screen. */}
            <div className="grid max-h-full w-full max-w-[760px] grid-cols-1 grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-[28px] bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <div className="min-w-0">
                  <div className="truncate text-[18px] font-bold text-slate-900">
                    {callMode === "video" ? t("Video call") : t("Voice call")} · {callRemoteName || callConversation?.title || "Elelany"}
                  </div>
                  <div className="truncate text-[14px] text-slate-500">
                    {callStatus === "calling"
                      ? t("Calling…")
                      : callStatus === "ringing"
                        ? t("Incoming call")
                        : callStatus === "connecting"
                          ? t("Connecting…")
                          : t("In call")}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => endCall(true)}
                  className="ml-3 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition hover:bg-slate-200"
                  aria-label={t("Close call")}
                >
                  ✕
                </button>
              </div>

              <div className="min-h-0 bg-slate-950 p-4">
                <div className="grid h-full auto-rows-[minmax(0,1fr)] grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="relative flex items-center justify-center overflow-hidden rounded-3xl bg-slate-900">
                    {callMode === "video" && remoteStreamRef.current ? (
                      <video ref={remoteVideoRef} autoPlay muted playsInline poster={EMPTY_POSTER} className="h-full min-h-[220px] w-full object-cover object-[50%_30%]" />
                    ) : (
                      <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 text-white">
                        <AvatarCircle imageUrl={null} label={callRemoteName || t("User")} size="lg" online showPresence />
                        <div className="text-[17px] font-semibold">{callRemoteName || t("Waiting for user")}</div>
                        <div className="text-[13px] text-white/60">
                          {callStatus === "in-call" ? t("Audio connected") : callStatus === "ringing" ? t("Waiting for your answer") : t("Waiting for answer")}
                        </div>
                      </div>
                    )}

                    <div className="absolute left-3 top-3 rounded-full bg-black/35 px-2 py-1 text-[12px] font-semibold text-white/80">
                      {t("Remote")}
                    </div>
                  </div>

                  <div className="relative flex items-center justify-center overflow-hidden rounded-3xl bg-slate-800">
                    {callMode === "video" && localStreamRef.current && !callCameraOff ? (
                      <video ref={localVideoRef} autoPlay muted playsInline poster={EMPTY_POSTER} className="h-full min-h-[220px] w-full object-cover object-[50%_30%]" />
                    ) : (
                      <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 text-white">
                        <AvatarCircle imageUrl={getAvatarUrl(currentProfile)} label={currentProfile?.display_name || session?.user.email} size="lg" online showPresence />
                        <div className="text-[17px] font-semibold">{t("You")}</div>
                        <div className="text-[13px] text-white/60">{callMuted ? t("Microphone muted") : callMode === "voice" ? t("Voice only") : t("Your camera is off")}</div>
                      </div>
                    )}

                    <div className="absolute left-3 top-3 rounded-full bg-black/35 px-2 py-1 text-[12px] font-semibold text-white/80">
                      {t("You")}
                    </div>
                  </div>
                </div>
              </div>

              {callError ? (
                <div className="border-t border-rose-100 bg-rose-50 px-5 py-3 text-[14px] font-medium text-rose-600">
                  {callError}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-center gap-3 px-5 py-4">
                {callStatus === "ringing" ? (
                  <>
                    <button
                      type="button"
                      onClick={acceptCall}
                      className="inline-flex items-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3 text-[15px] font-bold text-white transition hover:bg-emerald-600"
                    >
                      <CallPhoneIcon /> {t("Accept")}
                    </button>
                    <button
                      type="button"
                      onClick={() => endCall(true)}
                      className="rounded-2xl bg-rose-500 px-5 py-3 text-[15px] font-bold text-white transition hover:bg-rose-600"
                    >
                      {t("Decline")}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={toggleCallMute}
                      className={`inline-flex items-center gap-2 rounded-2xl px-4 py-3 text-[14px] font-bold transition ${
                        callMuted ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      <CallMicIcon muted={callMuted} /> {callMuted ? t("Unmute") : t("Mute")}
                    </button>

                    {callMode === "video" ? (
                      <button
                        type="button"
                        onClick={toggleCallCamera}
                        className={`inline-flex items-center gap-2 rounded-2xl px-4 py-3 text-[14px] font-bold transition ${
                          callCameraOff ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        <CallVideoIcon /> {callCameraOff ? t("Camera on") : t("Camera off")}
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => endCall(true)}
                      className="rounded-2xl bg-rose-500 px-5 py-3 text-[15px] font-bold text-white transition hover:bg-rose-600"
                    >
                      {t("End call")}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        ) : null}


        {screenshotSnippingActive ? (
          <div className="screenshot-window-snipper fixed inset-0 z-[95] select-none overflow-hidden bg-slate-950/90">
            <div className="pointer-events-none absolute left-1/2 top-5 z-20 -translate-x-1/2 rounded-2xl border border-orange-100 bg-white/95 px-5 py-3 text-center shadow-2xl backdrop-blur">
              <div className="text-[15px] font-black text-slate-900">{t("Drag to select screenshot area")}</div>
              <div className="mt-0.5 text-[12px] font-semibold text-slate-500">{t("You can select anywhere from the captured screen preview. Release to open Paint editor. Press Esc to cancel.")}</div>
            </div>
            <button
              type="button"
              className="absolute right-5 top-5 z-30 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/70 bg-white/95 text-slate-500 shadow-xl transition hover:bg-orange-50 hover:text-slate-900"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={cancelScreenshotSnip}
              aria-label={t("Cancel screenshot selection")}
            >
              ✕
            </button>
            <div className="absolute inset-0 flex items-center justify-center p-3">
              {screenshotSnipSourceImage ? (
                <div
                  ref={screenshotSnipStageRef}
                  className="relative inline-block cursor-crosshair overflow-hidden rounded-[18px] border border-white/25 bg-slate-900 shadow-2xl"
                  onPointerDown={handleScreenshotSnipPointerDown}
                  onPointerMove={handleScreenshotSnipPointerMove}
                  onPointerUp={handleScreenshotSnipPointerUp}
                  onPointerCancel={handleScreenshotSnipPointerUp}
                >
                  <img
                    src={screenshotSnipSourceImage}
                    alt={t("Captured screen preview")}
                    draggable={false}
                    className="block max-h-[calc(100vh-24px)] max-w-[calc(100vw-24px)] select-none object-contain"
                  />
                  {screenshotSnipRect && screenshotSnipRect.width > 0 && screenshotSnipRect.height > 0 ? (
                    <div
                      className="pointer-events-none absolute rounded-[14px] border-2 border-orange-300 bg-white/5 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]"
                      style={{
                        left: screenshotSnipRect.x,
                        top: screenshotSnipRect.y,
                        width: screenshotSnipRect.width,
                        height: screenshotSnipRect.height,
                      }}
                    >
                      <div className="absolute -top-8 left-0 rounded-full bg-orange-300 px-3 py-1 text-[12px] font-black text-white shadow-lg">
                        {Math.round(screenshotSnipRect.width)} × {Math.round(screenshotSnipRect.height)}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="rounded-3xl border border-orange-100 bg-white/95 px-6 py-5 text-center shadow-2xl">
                  <div className="text-[15px] font-black text-slate-900">{t("Preparing screenshot preview…")}</div>
                  <div className="mt-1 text-[13px] font-semibold text-slate-500">{t("Choose Entire Screen if the system asks for permission.")}</div>
                </div>
              )}
            </div>
          </div>
        ) : null}

        {screenshotEditorOpen ? (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm max-md:p-0">
            <div className="flex max-h-[94vh] w-full max-w-7xl flex-col overflow-hidden rounded-[30px] max-md:h-full max-md:max-h-none max-md:rounded-none border border-orange-100 bg-white shadow-2xl">
              <div className="flex items-center justify-between gap-3 border-b border-orange-100 bg-gradient-to-r from-orange-50 via-white to-amber-50 px-5 py-4 max-md:shrink-0 max-md:pt-[max(16px,env(safe-area-inset-top))]">
                <div>
                  <div className="text-[18px] font-black text-slate-900">{editingPhotoRef.current ? t("Draw on photo") : t("Screenshot Paint editor")}</div>
                  <div className="mt-0.5 text-[13px] font-medium text-slate-500 max-md:hidden">
                    {t("Draw, mark, crop, add text, erase, undo, then paste into the composer.")}
                  </div>
                </div>
                <button
                  type="button"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-orange-100 bg-white text-slate-500 shadow-sm transition hover:bg-orange-50 hover:text-slate-900"
                  onClick={() => {
                    setScreenshotEditorOpen(false);
                    setScreenshotImage("");
                    setScreenshotBaseImage("");
                    setScreenshotHistory([]);
                    setScreenshotCrop(null);
                  }}
                  aria-label={t("Close screenshot editor")}
                >
                  ✕
                </button>
              </div>

              {screenshotTool !== "select" ? (
                <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3 max-md:shrink-0">
                  {/* On a phone the tools are one row that scrolls sideways. */}
                  <div className="contents max-md:flex max-md:w-full max-md:gap-2 max-md:overflow-x-auto max-md:[&>*]:shrink-0">
                  {([
                    ["pen", "Pen"],
                    ["highlight", "Highlighter"],
                    ["line", "Line"],
                    ["rectangle", "Rectangle"],
                    ["arrow", "Arrow"],
                    ["text", "Text"],
                    ["eraser", "Eraser"],
                    ["crop", "Crop"],
                  ] as Array<[ScreenshotEditorTool, TextKey]>).map(([tool, label]) => (
                    <button
                      key={tool}
                      type="button"
                      className={`rounded-2xl border px-3 py-2 text-[13px] font-bold transition ${screenshotTool === tool ? "border-orange-200 bg-orange-50 text-orange-700 shadow-sm" : "border-slate-100 bg-white text-slate-600 hover:bg-slate-50"}`}
                      onClick={() => {
                        setScreenshotTool(tool);
                        setScreenshotCrop(null);
                        setScreenshotStatus(tool === "text" ? t("Click on the screenshot where you want to place text.") : tool === "crop" ? t("Drag over the area you want to keep, then click Apply crop.") : t("Ready."));
                        void renderScreenshotCanvas();
                      }}
                    >
                      {t(label)}
                    </button>
                  ))}

                  <button
                    type="button"
                    className="rounded-2xl border border-slate-100 bg-white px-3 py-2 text-[13px] font-bold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={!screenshotCrop}
                    onClick={applyScreenshotCrop}
                  >
                    {t("Apply crop")}
                  </button>

                  <button
                    type="button"
                    className="rounded-2xl border border-slate-100 bg-white px-3 py-2 text-[13px] font-bold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={!screenshotHistory.length}
                    onClick={undoScreenshotEdit}
                  >
                    {t("Undo")}
                  </button>

                  <button
                    type="button"
                    className="rounded-2xl border border-slate-100 bg-white px-3 py-2 text-[13px] font-bold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={!screenshotBaseImage}
                    onClick={clearScreenshotEdits}
                  >
                    {t("Clear edits")}
                  </button>
                  </div>

                  <div className="ml-auto flex flex-wrap items-center gap-2 rounded-2xl max-md:ml-0 max-md:gap-1.5 border border-slate-100 bg-slate-50 px-3 py-2">
                    <span className="text-[12px] font-black uppercase tracking-[0.14em] text-slate-400">{t("Color")}</span>
                    {SCREENSHOT_PAINT_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        className={`h-6 w-6 rounded-full border shadow-sm transition ${screenshotPaintColor === color ? "scale-110 border-orange-300 ring-2 ring-orange-100" : "border-white hover:scale-105"}`}
                        style={{ backgroundColor: color, "--swatch-color": color } as React.CSSProperties}
                        onClick={() => setScreenshotPaintColor(color)}
                        aria-label={t("Paint color {color}", { color })}
                      />
                    ))}
                  </div>

                  <label className="flex min-w-[190px] items-center gap-2 rounded-2xl border border-slate-100 bg-slate-50 px-3 py-2 text-[13px] font-bold text-slate-600">
                    {t("Size")}
                    <input
                      type="range"
                      min="2"
                      max="18"
                      step="1"
                      value={screenshotBrushSize}
                      onChange={(event) => setScreenshotBrushSize(Number(event.target.value))}
                      className="w-24 accent-orange-400"
                    />
                    <span className="w-6 text-right text-[12px] text-slate-500">{screenshotBrushSize}</span>
                  </label>
                </div>
              ) : null}

              <div className="min-h-[300px] flex-1 overflow-auto bg-slate-100/70 p-4 max-md:min-h-0">
                <div className="flex min-h-[300px] items-center justify-center rounded-[24px] border border-dashed border-slate-200 bg-white/70 p-3">
                  {screenshotImage ? (
                    <canvas
                      ref={screenshotCanvasRef}
                      className="screenshot-editor-canvas max-h-[68vh] max-w-full rounded-2xl bg-white shadow-lg"
                      style={{ cursor: screenshotTool === "text" ? "text" : screenshotTool === "eraser" ? "cell" : "crosshair" }}
                      onPointerDown={handleScreenshotPointerDown}
                      onPointerMove={handleScreenshotPointerMove}
                      onPointerUp={handleScreenshotPointerUp}
                      onPointerCancel={handleScreenshotPointerUp}
                    />
                  ) : (
                    <div className="max-w-md rounded-3xl bg-white p-6 text-center shadow-sm">
                      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-orange-600"><RichScreenshotIcon /></div>
                      <div className="text-[16px] font-bold text-slate-800">{t("Preparing screenshot")}</div>
                      <div className="mt-1 text-[13px] text-slate-500">{t("Select an area from the Elelany window first.")}</div>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-3 border-t border-slate-100 px-5 py-4 max-md:shrink-0 max-md:pb-[max(16px,env(safe-area-inset-bottom))] md:flex-row md:items-center md:justify-between">
                <div className="text-[13px] font-medium text-slate-500">{screenshotStatus || t("Ready.")}</div>
                <div className="flex flex-wrap justify-end gap-2">
                  {editingPhotoRef.current ? null : (
                  <button
                    type="button"
                    className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-[14px] font-bold text-slate-600 transition hover:bg-slate-50"
                    onClick={openScreenshotCapture}
                  >
                    {t("Retake")}
                  </button>
                  )}
                  <button
                    type="button"
                    className="rounded-2xl bg-orange-300 px-4 py-2 text-[14px] font-bold text-white transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:bg-slate-300"
                    disabled={!screenshotImage || screenshotTool === "select"}
                    onClick={pasteScreenshotToComposer}
                  >
                    {t("Paste to composer")}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {forwardingMessage ? (
          <div className="message-forward-overlay absolute inset-0 z-40 flex items-center justify-center bg-slate-900/20 p-4">
            <div ref={forwardWindowRef} className="message-forward-dialog w-full max-w-lg rounded-3xl border p-5 shadow-2xl">
              <div className="mb-1 text-[20px] font-semibold text-slate-900">{t("Forward message")}</div>
              <div className="mb-4 text-[14px] text-slate-500">{t("Choose a chat or group to forward this message to.")}</div>

              <div className="message-forward-preview mb-4 rounded-2xl border px-3 py-2 text-[14px]">
                {getMessagePreviewText(forwardingMessage)}
              </div>

              <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                {conversations.length ? (
                  conversations.map((item) => (
                    <button
                      key={item.conversation.id}
                      type="button"
                      onClick={() => forwardMessageToConversation(item.conversation.id)}
                      className="message-forward-chat flex w-full items-center gap-3 rounded-2xl border bg-white px-3 py-3 text-left transition"
                    >
                      <AvatarCircle imageUrl={item.avatarUrl} label={item.displayName} online={!item.isGroup && item.otherUser ? isUserOnline(item.otherUser.id) : undefined} showPresence={!item.isGroup} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px] font-semibold text-slate-800">{item.displayName}</div>
                        <div className="truncate text-[13px] text-slate-500">{statusOf(item)}</div>
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="rounded-2xl bg-slate-50 px-3 py-4 text-[14px] text-slate-500">{t("No chats available.")}</div>
                )}
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => setForwardingMessage(null)}
                  className="rounded-2xl bg-slate-100 px-4 py-2 text-[14px] font-semibold text-slate-600 transition hover:bg-slate-200"
                >
                  {t("Cancel")}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {openAttachmentKey ? (
          <AttachmentViewer
            items={openViewerItems}
            startKey={openAttachmentKey}
            loadingItems={olderAttachmentsLoading}
            currentUserId={currentUserId}
            starredIds={starredMessageIds}
            reactionEmojis={reactionEmojis}
            paused={Boolean(forwardingMessage) || callStatus !== "idle"}
            renderAvatar={(message) => (
              <AvatarCircle
                imageUrl={message.sender_id === currentUserId ? getAvatarUrl(currentProfile) : getAvatarUrl(message.profiles as ProfileWithAvatar)}
                label={message.profiles?.display_name || t("User")}
                size="sm"
              />
            )}
            renderEmoji={(emoji) => <TwemojiImage emoji={emoji} className="h-[22px] w-[22px] shrink-0" />}
            formatTime={formatDateTime}
            reactionsOf={(messageId) => reactionsByMessage[messageId] || []}
            onReact={addReaction}
            onRemoveReaction={removeOwnReaction}
            onToggleStar={toggleStarredMessage}
            onForward={startForwardMessage}
            onDelete={deleteMessage}
            onReply={startAnswerMessage}
            onQuote={startQuoteMessage}
            onDraw={openPhotoEditor}
            onClose={() => setOpenAttachmentKey("")}
          />
        ) : null}
      </div>
    </div>
    </>
  );
}
