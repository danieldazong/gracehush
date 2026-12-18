Pod::Spec.new do |s|
  s.name           = 'GracehushTalkHum'
  s.version        = '1.0.0'
  s.summary        = 'Mixes a short sound into a live talk\'s own playout'
  s.description    = 'Scholar\'s wordless "mm" in a live talk, played through the call\'s own voice channel (LiveKit\'s render pre-processing hook)'
  s.author         = 'GraceHush'
  s.homepage       = 'https://gracehush.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # LKAudioProcessingManager, the hook the mixer joins, and the WebRTC types it hands over (as LiveKit's own Expo plugin does).
  s.dependency 'livekit-react-native'
  s.dependency 'livekit-react-native-webrtc'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = '**/*.{h,m,swift}'
end
