/** How long Chromium gets to answer a touch once another page is there, in milliseconds. */
const PAGE_CHANGES = 1_000;

/**
 * A finger on this page in Chromium, through a session of its own. A touch that is on its way while another page takes the place of this one
 * sometimes never gets an answer. Then `isLost`, and the finger has nothing left to do here.
 */
export function fingerOn(page, session) {
  const finger = { isLost: false };
  let leave;
  const left = new Promise((resolve) => { leave = resolve; });
  const onMove = (frame) => frame === page.mainFrame() && leave();
  page.on('framenavigated', onMove);
  finger.send = async (touch) => {
    if (finger.isLost) return;
    let timer;
    let isOver = false;
    const lost = left.then(() => new Promise((resolve) => {
      if (isOver) return;
      timer = setTimeout(() => {
        finger.isLost = true;
        resolve();
      }, PAGE_CHANGES);
    }));
    const sent = session.send('Input.dispatchTouchEvent', touch);
    sent.catch(() => {}); // the answer can still come once the session is over
    try {
      await Promise.race([sent, lost]);
    } finally {
      isOver = true;
      clearTimeout(timer);
    }
  };
  finger.leave = async () => {
    page.off('framenavigated', onMove);
    await session.detach().catch((err) => { if (!finger.isLost) throw err; });
  };
  return finger;
}
