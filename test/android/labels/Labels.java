import android.app.UiAutomation;
import android.graphics.Rect;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityNodeInfo;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Prints the hints of what is on screen, which `uiautomator dump` leaves out. Flutter gives the labels of its fields as
 * hints. Android's own `app_process` runs this, as it does for `uiautomator`, so nothing is installed.
 */
public final class Labels {
    private static final long PATIENCE = 2_000;

    public static void main(String[] args) throws Exception {
        Looper.prepareMainLooper();
        HandlerThread thread = new HandlerThread("labels");
        thread.start();
        // What the `uiautomator` command itself uses. It is not public, so it is called by name.
        Object connection = Class.forName("android.app.UiAutomationConnection").getDeclaredConstructor().newInstance();
        UiAutomation automation = UiAutomation.class.getDeclaredConstructor(Looper.class, Class.forName("android.app.IUiAutomationConnection")).newInstance(thread.getLooper(), connection);
        UiAutomation.class.getDeclaredMethod("connect").invoke(automation);
        try {
            // Right after connecting, no window is known yet.
            AccessibilityNodeInfo root = automation.getRootInActiveWindow();
            for (long end = SystemClock.uptimeMillis() + PATIENCE; root == null && SystemClock.uptimeMillis() < end; root = automation.getRootInActiveWindow()) SystemClock.sleep(50);
            JSONArray found = new JSONArray();
            if (root != null) read(root, found);
            System.out.println(root == null ? "null" : found.toString());
            System.out.flush();
        } finally {
            UiAutomation.class.getDeclaredMethod("disconnect").invoke(automation);
        }
        System.exit(0);
    }

    private static void read(AccessibilityNodeInfo node, JSONArray found) throws Exception {
        CharSequence hint = node.getHintText();
        if (hint != null && hint.length() > 0) {
            Rect at = new Rect();
            node.getBoundsInScreen(at);
            found.put(new JSONObject().put("hint", hint.toString()).put("at", new JSONArray().put(at.left).put(at.top).put(at.right).put(at.bottom)));
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null && child.isVisibleToUser()) read(child, found);
        }
    }
}
