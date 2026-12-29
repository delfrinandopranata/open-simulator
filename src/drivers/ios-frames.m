// Runs inside a Flutter app on the simulator, and lets it draw fewer pictures a second.
//
// Flutter draws without a pause while anything moves, and the cursor in a selected field always does. Without a graphics
// card, each picture keeps the app from answering for a while, so reading its screen takes up to a minute. What the app
// does and how long its animations take stays the same.
#import <Foundation/Foundation.h>
#import <QuartzCore/QuartzCore.h>
#import <objc/runtime.h>

static float rate = 60;

static CAFrameRateRange slow(void) { return CAFrameRateRangeMake(1, rate, rate); }

__attribute__((constructor)) static void start(void) {
  const char *wanted = getenv("OPEN_SIMULATOR_FRAMES");
  // What the app starts itself has no use for this.
  unsetenv("DYLD_INSERT_LIBRARIES");
  if (!wanted || atof(wanted) < 1) return;
  rate = atof(wanted);

  Method make = class_getClassMethod(CADisplayLink.class, @selector(displayLinkWithTarget:selector:));
  CADisplayLink *(*madeBefore)(id, SEL, id, SEL) = (void *)method_getImplementation(make);
  Method set = class_getInstanceMethod(CADisplayLink.class, @selector(setPreferredFrameRateRange:));
  void (*setBefore)(id, SEL, CAFrameRateRange) = (void *)method_getImplementation(set);
  SEL setter = @selector(setPreferredFrameRateRange:);
  method_setImplementation(set, imp_implementationWithBlock(^(CADisplayLink *link, CAFrameRateRange range) {
    setBefore(link, setter, slow());
  }));
  method_setImplementation(make, imp_implementationWithBlock(^(id type, id target, SEL action) {
    CADisplayLink *link = madeBefore(type, @selector(displayLinkWithTarget:selector:), target, action);
    setBefore(link, setter, slow());
    return link;
  }));
}
