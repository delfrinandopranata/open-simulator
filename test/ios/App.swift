import SwiftUI

@main
struct Demo: App {
    init() {
        let saved = UserDefaults.standard
        saved.set(saved.integer(forKey: "starts") + 1, forKey: "starts")
    }

    var body: some Scene { WindowGroup { Greeting() } }
}

struct Greeting: View {
    @State private var shown = "Nothing yet"

    var body: some View {
        VStack(spacing: 40) {
            Text("Start \(UserDefaults.standard.integer(forKey: "starts"))")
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
