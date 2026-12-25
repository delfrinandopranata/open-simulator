import AVFoundation
import Contacts
import CoreLocation
import Photos
import SwiftUI

@main
struct Demo: App {
    init() {
        let saved = UserDefaults.standard
        saved.set(saved.integer(forKey: "starts") + 1, forKey: "starts")
    }

    var body: some Scene { WindowGroup { Greeting() } }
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
    @Environment(\.colorScheme) private var scheme
    @State private var shown = "Nothing yet"

    var body: some View {
        VStack(spacing: 40) {
            Text("Start \(UserDefaults.standard.integer(forKey: "starts"))")
            Text("Allowed: \(allowed().isEmpty ? "nothing" : allowed())")
            Text(scheme == .dark ? "Theme: dark" : "Theme: light")
            Button("Greet") {
                shown = "Hello"
                NSLog("the demo greeted")
            }
            Text(shown)
            Button("Crash") { fatalError("the demo crashed on purpose") }
        }
        .padding()
    }
}
