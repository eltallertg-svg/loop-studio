// LOOP STUDIO para Mac: una ventana nativa que muestra la app web incluida en el paquete.
// Los archivos se sirven desde Contents/Resources/web con el esquema loopstudio://,
// así funciona sin conexión y sin servidor.

import Cocoa
import CoreMIDI
import WebKit
import UniformTypeIdentifiers

let appScheme = "loopstudio"
let graphite = NSColor(srgbRed: 0x16 / 255.0, green: 0x17 / 255.0, blue: 0x1A / 255.0, alpha: 1)

/// Sirve los archivos de la carpeta web del paquete.
final class BundleSchemeHandler: NSObject, WKURLSchemeHandler {
    let root: URL

    init(root: URL) {
        self.root = root.standardizedFileURL
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL

        // Nunca fuera de la carpeta web.
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            respond(task, url: url, status: 404, type: "text/plain", data: Data())
            return
        }
        respond(task, url: url, status: 200, type: Self.mimeType(file.pathExtension), data: data)
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    private func respond(_ task: WKURLSchemeTask, url: URL, status: Int, type: String, data: Data) {
        let headers = ["Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-store"]
        let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    static func mimeType(_ ext: String) -> String {
        switch ext.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json", "webmanifest": return "application/json"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "wav": return "audio/wav"
        case "mp3": return "audio/mpeg"
        default: return "application/octet-stream"
        }
    }
}

/// Teclados y controladores MIDI (CoreMIDI): WKWebView no tiene Web MIDI, así que las notas
/// se pasan a la página con window.loopStudioMidi([estado, dato1, dato2]).
final class MidiBridge {
    private var client = MIDIClientRef()
    private var port = MIDIPortRef()
    private var send: ((String) -> Void)?

    func start(_ send: @escaping (String) -> Void) {
        self.send = send
        MIDIClientCreateWithBlock("Loop Studio" as CFString, &client) { [weak self] note in
            if note.pointee.messageID == .msgSetupChanged {
                DispatchQueue.main.async { self?.connectAll(); self?.announce() }
            }
        }
        MIDIInputPortCreateWithBlock(client, "Entrada" as CFString, &port) { [weak self] list, _ in
            var messages: [[UInt8]] = []
            for packet in list.unsafeSequence() {
                let bytes = withUnsafeBytes(of: packet.pointee.data) { Array($0.prefix(Int(packet.pointee.length))) }
                messages += MidiBridge.parse(bytes)
            }
            guard !messages.isEmpty else { return }
            DispatchQueue.main.async {
                for m in messages { self?.send?("window.loopStudioMidi && window.loopStudioMidi([\(m[0]),\(m[1]),\(m[2])])") }
            }
        }
        connectAll()
    }

    private func connectAll() {
        for i in 0..<MIDIGetNumberOfSources() { MIDIPortConnectSource(port, MIDIGetSource(i), nil) }
    }

    /// Dice a la página qué aparatos MIDI hay conectados.
    func announce() {
        var names: [String] = []
        for i in 0..<MIDIGetNumberOfSources() {
            var name: Unmanaged<CFString>?
            if MIDIObjectGetStringProperty(MIDIGetSource(i), kMIDIPropertyDisplayName, &name) == noErr, let n = name?.takeRetainedValue() {
                names.append(n as String)
            }
        }
        let json = (try? JSONSerialization.data(withJSONObject: names)).flatMap { String(data: $0, encoding: .utf8) } ?? "[]"
        send?("window.loopStudioMidiDevices && window.loopStudioMidiDevices(\(json))")
    }

    /// Extrae notas (on/off) y controles de un paquete MIDI 1.0.
    static func parse(_ bytes: [UInt8]) -> [[UInt8]] {
        var out: [[UInt8]] = []
        var i = 0
        while i < bytes.count {
            let b = bytes[i]
            if b == 0xF0 { while i < bytes.count && bytes[i] != 0xF7 { i += 1 }; i += 1; continue }
            if b < 0x80 || b >= 0xF0 { i += 1; continue }
            let len = (b & 0xF0 == 0xC0 || b & 0xF0 == 0xD0) ? 2 : 3
            if i + len <= bytes.count, [0x80, 0x90, 0xB0].contains(b & 0xF0) { out.append(Array(bytes[i..<i + 3])) }
            i += len
        }
        return out
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler {
    var window: NSWindow!
    var webView: WKWebView!
    let midi = MidiBridge()
    let selfTest = ProcessInfo.processInfo.environment["LOOPSTUDIO_SELFTEST"] != nil

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()

        let config = WKWebViewConfiguration()
        let webRoot = Bundle.main.resourceURL!.appendingPathComponent("web")
        config.setURLSchemeHandler(BundleSchemeHandler(root: webRoot), forURLScheme: appScheme)
        config.mediaTypesRequiringUserActionForPlayback = []
        config.websiteDataStore = .default()

        // Los errores de la página salen por la consola del sistema.
        let content = config.userContentController
        content.add(self, name: "log")
        content.add(self, name: "saveFile")
        content.addUserScript(WKUserScript(source: """
            (() => {
              const send = (kind, args) => { try { webkit.messageHandlers.log.postMessage(kind + ': ' + args.map(String).join(' ')); } catch (e) {} };
              const error = console.error.bind(console);
              console.error = (...a) => { send('error', a); error(...a); };
              addEventListener('error', e => send('error', [e.message, e.filename + ':' + e.lineno]));
              addEventListener('unhandledrejection', e => send('rejection', [e.reason]));
            })();
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true))

        webView = WKWebView(frame: .zero, configuration: config)
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground")
        if #available(macOS 13.3, *) { webView.isInspectable = true }

        // Ventana grande: el 90 % del área visible de la pantalla.
        let visible = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let size = NSSize(width: max(1100, visible.width * 0.9), height: max(700, visible.height * 0.9))
        window = NSWindow(
            contentRect: NSRect(origin: .zero, size: size),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered, defer: false)
        window.title = "Loop Studio"
        window.titlebarAppearsTransparent = true
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = graphite
        window.minSize = NSSize(width: 1100, height: 700)
        window.contentView = webView
        window.center()
        window.setFrameAutosaveName("LoopStudioDesk")
        window.makeKeyAndOrderFront(nil)

        webView.load(URLRequest(url: URL(string: "\(appScheme)://app/escritorio.html")!))
        midi.start { [weak self] js in self?.webView.evaluateJavaScript(js, completionHandler: nil) }
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    // MARK: Página

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "saveFile" { saveFile(message.body); return }
        print("[web] \(message.body)")
        fflush(stdout)
    }

    /// La página entrega un archivo (por ejemplo el WAV exportado) y aquí se elige dónde guardarlo.
    private func saveFile(_ body: Any) {
        guard let d = body as? [String: Any], let name = d["name"] as? String,
              let b64 = d["base64"] as? String, let data = Data(base64Encoded: b64) else { return }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.allowedContentTypes = [.wav]
        panel.canCreateDirectories = true
        panel.directoryURL = FileManager.default.urls(for: .musicDirectory, in: .userDomainMask).first
        panel.beginSheetModal(for: window) { [weak self] resp in
            guard resp == .OK, let url = panel.url else { return }
            do {
                try data.write(to: url)
                self?.webView.evaluateJavaScript("window.loopStudio && window.loopStudio.toast && window.loopStudio.toast('WAV guardado en ' + \(Self.jsString(url.lastPathComponent)))", completionHandler: nil)
            } catch {
                let alert = NSAlert(error: error); alert.beginSheetModal(for: self!.window)
            }
        }
    }

    static func jsString(_ s: String) -> String {
        let data = try? JSONSerialization.data(withJSONObject: [s])
        let arr = data.flatMap { String(data: $0, encoding: .utf8) } ?? "[\"\"]"
        return String(arr.dropFirst().dropLast())
    }

    /// Órdenes del menú Archivo: las ejecuta la página.
    @objc func pageCommand(_ sender: NSMenuItem) {
        guard let cmd = sender.representedObject as? String else { return }
        webView.evaluateJavaScript("window.loopStudio && window.loopStudio.cmd(\(Self.jsString(cmd)))", completionHandler: nil)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        midi.announce()
        guard selfTest else { return }
        // Prueba automática: arranca el transporte, toca una nota por el puente MIDI y comprueba que suena.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
          webView.evaluateJavaScript("window.__idb = 'pendiente'; new Promise((ok, ko) => { const r = indexedDB.open('selftest'); r.onsuccess = () => ok(true); r.onerror = () => ko(r.error); }).then(v => window.__idb = v, e => window.__idb = String(e)); window.loopStudio.togglePlay(); window.loopStudioMidi([0x90, 60, 100]); 0") { _, _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                let probe = """
                    JSON.stringify({
                      audio: window.loopStudio.engine.ctx.state,
                      playing: window.loopStudio.engine.isPlaying(),
                      peak: Math.max(...window.loopStudio.engine.outLevels()),
                      tracks: document.querySelectorAll('.thead').length,
                      clips: document.querySelectorAll('.clip.full').length,
                      midiBridge: typeof window.loopStudioMidi,
                      indexedDB: window.__idb,
                      projectMenu: typeof window.loopStudio.cmd,
                      storage: (() => { try { localStorage.setItem('t', '1'); return localStorage.getItem('t') === '1'; } catch (e) { return String(e); } })(),
                      font: document.fonts.check('16px Urbanist'),
                      media: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
                      width: innerWidth
                    })
                    """
                webView.evaluateJavaScript(probe) { result, error in
                    print("[selftest] \(result ?? "nil") \(error.map { String(describing: $0) } ?? "")")
                    fflush(stdout)
                    NSApp.terminate(nil)
                }
            }
          }
        }
    }

    // Micrófono o interfaz de audio: macOS pide permiso la primera vez.
    @available(macOS 12.0, *)
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.protocol == appScheme && type == .microphone ? .grant : .deny)
    }

    // Enlaces externos en el navegador del sistema.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = action.request.url, url.scheme != appScheme, action.navigationType == .linkActivated {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    // Selector de archivos para importar audio.
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "Aceptar")
        alert.addButton(withTitle: "Cancelar")
        alert.beginSheetModal(for: window) { completionHandler($0 == .alertFirstButtonReturn) }
    }

    // MARK: Menú

    @objc func reload(_ sender: Any?) { webView.reload() }

    private func buildMenu() {
        let main = NSMenu()

        let appItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Acerca de Loop Studio", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Ocultar Loop Studio", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let others = appMenu.addItem(withTitle: "Ocultar otros", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        others.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Salir de Loop Studio", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu
        main.addItem(appItem)

        let fileItem = NSMenuItem()
        let fileMenu = NSMenu(title: "Archivo")
        for (title, cmd, key) in [("Proyecto nuevo", "new", "n"), ("Abrir…", "open", "o"), ("Guardar", "save", "s")] {
            let it = fileMenu.addItem(withTitle: title, action: #selector(pageCommand(_:)), keyEquivalent: key)
            it.target = self; it.representedObject = cmd
        }
        fileMenu.addItem(.separator())
        let exp = fileMenu.addItem(withTitle: "Exportar canción (WAV)…", action: #selector(pageCommand(_:)), keyEquivalent: "e")
        exp.target = self; exp.representedObject = "export"
        fileItem.submenu = fileMenu
        main.addItem(fileItem)

        let editItem = NSMenuItem()
        let editMenu = NSMenu(title: "Edición")
        editMenu.addItem(withTitle: "Deshacer", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "Rehacer", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: "Cortar", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "Copiar", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "Pegar", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "Seleccionar todo", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu
        main.addItem(editItem)

        let viewItem = NSMenuItem()
        let viewMenu = NSMenu(title: "Visualización")
        viewMenu.addItem(withTitle: "Recargar", action: #selector(reload(_:)), keyEquivalent: "r")
        let full = viewMenu.addItem(withTitle: "Pantalla completa", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        full.keyEquivalentModifierMask = [.command, .control]
        viewItem.submenu = viewMenu
        main.addItem(viewItem)

        let windowItem = NSMenuItem()
        let windowMenu = NSMenu(title: "Ventana")
        windowMenu.addItem(withTitle: "Minimizar", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "Cerrar", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        windowItem.submenu = windowMenu
        main.addItem(windowItem)
        NSApp.windowsMenu = windowMenu

        NSApp.mainMenu = main
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
