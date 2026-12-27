import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Capacitor } from "@capacitor/core";

// What a phone has to do for a call besides the page: go on in the background, and send the sound to the ear,
// the speaker or a headset. On Android that is PhoneCall.java. An iPhone goes on by itself (UIBackgroundModes in
// Info.plist), and newer ones let the page choose where the sound goes.

export type SoundPlace = { id: string; kind: "speaker" | "earpiece" | "bluetooth" | "headphones"; name: string };
export type CallSound = { places: SoundPlace[]; current: string };

type PhoneCallPlugin = {
  /** Begins, or tells what has changed. `since` is when the talk began, 0 before that. */
  show(call: { name: string; video: boolean; since: number }): Promise<void>;
  end(): Promise<void>;
  setSound(options: { id: string }): Promise<void>;
  addListener(event: "sound", listener: (sound: CallSound) => void): Promise<PluginListenerHandle>;
  addListener(event: "hangUp", listener: () => void): Promise<PluginListenerHandle>;
  /** The app shrinks to a small window above other apps, or comes back from it. */
  addListener(event: "miniature", listener: (window: { small: boolean }) => void): Promise<PluginListenerHandle>;
};

const plugin = registerPlugin<PhoneCallPlugin>("PhoneCall");
const onAndroidApp = Capacitor.getPlatform() === "android";
const onIphoneApp = Capacitor.getPlatform() === "ios";
const NO_SOUND: CallSound = { places: [], current: "" };

type AudioWithPlace = HTMLAudioElement & { setSinkId?: (id: string) => Promise<void>; sinkId?: string };

const kindOf = (name: string): SoundPlace["kind"] =>
  /receiver|iphone/i.test(name) ? "earpiece" : /speaker/i.test(name) ? "speaker" : /headphone|wired|usb/i.test(name) ? "headphones" : "bluetooth";

async function placesOnIphone(): Promise<SoundPlace[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((device) => device.kind === "audiooutput" && device.label && device.deviceId !== "default")
    .map((device) => ({ id: device.deviceId, kind: kindOf(device.label), name: device.label }));
}

/** `active` from the moment the microphone is on until the call is over. Without a choice of places, `sound.places` is empty. */
export function usePhoneCall({
  active,
  name,
  video,
  since,
  audio,
  onHangUp,
}: {
  active: boolean;
  name: string;
  video: boolean;
  since: number;
  audio: RefObject<HTMLAudioElement>;
  onHangUp: () => void;
}) {
  const [sound, setSound] = useState<CallSound>(NO_SOUND);
  const [miniature, setMiniature] = useState(false);
  const hangUp = useRef(onHangUp);
  hangUp.current = onHangUp;

  useEffect(() => {
    if (!onAndroidApp) return;
    const listeners = [
      plugin.addListener("sound", setSound),
      plugin.addListener("hangUp", () => hangUp.current()),
      plugin.addListener("miniature", ({ small }) => setMiniature(small)),
    ];
    return () => listeners.forEach((listener) => void listener.then((handle) => handle.remove()));
  }, []);

  useEffect(() => {
    if (onAndroidApp && active) plugin.show({ name, video, since }).catch((error) => console.warn("The call may stop in the background", error));
  }, [active, name, video, since]);

  useEffect(() => {
    if (!active) return;
    if (onAndroidApp) {
      return () => {
        setSound(NO_SOUND);
        void plugin.end();
      };
    }
    if (!onIphoneApp || !("setSinkId" in HTMLMediaElement.prototype)) return;
    let current = true;
    const look = async () => {
      const places = await placesOnIphone();
      if (!current) return;
      const chosen = (audio.current as AudioWithPlace | null)?.sinkId || "";
      setSound({ places, current: places.some((place) => place.id === chosen) ? chosen : "" });
    };
    const update = () => void look().catch((error) => console.warn("Where the sound can go", error));
    update();
    navigator.mediaDevices.addEventListener("devicechange", update);
    return () => {
      current = false;
      navigator.mediaDevices.removeEventListener("devicechange", update);
      setSound(NO_SOUND);
    };
  }, [active, audio]);

  const chooseSound = async (id: string) => {
    try {
      if (onAndroidApp) return await plugin.setSound({ id }); // answers with "sound"
      await (audio.current as AudioWithPlace | null)?.setSinkId?.(id);
      setSound((before) => ({ ...before, current: id }));
    } catch (error) {
      console.warn("The sound stays where it is", error);
    }
  };

  return { sound, chooseSound, miniature };
}
