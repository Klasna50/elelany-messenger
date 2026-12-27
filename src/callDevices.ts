import { useEffect, useState } from "react";

// Which microphone, camera and speaker a call uses on a computer, and the screen it shares.

export type CallDeviceKind = "audioinput" | "videoinput" | "audiooutput";
export type ShareSource = { id: string; name: string; screen: boolean; picture: string };

type DesktopApp = {
  platform?: string;
  /** Null when the Mac does not let the app see the screen. */
  listScreens?: () => Promise<ShareSource[] | null>;
  chooseScreen?: (id: string) => Promise<void>;
  openScreenSettings?: () => void;
};
export const desktopApp = (window as unknown as { elelany?: DesktopApp }).elelany;

const saveKey = (kind: CallDeviceKind) => `elelany-call-${kind}`;

function savedDevice(kind: CallDeviceKind): string {
  try {
    return window.localStorage.getItem(saveKey(kind)) || "";
  } catch {
    return "";
  }
}

export function rememberDevice(kind: CallDeviceKind, id: string) {
  try {
    window.localStorage.setItem(saveKey(kind), id);
  } catch {
    // Without storage the computer's usual one is taken.
  }
}

/** Opens microphone and camera, on a computer the chosen ones. If one of those is unplugged, the usual ones. */
export async function openCallMedia(wanted: { audio?: boolean; video?: MediaTrackConstraints }, chosen: boolean): Promise<MediaStream> {
  const microphone = chosen && wanted.audio ? savedDevice("audioinput") : "";
  const camera = chosen && wanted.video ? savedDevice("videoinput") : "";
  const usual = { audio: Boolean(wanted.audio), video: wanted.video || false };
  if (!microphone && !camera) return navigator.mediaDevices.getUserMedia(usual);
  try {
    // "exact", because Chrome takes no notice of an "ideal" device.
    return await navigator.mediaDevices.getUserMedia({
      audio: microphone ? { deviceId: { exact: microphone } } : usual.audio,
      video: camera ? { ...wanted.video, facingMode: undefined, deviceId: { exact: camera } } : usual.video,
    });
  } catch (error) {
    if ((error as DOMException)?.name === "NotAllowedError") throw error;
    return navigator.mediaDevices.getUserMedia(usual);
  }
}

export const canChooseSpeaker = "setSinkId" in HTMLMediaElement.prototype;

export function playOnChosenSpeaker(audio: HTMLAudioElement | null) {
  const speaker = savedDevice("audiooutput");
  if (!audio || !canChooseSpeaker || (!speaker && !audio.sinkId)) return;
  audio.setSinkId(speaker).catch((error) => console.warn("The sound stays where it is", error));
}

/** The devices there are now, while `wanted`. */
export function useCallDevices(wanted: boolean): MediaDeviceInfo[] {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    const look = async () => {
      try {
        const found = await navigator.mediaDevices.enumerateDevices();
        // Windows names the device for calls twice.
        if (current) setDevices(found.filter((device) => device.label && device.deviceId !== "communications"));
      } catch (error) {
        console.warn("The devices are unknown", error);
      }
    };
    void look();
    navigator.mediaDevices.addEventListener("devicechange", look);
    return () => {
      current = false;
      navigator.mediaDevices.removeEventListener("devicechange", look);
    };
  }, [wanted]);
  return devices;
}

/** The one in use. A saved speaker that is unplugged does not count. */
export function deviceInUse(kind: CallDeviceKind, devices: MediaDeviceInfo[], track: MediaStreamTrack | null): string {
  const id = kind === "audiooutput" ? savedDevice(kind) : track?.getSettings().deviceId || savedDevice(kind);
  const same = devices.filter((device) => device.kind === kind);
  return (same.find((device) => device.deviceId === id) || same.find((device) => device.deviceId === "default") || same[0])?.deviceId || "";
}

export const canShareScreen = Boolean(navigator.mediaDevices?.getDisplayMedia);

export async function askForScreen(source?: string): Promise<MediaStreamTrack> {
  if (source) await desktopApp?.chooseScreen?.(source);
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { width: { max: 1920 }, height: { max: 1200 }, frameRate: { max: 30 } },
    audio: false,
  });
  const [track] = stream.getVideoTracks();
  track.contentHint = "detail"; // sharp writing matters more than smooth movement
  return track;
}
