#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

// Scholar's wordless "mm" in a live talk on an iPhone, mixed into the call's own playout: the same channel Scholar's voice
// comes through. While a call runs, an iPhone turns every other sound the app plays down by 20 dB and more whenever a voice
// was heard a moment ago (measured on the phone, 2026-11-26), so a take played by an ordinary player is never heard in the
// pause it is made for. LiveKit's render pre-processing hook hands this class each 10 ms of the call's playout before it is
// played, and the take is added to it there. The call's echo canceller then treats it as the call's own voice.
@interface TalkHumMixer : NSObject

@property(class, nonatomic, readonly) TalkHumMixer *shared;

// The takes of one voice, each as 32-bit float samples (-1 to 1) at `sourceRate`, and the mixer joins the call's playout.
- (void)loadTakes:(NSArray<NSData *> *)takes sourceRate:(double)sourceRate NS_SWIFT_NAME(load(takes:sourceRate:));

// Starts one take from its beginning, at `gain` against its file. NO when there is no such take, or no call's playout has
// run since the takes were loaded (the take's rate must be the call's).
- (BOOL)playTake:(NSInteger)index gain:(float)gain NS_SWIFT_NAME(play(take:gain:));

// Lets go of the takes and leaves the call's playout.
- (void)unload;

// For a check on a phone: how many 10 ms pieces of playout the mixer was handed, how many it added a take to, and the
// playout's rate.
- (NSDictionary<NSString *, NSNumber *> *)stats;

@end

NS_ASSUME_NONNULL_END
