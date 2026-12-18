#import "TalkHumMixer.h"

#import <os/lock.h>
#import <stdlib.h>

// LiveKit's public header, wherever this build keeps it (frameworks or static libraries), or else its module.
#if __has_include(<livekit_react_native/LKAudioProcessingManager.h>)
#import <livekit_react_native/LKAudioProcessingManager.h>
#elif __has_include(<livekit-react-native/LKAudioProcessingManager.h>)
#import <livekit-react-native/LKAudioProcessingManager.h>
#elif __has_include("LKAudioProcessingManager.h")
#import "LKAudioProcessingManager.h"
#else
@import livekit_react_native;
#endif

@interface TalkHumMixer () <LKExternalAudioProcessingDelegate>
@end

@implementation TalkHumMixer {
  os_unfair_lock _lock;
  NSArray<NSData *> *_takes;
  double _sourceRate;
  // The call's playout rate, from the last piece handed over: 0 until a call's playout has run since the takes were loaded.
  double _renderRate;
  // The take that is playing, at _playingRate and already in the playout's own range. Made and freed off the audio thread.
  float *_playing;
  size_t _playingCount;
  size_t _position;
  double _playingRate;
  BOOL _joined;
  uint64_t _pieces;
  uint64_t _mixed;
}

+ (TalkHumMixer *)shared {
  static TalkHumMixer *shared = nil;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    shared = [[TalkHumMixer alloc] init];
  });
  return shared;
}

- (instancetype)init {
  self = [super init];
  if (self) {
    _lock = OS_UNFAIR_LOCK_INIT;
    _takes = @[];
  }
  return self;
}

- (void)loadTakes:(NSArray<NSData *> *)takes sourceRate:(double)sourceRate {
  BOOL join = NO;
  os_unfair_lock_lock(&_lock);
  _takes = [takes copy];
  _sourceRate = sourceRate;
  float *old = _playing;
  _playing = NULL;
  _playingCount = 0;
  _position = 0;
  _pieces = 0;
  _mixed = 0;
  if (!_joined) {
    _joined = YES;
    _renderRate = 0;
    join = YES;
  }
  os_unfair_lock_unlock(&_lock);
  free(old);
  // Outside the lock: joining may call audioProcessingInitialize at once, which takes it.
  if (join) [[LKAudioProcessingManager sharedInstance] addRenderPreProcessor:self];
}

- (BOOL)playTake:(NSInteger)index gain:(float)gain {
  os_unfair_lock_lock(&_lock);
  NSData *take = (index >= 0 && index < (NSInteger)_takes.count) ? _takes[index] : nil;
  double sourceRate = _sourceRate;
  double renderRate = _renderRate;
  os_unfair_lock_unlock(&_lock);
  if (take == nil || sourceRate <= 0 || renderRate <= 0) return NO;
  size_t sourceCount = take.length / sizeof(float);
  if (sourceCount < 2) return NO;
  const float *source = (const float *)take.bytes;
  // The take at the playout's rate (a straight line between two samples is enough for a hum), in the playout's range.
  size_t count = (size_t)((double)sourceCount * renderRate / sourceRate);
  if (count < 2) return NO;
  float *made = malloc(count * sizeof(float));
  if (made == NULL) return NO;
  double step = sourceRate / renderRate;
  float scale = gain * 32768.0f;
  for (size_t i = 0; i < count; i += 1) {
    double at = (double)i * step;
    size_t before = (size_t)at;
    if (before >= sourceCount - 1) {
      made[i] = source[sourceCount - 1] * scale;
    } else {
      float part = (float)(at - (double)before);
      made[i] = (source[before] * (1.0f - part) + source[before + 1] * part) * scale;
    }
  }
  os_unfair_lock_lock(&_lock);
  float *old = _playing;
  _playing = made;
  _playingCount = count;
  _position = 0;
  _playingRate = renderRate;
  os_unfair_lock_unlock(&_lock);
  free(old);
  return YES;
}

- (void)unload {
  BOOL leave = NO;
  os_unfair_lock_lock(&_lock);
  _takes = @[];
  float *old = _playing;
  _playing = NULL;
  _playingCount = 0;
  _position = 0;
  if (_joined) {
    _joined = NO;
    leave = YES;
  }
  os_unfair_lock_unlock(&_lock);
  free(old);
  if (leave) [[LKAudioProcessingManager sharedInstance] removeRenderPreProcessor:self];
}

- (NSDictionary<NSString *, NSNumber *> *)stats {
  os_unfair_lock_lock(&_lock);
  NSDictionary<NSString *, NSNumber *> *stats = @{ @"pieces" : @(_pieces), @"mixed" : @(_mixed), @"rate" : @(_renderRate) };
  os_unfair_lock_unlock(&_lock);
  return stats;
}

#pragma mark - LKExternalAudioProcessingDelegate

- (void)audioProcessingInitializeWithSampleRate:(size_t)sampleRateHz channels:(size_t)channels {
  os_unfair_lock_lock(&_lock);
  _renderRate = (double)sampleRateHz;
  os_unfair_lock_unlock(&_lock);
}

// On the call's audio thread, every 10 ms: it never waits for the lock, and it makes and frees nothing.
- (void)audioProcessingProcess:(RTC_OBJC_TYPE(RTCAudioBuffer) *)audioBuffer {
  if (!os_unfair_lock_trylock(&_lock)) return;
  size_t frames = audioBuffer.frames;
  _renderRate = (double)frames * 100.0;
  _pieces += 1;
  if (_playing != NULL && _position < _playingCount && _playingRate == _renderRate) {
    size_t count = _playingCount - _position;
    if (count > frames) count = frames;
    const float *take = _playing + _position;
    size_t channels = audioBuffer.channels;
    for (size_t channel = 0; channel < channels; channel += 1) {
      float *out = [audioBuffer rawBufferForChannel:channel];
      if (out == NULL) continue;
      for (size_t i = 0; i < count; i += 1) {
        float value = out[i] + take[i];
        out[i] = value > 32767.0f ? 32767.0f : (value < -32768.0f ? -32768.0f : value);
      }
    }
    _position += count;
    _mixed += 1;
  }
  os_unfair_lock_unlock(&_lock);
}

- (void)audioProcessingRelease {
}

@end
