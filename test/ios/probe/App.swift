import Photos
import SwiftUI

func say(_ text: String) { FileHandle.standardError.write(("PROBE " + text + "\n").data(using: .utf8)!) }

@main
struct Demo: App {
    init() {
        say("readWrite \(PHPhotoLibrary.authorizationStatus(for: .readWrite).rawValue) addOnly \(PHPhotoLibrary.authorizationStatus(for: .addOnly).rawValue) old \(PHPhotoLibrary.authorizationStatus().rawValue)")
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { say("answer \($0.rawValue)") }
    }

    var body: some Scene { WindowGroup { Text("Probe") } }
}
