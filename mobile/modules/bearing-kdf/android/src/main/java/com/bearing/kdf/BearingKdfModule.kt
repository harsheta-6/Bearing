package com.bearing.kdf

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.bouncycastle.crypto.generators.SCrypt

class BearingKdfModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BearingKdf")

    AsyncFunction("derive") { password: List<Int>, salt: List<Int> ->
      require(password.size <= 768 && salt.size == 16)
      require(password.all { it in 0..255 } && salt.all { it in 0..255 })
      val passwordBytes = ByteArray(password.size) { password[it].toByte() }
      val saltBytes = ByteArray(salt.size) { salt[it].toByte() }
      try {
        val key = SCrypt.generate(passwordBytes, saltBytes, 1 shl 17, 8, 1, 32)
        try {
          key.map { it.toInt() and 0xff }
        } finally {
          key.fill(0)
        }
      } finally {
        passwordBytes.fill(0)
      }
    }
  }
}
