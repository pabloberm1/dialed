// Prints the window id of the Connect IQ simulator (macOS), for screencapture -l.
import CoreGraphics
import Foundation
let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
for w in list {
  let owner = w[kCGWindowOwnerName as String] as? String ?? ""
  let name = w[kCGWindowName as String] as? String ?? ""
  if name.hasPrefix("CIQ Simulator") || owner == "simulator" && name.contains("Simulator") {
    print("\(w[kCGWindowNumber as String] as? Int ?? 0)\t\(name)")
  }
}
