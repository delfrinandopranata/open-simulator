import CoreLocation
import SwiftUI

@main
struct Demo: App {
    init() {
        let saved = UserDefaults.standard
        saved.set(saved.integer(forKey: "starts") + 1, forKey: "starts")
    }

    var body: some Scene { WindowGroup { Greeting() } }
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

struct Greeting: View {
    @StateObject private var place = Place()
    @State private var shown = "Nothing yet"

    var body: some View {
        VStack(spacing: 40) {
            Text("Start \(UserDefaults.standard.integer(forKey: "starts"))")
            Button("Greet") {
                shown = "Hello"
                NSLog("the demo greeted")
            }
            Text(shown)
            Button("Find me") { place.find() }
            Text(place.text)
            Button("Crash") { fatalError("the demo crashed on purpose") }
        }
        .padding()
    }
}
