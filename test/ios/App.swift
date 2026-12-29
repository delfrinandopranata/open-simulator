import AVFoundation
import Contacts
import CoreLocation
import LocalAuthentication
import os
import Photos
import PhotosUI
import SwiftUI
import UserNotifications
import WebKit

@main
struct Demo: App {
    init() {
        let saved = UserDefaults.standard
        // For assertNoSecrets, which has to find it. There is no such database.
        saved.set("postgres://shop:V3ry-l0ng@db.shop.example/main", forKey: "database")
        saved.set(saved.integer(forKey: "starts") + 1, forKey: "starts")
    }

    // The same program under another name shows only the page for contrast, so that it takes no button here.
    var body: some Scene { WindowGroup { if Bundle.main.bundleIdentifier == "com.example.pale" { Pale() } else { Greeting() } } }
}

/// Shows the push notifications that arrive while the app is open.
final class Inbox: NSObject, ObservableObject, UNUserNotificationCenterDelegate {
    @Published var text = "No news"

    func ask() {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        center.requestAuthorization(options: [.alert, .sound]) { yes, _ in
            DispatchQueue.main.async { self.text = yes ? "News allowed" : "News refused" }
        }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent news: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
        let content = news.request.content
        let shown = "News: \(content.title), \(content.body), order \(content.userInfo["order"] ?? "none")"
        DispatchQueue.main.async { self.text = shown }
        done([])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive answer: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        let title = answer.notification.request.content.title
        DispatchQueue.main.async { self.text = "Opened: \(title)" }
        done()
    }
}

/// Follows the location, and asks for the permission first.
final class Place: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published var text = "Place unknown"
    private let manager = CLLocationManager()

    func find() {
        manager.delegate = self
        manager.requestWhenInUseAuthorization()
        manager.startUpdatingLocation()
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations all: [CLLocation]) {
        guard let at = all.last?.coordinate else { return }
        text = String(format: "Place %.2f, %.2f", at.latitude, at.longitude)
    }

    // The system also calls this when it knows no location yet. More can follow.
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}

/// What the app may use without asking.
func answers() -> String {
    let location = CLLocationManager().authorizationStatus
    let photos = PHPhotoLibrary.authorizationStatus(for: .readWrite)
    let contacts = CNContactStore.authorizationStatus(for: .contacts)
    let microphone = AVCaptureDevice.authorizationStatus(for: .audio)
    let all = [
        ("contacts", contacts == .authorized, contacts == .denied),
        ("photos", photos == .authorized, photos == .denied),
        ("microphone", microphone == .authorized, microphone == .denied),
        ("location", location == .authorizedWhenInUse || location == .authorizedAlways, location == .denied),
    ]
    let allowed = all.filter { $0.1 }.map { $0.0 }.joined(separator: ", ")
    let refused = all.filter { $0.2 }.map { $0.0 }.joined(separator: ", ")
    return "Allowed: \(allowed.isEmpty ? "nothing" : allowed)" + (refused.isEmpty ? "" : "; refused: \(refused)")
}

/// Drawn by another process, as the share sheet and the photo picker are.
struct Inside: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let view = WKWebView()
        view.loadHTMLString("<meta name=viewport content='width=device-width'><h1>Web title</h1><p>Web words</p><input placeholder='Web field'><button onclick=\"this.textContent='Web tapped'\">Web button</button>", baseURL: nil)
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
}

/// Wheels tell iOS the number of their rows, and no words.
struct Birthday: View {
    // Noon in Jakarta, where the test puts the phone, because the text below is in the time of London.
    @State private var day = Date(timeIntervalSince1970: 1_779_944_400)
    @State private var meeting = Date(timeIntervalSince1970: 1_779_944_400)
    @State private var room = "Attic"

    var body: some View {
        VStack {
            Text("Born \(day.formatted(.iso8601.year().month().day()))")
            DatePicker("Birthday", selection: $day, displayedComponents: .date).datePickerStyle(.wheel)
            Text("Meet \(meeting.formatted(.iso8601)) in \(room)")
            Form {
                DatePicker("Meeting", selection: $meeting)
                Picker("Room", selection: $room) { ForEach(["Attic", "Garden", "Kitchen"], id: \.self) { Text($0) } }
            }
        }
    }
}

/// Words in colors that are too pale, and in some that are just dark enough.
struct Pale: View {
    @State private var name = ""

    private func grey(_ part: Double) -> Color { Color(.sRGB, red: part / 255, green: part / 255, blue: part / 255) }

    var body: some View {
        VStack(spacing: 24) {
            Text("Dark enough").foregroundStyle(grey(0x76))
            Text("Too pale").foregroundStyle(grey(0x99))
            Text("Large and pale").font(.system(size: 30)).foregroundStyle(grey(0x94))
            Button { } label: {
                Text("Buy now").foregroundStyle(Color(.sRGB, red: 138 / 255, green: 180 / 255, blue: 248 / 255)).padding(16)
                    .background(Color(.sRGB, red: 26 / 255, green: 115 / 255, blue: 232 / 255), in: Capsule())
            }.buttonStyle(.plain)
            Button("Sold out") { }.foregroundStyle(grey(0xcc)).disabled(true)
            TextField("Pale hint", text: $name, prompt: Text("Pale hint").foregroundStyle(grey(0xbb)))
            Text("On a gradient").foregroundStyle(grey(0xaa)).background(LinearGradient(colors: [.red, .blue], startPoint: .leading, endPoint: .trailing))
            Spacer()
        }
        .padding(40)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.white)
    }
}

struct Greeting: View {
    @State private var born = false
    @State private var web = false
    @StateObject private var place = Place()
    @Environment(\.colorScheme) private var scheme
    @StateObject private var inbox = Inbox()
    @Environment(\.dynamicTypeSize) private var size
    @Environment(\.verticalSizeClass) private var height
    @State private var shown = "Nothing yet"
    @State private var row = "Swipe me"
    @State private var card = "Drag me"
    @State private var name = ""
    @State private var door = "Unlock"
    @State private var chosen: PhotosPickerItem?
    @State private var photo = "No photo"
    @State private var alerts = false
    @State private var loudness = 0.5

    var body: some View {
        // The largest text does not fit on one screen.
        ScrollView {
            // So far apart that the last buttons lie below the part that scrolls. iOS lists them there and takes no taps, so a tap has to scroll first.
            VStack(spacing: 20) {
                Text(size == .accessibility5 ? "Text: largest" : size == .large ? "Text: normal" : "Text: other")
                Text("Start \(UserDefaults.standard.integer(forKey: "starts"))")
                Text(answers())
                Text(scheme == .dark ? "Theme: dark" : "Theme: light")
                Text("\(Locale.preferredLanguages.first ?? "none"), \(Locale.current.region?.identifier ?? "none"), \(TimeZone.current.identifier)")
                Text(height == .compact ? "Screen: sideways" : "Screen: upright")
                HStack(spacing: 12) {
                    Button("Greet") {
                        shown = "Hello"
                        NSLog("the demo greeted")
                        // Nothing on the screen tells of it.
                        Logger().error("no tea left")
                    }
                    Button("Copy") { UIPasteboard.general.string = "SAVE20 for Zoë" }
                    PasteButton(payloadType: String.self) { texts in shown = "Got \(texts.first ?? "nothing")" }.labelStyle(.titleOnly)
                    Button("Web") { web = true }.sheet(isPresented: $web) { Inside() }
                    ShareLink("Share", item: "Shared words")
                    Button("Day") { born = true }.sheet(isPresented: $born) { Birthday() }
                }
                Text(shown)
                Text(row)
                    .frame(maxWidth: .infinity)
                    .contentShape(Rectangle())
                    .gesture(DragGesture(minimumDistance: 20).onEnded { row = $0.translation.width < -100 ? "Swiped left" : "Swiped elsewhere" })
                    .simultaneousGesture(TapGesture(count: 2).onEnded { row = "Tapped twice" })
                Text(card)
                    .frame(maxWidth: .infinity)
                    .contentShape(Rectangle())
                    .gesture(LongPressGesture(minimumDuration: 0.4).sequenced(before: DragGesture()).onEnded { end in
                        if case .second(true, let move?) = end, move.translation.height > 60 { card = "Dropped lower" }
                    })
                TextField("Your name", text: $name)
                Text("Name: \(name)")
                PhotosPicker("Choose photo", selection: $chosen, matching: .images)
                    .onChange(of: chosen) { _, item in
                        Task {
                            guard let data = try? await item?.loadTransferable(type: Data.self), let image = UIImage(data: data) else { return photo = "Photo not readable" }
                            photo = "Photo: \(Int(image.size.width * image.scale)) x \(Int(image.size.height * image.scale))"
                        }
                    }
                HStack(spacing: 30) {
                    Text(photo)
                    Slider(value: $loudness) { Text("Loudness") }.frame(width: 120)
                }
                HStack(spacing: 30) {
                    Button("Get news") { inbox.ask() }
                    Toggle("Alerts", isOn: $alerts).fixedSize()
                    Button("Send") {}.disabled(!alerts)
                }
                Text(inbox.text)
                Button("Find me") { place.find() }
                Text(place.text)
                Button(door) {
                    LAContext().evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: "Sign in") { yes, error in
                        let why = (error as? LAError)?.code.rawValue ?? 0
                        DispatchQueue.main.async { door = yes ? "Unlocked" : "Locked, reason \(why)" }
                    }
                }
                Button("Crash") { fatalError("the demo crashed on purpose") }
            }
            .frame(maxWidth: .infinity)
        }
        .simultaneousGesture(MagnifyGesture().onEnded { shown = $0.magnification > 1 ? "Zoomed in" : "Zoomed out" })
        .padding()
    }
}
