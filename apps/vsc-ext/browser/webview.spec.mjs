import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { teamsHighContrastTheme, webDarkTheme, webLightTheme } from '@fluentui/react-components'

const bundle = await readFile(new URL('../dist/webview.js', import.meta.url), 'utf8')
const css = await readFile(new URL('../dist/webview.css', import.meta.url), 'utf8')
// Expected brand ink from the approved light and dark frames.
const themes = {
  'vscode-light': { ...webLightTheme, colorBrandForeground1: '#0d7377' },
  'vscode-dark': { ...webDarkTheme, colorBrandForeground1: '#5cbab9' },
  'vscode-high-contrast': teamsHighContrastTheme,
  'vscode-high-contrast-light': teamsHighContrastTheme,
}

test('Decision A · C2.1 C2.3 C3.7 C9.2 VS Code centers a workflow and follows each host theme kind', async ({ page }) => {
  await page.setContent(
    '<!doctype html><html lang="en"><title>Workflow</title><body class="vscode-light"><div id="root"></div></body></html>',
  )
  await page.addStyleTag({ content: css })
  await page.evaluate(() => {
    window.acquireVsCodeApi = () => ({
      postMessage(message) {
        if (message.type === 'ready')
          window.postMessage(
            {
              type: 'update',
              text: JSON.stringify({
                tasks: [{ id: 'prepare', type: 'dataset.prepare', status: 'succeeded' }],
                edges: [],
              }),
            },
            '*',
          )
      },
    })
  })
  await page.addScriptTag({ content: bundle })
  const preview = page.getByRole('main', { name: 'Workflow preview' })
  await expect(preview.getByRole('button', { name: /prepare/i }).first()).toBeVisible()
  const mark = preview.getByRole('img', {name:'MolAb'})
  await expect(mark).toHaveAttribute('title', 'MolAb')
  await expect(preview.getByText('MolAb', {exact:true})).toHaveCount(0)
  const task = preview.getByRole('button', { name: /prepare/i }).first()
  for (const width of [1200, 960]) {
    await page.setViewportSize({ width, height: 720 })
    await expect.poll(() => task.evaluate(el => {
      const node = el.getBoundingClientRect()
      const pane = el.closest('[data-workflow-canvas]').getBoundingClientRect()
      return Math.max(Math.abs(node.x + node.width / 2 - pane.x - pane.width / 2),
        Math.abs(node.y + node.height / 2 - pane.y - pane.height / 2))
    })).toBeLessThan(3)
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(720)
  }
  for (const [kind, theme] of Object.entries(themes)) {
    await page.evaluate(name => {
      document.body.className = name
    }, kind)
    await expect
      .poll(() =>
        preview.evaluate(el =>
          getComputedStyle(el).getPropertyValue('--colorNeutralBackground1').trim(),
        ),
      )
      .toBe(theme.colorNeutralBackground1)
    await expect
      .poll(() =>
        preview.evaluate(el =>
          getComputedStyle(el).getPropertyValue('--colorBrandForeground1').trim(),
        ),
      )
      .toBe(theme.colorBrandForeground1)
    const provider = page.locator('#root > .fui-FluentProvider')
    for (const property of ['font-family', 'color', 'background-color']) {
      const value = await provider.evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), property)
      await expect(page.locator('body')).toHaveCSS(property, value)
    }
  }
  // Decision B · C7.4. The preview keeps Open source in the header when parsing fails.
  await page.evaluate(() => window.postMessage({type:'update', text:'{'}, '*'))
  const alert = preview.getByRole('alert')
  await expect(alert.getByRole('button')).toHaveText(['Details'])
  await expect(preview.getByRole('button', {name:'Open source'})).toBeVisible()
  const wide = await alert.boundingBox()
  expect(wide.height).toBeLessThanOrEqual(40)
  await page.setViewportSize({width:210,height:720})
  const narrow = await alert.boundingBox()
  expect(narrow.height).toBeGreaterThan(wide.height)
  expect(await alert.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await alert.getByRole('button').press('Enter')
  await expect(alert.getByRole('region', { name: 'Error details' })).toContainText('workflow definition')
})
