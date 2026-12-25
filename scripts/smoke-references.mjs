const scenarios = [
  ['#/play/all/atlas', 'Tokyo', 'Japan'],
  ['#/g/elements/all/reference', 'Aluminum', 'Aluminium'],
  ['#/g/monuments/all/reference', 'Paris', 'Eiffel Tower'],
  ['#/g/cars/all/reference', 'Chevy', 'Chevrolet'],
];

async function exerciseReference(query, result, route) {
  const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const check = (condition, cause) => { if (!condition) throw new Error(cause); };
  const button = (text, scope = document) =>
    [...scope.querySelectorAll('button')].find((el) => el.textContent.trim() === text);
  const filterButton = (prefix, scope = document) =>
    [...scope.querySelectorAll('button[aria-pressed]')].find((el) => el.textContent.trim().startsWith(prefix));
  const input = document.querySelector('form[role="search"] input');
  check(input?.type === 'search' && input.enterKeyHint === 'search', 'Missing keyboard search field');
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = getComputedStyle(input).font;
  check(measure.measureText(input.placeholder).width <= input.clientWidth, 'Search placeholder clipped');
  const type = async (value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await frame();
  };
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }));
  check(document.activeElement === input, 'Slash did not focus search');
  await type(query);
  const random = document.querySelector('[aria-label="Surprise me"]');
  check(random?.offsetWidth >= 44 && random.offsetHeight >= 44, 'Missing shuffle target');
  random.click();
  await frame();
  const sheet = document.querySelector('[role="dialog"]');
  check(sheet && (route.includes('monuments') || sheet.ariaLabel === result), 'Shuffle ignored filtered results');
  if (route.includes('monuments')) {
    check(getComputedStyle(sheet.querySelector('img')).objectFit === 'contain', 'Monument detail crops portrait photos');
  }
  check(['Unseen', 'Mastered', 'Weak spot'].includes(sheet.querySelector('[data-mastery]')?.textContent), 'Missing mastery');
  check(/^\d+ \/ \d+$/.test(sheet.querySelector('nav [role=status]')?.textContent), 'Missing pager');
  sheet.querySelector('[aria-label="Close"]').click();
  await frame();
  check([...document.querySelectorAll('button')].some((el) => el.textContent.includes(result)), 'Missing result for ' + query);
  const count = document.querySelector('[role="status"]')?.textContent ?? '';
  check(/^[1-9]\d* of \d+/.test(count.trim()), 'Missing filtered result count');
  if (route.includes('elements')) {
    await type('S');
    check(document.querySelector('main li button')?.textContent.includes('Sulfur'), 'Exact symbol must come first');
  }
  input.focus();
  input.form.requestSubmit();
  check(document.activeElement !== input && input.value === (route.includes('elements') ? 'S' : query), 'Submit lost the query or retained keyboard focus');
  const clear = document.querySelector('button[aria-label="Clear search"]');
  check(clear.getBoundingClientRect().height >= 44, 'Clear button touch target too small');
  clear.click();
  await frame();
  check(input.value === '' && document.activeElement === input, 'Clearing search must restore input focus');
  // Escape clears non-empty query while keeping focus; second Escape blurs empty input.
  await type(query);
  input.focus();
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await frame();
  check(input.value === '' && document.activeElement === input, 'Escape did not clear search query');
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await frame();
  check(document.activeElement !== input, 'Second Escape did not blur empty search input');
  if (route.includes('elements')) {
    button('List').click();
    await frame();
    const rows = document.querySelectorAll('main li button');
    check(rows.length === 118 && rows[0].getBoundingClientRect().height >= 44, 'Expected 118 finger-sized list rows');
    rows[0].click();
    await frame();
    const dialog = document.querySelector('[role="dialog"]');
    check(dialog?.ariaLabel === 'Hydrogen', 'Wrong first list detail');
    const arrow = async key => {
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await frame();
    };
    await arrow('ArrowRight');
    check(dialog.ariaLabel === 'Helium' && dialog.querySelector('nav [role=status]').textContent === '2 / 118', 'ArrowRight did not page');
    await arrow('ArrowLeft');
    check(dialog.ariaLabel === 'Hydrogen', 'ArrowLeft did not page back');
    check(button('Previous', dialog)?.disabled, 'Previous should stop at the first result');
    button('Next', dialog).click();
    await frame();
    check(dialog.ariaLabel === 'Helium', 'Next skipped the neighboring element');
    button('Previous', dialog).click();
    await frame();
    check(dialog.ariaLabel === 'Hydrogen', 'Previous lost result order');
    const touch = (type, x, y) => {
      const body = dialog.querySelector('[data-sheet-body]');
      const point = new Touch({ identifier: 1, target: body, clientX: x, clientY: y });
      body.dispatchEvent(new TouchEvent(type, {
        bubbles: true, cancelable: true,
        touches: type === 'touchend' ? [] : [point],
        changedTouches: [point],
      }));
    };
    touch('touchstart', 260, 320); touch('touchend', 110, 325);
    await frame();
    check(dialog.ariaLabel === 'Helium', 'Swipe left on detail sheet did not open Next');
    touch('touchstart', 200, 380); touch('touchend', 205, 220);
    await frame();
    check(dialog.ariaLabel === 'Helium', 'Vertical scroll on detail sheet should not page');
    touch('touchstart', 110, 320); touch('touchend', 260, 325);
    await frame();
    check(dialog.ariaLabel === 'Hydrogen', 'Swipe right on detail sheet did not open Previous');
    dialog.querySelector('[aria-label="Close"]').click();
    await frame();
    const category = document.querySelector('[aria-label="Element category"]');
    category.value = 'noble-gas';
    category.dispatchEvent(new Event('change', { bubbles: true }));
    await frame();
    const gases = [...document.querySelectorAll('main li button')];
    check(gases.length > 1 && gases[0].textContent.includes('Helium') && !gases.some(el => el.textContent.includes('Hydrogen')), 'Category did not filter list');
    const pillNums = ['Mastered', 'Weak', 'Unseen'].map(prefix => {
      const m = filterButton(prefix)?.textContent.match(/\((\d+)\)/);
      return m ? Number(m[1]) : 0;
    });
    check(pillNums.reduce((a, b) => a + b, 0) <= gases.length + 1 && Math.max(...pillNums) <= gases.length, 'Category filter counts leaked elements outside category: ' + JSON.stringify(pillNums));
    filterButton('Mastered').click();
    await type('zzzzzz');
    button('Reset filters').click();
    await frame();
    check(input.value === '' && !category.value && document.querySelector('[data-periodic-table]'), 'Category reset failed');
    button('List').click();
    await frame();
    button('Table').click();
    await frame();
    check(document.querySelector('[data-periodic-table]'), 'Table view did not return');
    const nobleChip = document.querySelector('[data-legend-category="noble-gas"]');
    check(nobleChip, 'Missing tappable Periodic Table category legend chip');
    nobleChip.click();
    await frame();
    check(category.value === 'noble-gas' && [...document.querySelectorAll('main li button')].some(el => el.textContent.includes('Helium')), 'Legend chip did not filter to noble gases');
    category.value = '';
    category.dispatchEvent(new Event('change', { bubbles: true }));
    await frame();
    check(document.querySelector('[data-periodic-table]'), 'Clearing category did not restore Periodic Table');
  }
  if (route.includes('/atlas') || route.includes('monuments') || route.includes('cars')) {
    const groupSelect = document.querySelector('select[aria-label^="Filter by "]');
    check(groupSelect, 'Missing secondary category filter dropdown on ' + route);
    const targetValue = route.includes('cars') ? 'Truck' : 'Europe';
    groupSelect.value = targetValue;
    groupSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await frame();
    const filteredText = document.querySelector('[role="status"]')?.textContent ?? '';
    const m = filteredText.match(/^(\d+) of (\d+)/);
    check(m && Number(m[1]) > 0 && Number(m[1]) < Number(m[2]), 'Secondary dropdown did not narrow list on ' + route + ': ' + filteredText);
    if (route.includes('/atlas')) {
      // L-032: horizontal touch drag on the interactive MapView inside Atlas DetailSheet must NOT flip countries.
      const firstRow = document.querySelector('.surface-static button');
      firstRow.click();
      await frame();
      const dlg = document.querySelector('[role="dialog"]');
      const initialCountry = dlg?.ariaLabel;
      const mapSvg = dlg?.querySelector('svg[aria-label$=" vector map"]');
      check(initialCountry && mapSvg, 'Atlas detail sheet missing interactive map');
      const mapSwipe = (type, x, y) => {
        const pt = new Touch({ identifier: 7, target: mapSvg, clientX: x, clientY: y });
        mapSvg.dispatchEvent(new TouchEvent(type, {
          bubbles: true, cancelable: true,
          touches: type === 'touchend' ? [] : [pt],
          changedTouches: [pt],
        }));
      };
      mapSwipe('touchstart', 260, 360); mapSwipe('touchend', 100, 360);
      await frame();
      check(dlg.ariaLabel === initialCountry, 'Map swipe inside Atlas DetailSheet hijacked pan and paged away from ' + initialCountry);
      dlg.querySelector('[aria-label="Close"]').click();
      await frame();
    }
    const masteredBtn = filterButton('Mastered');
    check(masteredBtn, 'Missing Mastered filter pill on ' + route);
    masteredBtn.click();
    await type('zzzzzz');
    const resetBtn = button('Reset filters');
    check(resetBtn, 'Missing Reset filters button on ' + route);
    resetBtn.click();
    await frame();
    check(input.value === '' && groupSelect.value === '' && filterButton('All')?.getAttribute('aria-pressed') === 'true', 'Must reset query, dropdown and progress filter on ' + route);
  }
  if (route.includes('elements')) {
    await type('zzzzzz');
    const resetBtn = button('Reset filters');
    check(resetBtn, 'Missing Reset filters button on Elements empty search');
    resetBtn.click();
    await frame();
    check(input.value === '' && document.querySelector('[data-periodic-table]'), 'Elements Reset filters did not return to table');
  }
}

export async function checkReferenceTools(cdp, navigate) {
  for (const [route, query, result] of scenarios) {
    await navigate(route);
    const args = [query, result, route].map((arg) => JSON.stringify(arg)).join(',');
    try {
      await cdp.eval(`(${exerciseReference})(${args})`);
    } catch (error) {
      throw new Error(`Reference tools failed on ${route}: ${error.message}`, { cause: error });
    }
  }
  console.log('SMOKE PASS: Four mobile search forms, element aliases and list browsing, city search, detail navigation and Atlas filter reset');
}
