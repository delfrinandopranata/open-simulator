package dev.opensimulator.sample;

import android.Manifest;
import android.app.Activity;
import android.app.DatePickerDialog;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.TimePickerDialog;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.hardware.biometrics.BiometricPrompt;
import android.location.LocationManager;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import android.util.Log;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.webkit.WebView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.Spinner;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

/** A small app with what the live test needs: a counter it remembers, links, a text field, a permission, its location, its connection, a turn and a crash. */
public class Main extends Activity {
    private LinearLayout list;
    private TextView link;
    private BroadcastReceiver messages;
    private TextView camera;
    private ConnectivityManager.NetworkCallback watch;
    private TextView photoText;
    private Button door;
    private ScaleGestureDetector fingers;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        list.setGravity(Gravity.CENTER);
        setContentView(list);

        SharedPreferences saved = getPreferences(MODE_PRIVATE);
        // For assertNoSecrets, which has to find it. There is no such database.
        saved.edit().putString("database", "postgres://shop:V3ry-l0ng@db.shop.example/main").commit();
        int visits = saved.getInt("visits", 0) + (state == null ? 1 : 0);
        saved.edit().putInt("visits", visits).commit();
        text("Visits: " + visits);
        ClipboardManager clipboard = getSystemService(ClipboardManager.class);
        TextView copy = text("Copy code");
        copy.setOnClickListener((v) -> clipboard.setPrimaryClip(ClipData.newPlainText("code", "SAVE20 for Zo\u00eb")));
        copy.setOnLongClickListener((v) -> {
            copy.setText("Pasted " + clipboard.getPrimaryClip().getItemAt(0).getText());
            return true;
        });
        ImageButton cart = new ImageButton(this); // without a description, as in many apps
        cart.setId(android.R.id.icon);
        LinearLayout controls = new LinearLayout(this);
        controls.addView(cart, 80, 50);
        CheckBox news = new CheckBox(this);
        news.setText("Newsletter");
        news.setId(android.R.id.checkbox); // Android brings back what has an id, and the field below has none
        controls.addView(news, LinearLayout.LayoutParams.WRAP_CONTENT, 50);
        LinearLayout row = new LinearLayout(this); // as in the settings of most apps
        TextView title = new TextView(this);
        title.setText("Alerts");
        Switch alerts = new Switch(this);
        alerts.setClickable(false);
        row.addView(title);
        row.addView(alerts, LinearLayout.LayoutParams.WRAP_CONTENT, 50);
        row.setOnClickListener((v) -> alerts.toggle());
        controls.addView(row, LinearLayout.LayoutParams.WRAP_CONTENT, 50);
        list.addView(controls, LinearLayout.LayoutParams.WRAP_CONTENT, 50);
        TextView zoom = text("Zoom: none");
        fingers = new ScaleGestureDetector(this, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
            @Override
            public void onScaleEnd(ScaleGestureDetector two) {
                String side = two.getFocusX() < list.getWidth() / 2f ? "left" : "right";
                zoom.setText((two.getCurrentSpan() > first ? "Zoom: in, " : "Zoom: out, ") + side);
            }

            private float first;

            @Override
            public boolean onScaleBegin(ScaleGestureDetector two) {
                first = two.getCurrentSpan();
                return true;
            }
        });
        boolean wide = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        text(wide ? "Screen: sideways" : "Screen: upright");
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        text("Text: " + getResources().getConfiguration().fontScale);
        text(dark ? "Theme: dark" : "Theme: light");
        text("Language: " + getResources().getConfiguration().getLocales().get(0).toLanguageTag());
        text("Zone: " + TimeZone.getDefault().getID());
        ConnectivityManager connection = getSystemService(ConnectivityManager.class);
        TextView network = text("Network: " + (connection.getActiveNetwork() == null ? "offline" : "online"));
        watch = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network found) {
                runOnUiThread(() -> network.setText("Network: online"));
            }

            @Override
            public void onLost(Network lost) {
                runOnUiThread(() -> network.setText("Network: offline"));
            }
        };
        connection.registerDefaultNetworkCallback(watch);
        link = text("");
        messages = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                SmsMessage sms = Telephony.Sms.Intents.getMessagesFromIntent(intent)[0];
                link.setText("Message from " + sms.getOriginatingAddress() + ": " + sms.getMessageBody());
            }
        };
        registerReceiver(messages, new IntentFilter(Telephony.Sms.Intents.SMS_RECEIVED_ACTION), Manifest.permission.BROADCAST_SMS, null);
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
        GestureDetector taps = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override
            public boolean onDoubleTap(MotionEvent second) {
                photo.setText("Tapped twice");
                return true;
            }
        });
        float[] start = new float[2];
        photo.setOnTouchListener((v, touch) -> {
            taps.onTouchEvent(touch);
            if (touch.getAction() == MotionEvent.ACTION_DOWN) {
                start[0] = touch.getX();
                start[1] = touch.getY();
            }
            boolean held = photo.getText().toString().equals("Held");
            if (touch.getAction() == MotionEvent.ACTION_UP && held && touch.getY() - start[1] > v.getHeight()) photo.setText("Dropped lower");
            float moved = touch.getX() - start[0];
            if (touch.getAction() == MotionEvent.ACTION_UP && Math.abs(moved) > v.getWidth() / 3f) photo.setText(moved < 0 ? "Swiped left" : "Swiped right");
            return false;
        });
        photoText = text("No photo");
        button("Choose photo", () -> startActivityForResult(new Intent(MediaStore.ACTION_PICK_IMAGES), 2));
        TextView place = text("Place: unknown");
        button("Find me", () -> getSystemService(LocationManager.class).requestLocationUpdates(LocationManager.GPS_PROVIDER, 0, 0,
            (at) -> place.setText(String.format(Locale.ROOT, "Place: %.2f, %.2f", at.getLatitude(), at.getLongitude()))));
        door = button("Unlock", this::unlock);
        button("Crash", () -> {
            throw new IllegalStateException("the cart is empty");
        });
        show(getIntent());
        Log.i("Sample", "opened with " + visits + " visits");
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent touch) {
        fingers.onTouchEvent(touch);
        return super.dispatchTouchEvent(touch);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != 2 || result != RESULT_OK) return;
        BitmapFactory.Options size = new BitmapFactory.Options();
        size.inJustDecodeBounds = true;
        try (InputStream in = getContentResolver().openInputStream(data.getData())) {
            BitmapFactory.decodeStream(in, null, size);
            photoText.setText("Photo: " + size.outWidth + " x " + size.outHeight);
        } catch (IOException e) {
            photoText.setText("Photo not readable");
        }
    }

    @Override
    protected void onDestroy() {
        getSystemService(ConnectivityManager.class).unregisterNetworkCallback(watch);
        unregisterReceiver(messages);
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        show(intent);
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] names, int[] results) {
        camera.setText("Camera: " + (allowed() ? "allowed" : "refused"));
    }

    private void unlock() {
        BiometricPrompt.Builder prompt = new BiometricPrompt.Builder(this).setTitle("Sign in")
            .setNegativeButton("Use password", getMainExecutor(), (dialog, which) -> door.setText("Password"));
        prompt.build().authenticate(new CancellationSignal(), getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                door.setText("Unlocked");
            }

            @Override
            public void onAuthenticationError(int code, CharSequence why) {
                door.setText("Locked: " + why);
            }
        });
    }

    private boolean allowed() {
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    private void show(Intent intent) {
        // An error that the app catches, so that nothing on the screen tells of it.
        if (intent.getData() != null && "broken".equals(intent.getData().getHost())) new IllegalStateException("no stock for " + intent.getData().getPath()).printStackTrace();
        link.setText("Link: " + (intent.getData() == null ? "none" : intent.getData()));
    }

    private TextView text(String value) {
        TextView view = new TextView(this);
        view.setText(value);
        list.addView(view);
        return view;
    }

    private Button button(String label, Runnable work) {
        Button view = new Button(this);
        view.setAllCaps(false);
        view.setText(label);
        view.setOnClickListener((v) -> work.run());
        list.addView(view);
        return view;
    }

    /** A long list that goes on under a bar and under the keyboard, as in many apps. */
    public static class Rows extends Activity {
        private TextView chosen;

        @Override
        protected void onCreate(Bundle state) {
            super.onCreate(state);
            LinearLayout page = new LinearLayout(this);
            page.setOrientation(LinearLayout.VERTICAL);
            page.setPadding(0, 150, 0, 0);
            page.setFocusableInTouchMode(true);
            chosen = new TextView(this);
            chosen.setText("Chosen: none");
            page.addView(chosen, -1, 80);
            EditText find = new EditText(this);
            find.setHint("Find a row");
            page.addView(find, -1, 130);
            LinearLayout rows = new LinearLayout(this);
            rows.setOrientation(LinearLayout.VERTICAL);
            for (int i = 1; i <= 40; i++) rows.addView(choice("Row " + i), -1, 150);
            ScrollView scroll = new ScrollView(this);
            scroll.addView(rows);
            page.addView(scroll, -1, -1);
            LinearLayout bar = new LinearLayout(this);
            bar.setBackgroundColor(Color.LTGRAY);
            bar.setClickable(true);
            for (String name : new String[] {"Start", "Cart", "Me"}) bar.addView(choice(name), new LinearLayout.LayoutParams(0, -1, 1));
            FrameLayout all = new FrameLayout(this);
            all.addView(page);
            all.addView(bar, new FrameLayout.LayoutParams(-1, 320, Gravity.BOTTOM));
            setContentView(all);
            getWindow().setDecorFitsSystemWindows(false);
        }

        private TextView choice(String name) {
            TextView view = new TextView(this);
            view.setText(name);
            view.setGravity(Gravity.CENTER);
            view.setOnClickListener((v) -> chosen.setText("Chosen: " + name));
            return view;
        }
    }

    /** Lists that open over the screen, a short one and one that is longer than the screen, and a calendar with a clock after it. */
    /** What a TV opens in place of the first screen: buttons for a remote control. */
    public static class Television extends Activity {
        @Override
        protected void onCreate(Bundle state) {
            super.onCreate(state);
            LinearLayout page = new LinearLayout(this);
            page.setOrientation(LinearLayout.VERTICAL);
            TextView playing = new TextView(this);
            playing.setText("Playing: nothing");
            page.addView(playing);
            LinearLayout row = new LinearLayout(this);
            for (String name : new String[] {"News", "Films", "Music"}) {
                Button one = new Button(this);
                one.setAllCaps(false);
                one.setText(name);
                one.setOnClickListener((v) -> playing.setText("Playing: " + name));
                row.addView(one);
            }
            page.addView(row);
            setContentView(page);
        }
    }

    /** What an app hears of calls and of the battery. It needs no permission for either. */
    public static class Life extends Activity {
        private final Handler clock = new Handler(Looper.getMainLooper());

        @Override
        protected void onCreate(Bundle state) {
            super.onCreate(state);
            LinearLayout page = new LinearLayout(this);
            page.setOrientation(LinearLayout.VERTICAL);
            page.setPadding(0, 700, 0, 0);
            TextView sound = new TextView(this);
            TextView battery = new TextView(this);
            page.addView(sound);
            page.addView(battery);
            setContentView(page);
            clock.post(new Runnable() {
                @Override
                public void run() {
                    int mode = getSystemService(AudioManager.class).getMode();
                    sound.setText("Sound: " + (mode == AudioManager.MODE_RINGTONE ? "ringing" : mode == AudioManager.MODE_IN_CALL ? "in a call" : "free"));
                    Intent now = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                    boolean saver = getSystemService(PowerManager.class).isPowerSaveMode();
                    battery.setText("Battery: " + now.getIntExtra("level", -1) + (now.getIntExtra("plugged", 0) != 0 ? ", charging" : "") + (saver ? ", saver" : ""));
                    clock.postDelayed(this, 300);
                }
            });
        }

        @Override
        protected void onDestroy() {
            clock.removeCallbacksAndMessages(null);
            super.onDestroy();
        }
    }

    /** A button that brings a notification some seconds later, also when another app is open by then. A tap on it opens the first screen. */
    public static class Reminders extends Activity {
        @Override
        protected void onCreate(Bundle state) {
            super.onCreate(state);
            LinearLayout page = new LinearLayout(this);
            page.setOrientation(LinearLayout.VERTICAL);
            page.setPadding(0, 700, 0, 0);
            Button remind = new Button(this);
            remind.setAllCaps(false);
            remind.setText("Remind me");
            page.addView(remind);
            setContentView(page);
            NotificationManager notes = getSystemService(NotificationManager.class);
            notes.createNotificationChannel(new NotificationChannel("reminders", "Reminders", NotificationManager.IMPORTANCE_HIGH));
            remind.setOnClickListener((v) -> remind.postDelayed(() -> {
                Intent open = new Intent(this, Main.class).setData(android.net.Uri.parse("sample://reminder/7"));
                notes.notify(7, new Notification.Builder(this, "reminders").setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setContentTitle("Water the plants").setContentText("Ann (2): the \"big\" one = first").setAutoCancel(true)
                    .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE)).build());
            }, 2000));
        }
    }

    /** Leads to screens that close as they should, and to one that a list keeps for good. */
    public static class Shop extends Activity {
        static final List<Object> kept = new ArrayList<>();

        @Override
        protected void onCreate(Bundle state) {
            super.onCreate(state);
            LinearLayout page = new LinearLayout(this);
            page.setOrientation(LinearLayout.VERTICAL);
            page.setPadding(0, 300, 0, 0);
            page.addView(button("Open help", () -> startActivity(new Intent(this, Help.class))));
            page.addView(button("Open cart", () -> startActivity(new Intent(this, Cart.class))));
            page.addView(button("Read news", () -> kept.add(new News())));
            page.addView(button("Add to cart", () -> Toast.makeText(this, "Tea is in your cart", Toast.LENGTH_LONG).show()));
            page.addView(button("Take picture", () -> kept.add(android.graphics.Bitmap.createBitmap(50, 50, android.graphics.Bitmap.Config.ARGB_8888))));
            setContentView(page);
        }

        private Button button(String text, Runnable run) {
            Button button = new Button(this);
            button.setText(text);
            button.setOnClickListener((view) -> run.run());
            return button;
        }

        static class News {
            final byte[] text = new byte[200_000];
        }
    }

    /** Buttons that send an order and cope differently when that fails. */
    public static class Order extends Activity {
        private LinearLayout page;
        private EditText name;

        @Override
        protected void onCreate(Bundle state) {
            super.onCreate(state);
            page = new LinearLayout(this);
            page.setOrientation(LinearLayout.VERTICAL);
            page.setPadding(0, 300, 0, 0);
            name = new EditText(this);
            name.setText("Tea for Ann");
            page.addView(name);
            send("Order well", (error) -> Toast.makeText(this, "You are offline. Try again later", Toast.LENGTH_LONG).show());
            send("Order quietly", (error) -> { });
            send("Order badly", (error) -> {
                name.setText("");
                TextView words = new TextView(this);
                words.setText(error.toString());
                page.addView(words);
            });
            send("Order forever", (error) -> page.addView(new android.widget.ProgressBar(this)));
            setContentView(page);
        }

        private void send(String text, java.util.function.Consumer<IOException> failed) {
            Button button = new Button(this);
            button.setAllCaps(false);
            button.setText(text);
            button.setOnClickListener((view) -> new Thread(() -> {
                try {
                    new java.net.URL("https://example.com/order").openStream().close();
                } catch (IOException error) {
                    runOnUiThread(() -> failed.accept(error));
                }
            }).start());
            page.addView(button);
        }
    }

    public static class Help extends Activity {
        @Override
        protected void onCreate(Bundle state) {
            super.onCreate(state);
            TextView words = new TextView(this);
            words.setPadding(0, 700, 0, 0);
            words.setText(getClass() == Cart.class ? "The cart is empty" : "How to use it");
            setContentView(words);
        }
    }

    public static class Cart extends Help {
        @Override
        protected void onCreate(Bundle state) {
            super.onCreate(state);
            Shop.kept.add(this);
        }
    }

    /** A screen that takes long to show, and longer until it has what people came for. */
    public static class Slow extends Activity {
        @Override
        protected void onCreate(Bundle state) {
            super.onCreate(state);
            SystemClock.sleep(2500);
            TextView words = new TextView(this);
            words.setPadding(0, 700, 0, 0);
            words.setText("Loading");
            setContentView(words);
            words.postDelayed(() -> {
                words.setText("Everything is here");
                reportFullyDrawn();
            }, 1500);
        }
    }

    /** Words in colors that are too pale, and in some that are just dark enough. */
    public static class Pale extends Activity {
        private LinearLayout page;

        @Override
        protected void onCreate(Bundle state) {
            super.onCreate(state);
            page = new LinearLayout(this);
            page.setOrientation(LinearLayout.VERTICAL);
            page.setPadding(60, 400, 60, 0);
            page.setBackgroundColor(Color.WHITE);
            page.setFocusableInTouchMode(true);
            add(new TextView(this), "Dark enough", 0xff767676, 14);
            add(new TextView(this), "Too pale", 0xff999999, 14);
            add(new TextView(this), "Large and pale", 0xff949494, 28);
            add(new Button(this), "Buy now", 0xff8ab4f8, 14).setBackgroundTintList(ColorStateList.valueOf(0xff1a73e8));
            add(new Button(this), "Sold out", 0xffcccccc, 14).setEnabled(false);
            add(new CheckBox(this), "Pale beside a box", 0xffaaaaaa, 14);
            EditText field = new EditText(this);
            field.setHint("Pale hint");
            field.setHintTextColor(0xffbbbbbb);
            page.addView(field);
            TextView sky = add(new TextView(this), "On a gradient", 0xffaaaaaa, 14);
            sky.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT, new int[] {Color.RED, Color.BLUE}));
            setContentView(page);
        }

        private TextView add(TextView view, String words, int color, int size) {
            view.setText(words);
            view.setAllCaps(false);
            view.setTextColor(color);
            view.setTextSize(size);
            page.addView(view);
            return view;
        }
    }

    public static class Choices extends Activity {
        @Override
        protected void onCreate(Bundle state) {
            super.onCreate(state);
            LinearLayout page = new LinearLayout(this);
            page.setOrientation(LinearLayout.VERTICAL);
            page.setPadding(0, 300, 0, 0);
            String[] rooms = new String[60];
            for (int i = 0; i < rooms.length; i++) rooms[i] = "Room " + (i + 1);
            add(page, "Size", new String[] {"Small", "Medium", "Large"});
            add(page, "Room", rooms);
            Button when = new Button(this);
            when.setAllCaps(false);
            when.setText("Arrival");
            // As many apps do it: the date, and then the time.
            when.setOnClickListener((v) -> new DatePickerDialog(this, (d, year, month, day) -> new TimePickerDialog(this, (t, hour, minute) ->
                when.setText("Arrival " + year + "-" + (month + 1) + "-" + day + " " + hour + ":" + minute), 5, 0, false).show(), 2026, 4, 28).show());
            page.addView(when, -1, 150);
            TextView volume = new TextView(this);
            volume.setText("Volume");
            page.addView(volume);
            TextView level = new TextView(this);
            SeekBar bar = new SeekBar(this);
            bar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
                @Override
                public void onProgressChanged(SeekBar moved, int at, boolean byHand) {
                    level.setText("Level: " + at);
                }

                @Override
                public void onStartTrackingTouch(SeekBar moved) {}

                @Override
                public void onStopTrackingTouch(SeekBar moved) {}
            });
            page.addView(bar, -1, 150);
            page.addView(level);
            setContentView(page);
        }

        private void add(LinearLayout page, String name, String[] options) {
            TextView label = new TextView(this);
            label.setText(name);
            page.addView(label);
            Spinner list = new Spinner(this);
            list.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, options));
            page.addView(list, -1, 150);
        }
    }

    /** A web page with a bar of its own, as many apps are made of. */
    public static class Web extends Activity {
        @Override
        protected void onCreate(Bundle state) {
            super.onCreate(state);
            WebView web = new WebView(this);
            web.getSettings().setJavaScriptEnabled(true);
            web.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><style>body{padding:100px 0}li{height:50px}p{position:fixed;top:56px;margin:0;background:white}"
                + "nav{position:fixed;left:0;right:0;bottom:0;height:60px;display:flex}button{flex:1}</style><p id=chosen>Picked: none</p><ul id=list></ul><nav><button>Shop</button><button>Bag</button></nav>"
                + "<script>for(let i=1;i<41;i++)list.innerHTML+=`<li><a href='#'>Link ${i}</a>`;"
                + "onclick=(e)=>{if(e.target.matches('a,button'))chosen.textContent='Picked: '+e.target.textContent;e.preventDefault()}</script>", "text/html", "utf-8", null);
            setContentView(web);
        }
    }
}
