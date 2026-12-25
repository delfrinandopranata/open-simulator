package dev.opensimulator.sample;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.location.LocationManager;
import android.os.Bundle;
import android.util.Log;
import android.view.Gravity;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.Locale;

/** A small app with what the live test needs: a counter it remembers, links, a text field, a permission, its location, a turn and a crash. */
public class Main extends Activity {
    private LinearLayout list;
    private TextView link;
    private TextView camera;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setGravity(Gravity.CENTER);
        setContentView(list);

        SharedPreferences saved = getPreferences(MODE_PRIVATE);
        int visits = saved.getInt("visits", 0) + (state == null ? 1 : 0);
        saved.edit().putInt("visits", visits).commit();
        text("Visits: " + visits);
        boolean wide = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        text(wide ? "Screen: sideways" : "Screen: upright");
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        text("Text: " + getResources().getConfiguration().fontScale);
        text(dark ? "Theme: dark" : "Theme: light");
        link = text("");
        camera = text("Camera: " + (allowed() ? "allowed" : "not allowed"));
        EditText name = new EditText(this);
        name.setHint("Your name");
        name.setSingleLine();
        list.addView(name);
        list.setFocusableInTouchMode(true); // or the field would open the keyboard at once
        button("Ask for camera", () -> requestPermissions(new String[] {Manifest.permission.CAMERA}, 1));
        TextView photo = text("Hold me");
        photo.setPadding(40, 40, 40, 40);
        photo.setOnLongClickListener((v) -> {
            photo.setText("Held");
            return true;
        });
        TextView place = text("Place: unknown");
        button("Find me", () -> getSystemService(LocationManager.class).requestLocationUpdates(LocationManager.GPS_PROVIDER, 0, 0,
            (at) -> place.setText(String.format(Locale.ROOT, "Place: %.2f, %.2f", at.getLatitude(), at.getLongitude()))));
        button("Crash", () -> {
            throw new IllegalStateException("the cart is empty");
        });
        show(getIntent());
        Log.i("Sample", "opened with " + visits + " visits");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        show(intent);
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] names, int[] results) {
        camera.setText("Camera: " + (allowed() ? "allowed" : "refused"));
    }

    private boolean allowed() {
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    private void show(Intent intent) {
        link.setText("Link: " + (intent.getData() == null ? "none" : intent.getData()));
    }

    private TextView text(String value) {
        TextView view = new TextView(this);
        view.setText(value);
        list.addView(view);
        return view;
    }

    private void button(String label, Runnable work) {
        Button view = new Button(this);
        view.setAllCaps(false);
        view.setText(label);
        view.setOnClickListener((v) -> work.run());
        list.addView(view);
    }
}
