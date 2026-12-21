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
  if (route.includes('elements')) {
    button('List').click();
    await frame();
    const rows = document.querySelectorAll('main li button');
    check(rows.length === 118 && rows[0].getBoundingClientRect().height >= 44, 'Expected 118 finger-sized list rows');
    rows[0].click();
    await frame();
    const dialog = document.querySelector('[role="dialog"]');
    check(dialog?.ariaLabel === 'Hydrogen', 'Wrong first list detail');
    check(button('Previous', dialog)?.disabled, 'Previous should stop at the first result');
    button('Next', dialog).click();
    await frame();
    check(dialog.ariaLabel === 'Helium', 'Next skipped the neighboring element');
    button('Previous', dialog).click();
    await frame();
    check(dialog.ariaLabel === 'Hydrogen', 'Previous lost result order');
    dialog.querySelector('[aria-label="Close"]').click();
    await frame();
    button('Table').click();
    await frame();
    check(document.querySelector('[data-periodic-table]'), 'Table view did not return');
  }
  if (route.includes('/atlas') || route.includes('monuments') || route.includes('cars')) {
    const masteredBtn = filterButton('Mastered');
    check(masteredBtn, 'Missing Mastered filter pill on ' + route);
    masteredBtn.click();
    await type('zzzzzz');
    const resetBtn = button('Reset filters');
    check(resetBtn, 'Missing Reset filters button on ' + route);
    resetBtn.click();
    await frame();
    check(input.value === '' && filterButton('All')?.getAttribute('aria-pressed') === 'true', 'Must reset query and progress filter on ' + route);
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
