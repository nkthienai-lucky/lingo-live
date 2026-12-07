import Capacitor
import UIKit

class LingoBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(LingoAudioPlugin())
        bridge?.registerPluginInstance(LingoSecureStoragePlugin())
    }
}
