import CryptoSwift
import ExpoModulesCore

public final class BearingKdfModule: Module {
  private struct InvalidInput: Error {}

  public func definition() -> ModuleDefinition {
    Name("BearingKdf")

    AsyncFunction("derive") { (password: [Int], salt: [Int]) throws -> [Int] in
      guard password.count <= 768, salt.count == 16,
            password.allSatisfy({ (0...255).contains($0) }),
            salt.allSatisfy({ (0...255).contains($0) }) else {
        throw InvalidInput()
      }
      var passwordBytes = password.map { UInt8($0) }
      defer { passwordBytes.withUnsafeMutableBufferPointer { $0.update(repeating: 0) } }
      let saltBytes = salt.map { UInt8($0) }
      var key = try Scrypt(password: passwordBytes, salt: saltBytes, dkLen: 32, N: 1 << 17, r: 8, p: 1).calculate()
      defer { key.withUnsafeMutableBufferPointer { $0.update(repeating: 0) } }
      return key.map { Int($0) }
    }
  }
}
