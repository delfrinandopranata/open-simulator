/** Exit codes of the command line. They are part of the public interface, so they never change meaning. */
export const EXIT = { ok: 0, failed: 1, usage: 2, unavailable: 3, cloud: 4, pending: 5, cancelled: 130 };

const make = (name, code, exitCode) =>
  class extends Error {
    constructor(message, options) {
      super(message, options);
      this.name = name;
      this.code = code;
      this.exitCode = exitCode;
    }
  };

/** The request itself is wrong; nothing was started. */
export const UsageError = make('UsageError', 'usage', EXIT.usage);
/** This machine cannot run the simulator that was asked for. */
export const UnavailableError = make('UnavailableError', 'unavailable', EXIT.unavailable);
/** GitHub, or the evidence that came back from it, could not be trusted or reached. */
export const CloudError = make('CloudError', 'cloud', EXIT.cloud);
export const CancelledError = make('CancelledError', 'cancelled', EXIT.cancelled);
