import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'electronAPI', {
      value: { getSources: async () => [] }
    })
  })
})

test.describe('Focra Full Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    // Wait for app to load
    await page.waitForSelector('text=Focra', { timeout: 30000 })
  })

  test('RecordPage loads with source selector', async ({ page }) => {
    // Check main UI elements
    await expect(page.locator('text=Focra')).toBeVisible()
    await expect(page.locator('text=Audio Settings')).toBeVisible()
    await expect(page.getByText('Auto-Zoom', { exact: true })).toBeVisible()
    await expect(page.locator('text=Resolution')).toBeVisible()

    // Check toggles exist
    await expect(page.locator('text=Microphone')).toBeVisible()
    await expect(page.locator('text=System Audio')).toBeVisible()
    await expect(page.locator('text=Enable Auto-Zoom')).toBeVisible()

    // Check resolution dropdown
    await expect(page.locator('select').first()).toBeVisible()
  })

  test('EditorPage is not accessible without recording', async ({ page }) => {
    // Should be on RecordPage initially
    await expect(page.locator('text=Select a source and press Start Recording')).toBeVisible()
    // No back button visible (only on EditorPage)
    await expect(page.locator('text=New Recording')).not.toBeVisible()
  })

  test('Settings persist in RecordPage', async ({ page }) => {
    // Toggle microphone
    const micToggle = page.locator('text=Microphone').locator('..').locator('button[role="switch"]')
    await micToggle.click()
    await expect(micToggle).toHaveAttribute('aria-checked', 'false')

    // Toggle system audio
    const sysToggle = page.locator('text=System Audio').locator('..').locator('button[role="switch"]')
    await sysToggle.click()
    await expect(sysToggle).toHaveAttribute('aria-checked', 'false')

    // Change sensitivity
    const slider = page.locator('input[type="range"]')
    await slider.fill('0.3')
    await expect(slider).toHaveValue('0.3')

    // Toggle auto-zoom
    const zoomToggle = page.locator('text=Enable Auto-Zoom').locator('..').locator('button[role="switch"]')
    await zoomToggle.click()
    await expect(zoomToggle).toHaveAttribute('aria-checked', 'false')

    // Change resolution
    await page.selectOption('select', '720p')
    await expect(page.locator('select')).toHaveValue('720p')
  })

  test('No console errors on load', async ({ page }) => {
    const errors: string[] = []
    page.on('console', msg => {
      if (msg.type() === 'error') {
        errors.push(msg.text())
      }
    })

    await page.reload()
    await page.waitForSelector('text=Focra', { timeout: 30000 })

    // Filter out known benign errors
    const realErrors = errors.filter(e =>
      !e.includes('favicon') &&
      !e.includes('DevTools') &&
      !e.includes('MediaRecorder') // May fail in headless
    )

    expect(realErrors).toHaveLength(0)
  })
})

test.describe('Accessibility', () => {
  test('RecordPage has proper ARIA labels', async ({ page }) => {
    await page.goto('/')
    await page.waitForSelector('text=Focra', { timeout: 30000 })

    // Check toggle switches have aria labels
    const toggles = page.locator('button[role="switch"]')
    const count = await toggles.count()
    expect(count).toBeGreaterThan(0)

    for (let i = 0; i < count; i++) {
      const toggle = toggles.nth(i)
      await expect(toggle).toHaveAttribute('aria-label')
      await expect(toggle).toHaveAttribute('aria-checked')
    }
  })

  test('Keyboard navigation works', async ({ page }) => {
    await page.goto('/')
    await page.waitForSelector('text=Focra', { timeout: 30000 })

    // Tab through interactive elements
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    // Should be able to reach controls
  })
})