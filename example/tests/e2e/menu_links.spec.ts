import { test, expect } from '@playwright/test'

test('test', async ({ page }) => {
	await page.goto('/')
	await expect(page.getByRole('heading', { name: 'Blog' })).toBeVisible()
	await expect(page.locator('h3').first()).toHaveText('83');
	await expect(page.getByRole('heading', { name: 'WP Demo Loaded' })).toBeVisible()
})
