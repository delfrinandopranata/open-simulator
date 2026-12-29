import android.content.ClipData;
import android.content.ClipDescription;
import android.os.Build;
import android.os.IBinder;
import android.os.PersistableBundle;
import android.os.SystemClock;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.Base64;

/**
 * Reads and changes the clipboard of a device, which `adb` has no command for. Android lets the user of `adb` do both.
 * `read` prints the text, `write` takes a text, and `paste` puts a text into the field with the focus and gives the
 * clipboard its content back. Texts come through the standard input, as a command line is there for all to see. They
 * leave in Base64, and the last line is "done".
 */
public final class Clipboard {
    private static final int KEYCODE_PASTE = 279;
    /** An app may read the clipboard a moment after the key. */
    private static final long PASTE_TIME = 1_000;

    private final Object service;

    private Clipboard() throws Exception {
        Object binder = Class.forName("android.os.ServiceManager").getMethod("getService", String.class).invoke(null, "clipboard");
        service = Class.forName("android.content.IClipboard$Stub").getMethod("asInterface", IBinder.class).invoke(null, binder);
    }

    public static void main(String[] args) throws Exception {
        Clipboard clipboard = new Clipboard();
        if (args[0].equals("read")) {
            ClipData now = (ClipData) clipboard.call("getPrimaryClip", null);
            CharSequence text = now == null || now.getItemCount() == 0 ? null : now.getItemAt(0).getText();
            System.out.println(Base64.getEncoder().encodeToString(String.valueOf(text == null ? "" : text).getBytes("UTF-8")));
        } else if (args[0].equals("write")) {
            clipboard.write(typed());
        } else {
            String text = typed();
            ClipData before = (ClipData) clipboard.call("getPrimaryClip", null);
            clipboard.write(text);
            try {
                new ProcessBuilder("input", "keyevent", String.valueOf(KEYCODE_PASTE)).start().waitFor();
                SystemClock.sleep(PASTE_TIME);
            } finally {
                if (before != null) clipboard.call("setPrimaryClip", quiet(before));
                else if (Build.VERSION.SDK_INT >= 28) clipboard.call("clearPrimaryClip", null);
                else clipboard.write("");
            }
        }
        System.out.println("done");
        System.exit(0);
    }

    private void write(String text) throws Exception {
        call("setPrimaryClip", quiet(ClipData.newPlainText("", text)));
    }

    /** Without the note that Android shows over the app for some seconds. */
    private static ClipData quiet(ClipData clip) {
        ClipDescription description = clip.getDescription();
        PersistableBundle extras = description.getExtras() == null ? new PersistableBundle() : new PersistableBundle(description.getExtras());
        extras.putBoolean("com.android.systemui.SUPPRESS_CLIPBOARD_OVERLAY", true);
        description.setExtras(extras);
        return clip;
    }

    /** Each Android asks for other things here: the clip, the name of the app, a tag, the user and the display. */
    private Object call(String name, ClipData clip) throws Exception {
        for (Method method : service.getClass().getMethods()) {
            if (!method.getName().equals(name)) continue;
            Class<?>[] types = method.getParameterTypes();
            Object[] values = new Object[types.length];
            boolean isNamed = false;
            for (int i = 0; i < types.length; i++) {
                if (types[i] == ClipData.class) values[i] = clip;
                else if (types[i] == int.class) values[i] = 0;
                else if (types[i] == boolean.class) values[i] = true;
                else if (types[i] == String.class && !isNamed) {
                    values[i] = "com.android.shell";
                    isNamed = true;
                }
            }
            try {
                return method.invoke(service, values);
            } catch (InvocationTargetException err) {
                throw err.getCause() instanceof Exception ? (Exception) err.getCause() : err;
            }
        }
        throw new NoSuchMethodException(name);
    }

    /** What comes through the standard input. */
    static String typed() throws Exception {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        byte[] part = new byte[4096];
        InputStream in = System.in;
        for (int size = in.read(part); size > 0; size = in.read(part)) all.write(part, 0, size);
        return all.toString("UTF-8");
    }
}
