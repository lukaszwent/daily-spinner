import { expect, test } from '@playwright/test';

test('creates room, switches modes, spins with reduced motion, and undoes result', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#/');

  await page.getByTestId('create-team-name-input').fill('Playwright Squad');
  await page
    .getByTestId('create-initial-members-input')
    .fill('Ania, Bartek, Celina');
  await page.getByTestId('create-room-btn').click();

  await expect(page.getByTestId('room-team-name')).toHaveText(
    'Playwright Squad',
  );
  await expect(page).toHaveURL(/#\/room\/[A-Za-z0-9_-]{10,}/);

  // Verify clickable buttons render with cursor: pointer in real browser CSS
  await expect(page.getByTestId('spin-button')).toHaveCSS('cursor', 'pointer');
  await expect(page.getByTestId('mode-switcher-trigger')).toHaveCSS(
    'cursor',
    'pointer',
  );

  // Verify Fullscreen Arena modal open/close (and no +/- zoom controls)
  await expect(page.getByTestId('arena-zoom-in')).toHaveCount(0);
  await page.getByTestId('arena-fullscreen-toggle').click();
  await expect(page.getByTestId('arena-fullscreen-modal')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('arena-fullscreen-modal')).toBeHidden();

  // Switch between all 3 modes with universal non-CS names
  await page.getByTestId('mode-switcher-trigger').click();
  await expect(page.getByTestId('mode-option-cs2')).toContainText(
    'Taśma Losująca',
  );
  await page.getByTestId('mode-option-cs2').click();
  await expect(page.getByTestId('cs2-visualization')).toBeVisible();

  await page.getByTestId('mode-switcher-trigger').click();
  await expect(page.getByTestId('mode-option-marbles')).toContainText(
    'Wyścig Kulek',
  );
  await page.getByTestId('mode-option-marbles').click();
  await expect(page.getByTestId('marbles-visualization')).toBeVisible();

  // Trigger spin and verify winner modal + Undo
  await page.getByTestId('spin-button').click();
  await expect(page.getByTestId('winner-modal')).toBeVisible();

  await page.getByTestId('winner-modal-undo').click();
  await expect(page.getByTestId('participant-prob-Ania')).toHaveText('33.3%');
  await expect(page.getByTestId('participant-prob-Bartek')).toHaveText('33.3%');
  await expect(page.getByTestId('participant-prob-Celina')).toHaveText('33.3%');
});
