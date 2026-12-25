import AVFoundation
import Contacts
import CoreLocation
import LocalAuthentication
import Photos
import PhotosUI
import SwiftUI
import UserNotifications

@main
struct Demo: App {
    init() {
        let saved = UserDefaults.standard
        saved.set(saved.integer(forKey: "starts") + 1, forKey: "starts")
    }

    var body: some Scene { WindowGroup { Greeting() } }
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
func allowed() -> String {
    let location = CLLocationManager().authorizationStatus
    let all = [
        ("contacts", CNContactStore.authorizationStatus(for: .contacts) == .authorized),
        ("photos", PHPhotoLibrary.authorizationStatus(for: .readWrite) == .authorized),
        ("microphone", AVCaptureDevice.authorizationStatus(for: .audio) == .authorized),
        ("location", location == .authorizedWhenInUse || location == .authorizedAlways),
    ]
    return all.filter { $0.1 }.map { $0.0 }.joined(separator: ", ")
}

struct Greeting: View {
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

    var body: some View {
        // The largest text does not fit on one screen.
        ScrollView {
            // Close together, because iOS keeps taps on the bar at the bottom of the screen to itself.
            VStack(spacing: 16) {
                Text(size == .accessibility5 ? "Text: largest" : size == .large ? "Text: normal" : "Text: other")
                Text("Start \(UserDefaults.standard.integer(forKey: "starts"))")
                Text("Allowed: \(allowed().isEmpty ? "nothing" : allowed())")
                Text(scheme == .dark ? "Theme: dark" : "Theme: light")
                Text("\(Locale.preferredLanguages.first ?? "none"), \(Locale.current.region?.identifier ?? "none"), \(TimeZone.current.identifier)")
                Text(height == .compact ? "Screen: sideways" : "Screen: upright")
                Button("Greet") {
                    shown = "Hello"
                    NSLog("the demo greeted")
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
                Text(photo)
                Button("Get news") { inbox.ask() }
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
        .padding()
    }
}
