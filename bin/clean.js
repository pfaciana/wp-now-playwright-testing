#!/usr/bin/env node
import { hasFlag, args } from '../src/common.js'
import { rmPlaywrightOldBrowsers } from '../src/playwright.js'
import { rmWpNowOutdatedWordPress, rmWpPlaygroundTempDir } from '../src/wp-now.js'

const dryRun = hasFlag('--simulate')
const all = hasFlag('--all')
const action = dryRun ? 'Simulate Removing' : 'Removed'

if (dryRun) {
	console.log('Simulation mode: No directories will be deleted.\n')
} else if (all) {
	console.log('Force delete all content in directory\n')
}

const versions = all ? '*' : null

if (hasFlag('--wordpress', '-wp')) {
	console.log(`${action} Outdated WordPress Versions: `, await rmWpNowOutdatedWordPress(versions, dryRun))
}

if (hasFlag('--playwright', '-pw')) {
	console.log(`${action} Old Playwright Browsers: `, await rmPlaywrightOldBrowsers(versions, dryRun))
}

if (hasFlag('--blueprint', '-bp')) {
	console.log(`${action} WP Playground Temp Files: `, await rmWpPlaygroundTempDir(dryRun))
}

if (!args.length) {
	console.log('No flags were provided. Available flags: --wordpress (-wp), --playwright (-pw), --blueprint (-bp) | --simulate')
}