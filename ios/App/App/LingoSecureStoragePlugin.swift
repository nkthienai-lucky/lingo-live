import Capacitor
import Foundation
import Security

@objc(LingoSecureStoragePlugin)
public class LingoSecureStoragePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LingoSecureStoragePlugin"
    public let jsName = "LingoSecureStorage"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "get", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keys", returnType: CAPPluginReturnPromise),
    ]

    private let serviceName = "com.lingolive.app.vault"

    @objc func set(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), !key.isEmpty else {
            call.reject("Missing key", "LL-AUTH-104")
            return
        }
        guard let value = call.getString("value"),
              let data = value.data(using: .utf8) else {
            call.reject("Missing value", "LL-AUTH-104")
            return
        }

        let baseQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: key,
        ]
        let attributesToUpdate: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]

        // Atomic SecItemUpdate first, falling back to SecItemAdd only when absent.
        var status = SecItemUpdate(baseQuery as CFDictionary, attributesToUpdate as CFDictionary)
        if status == errSecItemNotFound {
            var addAttrs = baseQuery
            addAttrs[kSecValueData as String] = data
            addAttrs[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            status = SecItemAdd(addAttrs as CFDictionary, nil)
        }

        if status == errSecSuccess {
            call.resolve()
        } else {
            call.reject("Keychain save failed (\(status))", "LL-AUTH-104")
        }
    }

    @objc func get(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), !key.isEmpty else {
            call.reject("Missing key", "LL-AUTH-104")
            return
        }

        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]

        var item: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        if status == errSecItemNotFound {
            call.resolve(["value": NSNull()])
            return
        }
        guard status == errSecSuccess,
              let data = item as? Data,
              let value = String(data: data, encoding: .utf8) else {
            call.reject("Keychain read failed (\(status))", "LL-AUTH-104")
            return
        }
        call.resolve(["value": value])
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), !key.isEmpty else {
            call.reject("Missing key", "LL-AUTH-104")
            return
        }

        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: key,
        ]
        let status = SecItemDelete(query as CFDictionary)
        if status == errSecSuccess || status == errSecItemNotFound {
            call.resolve()
        } else {
            call.reject("Keychain remove failed (\(status))", "LL-AUTH-104")
        }
    }

    @objc func keys(_ call: CAPPluginCall) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecReturnAttributes as String: true,
            kSecMatchLimit as String: kSecMatchLimitAll,
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound {
            call.resolve(["keys": []])
            return
        }
        guard status == errSecSuccess,
              let items = result as? [[String: Any]] else {
            call.reject("Keychain list failed (\(status))", "LL-AUTH-104")
            return
        }
        let keyList = items.compactMap { $0[kSecAttrAccount as String] as? String }.sorted()
        call.resolve(["keys": keyList])
    }
}
