import ExpoModulesCore
import Foundation

// The JS face of TalkHumMixer (TalkHumMixer.h says what it is for). src/services/talkHum.ts is its only caller.
public class TalkHumMixerModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TalkHumMixer")

    // Loads the takes (16-bit mono PCM WAV files on the phone) and joins the call's playout. Resolves with how many it loaded.
    AsyncFunction("prepare") { (uris: [String]) -> Int in
      var takes: [Data] = []
      var rate: Double = 0
      for uri in uris {
        guard let url = URL(string: uri), url.isFileURL, let file = try? Data(contentsOf: url),
          let wav = TalkHumMixerModule.readWav(file), rate == 0 || wav.rate == rate
        else { continue }
        takes.append(wav.samples)
        rate = wav.rate
      }
      if takes.isEmpty {
        return 0
      }
      TalkHumMixer.shared.load(takes: takes, sourceRate: rate)
      return takes.count
    }

    // Starts one take from its beginning. False when there is no such take or the call's playout has not run yet.
    Function("play") { (take: Int, gain: Double) -> Bool in
      return TalkHumMixer.shared.play(take: take, gain: Float(gain))
    }

    Function("release") { () -> Void in
      TalkHumMixer.shared.unload()
    }

    // For a check on a phone: pieces of playout handed over, pieces a take was added to, and the playout's rate.
    Function("stats") { () -> [String: Double] in
      return TalkHumMixer.shared.stats().mapValues { $0.doubleValue }
    }
  }

  // A 16-bit mono PCM WAV file as 32-bit float samples (-1 to 1) with its sample rate; nil for anything else.
  private static func readWav(_ file: Data) -> (samples: Data, rate: Double)? {
    let bytes = [UInt8](file)
    func u16(_ at: Int) -> Int {
      return Int(bytes[at]) | (Int(bytes[at + 1]) << 8)
    }
    func u32(_ at: Int) -> Int {
      return u16(at) | (u16(at + 2) << 16)
    }
    func tag(_ at: Int, _ name: String) -> Bool {
      return Array(name.utf8) == Array(bytes[at..<(at + 4)])
    }
    guard bytes.count > 44, tag(0, "RIFF"), tag(8, "WAVE") else {
      return nil
    }
    var at = 12
    var rate = 0
    var plain = false
    while at + 8 <= bytes.count {
      let size = u32(at + 4)
      let body = at + 8
      if tag(at, "fmt ") {
        guard body + 16 <= bytes.count else {
          return nil
        }
        // PCM, one channel, 16 bits.
        plain = u16(body) == 1 && u16(body + 2) == 1 && u16(body + 14) == 16
        rate = u32(body + 4)
      } else if tag(at, "data") {
        guard plain, rate > 0 else {
          return nil
        }
        let count = min(size, bytes.count - body) / 2
        guard count > 1 else {
          return nil
        }
        var samples = [Float](repeating: 0, count: count)
        for index in 0..<count {
          let low = UInt16(bytes[body + index * 2])
          let high = UInt16(bytes[body + index * 2 + 1])
          samples[index] = Float(Int16(bitPattern: low | (high << 8))) / 32768
        }
        let data = samples.withUnsafeBufferPointer { Data(buffer: $0) }
        return (data, Double(rate))
      }
      at = body + size + (size % 2)
    }
    return nil
  }
}
