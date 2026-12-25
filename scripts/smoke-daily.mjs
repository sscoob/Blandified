// Runs in the isolated phone-width Chrome profile.
async function playDaily(practice) {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const buttons = () => [...document.querySelectorAll('[data-choice]')];
  const key = key => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const button = text => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === text);
  const read = () => JSON.parse(localStorage.getItem('atlas-geo-state-v1'));
  const order = [];
  const games = new Set();
  for (let i = 0; i < 10; i++) {
    const stage = document.querySelector('[data-daily-quiz]');
    const choices = buttons();
    const counter = document.querySelector('[data-quiz-counter]')?.textContent;
    if (!stage || choices.length !== 4 || !counter?.endsWith(`${i + 1}/10`) || practice !== counter.includes('Practice')) {
      throw new Error('Daily question missing or out of sequence: ' + counter);
    }
    const game = stage.dataset.dailyQuiz;
    const image = stage.querySelector('main img');
    if (image) await image.decode();
    games.add(game);
    const slots = choices.map(b => b.dataset.choice).join(',');
    const answer = choices.find(b => b.dataset.correct);
    order.push([game, answer.dataset.choice, slots]);
    if (stage.clientHeight !== innerHeight || document.documentElement.scrollHeight > innerHeight ||
        stage.scrollHeight > innerHeight || choices.some(b => b.getBoundingClientRect().bottom > innerHeight || b.scrollWidth > b.clientWidth)) {
      throw new Error('Daily overflow: ' + game);
    }
    const correct = practice || i % 2 === 1;
    const pick = correct ? answer : choices.find(b => !b.dataset.correct);
    if (i % 3 === 0) key(String(choices.indexOf(pick) + 1));
    else pick.click();
    await wait(50);
    if (stage.querySelector('[role="progressbar"]')?.ariaValueNow !== String(i + 1) ||
        !answer.disabled || !answer.className.includes('success-soft') || (!correct && !pick.className.includes('error-soft')) ||
        buttons().map(b => b.dataset.choice).join(',') !== slots) throw new Error('Daily feedback or slot order failed');
    if (!correct) {
      const data = read();
      const items = game === 'atlas' ? data.countries : data.games[game]?.items;
      if (!items?.[answer.dataset.choice]?.weakWeight) throw new Error('Daily miss did not reach Weak Spots');
    }
    if (!practice && i === 0) {
      document.querySelector('[aria-label="Pause round"]').click();
      await wait(1500);
      if (!document.querySelector('dialog[open]') || !answer.isConnected || !answer.disabled) throw new Error('Pause lost feedback');
      button('Resume round').click();
      await wait(50);
    }
    if (i < 2) {
      const advance = stage.querySelector('main [role="status"] button');
      advance.click();
      advance.click();
    } else key(i % 2 ? 'Enter' : ' ');
    await wait(70);
  }
  const summary = document.querySelector('[data-quiz-summary]');
  if (games.size !== 4 || !summary?.innerText.includes(practice ? '10/10' : '5/10') || !summary.querySelector('[data-share-result]')) {
    throw new Error('Daily summary missing or incorrect');
  }
  if (summary.querySelector('[data-quiz-result]').textContent.includes('?')) throw new Error('Corrupted Daily subtitle');
  if (!summary.innerText.includes('Best streak') || summary.scrollHeight > innerHeight) throw new Error('Daily streak or summary overflow');
  if (!summary.querySelector('[data-quiz-result] .accuracy-ring') || (practice && !summary.querySelector('.animate-star-pop'))) {
    throw new Error('Missing Daily accuracy ring or perfect score star');
  }
  const daily = read().daily;
  if (daily?.streak !== 1 || daily.completedDates.length !== 1 || daily.today?.score !== 5) throw new Error('Daily score or streak changed');
  if (!practice) {
    let shared;
    Object.defineProperty(navigator, 'share', { configurable: true, value: async ({ text }) => { shared = text; } });
    try {
      summary.querySelector('[data-share-result]').click();
      if (shared !== `Blandified · Daily ${daily.today.date}\n5/10 correct · 50%`) throw new Error('Invalid daily share text');
    } finally {
      delete navigator.share;
    }
    const misses = [...summary.querySelectorAll('section button')];
    if (misses.length !== 5) throw new Error('Expected five daily misses');
    misses[0].click();
    await wait(100);
    const dialog = document.querySelector('[role="dialog"]');
    if (!dialog?.querySelector('[data-mastery="Weak spot"]') || dialog.querySelector('nav [role=status]')?.textContent !== '1 / 5') {
      throw new Error('Daily detail missing live mastery or pager');
    }
    const first = dialog?.ariaLabel;
    if (!first || !misses[0].textContent.includes(first)) throw new Error('Wrong daily detail');
    button('Next').click();
    await wait(100);
    if (!misses[1].textContent.includes(dialog.ariaLabel) || dialog.ariaLabel === first) throw new Error('Daily detail paging failed');
    dialog.querySelector('[aria-label="Close"]').click();
    await wait(100);
  }
  return order;
}

export async function smokeDaily(cdp, captureShot, sleep) {
  const checkWeek = async (done) => {
    const ok = await cdp.eval(`(() => {
      const card = document.querySelector('[data-daily-card]');
      const days = [...card.querySelectorAll('[data-day]')];
      return days.length === 7 && new Set(days.map(day => day.dataset.day)).size === 7 &&
        days.every(day => day.offsetHeight > 0 && day.offsetTop === days[0].offsetTop) &&
        days.at(-1).dataset.filled === '${done}' && card.dataset.completed === '${done}' && card.scrollWidth <= card.clientWidth;
    })()`);
    if (!ok) throw new Error('Daily week strip is missing, clipped or stale');
  };
  await checkWeek(false);
  await cdp.eval(`document.querySelector('[data-daily-card]').click()`);
  await sleep(550);
  if (!(await cdp.eval(`location.hash === '#/daily' && !!document.querySelector('[data-daily-quiz]')`))) {
    throw new Error('Home did not open Daily Challenge');
  }
  await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await cdp.send('Page.reload');
  await sleep(950);
  if (!(await cdp.eval(`!navigator.onLine && !!document.querySelector('[data-daily-quiz]')`))) {
    throw new Error('Daily Challenge did not cold-start offline');
  }
  await captureShot('daily-challenge.png');
  const first = await cdp.eval(`(${playDaily})(false)`);
  await captureShot('daily-summary.png');
  // Practice N missed drill from Daily Summary (keeps official score & streak intact)
  await cdp.eval(`(async () => {
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Practice 5 missed');
    if (!btn) throw new Error('Missing Practice 5 missed button on Daily summary');
    btn.click();
    await wait(120);
    let sawStreak = false;
    for (let i = 0; i < 5; i++) {
      const stage = document.querySelector('[data-daily-quiz]');
      const counter = document.querySelector('[data-quiz-counter]')?.textContent;
      if (!stage || counter !== 'Practice · ' + (i + 1) + '/5') {
        throw new Error('Daily missed drill out of sequence: ' + counter);
      }
      if (stage.scrollHeight > innerHeight || document.documentElement.scrollHeight > innerHeight) {
        throw new Error('Daily missed drill overflowed 100dvh');
      }
      if (i >= 2 && document.querySelector('header .animate-streak-pop')) sawStreak = true;
      stage.querySelector('[data-correct]').click();
      await wait(45);
      stage.querySelector('main [role="status"] button').click();
      await wait(70);
    }
    if (!sawStreak) throw new Error('Daily streak flame badge did not appear on streak >= 2');
    const summary = document.querySelector('[data-quiz-summary]');
    const daily = JSON.parse(localStorage.getItem('atlas-geo-state-v1')).daily;
    if (!summary?.innerText.includes('5/5') || daily?.today?.score !== 5 || daily?.streak !== 1) {
      throw new Error('Daily missed drill corrupted official score or streak');
    }
  })()`);
  await cdp.eval(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Replay').click()`);
  await sleep(300);
  const replay = await cdp.eval(`(${playDaily})(true)`);
  if (JSON.stringify(first) !== JSON.stringify(replay)) throw new Error('Daily changed on replay');
  await cdp.eval(`document.querySelector('[aria-label="Back to Blandified"]').click()`);
  await sleep(350);
  await cdp.send('Page.reload');
  await sleep(950);
  if (!(await cdp.eval(`document.querySelector('[data-daily-card]')?.textContent.includes('Completed today · 5/10 · 1-day streak')`))) {
    throw new Error('Daily completion lost across reload');
  }
  if (!(await cdp.eval("document.body.innerText.includes('Weak Spots (') && !!document.querySelector('[data-game-card] [data-weak-count]')"))) {
    throw new Error('Missing Weak Spots shortcut or badge');
  }
  if (await cdp.eval("[...document.querySelectorAll('[data-game-card] h2')].some(h => h.scrollWidth > h.clientWidth)")) {
    throw new Error('Weak counts clipped a game title');
  }
  await checkWeek(true);
  await captureShot('daily-completed.png');
  await cdp.eval("[...document.querySelectorAll('button')].find(b => b.textContent.includes('Weak Spots (')).click()");
  await sleep(450);
  if (!await cdp.eval("location.hash.endsWith('/weak-spots') && !!document.querySelector('header')")) {
    throw new Error('Weak Spots shortcut did not open a review pack');
  }
  await cdp.eval("location.hash = '#/'");
  await sleep(350);
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  console.log('SMOKE PASS: Offline Daily 100dvh, all games, pause, keyboard, feedback, Weak Spots, details, share, replay and reload');

  await cdp.eval(`(async () => {
    const click = text => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === text).click();
    const frame = () => new Promise(resolve => setTimeout(resolve, 100));
    document.querySelector('[aria-label="Open Settings"]').click();
    await frame();
    click('Reset All Progress');
    await frame();
    const controls = [...document.querySelectorAll('[aria-describedby="reset-warning"]')];
    if (controls.length !== 2 || controls.some(b => b.offsetHeight < 44) || document.activeElement !== controls[0]) {
      throw new Error('Reset needs 44px targets and initial focus on Cancel');
    }
    click('Confirm Reset');
    await frame();
    document.querySelector('[aria-label="Close Settings"]').click();
    await frame();
    if (JSON.parse(localStorage.getItem('atlas-geo-state-v1')).daily ||
        !document.querySelector('[data-daily-card]').textContent.includes('10 questions across all 4 games')) {
      throw new Error('Reset retained Daily Challenge progress');
    }
  })()`);
  console.log('SMOKE PASS: Reset confirmation focus, touch targets and cleared daily history');
}
