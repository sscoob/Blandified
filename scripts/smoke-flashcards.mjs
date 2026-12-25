import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

export async function smokeFlashcards(cdp, navigate, captureShot) {
  await navigate('#/play/oceania/flashcards');
  const readReviews = `Object.values(JSON.parse(localStorage.getItem('atlas-geo-state-v1') || '{}').countries || {})
    .reduce((sum, item) => sum + item.wrong, 0)`;
  const before = await cdp.eval(readReviews);
  assert.equal(await cdp.eval("document.querySelector('[role=progressbar]').getAttribute('aria-valuenow')"), '0');
  assert.equal(await cdp.eval("document.querySelectorAll('.flashcard-back svg[aria-label]').length"), 0);
  await cdp.eval(`(() => {
    const button = [...document.querySelectorAll('footer button')].find(b => b.textContent.includes('Still learning'));
    button.click();
    button.click();
    document.querySelector('header button[aria-pressed=false]').click();
    document.querySelector('button[aria-label=Back]').click();
  })()`);
  await delay(400);
  assert.equal(await cdp.eval(readReviews), before + 1, 'Leaving during the Atlas exit animation must save exactly one rating');

  await navigate('#/play/oceania/flashcards');
  const flag = "document.querySelector('main img').src";
  const saved = "JSON.parse(localStorage.getItem('atlas-geo-state-v1'))";
  const undo = 'document.querySelector(\'[aria-label="Undo last rating"]\').click()';
  const original = await cdp.eval(flag);
  const countries = await cdp.eval(saved + '.countries');
  await cdp.eval("document.querySelector('footer button').click()");
  await delay(500);
  await captureShot('flashcard-undo.png');
  // Test keyboard 'u' undo + global Space flip on Atlas Flashcards
  await cdp.eval(`(() => {
    document.body.focus();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', bubbles: true, cancelable: true }));
  })()`);
  await delay(150);
  assert.equal(await cdp.eval(flag), original);
  assert.equal(await cdp.eval("document.querySelector('[role=progressbar]').ariaValueNow"), '0');
  assert.deepEqual(await cdp.eval(saved + '.countries'), countries);
  await cdp.eval(`(() => {
    document.body.focus();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
  })()`);
  await delay(120);
  assert.equal(await cdp.eval("Boolean(document.querySelector('.flashcard-inner.is-flipped'))"), true, 'Global Space did not flip Atlas flashcard');
  await cdp.eval(`(() => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
  })()`);
  await delay(120);
  const retryResult = await cdp.eval(`(async () => {
    const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const progress = () => document.querySelector('[role=progressbar]');
    const count = Number(progress().getAttribute('aria-valuemax'));
    const firstFlag = document.querySelector('main img').getAttribute('src');
    for (let i = 0; i < count; i++) {
      const prior = progress().getAttribute('aria-valuenow');
      document.querySelectorAll('footer button')[i === 0 ? 0 : 1].click();
      const deadline = performance.now() + 2000;
      while (progress()?.getAttribute('aria-valuenow') === prior && performance.now() < deadline) await nextFrame();
      if (progress()?.getAttribute('aria-valuenow') === prior) return 'rating did not advance';
    }
    const retry = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Review 1 again');
    if (!retry) return 'missing missed-card review';
    retry.click();
    await nextFrame();
    if (progress()?.getAttribute('aria-valuemax') !== '1' || document.querySelector('main img')?.getAttribute('src') !== firstFlag) {
      return 'incorrect review deck';
    }
    // Rate the final card in the 1-card review deck, then verify Undo works from Deck Complete.
    document.querySelectorAll('footer button')[1].click();
    const doneDeadline = performance.now() + 2000;
    while (!document.querySelector('[aria-label="Undo last rating"]') && performance.now() < doneDeadline) await nextFrame();
    const finalUndo = document.querySelector('[aria-label="Undo last rating"]');
    if (!finalUndo) return 'missing undo on final card completion screen';
    finalUndo.click();
    await nextFrame();
    return progress()?.getAttribute('aria-valuenow') === '0' && document.querySelector('main img')?.getAttribute('src') === firstFlag
      ? 'ok' : 'final-card undo did not restore card';
  })()`);
  assert.equal(retryResult, 'ok');

  await navigate('#/g/cars/level-1/flashcards');
  const items = await cdp.eval(saved + '.games.cars.items');
  const front = "document.querySelector('[data-flashcard-flipped]').innerHTML";
  const originalFront = await cdp.eval(front);
  await cdp.eval("document.querySelector('[aria-label=\"Reveal answer\"]').click()");
  const center = await cdp.eval(`(() => {
    const card = document.querySelector('[data-flashcard-flipped=true]');
    const rect = card.getBoundingClientRect();
    return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height * .75) };
  })()`);
  const swipe = async (end) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] });
    for (let step = 1; step <= 4; step++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x: center.x - step * 27, y: center.y }],
      });
    }
    await delay(65);
    assert.equal(await cdp.eval(`document.querySelector('[data-swipe="learn"] [data-hint="learn"]')?.offsetHeight > 0`), true);
    if (end === 'touchCancel') await captureShot('cars-swipe-light.png');
    await cdp.send('Input.dispatchTouchEvent', { type: end, touchPoints: [] });
  };
  await swipe('touchCancel');
  await delay(60);
  assert.equal(await cdp.eval("document.querySelector('[data-swipe]').dataset.swipe"), '');
  assert.equal(await cdp.eval("document.querySelector('[role=progressbar]').getAttribute('aria-valuenow')"), '0');
  await swipe('touchEnd');
  await delay(120);
  assert.equal(await cdp.eval("document.querySelector('[role=progressbar]').getAttribute('aria-valuenow')"), '1');
  assert.equal(await cdp.eval("document.querySelector('[data-flashcard-flipped]').dataset.flashcardFlipped"), 'false');
  await cdp.eval(undo);
  await delay(150);
  assert.equal(await cdp.eval("document.querySelector('[role=progressbar]').ariaValueNow"), '0');
  assert.equal(await cdp.eval(front), originalFront);
  assert.deepEqual(await cdp.eval(saved + '.games.cars.items'), items);
  // Complete Cars flashcards to verify unified Deck Complete stat card + keyboard undo on completion
  const reachedComplete = await cdp.eval(`(async () => {
    const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const total = Number(document.querySelector('[role=progressbar]').getAttribute('aria-valuemax'));
    for (let i = 0; i < total; i++) {
      document.querySelector('[aria-label="Reveal answer"]').click();
      await nextFrame();
      const btns = [...document.querySelectorAll('button')];
      btns.find(b => b.textContent.trim() === (i === 0 ? 'Still learning' : 'Got it')).click();
      await nextFrame();
    }
    const card = document.querySelector('[data-deck-complete]');
    return card && card.textContent.includes('Got it') && card.textContent.includes('Still learning') ? total : 0;
  })()`);
  assert.ok(reachedComplete > 0, 'Missing unified Deck Complete stat card on GameFlashcardsView');
  await captureShot('game-flashcards-complete.png');
  const gameUndoOk = await cdp.eval(`(async () => {
    const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true, cancelable: true }));
    await nextFrame();
    return document.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow') === String(${reachedComplete} - 1);
  })()`);
  assert.equal(gameUndoOk, true, 'keyboard undo from game deck complete failed');
  console.log('SMOKE PASS: Flashcard rating survival, missed-card review, reviewed counts, keyboard shortcuts, and cancelled/committed touch swipes');
}
