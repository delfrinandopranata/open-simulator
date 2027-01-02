/** What a page does for people who do not give it what it asks for, for the step `assertTakesNo`. */

const NAMES = { location: 'the location', camera: 'the camera', microphone: 'the microphone', screen: 'a picture of the screen', passkey: 'a passkey', notifications: 'notifications' };
/** Without these a page cannot do what somebody tapped for, and the browser does not ask a second time. Who closes the question for a passkey knows why nothing comes. */
const NEEDS_WORDS = ['location', 'camera', 'microphone'];
const ADVICE = {
  location: 'Let people type a place or a postcode in place of it',
  camera: 'Say where the browser keeps this setting, and offer another way, such as choosing a file',
  microphone: 'Say where the browser keeps this setting, and offer another way, such as typing',
};

export const namesOf = (asked) => asked.map((what) => NAMES[what]).join(' and ');

/** What is wrong with the page after a no, as lines. `isOn` tells that the switch for it stays on. */
export function judgeNo({ asked, said, spoke, loads, off, isEmpty, moved, hasNewField, isOn, errors }, longest) {
  const because = errors.length ? `. The page has an error: ${errors[0]}` : '';
  if (isEmpty) return [`the page is empty after that${because}`];
  if (moved) return [];
  const problems = [];
  if (loads) problems.push(`the page goes on loading for more than ${longest / 1000} seconds${because}`);
  else if (!said.length && !spoke && !hasNewField) {
    const needs = asked.find((what) => NEEDS_WORDS.includes(what));
    if (needs) problems.push(`the page does not say a word, and nothing happens on the next tap either, since the browser does not ask again${because}. ${ADVICE[needs]}`);
  }
  if (off && !loads) problems.push('the button stays switched off');
  if (isOn) problems.push('the switch stays on, although the answer was no');
  return problems;
}
