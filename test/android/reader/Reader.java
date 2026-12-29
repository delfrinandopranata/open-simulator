import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.UiAutomation;
import android.graphics.Point;
import android.graphics.Rect;
import android.hardware.display.DisplayManager;
import android.os.Bundle;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.SystemClock;
import android.util.DisplayMetrics;
import android.view.Display;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * Describes the screen in the way of `uiautomator dump`, with the hints that it leaves out. Flutter gives the labels of
 * its fields as hints. Android's own `app_process` runs this, as it does for `uiautomator`, so nothing is installed.
 * With `--compressed`, what the app hides from screen readers is left out. With `--focused`, it is the window that the
 * keys go to, such as the notifications that were pulled down, which Android does not always count as the active one.
 * An app that shows two of its screens side by side, as many do on a tablet, has a window for each, and both are described.
 */
public final class Reader {
    private static final long QUIET = 1_000;
    private static final long PATIENCE = 5_000;
    /** On a screen that did not come to rest the last time, such as one with a clock that counts. */
    private static final long SHORT_PATIENCE = 1_500;
    /** Only one program at a time may read the screen this way, so it is given back when nobody asks. */
    private static final long UNUSED = 10_000;
    /** From this width on, in dp, Android lets an app show two screens side by side. */
    private static final int LARGE = 600;

    private static volatile long lastEvent;
    private static boolean isRestless;
    /** On a headset, a window floats in a room and counts its positions by itself, further than the screen has pixels. */
    private static boolean isInRoom;

    private final StringBuilder out = new StringBuilder("<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy>");
    private final Rect screen;

    private Reader(Rect screen) {
        this.screen = screen;
    }

    /**
     * `--serve` answers one line of the standard input after the other, each with one line, until the input ends or nobody
     * asks any more, on a headset with `--room` after it: `look`, with the milliseconds since something was done to the device and maybe one of the options, and
     * `fill` with a text in Base64. Without it, there is one look.
     */
    public static void main(String[] args) throws Exception {
        isInRoom = args.length > 1 && args[1].equals("--room");
        Looper.prepareMainLooper();
        HandlerThread thread = new HandlerThread("reader");
        thread.start();
        // What the `uiautomator` command itself uses. It is not public, so it is called by name.
        Object connection = Class.forName("android.app.UiAutomationConnection").getDeclaredConstructor().newInstance();
        UiAutomation automation = UiAutomation.class.getDeclaredConstructor(Looper.class, Class.forName("android.app.IUiAutomationConnection")).newInstance(thread.getLooper(), connection);
        UiAutomation.class.getDeclaredMethod("connect").invoke(automation);
        automation.setOnAccessibilityEventListener(event -> lastEvent = SystemClock.uptimeMillis());
        lastEvent = SystemClock.uptimeMillis();
        PrintStream printer = new PrintStream(System.out, false, "UTF-8");
        try {
            if (args.length > 0 && args[0].equals("--serve")) serve(automation, printer);
            else printer.println(look(automation, 0, args.length > 0 ? args[0] : ""));
            printer.flush();
        } finally {
            UiAutomation.class.getDeclaredMethod("disconnect").invoke(automation);
        }
        System.exit(0);
    }

    private static void serve(UiAutomation automation, PrintStream printer) throws Exception {
        LinkedBlockingQueue<String> asked = new LinkedBlockingQueue<>();
        Thread input = new Thread(() -> {
            try {
                BufferedReader lines = new BufferedReader(new InputStreamReader(System.in, "UTF-8"));
                for (String line = lines.readLine(); line != null; line = lines.readLine()) asked.add(line);
            } catch (IOException err) {
                // The same as its end.
            }
            asked.add("");
        });
        input.setDaemon(true);
        input.start();
        for (String line = asked.poll(UNUSED, TimeUnit.MILLISECONDS); line != null && !line.isEmpty(); line = asked.poll(UNUSED, TimeUnit.MILLISECONDS)) {
            String[] words = line.split(" ");
            if (words[0].equals("fill")) printer.println(fill(automation, new String(Base64.getDecoder().decode(words[1]), "UTF-8")) ? "done" : "refused");
            else printer.println(look(automation, Long.parseLong(words[1]), words.length > 2 ? words[2] : ""));
            printer.flush();
        }
    }

    /** The screen once it is at rest, or nothing when Android does not tell. `age` is how long ago something was done to it. */
    private static String look(UiAutomation automation, long age, String option) throws Exception {
        // This also makes Android forget the elements that it knew, which apps do not always tell the changes of.
        AccessibilityServiceInfo info = automation.getServiceInfo();
        if (option.equals("--compressed")) info.flags &= ~AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS;
        else info.flags |= AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS;
        automation.setServiceInfo(info);
        // What was done can show a moment later, so the time to rest begins there.
        long begun = SystemClock.uptimeMillis();
        long done = begun - age;
        long end = begun + (isRestless ? SHORT_PATIENCE : PATIENCE);
        long rest = Math.max(lastEvent, done) + QUIET;
        for (long now = begun; now < rest && now < end; now = SystemClock.uptimeMillis()) {
            SystemClock.sleep(Math.min(rest, end) - now);
            rest = Math.max(lastEvent, done) + QUIET;
        }
        // Something on screen may never rest. It can be read all the same.
        isRestless = SystemClock.uptimeMillis() < rest;
        // Right after connecting, the window can still be unknown.
        AccessibilityNodeInfo root = option.equals("--focused") ? focusedWindow(automation) : null;
        if (root == null) root = automation.getRootInActiveWindow();
        for (int i = 0; root == null && i < 20; i++) {
            SystemClock.sleep(50);
            root = automation.getRootInActiveWindow();
        }
        if (root == null) return "nothing";
        List<AccessibilityNodeInfo> roots = new ArrayList<>();
        roots.add(root);
        if (!option.equals("--focused") && isLarge()) roots.addAll(beside(automation, root));
        Rect screen = screenSize();
        for (AccessibilityNodeInfo each : roots) if (isInRoom) screen.union(placeOf(each));
        Reader reader = new Reader(screen);
        for (int i = 0; i < roots.size(); i++) reader.add(roots.get(i), i);
        return reader.out.append("</hierarchy>").toString();
    }

    /** The other screens of the same app next to this one. Nothing where this one lies over another, as a dialog or a menu does. */
    private static List<AccessibilityNodeInfo> beside(UiAutomation automation, AccessibilityNodeInfo active) throws Exception {
        List<AccessibilityNodeInfo> found = new ArrayList<>();
        AccessibilityServiceInfo info = automation.getServiceInfo();
        info.flags |= AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS;
        automation.setServiceInfo(info);
        List<AccessibilityWindowInfo> windows = automation.getWindows();
        // Android collects the windows only from the first time on. The flag stays, so that later looks need not wait.
        for (int i = 0; windows.isEmpty() && i < 20; i++) {
            SystemClock.sleep(50);
            windows = automation.getWindows();
        }
        Rect place = placeOf(active);
        for (AccessibilityWindowInfo window : windows) {
            AccessibilityNodeInfo root = window.getType() == AccessibilityWindowInfo.TYPE_APPLICATION ? window.getRoot() : null;
            if (root == null || window.getId() == active.getWindowId() || !String.valueOf(root.getPackageName()).equals(String.valueOf(active.getPackageName()))) continue;
            Rect other = placeOf(root);
            if (Rect.intersects(place, other)) return new ArrayList<>();
            if (!other.isEmpty()) found.add(root);
        }
        return found;
    }

    private static Rect placeOf(AccessibilityNodeInfo node) {
        Rect place = new Rect();
        node.getBoundsInScreen(place);
        return place;
    }

    private static AccessibilityNodeInfo focusedWindow(UiAutomation automation) throws Exception {
        AccessibilityServiceInfo info = automation.getServiceInfo();
        info.flags |= AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS;
        automation.setServiceInfo(info);
        try {
            // Android collects the windows only from now on.
            for (int i = 0; i < 20; i++) {
                for (AccessibilityWindowInfo window : automation.getWindows()) {
                    if (window.isFocused() && window.getRoot() != null) return window.getRoot();
                }
                SystemClock.sleep(50);
            }
            return null;
        } finally {
            info.flags &= ~AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS;
            automation.setServiceInfo(info);
        }
    }

    /** Hand a text to the field with the focus, which takes it as a whole, as from a program that fills in passwords. */
    private static boolean fill(UiAutomation automation, String text) {
        AccessibilityNodeInfo field = null;
        for (int i = 0; field == null && i < 20; i++) {
            if (i > 0) SystemClock.sleep(50);
            field = focused(automation.getRootInActiveWindow());
        }
        Bundle values = new Bundle();
        values.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text);
        return field != null && field.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, values);
    }

    /** The field with the focus. Compose does not answer `findFocus` with it, but its description tells. */
    private static AccessibilityNodeInfo focused(AccessibilityNodeInfo node) {
        if (node == null || node.isFocused() && node.isEditable()) return node;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo found = focused(node.getChild(i));
            if (found != null) return found;
        }
        return null;
    }

    private static Display display() throws Exception {
        Class<?> manager = Class.forName("android.hardware.display.DisplayManagerGlobal");
        return (Display) manager.getDeclaredMethod("getRealDisplay", int.class).invoke(manager.getDeclaredMethod("getInstance").invoke(null), Display.DEFAULT_DISPLAY);
    }

    private static boolean isLarge() throws Exception {
        DisplayMetrics metrics = new DisplayMetrics();
        display().getRealMetrics(metrics);
        return isInRoom || metrics.widthPixels / metrics.density >= LARGE;
    }

    private static Rect screenSize() throws Exception {
        Point size = new Point();
        display().getRealSize(size);
        return new Rect(0, 0, size.x, size.y);
    }

    private void add(AccessibilityNodeInfo node, int index) {
        out.append("<node");
        if (isNameless(node)) put("NAF", "true");
        put("index", String.valueOf(index));
        put("text", node.getText());
        put("hint", node.getHintText());
        put("resource-id", node.getViewIdResourceName());
        put("class", node.getClassName());
        put("package", node.getPackageName());
        put("content-desc", node.getContentDescription());
        put("checkable", node.isCheckable());
        put("checked", node.isChecked());
        put("clickable", node.isClickable());
        put("enabled", node.isEnabled());
        put("focusable", node.isFocusable());
        put("focused", node.isFocused());
        put("scrollable", node.isScrollable());
        put("long-clickable", node.isLongClickable());
        put("password", node.isPassword());
        put("selected", node.isSelected());
        Rect at = new Rect();
        node.getBoundsInScreen(at);
        if (!at.intersect(screen)) at.setEmpty();
        put("bounds", "[" + at.left + "," + at.top + "][" + at.right + "," + at.bottom + "]");
        out.append('>');
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null && child.isVisibleToUser()) add(child, i);
        }
        out.append("</node>");
    }

    private void put(String name, boolean value) {
        put(name, String.valueOf(value));
    }

    private void put(String name, CharSequence value) {
        out.append(' ').append(name).append("=\"");
        for (int i = 0; value != null && i < value.length(); i++) {
            char sign = value.charAt(i);
            if (sign == '&' || sign == '<' || sign == '>' || sign == '"' || sign == '\n' || sign == '\r' || sign == '\t') out.append("&#").append((int) sign).append(';');
            else out.append(sign < ' ' ? ' ' : sign);
        }
        out.append('"');
    }

    private static boolean isEmpty(CharSequence text) {
        return text == null || text.length() == 0;
    }

    /** What `uiautomator` marks as not friendly to screen readers: it can be tapped, and nothing in it has a name. */
    private static boolean isNameless(AccessibilityNodeInfo node) {
        String type = String.valueOf(node.getClassName());
        boolean holdsOthers = type.endsWith("GridView") || type.endsWith("GridLayout") || type.endsWith("ListView") || type.endsWith("TableLayout");
        return !holdsOthers && node.isClickable() && node.isEnabled() && isEmpty(node.getText()) && isEmpty(node.getContentDescription()) && !holdsName(node);
    }

    private static boolean holdsName(AccessibilityNodeInfo node) {
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null && (!isEmpty(child.getText()) || !isEmpty(child.getContentDescription()) || holdsName(child))) return true;
        }
        return false;
    }
}
