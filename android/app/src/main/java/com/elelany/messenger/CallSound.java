package com.elelany.messenger;

import android.content.Context;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Where a call is heard, as in WhatsApp: in a headset if there is one, otherwise a voice call at the ear and a video call
 * from the speaker, until somebody chooses. Left alone, the web view always takes the speaker.
 */
class CallSound {

    interface Listener {
        void changed(JSObject places, boolean atTheEar);
    }

    private static final String SPEAKER = "speaker";
    private static final String EARPIECE = "earpiece";
    private static final String BLUETOOTH = "bluetooth";
    private static final String HEADPHONES = "headphones";

    private final AudioManager audio;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final int modeBefore;

    private boolean video;
    private String chosen;
    private String told = "";
    private boolean stopped;
    private AudioManager.OnCommunicationDeviceChangedListener watcher;

    private final AudioDeviceCallback devices = new AudioDeviceCallback() {
        private boolean first = true;

        @Override
        public void onAudioDevicesAdded(AudioDeviceInfo[] added) {
            // The first time Android names what is there already.
            if (!first) for (AudioDeviceInfo device : added) if (isHeadset(kind(device))) chosen = null; // put on just now, so it is wanted
            first = false;
            apply();
        }

        @Override
        public void onAudioDevicesRemoved(AudioDeviceInfo[] removed) {
            apply();
        }
    };

    CallSound(Context context, Listener listener) {
        audio = context.getSystemService(AudioManager.class);
        this.listener = listener;
        modeBefore = audio.getMode();
        audio.setMode(AudioManager.MODE_IN_COMMUNICATION);
        audio.registerAudioDeviceCallback(devices, main);
        if (Build.VERSION.SDK_INT >= 31) {
            watcher = (device) -> main.postDelayed(this::apply, 150);
            audio.addOnCommunicationDeviceChangedListener(main::post, watcher);
        }
        // The web view turns the speaker on when it opens the microphone, and that can be a moment later.
        for (int wait : new int[] { 400, 1_200, 3_000 }) main.postDelayed(this::apply, wait);
    }

    void setVideo(boolean video) {
        this.video = video;
        apply();
    }

    void choose(String id) {
        chosen = id;
        apply();
    }

    void stop() {
        stopped = true;
        main.removeCallbacksAndMessages(null);
        audio.unregisterAudioDeviceCallback(devices);
        if (Build.VERSION.SDK_INT >= 31) {
            audio.removeOnCommunicationDeviceChangedListener(watcher);
            audio.clearCommunicationDevice();
        } else {
            bluetooth(false);
            audio.setSpeakerphoneOn(false);
        }
        audio.setMode(modeBefore);
    }

    private void apply() {
        if (stopped) return;
        Map<String, AudioDeviceInfo> places = places();
        if (chosen != null && !places.containsKey(chosen)) chosen = null;
        String wanted = chosen != null ? chosen : usual(places);
        if (wanted == null) return;

        AudioDeviceInfo device = places.get(wanted);
        if (Build.VERSION.SDK_INT >= 31) {
            AudioDeviceInfo now = audio.getCommunicationDevice();
            if (now == null || now.getId() != device.getId()) audio.setCommunicationDevice(device);
        } else {
            String kind = kind(device);
            bluetooth(BLUETOOTH.equals(kind));
            boolean speaker = SPEAKER.equals(kind);
            if (audio.isSpeakerphoneOn() != speaker) audio.setSpeakerphoneOn(speaker);
        }
        tell(places, wanted);
    }

    /** Before Android 12, where Bluetooth has a connection of its own for calls. */
    @SuppressWarnings("deprecation")
    private void bluetooth(boolean on) {
        if (audio.isBluetoothScoOn() == on) return;
        if (on) audio.startBluetoothSco();
        else audio.stopBluetoothSco();
        audio.setBluetoothScoOn(on);
    }

    private void tell(Map<String, AudioDeviceInfo> places, String wanted) {
        JSArray list = new JSArray();
        places.forEach((id, device) -> {
            String kind = kind(device);
            // The speaker and the ear are called after the phone itself, which says nothing.
            String name = BLUETOOTH.equals(kind) ? Objects.toString(device.getProductName(), "") : "";
            list.put(new JSObject().put("id", id).put("kind", kind).put("name", name));
        });
        JSObject answer = new JSObject().put("places", list).put("current", wanted);
        if (answer.toString().equals(told)) return;
        told = answer.toString();
        listener.changed(answer, EARPIECE.equals(kind(places.get(wanted))));
    }

    private String usual(Map<String, AudioDeviceInfo> places) {
        List<String> order = new ArrayList<>(List.of(BLUETOOTH, HEADPHONES));
        order.addAll(video ? List.of(SPEAKER, EARPIECE) : List.of(EARPIECE, SPEAKER));
        for (String kind : order) for (Map.Entry<String, AudioDeviceInfo> place : places.entrySet()) {
            if (kind.equals(kind(place.getValue()))) return place.getKey();
        }
        return null;
    }

    private Map<String, AudioDeviceInfo> places() {
        List<AudioDeviceInfo> all = Build.VERSION.SDK_INT >= 31
            ? audio.getAvailableCommunicationDevices()
            : List.of(audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS));
        Map<String, AudioDeviceInfo> places = new LinkedHashMap<>();
        for (AudioDeviceInfo device : all) {
            String kind = kind(device);
            // Of the phone's own there is one each. Two headsets can be connected at once from Android 12 on.
            if (kind != null) places.putIfAbsent(BLUETOOTH.equals(kind) && Build.VERSION.SDK_INT >= 31 ? kind + device.getId() : kind, device);
        }
        // With something in the socket the ear cannot be chosen.
        if (places.containsKey(HEADPHONES)) places.remove(EARPIECE);
        return places;
    }

    private static boolean isHeadset(String kind) {
        return BLUETOOTH.equals(kind) || HEADPHONES.equals(kind);
    }

    private static String kind(AudioDeviceInfo device) {
        return switch (device.getType()) {
            case AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> SPEAKER;
            case AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> EARPIECE;
            case AudioDeviceInfo.TYPE_BLUETOOTH_SCO, AudioDeviceInfo.TYPE_BLE_HEADSET, AudioDeviceInfo.TYPE_HEARING_AID -> BLUETOOTH;
            case AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_USB_HEADSET -> HEADPHONES;
            default -> null;
        };
    }
}
