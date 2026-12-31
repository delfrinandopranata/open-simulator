/** The short messages that Android shows over an app for some seconds, which no list of the screen holds. */

/** Prints the queue of messages. The first of them is the one that shows. */
export const TOASTS = "dumpsys notification | grep -F 'ToastRecord{'";

/** The message that shows now as a list of elements, from what `TOASTS` printed. Apps that draw a message themselves give it no text. */
export function readToasts(printed) {
  const [first = ''] = printed.split('\n').filter((line) => line.trim());
  // A message of several lines ends in one of the next lines.
  const text = /\bTextToastRecord\{.*? text=(.*?)(?: duration=\d+\})?\r?$/.exec(first)?.[1].trim();
  return text ? [{ text, id: '', role: 'Toast', x: 0, y: 0, width: 1, height: 1 }] : [];
}
