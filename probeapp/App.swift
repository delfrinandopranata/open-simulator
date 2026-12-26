import SwiftUI
@main struct Demo: App { var body: some Scene { WindowGroup { Main() } } }
struct Old: UIViewRepresentable { func makeUIView(context: Context) -> UITextField { let f = UITextField(); f.placeholder = "Older"; f.borderStyle = .roundedRect; f.setContentHuggingPriority(.required, for: .vertical); return f }; func updateUIView(_ f: UITextField, context: Context) {} }
struct Main: View {
    @State var a = ""; @State var b = ""; @State var c = ""; @State var p = ""; @State var l = ""; @State var area = ""
    var body: some View {
        VStack(spacing: 16) {
            TextField("First", text: $a)
            TextField("Second", text: $b, axis: .vertical)
            SecureField("Password", text: $p)
            TextField("you@example.com", text: $l).accessibilityLabel("Mail")
            Old()
            TextEditor(text: $area).frame(height: 60).border(.gray).accessibilityIdentifier("notes")
            Text("Has \(a)|\(b)|\(p.count)|\(l)|\(area)")
            Spacer()
        }.padding()
    }
}
