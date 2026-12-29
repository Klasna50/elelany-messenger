"""Temporary: the app writes down when it believes to be light or dark. Run before the app is built."""
d = "android/app/src/main/java/com/elelany/messenger/"
open(d + "Look.java", "w").write('''package com.elelany.messenger;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.util.TypedValue;

final class Look {

    private static String last = "";

    static String state(Activity a) {
        TypedValue window = new TypedValue();
        a.getTheme().resolveAttribute(android.R.attr.windowBackground, window, true);
        return "resources " + night(a.getResources().getConfiguration().uiMode) + String.format(", window #%06x", window.data & 0xffffff)
            + ", phone " + night(a.getApplicationContext().getResources().getConfiguration().uiMode);
    }

    private static String night(int mode) {
        return (mode & 48) == 32 ? "dark" : "light";
    }

    static void say(Activity a, String where) {
        last = state(a);
        Log.i("LOOK", where + ": " + last);
    }

    /** What Android itself says of a chosen photo during the next seconds, written down whenever it changes. */
    static void photo(Activity a, android.net.Uri uri) {
        new Thread(() -> {
            String was = "";
            long begin = SystemClock.uptimeMillis();
            while (SystemClock.uptimeMillis() - begin < 6000) {
                String now;
                try (android.os.ParcelFileDescriptor f = a.getContentResolver().openFileDescriptor(uri, "r")) {
                    android.system.StructStat s = android.system.Os.fstat(f.getFileDescriptor());
                    now = "size " + s.st_size + ", written " + s.st_mtime + ", changed " + s.st_ctime + ", place " + s.st_dev + ":" + s.st_ino
                        + ", read " + new java.io.FileInputStream(f.getFileDescriptor()).read(new byte[4]);
                } catch (Exception e) {
                    now = e.toString();
                }
                try (android.database.Cursor c = a.getContentResolver().query(uri, null, null, null, null)) {
                    if (c != null && c.moveToFirst()) for (int i = 0; i < c.getColumnCount(); i++) now += " " + c.getColumnName(i) + "=" + c.getString(i);
                } catch (Exception e) {
                    now += " " + e;
                }
                if (!now.equals(was)) Log.i("LOOK", "photo after " + (SystemClock.uptimeMillis() - begin) + " ms: " + uri + " " + now);
                was = now;
                SystemClock.sleep(50);
            }
            Log.i("LOOK", "photo: that was all");
        }).start();
    }

    static void watch(Activity a) {
        Handler handler = new Handler(Looper.getMainLooper());
        long end = SystemClock.uptimeMillis() + 8000;
        handler.post(new Runnable() {
            @Override
            public void run() {
                if (!state(a).equals(last)) say(a, "all by itself");
                if (SystemClock.uptimeMillis() < end) handler.postDelayed(this, 10);
            }
        });
    }
}
''')


def put(file, old, new):
    text = open(d + file).read()
    assert text.count(old) == 1, (file, old)
    open(d + file, "w").write(text.replace(old, new))


put("MainActivity.java", "        super.onCreate(savedInstanceState);\n", "        super.onCreate(savedInstanceState);\n        Look.say(this, \"made\");\n        Look.watch(this);\n")
put("MainActivity.java", "        super.onResume();\n", "        super.onResume();\n        Look.say(this, \"in front\");\n")
put("MainActivity.java", "        super.onConfigurationChanged(configuration);\n", "        Look.say(this, \"a change comes\");\n        super.onConfigurationChanged(configuration);\n        Look.say(this, \"a change is through\");\n")
put("Appearance.java", "                apply(getContext());\n", "                Look.say(getActivity(), \"the page says \" + call.getString(\"appearance\"));\n                apply(getContext());\n")
put("Appearance.java", "                call.resolve();\n", "                Look.say(getActivity(), \"done\");\n                call.resolve();\n")
put("MainActivity.java", "    /** A video call goes on in a small window above other apps, see PhoneCall. */\n", """    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (data != null && data.getData() != null) Look.photo(this, data.getData());
        super.onActivityResult(request, result, data);
    }

    /** A video call goes on in a small window above other apps, see PhoneCall. */
""")
# The page's own complaints go into the phone's log, with the browser's reason when something cannot be loaded.
import json
config = "android/app/src/main/assets/capacitor.config.json"
words = json.load(open(config))
words["loggingBehavior"] = "production"
json.dump(words, open(config, "w"))
