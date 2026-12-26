import SwiftUI
@main struct Demo: App { var body: some Scene { WindowGroup { Main() } } }
struct Main: View {
    @State var a = 0.5; @State var b = 0.5; @State var c = 0.5; @State var d = 5.0; @State var e = 3.0
    var body: some View {
        ScrollView { VStack(spacing: 40) {
            Slider(value: $a) { Text("Tiny") }.frame(width: 80)
            Slider(value: $b) { Text("Short") }.frame(width: 120)
            Slider(value: $c) { Text("Wide") }.padding(.horizontal)
            Slider(value: $d, in: 0...10, step: 1) { Text("Steps") }.padding(.horizontal)
            Slider(value: $e, in: 1...5, step: 1) { Text("Stars") }.frame(width: 150)
            HStack(spacing: 30) { Text("Beside it"); Slider(value: $a) { Text("Right") }.frame(width: 120) }
        }.padding(.top, 40) }
    }
}
