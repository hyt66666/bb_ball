// 在这台 Mac 的登录钥匙串里建一个只用来给 BB Ball 签名的自签证书：swift local-sign.swift
// 有了它，每次重新编译签出来都是同一个身份，「输入监控」权限就不用反复给。私钥直接在钥匙串里生成，不落到文件里。
import Foundation
import Security

let name = "BB Ball Local Signing"
var had: CFTypeRef?
if SecItemCopyMatching([kSecClass: kSecClassCertificate, kSecAttrLabel: name, kSecMatchLimit: kSecMatchLimitOne] as CFDictionary, &had) == errSecSuccess { print("已经有了：\(name)"); exit(0) }

// 证书要用的那点 DER
func der(_ tag: UInt8, _ body: Data) -> Data {
    var n = body.count, size = Data()
    if n < 128 { size = Data([UInt8(n)]) } else { while n > 0 { size.insert(UInt8(n & 255), at: 0); n >>= 8 }; size.insert(0x80 | UInt8(size.count), at: 0) }
    return Data([tag]) + size + body
}
func seq(_ parts: Data...) -> Data { der(0x30, parts.reduce(Data(), +)) }
func oid(_ hex: [UInt8]) -> Data { der(0x06, Data(hex)) }
func bits(_ d: Data, unused: UInt8 = 0) -> Data { der(0x03, Data([unused]) + d) }
func fail(_ what: String, _ e: Unmanaged<CFError>?) -> Never { print("\(what)：\(e.map { "\($0.takeRetainedValue())" } ?? "不知道为什么")"); exit(1) }

// 只让 codesign 用这把钥匙
var tool: SecTrustedApplication?, access: SecAccess?
SecTrustedApplicationCreateFromPath("/usr/bin/codesign", &tool)
SecAccessCreate(name as CFString, [tool!] as CFArray, &access)
var e: Unmanaged<CFError>?
guard let key = SecKeyCreateRandomKey([kSecAttrKeyType: kSecAttrKeyTypeRSA, kSecAttrKeySizeInBits: 2048, kSecAttrLabel: name, kSecPrivateKeyAttrs: [kSecAttrIsPermanent: true, kSecAttrLabel: name, kSecAttrAccess: access!]] as CFDictionary, &e) else { fail("钥匙没建成", e) }
guard let open = SecKeyCopyPublicKey(key), let raw = SecKeyCopyExternalRepresentation(open, &e) as Data? else { fail("公钥没拿到", e) }

let sha256RSA = seq(oid([0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b]), der(0x05, Data()))
let who = seq(der(0x31, seq(oid([0x55, 0x04, 0x03]), der(0x0c, Data(name.utf8)))))
let day = DateFormatter(); day.locale = Locale(identifier: "en_US_POSIX"); day.timeZone = TimeZone(identifier: "UTC"); day.dateFormat = "yyMMddHHmmss'Z'"
let from = Date(timeIntervalSinceNow: -86400), till = Date(timeIntervalSinceNow: 20 * 365 * 86400)
func ext(_ id: [UInt8], _ v: Data) -> Data { seq(oid(id), der(0x01, Data([0xff])), der(0x04, v)) }
let limits = der(0xa3, seq(
    ext([0x55, 0x1d, 0x13], seq()),                                             // 不是根证书，不能再签别的证书
    ext([0x55, 0x1d, 0x0f], bits(Data([0x80]), unused: 7)),                     // 只能拿来签名
    ext([0x55, 0x1d, 0x25], seq(oid([0x2b, 0x06, 0x01, 0x05, 0x05, 0x07, 0x03, 0x03])))))   // 只能签代码
let serial = Data([0x01]) + Data((0..<8).map { _ in UInt8.random(in: 0...255) })
let body = seq(der(0xa0, der(0x02, Data([2]))), der(0x02, serial), sha256RSA, who,
               seq(der(0x17, Data(day.string(from: from).utf8)), der(0x17, Data(day.string(from: till).utf8))), who,
               seq(seq(oid([0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01]), der(0x05, Data())), bits(raw)), limits)
guard let sig = SecKeyCreateSignature(key, .rsaSignatureMessagePKCS1v15SHA256, body as CFData, &e) as Data? else { fail("没签成", e) }
guard let cert = SecCertificateCreateWithData(nil, seq(body, sha256RSA, bits(sig)) as CFData) else { fail("证书拼错了", nil) }
let r = SecItemAdd([kSecClass: kSecClassCertificate, kSecValueRef: cert, kSecAttrLabel: name] as CFDictionary, nil)
guard r == errSecSuccess else { print("证书没放进钥匙串：\(SecCopyErrorMessageString(r, nil) as String? ?? "\(r)")"); exit(1) }
print("建好了：\(name)")
