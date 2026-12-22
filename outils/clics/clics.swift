// clics : journalise la position du curseur et les clics souris (macOS), JSON lignes sur stdout ou dans un fichier.
// Usage : clics [--sortie fichier.jsonl]      arrêt : Ctrl+C (SIGINT) ou SIGTERM
// Première ligne : {"ecran":{"largeur":..,"hauteur":..}} (points), puis {"t":s,"x":pt,"y":pt,"clic":bool}.
import Cocoa
import CoreGraphics

setvbuf(stdout, nil, _IOLBF, 0)

var sortie: FileHandle = FileHandle.standardOutput
let args = CommandLine.arguments
if let i = args.firstIndex(of: "--sortie"), i + 1 < args.count {
    let chemin = args[i + 1]
    FileManager.default.createFile(atPath: chemin, contents: nil)
    guard let f = FileHandle(forWritingAtPath: chemin) else {
        FileHandle.standardError.write("clics : impossible d'écrire dans \(chemin)\n".data(using: .utf8)!)
        exit(2)
    }
    sortie = f
}

func ecrire(_ s: String) { sortie.write((s + "\n").data(using: .utf8)!) }

// Le tap d'événements demande la permission « Accessibilité » (et « Surveillance de l'entrée » selon la version de macOS).
if !AXIsProcessTrusted() {
    FileHandle.standardError.write("""
    clics : permission Accessibilité manquante.
    Réglages Système > Confidentialité et sécurité > Accessibilité : autoriser l'app qui lance cet outil
    (Terminal, OpenChamber, Claude…), puis relancer. Ajouter aussi « Surveillance de l'entrée » si le tap échoue encore.\n
    """.data(using: .utf8)!)
    exit(3)
}

let debut = DispatchTime.now().uptimeNanoseconds
func maintenant() -> Double { Double(DispatchTime.now().uptimeNanoseconds - debut) / 1e9 }

var dernierDeplacement = -1.0
func noter(_ p: CGPoint, clic: Bool) {
    let t = maintenant()
    if !clic {
        if t - dernierDeplacement < 1.0 / 30.0 { return } // positions limitées à 30 par seconde
        dernierDeplacement = t
    }
    ecrire(String(format: "{\"t\":%.3f,\"x\":%.1f,\"y\":%.1f,\"clic\":%@}", t, p.x, p.y, clic ? "true" : "false"))
}

let masque: CGEventMask = [
    CGEventType.mouseMoved, .leftMouseDragged, .rightMouseDragged, .leftMouseDown, .rightMouseDown,
].reduce(0) { $0 | (1 << CGEventMask($1.rawValue)) }

let rappel: CGEventTapCallBack = { _, type, event, _ in
    switch type {
    case .leftMouseDown, .rightMouseDown: noter(event.location, clic: true)
    default: noter(event.location, clic: false)
    }
    return Unmanaged.passUnretained(event)
}

guard let tap = CGEvent.tapCreate(tap: .cgSessionEventTap, place: .headInsertEventTap, options: .listenOnly, eventsOfInterest: masque, callback: rappel, userInfo: nil) else {
    FileHandle.standardError.write("clics : impossible de créer l'écoute des événements (permission Accessibilité ou Surveillance de l'entrée manquante).\n".data(using: .utf8)!)
    exit(3)
}

let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0)
CFRunLoopAddSource(CFRunLoopGetCurrent(), source, .commonModes)
CGEvent.tapEnable(tap: tap, enable: true)

let ecran = CGDisplayBounds(CGMainDisplayID())
ecrire("{\"ecran\":{\"largeur\":\(Int(ecran.width)),\"hauteur\":\(Int(ecran.height))}}")

var sources: [DispatchSourceSignal] = []
for s in [SIGINT, SIGTERM] {
    signal(s, SIG_IGN)
    let d = DispatchSource.makeSignalSource(signal: s, queue: .main)
    d.setEventHandler { try? sortie.synchronize(); exit(0) }
    d.resume()
    sources.append(d)
}

CFRunLoopRun()
