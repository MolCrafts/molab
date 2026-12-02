import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'

const panel = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
const { outputFiles } = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import React from 'react'
      import { createRoot } from 'react-dom/client'
      window.__ModuleLoader__ = { load({ factory }) {
        const api = factory(name => {
          if (name === 'react') return React
          throw new Error('Unknown host module ' + name)
        })
        const events = new EventTarget()
        let colorScheme = document.documentElement.style.colorScheme
        window.changeTheme = scheme => {
          colorScheme = scheme
          events.dispatchEvent(new Event('theme/change'))
        }
        api.apply({
          theme: { getTheme: () => ({ active: { colorScheme } }) },
          on(name, listener) {
            events.addEventListener(name, listener)
            return () => events.removeEventListener(name, listener)
          },
          effect: callback => callback(),
          sidebarRightTabs: { register() {} },
          slots: {
            inject: (_, register) => register(),
            register({name}, Component) {
              if (name === 'sidebar.right.pane.tab.title') {
                createRoot(document.querySelector('header')).render(React.createElement(Component))
                return
              }
              if (name !== 'sidebar.right.pane.tab') return
              createRoot(document.querySelector('main')).render(React.createElement(Component, {
                sessionId: 'conversation', useTabInfo: () => ({tab:{visible:true}})
              }))
            }
          }
        })
      } }
    `,
  },
  bundle: true,
  write: false,
  define: { 'process.env.NODE_ENV': '"production"' },
})

for (const scheme of ['light', 'dark']) {
  test(`Decision A/B · C2.3 C3.7 C7.4 C8.1 C8.2 DSH ${scheme} overview, keyboard tabs and project menu`, async ({
    page,
  }) => {
    const project = { id: 'science', name: 'Science', href: 'https://molab.test/projects/science' }
    const run = {
      key: 'sample',
      run: 'sample',
      name: 'Sample run',
      experiment: 'spectra',
      experimentName: 'Spectroscopy',
      status: 'failed',
      fromSession: true,
      tasks: [{ name: 'scan', status: 'failed' }],
      href: project.href + '/experiments/spectra/runs/sample',
    }
    await page.route('https://dsh.test/**', route => {
      const url = new URL(route.request().url())
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body:
            '<!doctype html><html lang="en" style="color-scheme:' +
            scheme +
            '"><title>Session</title><header></header><main></main></html>',
        })
      const view = url.searchParams.get('view')
      const data =
        view === 'projects'
          ? [project]
          : view === 'overview'
            ? {
                project,
                experiments: [
                  { id: 'spectra', name: run.experimentName, runs: 1, byStatus: { failed: 1 } },
                ],
                runs: 1,
                finished: 1,
                succeeded: 0,
                inFlight: 0,
                attention: [run],
              }
            : { project, items: [run], other: [] }
      return route.fulfill({ json: data })
    })
    await page.goto('https://dsh.test/')
    const hostFont = await page.locator('body').evaluate(el => getComputedStyle(el).fontFamily)
    await page.addScriptTag({ content: outputFiles[0].text })
    await page.addScriptTag({ content: panel })
    await expect(page.getByRole('heading', { name: 'Experiments' })).toBeVisible()
    const ground = () =>
      page
        .getByRole('tablist')
        .evaluate(el => getComputedStyle(el).getPropertyValue('--colorNeutralBackground1').trim())
    await expect.poll(ground).toBe(scheme === 'dark' ? '#292929' : '#ffffff')
    const scan = await new AxeBuilder({ page })
      .exclude('[data-tabster-dummy]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(scan.violations).toEqual([])
    const mark = page.getByRole('banner').getByRole('img', { name: 'MolAb' })
    await expect(mark).toHaveAttribute('title', 'MolAb')
    await expect(page.getByRole('banner')).toHaveText('')
    const overview = page.getByRole('tab', { name: 'Overview' })
    await overview.focus()
    await overview.press('ArrowRight')
    const runs = page.getByRole('tab', { name: 'Runs' })
    await expect(runs).toBeFocused()
    await runs.press('Enter')
    const row = page.getByRole('button', { name: /Failed Sample run/ })
    await row.press('Enter')
    await expect(row).toHaveAttribute('aria-expanded', 'true')
    const failure = page.getByRole('alert')
    await expect(failure.getByText('Task scan failed.', { exact: true })).toBeVisible()
    await expect(failure.getByRole('button', { name: 'Dismiss' })).toHaveCount(0)
    await failure.getByRole('button', { name: 'Details' }).click()
    await expect(failure.getByText('Open the run log in MolAb to inspect the attempt.', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Open in molab' })).toHaveAttribute(
      'href',
      run.href,
    )
    await page.getByRole('button', { name: 'Switch project' }).press('Enter')
    const menuItem = page.getByRole('main').getByRole('menuitem', { name: 'Science · Bound' })
    await expect(menuItem).toBeVisible()
    const font = await overview.evaluate(el => getComputedStyle(el).fontFamily)
    expect(font).toContain('Segoe UI')
    await expect(menuItem).toHaveCSS('font-family', font)
    await expect(page.locator('body')).toHaveCSS('font-family', hostFont)
    const reset = await page.getByRole('main').getByRole('list').first().evaluate(list => {
      const hostList = document.createElement('ul')
      document.body.append(hostList)
      const result = [list, hostList].map(el => {
        const css = getComputedStyle(el)
        return [css.listStyleType, css.paddingInlineStart]
      })
      hostList.remove()
      return result
    })
    expect(reset[0]).toEqual(['none', '0px'])
    expect(reset[1][0]).toBe('disc')
    expect(reset[1][1]).not.toBe('0px')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Switch project' })).toBeFocused()
    await page.evaluate(next => window.changeTheme(next), scheme === 'light' ? 'dark' : 'light')
    await expect.poll(ground).toBe(scheme === 'light' ? '#292929' : '#ffffff')
  })
}
