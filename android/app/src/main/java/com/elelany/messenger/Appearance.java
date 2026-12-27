package com.elelany.messenger;

import android.content.Context;
import android.content.SharedPreferences;
import androidx.appcompat.app.AppCompatDelegate;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Light, dark or like the phone, as chosen in the app's settings (src/appearance.ts). Android's own menus and
 * "prefers-color-scheme" in the page follow it. It is saved here too, for the next start.
 */
@CapacitorPlugin(name = "Appearance")
public class Appearance extends Plugin {

    private static final String SAVED = "appearance";

    @PluginMethod
    public void set(PluginCall call) {
        saved(getContext()).edit().putString(SAVED, call.getString("appearance")).apply();
        getActivity()
            .runOnUiThread(() -> {
                apply(getContext());
                // Making the web view brings the phone's own light or dark back, and AppCompat does not notice.
                getActivity().getDelegate().onConfigurationChanged(getContext().getResources().getConfiguration());
                call.resolve();
            });
    }

    static void apply(Context context) {
        AppCompatDelegate.setDefaultNightMode(
            switch (saved(context).getString(SAVED, "automatic")) {
                case "light" -> AppCompatDelegate.MODE_NIGHT_NO;
                case "dark" -> AppCompatDelegate.MODE_NIGHT_YES;
                default -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM;
            }
        );
    }

    private static SharedPreferences saved(Context context) {
        return context.getSharedPreferences(SAVED, Context.MODE_PRIVATE);
    }
}
