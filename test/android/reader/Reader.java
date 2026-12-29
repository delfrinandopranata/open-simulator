import android.accessibilityservice.AccessibilityServiceInfo;
import android.app.UiAutomation;
import android.graphics.Point;
import android.graphics.Rect;
import android.hardware.display.DisplayManager;
import android.os.Bundle;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Display;
import android.view.accessibility.AccessibilityNodeInfo;
import java.io.PrintStream;
import java.util.concurrent.TimeoutException;

/**
 * Describes the screen in the way of `uiautomator dump`, with the hints that it leaves out. Flutter gives the labels of
 * its fields as hints. Android's own `app_process` runs this, as it does for `uiautomator`, so nothing is installed.
 * With `--compressed`, what the app hides from screen readers is left out.
 */
public final class Reader {
    private static final long QUIET = 1_000;
    private static final long PATIENCE = 5_000;

    private final StringBuilder out = new StringBuilder("<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy>");
    private final Rect screen;

    private Reader(Rect screen) {
        this.screen = screen;
    }

    public static void main(String[] args) throws Exception {
        Looper.prepareMainLooper();
        HandlerThread thread = new HandlerThread("reader");
        thread.start();
        // What the `uiautomator` command itself uses. It is not public, so it is called by name.
        Object connection = Class.forName("android.app.UiAutomationConnection").getDeclaredConstructor().newInstance();
        UiAutomation automation = UiAutomation.class.getDeclaredConstructor(Looper.class, Class.forName("android.app.IUiAutomationConnection")).newInstance(thread.getLooper(), connection);
        UiAutomation.class.getDeclaredMethod("connect").invoke(automation);
        try {
            AccessibilityServiceInfo info = automation.getServiceInfo();
            if (args.length > 0 && args[0].equals("--fill")) {
                System.out.println(fill(automation, Clipboard.typed()) ? "done" : "refused");
                System.exit(0);
            }
            if (args.length > 0) info.flags &= ~AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS;
            else info.flags |= AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS;
            automation.setServiceInfo(info);
            try {
                automation.waitForIdle(QUIET, PATIENCE);
            } catch (TimeoutException err) {
                // Something on screen never rests, such as a clock that counts. It can be read all the same.
            }
            // Right after connecting, the window can still be unknown.
            AccessibilityNodeInfo root = automation.getRootInActiveWindow();
            for (int i = 0; root == null && i < 20; i++) {
                SystemClock.sleep(50);
                root = automation.getRootInActiveWindow();
            }
            if (root != null) {
                Reader reader = new Reader(screenSize());
                reader.add(root, 0);
                PrintStream printer = new PrintStream(System.out, false, "UTF-8");
                printer.println(reader.out.append("</hierarchy>"));
                printer.flush();
            }
        } finally {
            UiAutomation.class.getDeclaredMethod("disconnect").invoke(automation);
        }
        System.exit(0);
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

    private static Rect screenSize() throws Exception {
        Class<?> manager = Class.forName("android.hardware.display.DisplayManagerGlobal");
        Display display = (Display) manager.getDeclaredMethod("getRealDisplay", int.class).invoke(manager.getDeclaredMethod("getInstance").invoke(null), Display.DEFAULT_DISPLAY);
        Point size = new Point();
        display.getRealSize(size);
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
