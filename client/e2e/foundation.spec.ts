import { expect, test } from '@playwright/test';

const admin = {
  email: 'admin@campustrack.local',
  password: 'CampusTrack@2026'
};

test('admin signs in and reaches the dashboard, asset register, and reports', async ({ page }) => {
  await page.goto('/login');

  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await page.getByLabel('Email or employee ID').fill(admin.email);
  await page.getByLabel('Password').fill(admin.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Good to see you, Ananya' })).toBeVisible();

  const workspaceNav = page.getByRole('navigation', { name: 'Workspace navigation' });
  await workspaceNav.getByRole('link', { name: 'Assets', exact: true }).click();
  await expect(page).toHaveURL(/\/assets$/);
  await expect(page.getByRole('heading', { name: 'Assets', exact: true })).toBeVisible();

  await page.getByLabel('Search the register').fill('CSE-LAP-001');
  await expect(page.getByRole('link', { name: /CSE-LAP-001/ })).toBeVisible();

  const operationsNav = page.getByRole('navigation', { name: 'Operations navigation' });
  await operationsNav.getByRole('link', { name: 'Reports', exact: true }).click();
  await expect(page).toHaveURL(/\/reports$/);
  await expect(page.getByRole('heading', { name: 'Reports', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible();
  await expect(page.getByText('Assets in scope')).toBeVisible();
});

test('department head sees only permitted navigation groups', async ({ page }) => {
  await page.goto('/login');

  await page.getByLabel('Email or employee ID').fill('head.cse@campustrack.local');
  await page.getByLabel('Password').fill('CampusTrack@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Good to see you, Rahul' })).toBeVisible();

  await expect(
    page.getByRole('navigation', { name: 'Administration navigation' }),
  ).toHaveCount(0);
  const operationsNav = page.getByRole('navigation', { name: 'Operations navigation' });
  await expect(operationsNav.getByRole('link', { name: 'Reports', exact: true })).toBeVisible();
  await expect(
    operationsNav.getByRole('link', { name: 'Activity Log', exact: true }),
  ).toHaveCount(0);
});
