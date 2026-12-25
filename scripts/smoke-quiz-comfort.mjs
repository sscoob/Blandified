// Runs in the page through the existing phone-width smoke harness.
async function exerciseRound(game, blitz) {
  const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (test, label) => {
    const timeout = performance.now() + 3000;
    while (!test()) {
      if (performance.now() >= timeout) throw new Error(typeof label === 'function' ? label() : label);
      await wait(25);
    }
  };
  const button = (text) => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === text);
  const paused = () => document.querySelector('dialog[open][aria-labelledby="round-paused-title"]');
  const card = (correct) => {
    if (game) return document.querySelector(correct ? '[data-choice][data-correct]' : '[data-choice]:not([data-correct])');
    const flag = document.querySelector('main img')?.getAttribute('src')?.split('/').pop()?.split('.')[0];
    return [...document.querySelectorAll('[data-choice-code]')].find(b => (b.dataset.choiceCode === flag) === correct);
  };
  const time = () => Number(document.querySelector('[data-quiz-time]').dataset.quizTime);

  if (blitz) {
    card(false).click();
    await until(() => card(false)?.disabled, 'Wrong answer did not lock');
    document.querySelector('[aria-label="Pause round"]').click();
    await until(paused, 'Pause button did not open the round break');
    const pauseDetails = paused().querySelector('p')?.textContent ?? '';
    if (!pauseDetails.includes('·') || pauseDetails.includes('?')) {
      throw new Error('Pause dialog separator corrupted: ' + pauseDetails);
    }
    const before = time();
    await wait(1500);
    if (before !== time() || !card(false)?.disabled) throw new Error('Manual pause lost time or skipped feedback');
    paused().click();
    await until(() => !paused() && !card(false)?.disabled, 'Feedback failed to resume after backdrop tap');
    const descriptor = Object.getOwnPropertyDescriptor(document, 'hidden');
    try {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      await until(paused, 'Backgrounding did not pause the round');
    } finally {
      if (descriptor) Object.defineProperty(document, 'hidden', descriptor);
      else delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    }
    const backgroundTime = time();
    await wait(1200);
    if (!paused() || time() !== backgroundTime) throw new Error('Returning to the app spent Blitz time before Resume');
    button('Resume round').click();
    await until(() => time() < backgroundTime, 'Blitz timer did not resume');
    // Keyboard 'p' pauses the active round cleanly.
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true, cancelable: true }));
    await until(paused, 'Keyboard P did not pause the active round');
    button('Resume round').click();
    await until(() => !paused(), 'Resume round did not close keyboard-triggered pause');
    return;
  }

  for (let i = 0; i < 3; i++) {
    await until(() => card(false) && !card(false).disabled, 'Missing wrong choice');
    card(false).click();
    await until(() => document.querySelector('[aria-label="Continue to next question"]'), 'Missing reveal');
    document.querySelector('[aria-label="Continue to next question"]').click();
  }
  const practice = () => [...document.querySelectorAll('button')].find(b => /Practice.*missed/i.test(b.textContent));
  await until(practice, 'Missing practice action');
  if (document.documentElement.scrollHeight > innerHeight || document.querySelector('[data-share-result]').getBoundingClientRect().bottom > innerHeight) {
    throw new Error('Quiz summary overflow');
  }
  if (!document.querySelector('[data-quiz-summary] [data-quiz-result]')?.innerText.includes('0%')) {
    throw new Error('Wrong accuracy on summary');
  }
  if (document.querySelector('[data-quiz-result]').textContent.includes('?')) throw new Error('Corrupted summary subtitle');
  // Tap the first missed item on the summary to verify detail inspection + paging
  const missedButtons = [...document.querySelectorAll('section button')].filter(b => b.closest('section')?.querySelector('h3')?.textContent?.includes('Missed'));
  if (missedButtons.length < 2) throw new Error('Expected tappable missed item buttons on summary');
  missedButtons[0].click();
  await until(() => document.querySelector('[role="dialog"]'), 'Tapping a missed item did not open DetailSheet');
  const detailDialog = document.querySelector('[role="dialog"]');
  if (!detailDialog.querySelector('[data-mastery="Weak spot"]')) throw new Error('Missing weak status on missed item');
  const firstTitle = detailDialog.getAttribute('aria-label');
  const nextBtn = [...detailDialog.querySelectorAll('button')].find(b => b.textContent.trim() === 'Next');
  if (!nextBtn || nextBtn.disabled) throw new Error('Expected Next button in missed-item DetailSheet');
  nextBtn.click();
  await until(() => document.querySelector('[role="dialog"]')?.getAttribute('aria-label') !== firstTitle, 'Next did not advance missed-item DetailSheet');
  document.querySelector('[role="dialog"] [aria-label="Close"]').click();
  await until(() => !document.querySelector('[role="dialog"]'), 'Missed-item DetailSheet did not close');
  const modeRecord = () => {
    const data = JSON.parse(localStorage.getItem('atlas-geo-state-v1'));
    return game ? data.games.cars.modes['level-1:names'] : data.modes['level-1:four-countries'];
  };
  const previous = JSON.stringify(modeRecord());
  if (!previous) throw new Error('Full round did not record its result');
  practice().click();
  for (let i = 0; i < 3; i++) {
    await until(() => card(true) && !card(true).disabled, 'Missing practice choice');
    card(true).click();
    await until(() => !card(true) || card(true).disabled, 'Practice choice did not lock');
  }
  await until(
    () => document.querySelector('h2')?.textContent?.trim() === 'Practice complete',
    () => `Missed drill did not reach Practice complete (game=${game}, h2=${JSON.stringify(document.querySelector('h2')?.textContent)}, counter=${JSON.stringify(document.querySelector('[aria-label="Pause round"]')?.textContent)}, paused=${Boolean(paused())})`,
  );
  if (JSON.stringify(modeRecord()) !== previous) throw new Error('Practice changed full-pack records');
  const summaryHiddenDesc = Object.getOwnPropertyDescriptor(document, 'hidden');
  try {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  } finally {
    if (summaryHiddenDesc) Object.defineProperty(document, 'hidden', summaryHiddenDesc);
    else delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  }
  const replay = [...document.querySelectorAll('button')].find(b => /^play again$/i.test(b.textContent.trim()));
  replay.click();
  await until(() => card(true) && !card(true).disabled, 'Play again did not restart the original pack');
  if (paused()) throw new Error('Backgrounding on summary carried a stale pause dialog into the next round');
  const counter = document.querySelector('[aria-label="Pause round"]').textContent;
  if (!/^1\s*\/\s*(\d+)/.test(counter) || Number(counter.split('/')[1].trim()) <= 3) {
    throw new Error('Full replay still used the short missed drill');
  }
}

export async function checkQuizComfort(cdp, navigate) {
  for (const [hash, game, blitz] of [
    ['#/play/level-1/blitz-countries', false, true],
    ['#/g/cars/level-1/blitz', true, true],
    ['#/play/level-1/four-countries', false, false],
    ['#/g/cars/level-1/names', true, false],
  ]) {
    await navigate(hash);
    await cdp.eval(`(${exerciseRound.toString()})(${game}, ${blitz})`);
  }
  console.log('SMOKE PASS: Quiz pause, interrupted feedback, backgrounding, practice stats and full-pack replay');
}
