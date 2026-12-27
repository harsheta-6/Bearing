Pod::Spec.new do |s|
  s.name = 'BearingKdf'
  s.version = '1.0.0'
  s.summary = 'Local key derivation for Bearing'
  s.homepage = 'https://github.com/harsheta-6/Bearing'
  s.author = 'Bearing contributors'
  s.license = { :type => 'Proprietary' }
  s.source = { :git => 'https://github.com/harsheta-6/Bearing.git' }
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.static_framework = true
  s.source_files = '*.swift'
  s.dependency 'ExpoModulesCore'
  s.dependency 'CryptoSwift', '1.10.0'
end
