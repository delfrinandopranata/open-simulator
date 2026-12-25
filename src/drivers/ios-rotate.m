// Turns a running iPhone simulator: ios-rotate <udid> <UIDeviceOrientation>
// `simctl` cannot do it. Simulator.app sends the event below to the simulator, and so does this, without a window.
#import <Foundation/Foundation.h>
#import <dlfcn.h>
#import <mach/mach.h>
#import <objc/message.h>

typedef struct {
  mach_msg_header_t header;
  uint32_t type;
  uint8_t unused[44];
  uint32_t size;
  uint32_t orientation;
  uint8_t rest[28];
} Turn;
_Static_assert(sizeof(Turn) == 108, "the simulator expects 108 bytes");

static int fail(NSString *what, NSError *error) {
  fprintf(stderr, "%s %s\n", what.UTF8String, error ? error.localizedDescription.UTF8String : "");
  return 1;
}

int main(int count, char **args) {
  @autoreleasepool {
    if (count != 3) return fail(@"usage: ios-rotate <udid> <orientation>", nil);
    if (!dlopen("/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator", RTLD_NOW)) return fail(@"CoreSimulator is missing", nil);
    NSString *developer = NSProcessInfo.processInfo.environment[@"DEVELOPER_DIR"];
    NSError *error = nil;
    id service = ((id (*)(id, SEL, id, NSError **))objc_msgSend)(NSClassFromString(@"SimServiceContext"), NSSelectorFromString(@"sharedServiceContextForDeveloperDir:error:"), developer, &error);
    if (!service) return fail(@"cannot reach the simulators:", error);
    id all = ((id (*)(id, SEL, NSError **))objc_msgSend)(service, NSSelectorFromString(@"defaultDeviceSetWithError:"), &error);
    if (!all) return fail(@"cannot list the simulators:", error);
    for (id device in [all valueForKey:@"devices"]) {
      if (![[[device valueForKey:@"UDID"] UUIDString] isEqualToString:@(args[1])]) continue;
      mach_port_t port = ((mach_port_t (*)(id, SEL, id, NSError **))objc_msgSend)(device, NSSelectorFromString(@"lookup:error:"), @"PurpleWorkspacePort", &error);
      if (port == MACH_PORT_NULL) return fail(@"the simulator does not listen:", error);
      Turn turn = {0};
      turn.header.msgh_bits = MACH_MSGH_BITS(MACH_MSG_TYPE_COPY_SEND, 0);
      turn.header.msgh_size = sizeof(turn);
      turn.header.msgh_remote_port = port;
      turn.header.msgh_id = 0x7B;
      turn.type = 50 | 0x20000; // the device was turned, says the Mac
      turn.size = sizeof(turn.orientation);
      turn.orientation = (uint32_t)atoi(args[2]);
      kern_return_t sent = mach_msg(&turn.header, MACH_SEND_MSG | MACH_SEND_TIMEOUT, sizeof(turn), 0, MACH_PORT_NULL, 10000, MACH_PORT_NULL);
      return sent == KERN_SUCCESS ? 0 : fail([NSString stringWithFormat:@"the simulator did not take it: %s", mach_error_string(sent)], nil);
    }
    return fail(@"no such simulator", nil);
  }
}
