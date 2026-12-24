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
    @State private var name = ""
    @State private var shown = ""

    var body: some View {
        VStack(spacing: 40) {
            TextField("Your name", text: $name).autocorrectionDisabled()
            Text("Typed \(name)")
            Button("Greet") {
                shown = "Greeted \(name)"
                NSLog("the demo greeted")
            }
            Text("Start \(UserDefaults.standard.integer(forKey: "starts"))")
            Text(shown)
            Button("Crash") { fatalError("the demo crashed on purpose") }
        }
        .padding()
    }
}
