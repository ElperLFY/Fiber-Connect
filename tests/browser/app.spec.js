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
