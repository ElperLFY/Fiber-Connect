import { expect, test } from '@playwright/test';

test('the FTTH editor boots and exposes the new engineering tools', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('#project-name-top')).toContainText('Progetto', { timeout: 20_000 });
  await expect(page.locator('#project-library-button')).toBeVisible();
  await expect(page.locator('#modify-geometry-button')).toBeVisible();
  await expect(page.locator('#undo-edit-button')).toBeDisabled();
  await expect(page.locator('#redo-edit-button')).toBeDisabled();
  await expect(page.locator('#open-material-report-button')).toBeAttached();
  await expect(page.locator('#open-optical-inventory-button')).toBeAttached();
  await expect(page.locator('#open-optical-budget-button')).toBeAttached();
  await expect(page.locator('#open-cable-cut-button')).toBeAttached();
  await expect(page.locator('#building-3d-open-button')).toBeVisible();
  await expect(page.locator('#building-3d-workspace')).toBeHidden();

  expect(pageErrors).toEqual([]);
});

test('the project library opens from the desktop toolbar', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#project-name-top')).toContainText('Progetto', { timeout: 20_000 });
  await page.locator('#project-library-button').click();
  await expect(page.locator('#modal-dialog')).toBeVisible();
  await expect(page.locator('#modal-title')).toHaveText('Progetti salvati');
  await expect(page.locator('.project-library')).toBeAttached();
});

test('the current viewport OSM import control is present', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#load-palermo-scenario-button')).toHaveText('Rileva edifici + strade (OSM)');
});


test('a building footprint opens the 3D camera and saves a 2D cable with a vertical floor profile', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page.locator('#project-name-top')).toContainText('Progetto', { timeout: 20_000 });
  await expect(page.locator('#status-message')).toContainText('Seleziona un elemento o inizia a disegnare', { timeout: 20_000 });
  await page.locator('[data-draw-type="building_footprint"]').click();

  await expect(page.locator('#drawing-banner')).toBeVisible();
  const map = page.locator('#map');
  const bounds = await map.boundingBox();
  expect(bounds).not.toBeNull();
  const polygon = [
    [0.42, 0.38],
    [0.58, 0.38],
    [0.58, 0.60],
    [0.42, 0.60],
  ];
  for (const [x, y] of polygon) {
    await page.mouse.click(bounds.x + bounds.width * x, bounds.y + bounds.height * y);
    await page.waitForTimeout(450);
  }
  await expect(page.locator('#drawing-banner')).toBeVisible();
  await page.locator('#finish-draw-button').click();
  await expect(page.locator('#inspector-title')).toHaveText('Sagoma edificio');
  await page.locator('#attribute-levels').fill('4');
  await page.locator('#attribute-heightM').fill('12');
  await page.locator('#inspector-form button[type="submit"]').click();

  await page.locator('#building-3d-open-button').click();
  await expect(page.locator('#building-3d-workspace')).toBeVisible();
  await expect(page.locator('#building-3d-building-name')).not.toBeEmpty();
  await expect(page.locator('#building-3d-add-floor-button')).toContainText('piano 1');
  await expect(page.locator('#building-3d-add-floor-button')).toBeEnabled({ timeout: 15_000 });
  await page.locator('#building-3d-add-floor-button').click();
  await expect(page.locator('#building-3d-save-cable-button')).toBeEnabled();
  await page.locator('#building-3d-save-cable-button').click();

  await expect(page.locator('#building-3d-workspace')).toBeHidden();
  await expect(page.locator('#inspector-title')).toHaveText('Cavo ottico');
  await expect(page.locator('#dynamic-attributes')).toContainText('Montante verticale 3D');
  await expect(page.locator('#dynamic-attributes')).toContainText('3.00 m verticali');

  await page.locator('.building-estimate-tools button').filter({ hasText: 'Apri camera 3D' }).click();
  await expect(page.locator('#building-3d-workspace')).toBeVisible();
  await expect(page.locator('#building-3d-add-floor-button')).toBeHidden();
  await expect(page.locator('#building-3d-save-cable-button')).toBeHidden();
  await expect(page.locator('#building-3d-description')).toContainText('montante ottico salvato');

  await page.locator('#building-3d-panel-close-button').click();
  await expect(page.locator('#building-3d-panel')).toBeHidden();
  await page.locator('#building-3d-show-panel-button').click();
  await expect(page.locator('#building-3d-panel')).toBeVisible();

  await page.locator('#building-3d-heading-hide-button').click();
  await expect(page.locator('#building-3d-header')).toBeHidden();
  await page.locator('#building-3d-show-header-button').click();
  await expect(page.locator('#building-3d-header')).toBeVisible();

  await page.locator('#building-3d-camera-hint-close-button').click();
  await expect(page.locator('#building-3d-camera-hint')).toBeHidden();
  await page.locator('#building-3d-show-camera-hint-button').click();
  await expect(page.locator('#building-3d-camera-hint')).toBeVisible();

  await expect(page.locator('#building-3d-close-button')).toBeVisible();
  await page.locator('#building-3d-close-button').click();
  await expect(page.locator('#building-3d-workspace')).toBeHidden();

  expect(pageErrors).toEqual([]);
});
