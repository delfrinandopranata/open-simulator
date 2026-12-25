/** A driver with a screen that a test controls. */
export function fakeDriver({ elements = [], onType = () => {}, ...overrides } = {}) {
  const calls = [];
  const driver = {
    target: 'browser',
    device: 'Fake',
    calls,
    screen: elements,
    elements: typeof elements === 'function' ? elements : async () => driver.screen,
    screenshot: async () => Buffer.from('\x89PNG\r\n\x1a\nfake', 'latin1'),
    tap: async (x, y) => void calls.push(['tap', x, y]),
    doubleTap: async (x, y) => void calls.push(['doubleTap', x, y]),
    zoom: async (direction, on) => void calls.push(['zoom', direction, on]),
    longPress: async (x, y) => void calls.push(['longPress', x, y]),
    type: async (text) => {
      calls.push(['type', text]);
      onType(driver, text);
    },
    back: async () => void calls.push(['back']),
    ...overrides,
  };
  return driver;
}

export const box = (text, extra = {}) => ({ text, id: '', role: 'button', x: 0, y: 0, width: 100, height: 20, ...extra });
