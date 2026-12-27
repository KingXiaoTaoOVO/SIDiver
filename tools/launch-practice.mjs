// Keep test launches in the practice canvas until the caller explicitly
// configures a disposable desktop. Language changes can reload the renderer.
export async function openPractice(page) {
  await page.waitForSelector('body[data-ready=yes]')
  if (await page.locator('#macIntro').isVisible()) await page.locator('#macMore').click()
  if (await page.locator('#macBar').isVisible()) await page.locator('#macMenu').click()
  if (await page.locator('body.standby').count()) await page.locator('#launchBack').click()
  let launch = page.locator('#macPractice:visible, #launchPractice:visible')
  // On the desktop-setup pane the practice entry lives on the welcome pane,
  // so take the in-app back button once when the direct entry is not shown.
  if (!(await launch.isVisible())) {
    const back = page.locator('#launchBack:visible')
    if (await back.count()) {
      await back.first().click()
      if (await page.locator('#macIntro').isVisible()) await page.locator('#macMore').click()
      if (await page.locator('#macBar').isVisible()) await page.locator('#macMenu').click()
      launch = page.locator('#macPractice:visible, #launchPractice:visible')
    }
  }
  if (await launch.isVisible()) await launch.first().click()
  await page.locator('#prompt').waitFor({ state: 'visible' })
}
