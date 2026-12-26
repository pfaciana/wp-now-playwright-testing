import { readFile, rm } from 'node:fs/promises'
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { versionParser, fetchWordPressVersions, getWpNowConfigs, getBlueprintPatch, getWpNowConfigPatch, setHealthCheck, startServer, isValidVersion, setFlagsForCLI, FALLBACK_WP_VERSIONS } from './wp-now.js'

const cli = vi.hoisted(() => ({ argv: null, server: { playground: { writeFile: vi.fn() } } }))
vi.mock('@wp-playground/cli', () => ({
	parseOptionsAndRunCLI: vi.fn(async () => {
		cli.argv = [...process.argv]
		return cli.server
	}),
}))

describe('versionParser', () => {
	const testCases = [
		['123415678', { php: '1.2', wp: '3.4', port: 15678 }],
		['12345678', { php: '1.2', wp: '3.4', port: 5678 }],
		['1234567', { php: '1.2', wp: '3.4', port: 1234 }],
		['123456', { php: '1.2', wp: '3.4', port: 1234 }],
		['12345', { php: '1.2', wp: '3.4', port: 1234 }],
		['1234', { php: '1.2', wp: '3.4', port: 1234 }],
		['123', { php: '1.2', wp: 'latest', port: 1299 }],
		['12', { php: '1.2', wp: 'latest', port: 1299 }],
		['1', false],
		['', false],
		['987654321', { php: '9.8', wp: '7.6', port: 54321 }],
		['98765432', { php: '9.8', wp: '7.6', port: 5432 }],
		['9876543', { php: '9.8', wp: '7.6', port: 9876 }],
		['987654', { php: '9.8', wp: '7.6', port: 9876 }],
		['98765', { php: '9.8', wp: '7.6', port: 9876 }],
		['9876', { php: '9.8', wp: '7.6', port: 9876 }],
		['987', { php: '9.8', wp: 'latest', port: 9899 }],
		['98', { php: '9.8', wp: 'latest', port: 9899 }],
		['9', false],
		['php98wp76port54321', { php: '9.8', wp: '7.6', port: 54321 }],
		['ab98cde76fghijk_*|[]54321', { php: '9.8', wp: '7.6', port: 54321 }],
		['986.7-beta154321', { php: '9.8', wp: '6.7-beta1', port: 54321 }],
		['986.7.2-RC154321', { php: '9.8', wp: '6.7.2-RC1', port: 54321 }],
		['php98wp6.7.2-RC1port', { php: '9.8', wp: '6.7.2-RC1', port: 9899 }],
		['986.7-beta1543210', { php: '9.8', wp: '6.7-beta1', port: 54321 }],
		['986.7-beta1543', { php: '9.8', wp: '6.7-beta1', port: 9899 }],
		['986.7.2-RC1', { php: '9.8', wp: '6.7.2-RC1', port: 9899 }],
		['php98wp6.7.2-RC1port', { php: '9.8', wp: '6.7.2-RC1', port: 9899 }],
	]

	it.each(testCases)('versionParser %s', (input, expected) => {
		expect(versionParser(input)).toEqual(expected)
	})
})


const MOCK_API_RESPONSE = {
	offers: [
		{ version: '6.1.7' },
		{ version: '6.2.6' },
		{ version: '6.3.5' },
		{ version: '6.4.5' },
		{ version: '6.5.5' },
		{ version: '6.6.2' },
		{ version: '6.7.1' },
	],
}

const EXPECTED_PARSED_VERSIONS = {
	'6.1': '6.1.7',
	'6.2': '6.2.6',
	'6.3': '6.3.5',
	'6.4': '6.4.5',
	'6.5': '6.5.5',
	'6.6': '6.6.2',
	'6.7': '6.7.1',
	'latest': 'latest',
}

describe('fetchWordPressVersions', () => {
	beforeEach(async () => {
		vi.clearAllMocks()
		vi.spyOn(console, 'warn').mockImplementation(() => {})
	})

	afterEach(async () => { })

	it('should fetch and parse versions correctly', async () => {
		global.fetch = vi.fn().mockResolvedValue({
			ok: true, json: () => Promise.resolve(MOCK_API_RESPONSE),
		})

		const result = await fetchWordPressVersions()

		expect(result).toEqual(EXPECTED_PARSED_VERSIONS)
		expect(fetch).toHaveBeenCalledTimes(1)
		expect(fetch).toHaveBeenCalledWith(
			'https://api.wordpress.org/core/version-check/1.7/',
			expect.objectContaining({ signal: expect.any(AbortSignal) }),
		)
	})

	it('should handle API errors gracefully', async () => {
		global.fetch = vi.fn().mockResolvedValue({
			ok: false,
			status: 404,
			statusText: 'Not Found',
		})

		const result = await fetchWordPressVersions()

		expect(result).toEqual(FALLBACK_WP_VERSIONS)
		expect(console.warn).toHaveBeenCalledWith('API request failed: 404 Not Found')
	})

	it('should handle network timeouts', async () => {
		global.fetch = vi.fn().mockImplementation(async (url, options) => {
			return new Promise((resolve, reject) => {
				const timeoutId = setTimeout(() => {
					resolve({ ok: true, json: () => Promise.resolve({}) })
				}, 2)
				options.signal?.addEventListener('abort', () => {
					clearTimeout(timeoutId)
					reject(new DOMException('The operation was aborted', 'AbortError'))
				})
			})
		})

		const result = await fetchWordPressVersions({ timeout: 1 })

		expect(result).toEqual(FALLBACK_WP_VERSIONS)
		expect(console.warn).toHaveBeenCalledWith('Unexpected error:', 'The operation was aborted')
	})

	it('should handle malformed API response', async () => {
		global.fetch = vi.fn().mockResolvedValue({
			ok: true, json: () => Promise.resolve({ offers1: [] }),
		})

		const result = await fetchWordPressVersions()

		expect(result).toEqual(FALLBACK_WP_VERSIONS)
		expect(console.warn).toHaveBeenCalledWith('API response missing offers data')
	})

	it('should handle invalid version data', async () => {
		global.fetch = vi.fn().mockResolvedValue({
			ok: true, json: () => Promise.resolve({
				offers: [
					{ version: null },
					{ version: undefined },
					{ version: '' },
				],
			}),
		})

		const result = await fetchWordPressVersions()

		expect(result).toEqual(FALLBACK_WP_VERSIONS)
		expect(console.warn).toHaveBeenCalledWith('No valid versions found in API response')
	})

	it('should always include latest version', async () => {
		global.fetch = vi.fn().mockResolvedValue({
			ok: true, json: () => Promise.resolve(MOCK_API_RESPONSE),
		})

		const result = await fetchWordPressVersions()

		expect(result.latest).toBe('latest')
	})
})

describe('getWpNowConfigs', () => {
	beforeEach(() => {
		global.fetch = vi.fn().mockRejectedValue(new Error('offline'))
		vi.spyOn(console, 'warn').mockImplementation(() => {})
	})

	it('gives the php/wp/port override a blueprint', async () => {
		const override = { php: '8.2', wp: '6.7', port: 8765 }

		const [config] = await getWpNowConfigs(null, { override, blueprintBaseFile: null })

		expect(config).toMatchObject(override)
		expect(config.blueprint).toMatch(/\.json$/)
	})

	it('resolves shortcodes and skips an unsupported php version', async () => {
		const wpVersions = { '6.7': '6.7.9', 'latest': 'latest' }

		const configs = await getWpNowConfigs('8367,1267,84', { wpVersions, blueprintBaseFile: null })

		expect(configs.map(({ php, wp, port }) => ({ php, wp, port }))).toEqual([
			{ php: '8.3', wp: '6.7.9', port: 8367 },
			{ php: '8.4', wp: 'latest', port: 8499 },
		])
		expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('1267'))
	})
})

/*
Which PHP versions can a shortcode use? The list comes from @php-wasm/universal, which matches the installed
Playground CLI. If that package does not load, the fallback list applies. It must hold only versions that
Playground CLI 1.x can run.

| Decision in code            | Rows                                                         |
|-----------------------------|--------------------------------------------------------------|
| the package loads           | yes / no                                                     |
| the package list is usable  | filled array / empty array, text, object, undefined, null    |
| the version is in the list  | first, middle, last / one below, one above                   |
*/
describe('supported php versions', () => {
	const notInstalled = () => { throw new Error('not installed') }
	const packageList = (SupportedPHPVersionsList) => () => ({ SupportedPHPVersionsList })
	const testCases = {
		// Obvious use: the package is not installed, so the fallback list applies
		'fallback has the default php 8.4': [notInstalled, '84', '8.4'],
		'fallback has php 8.3': [notInstalled, '83', '8.3'],
		'fallback has php 8.2': [notInstalled, '82', '8.2'],
		'fallback has php 8.1': [notInstalled, '81', '8.1'],
		'fallback has php 8.0': [notInstalled, '80', '8.0'],

		// Overrides: the package list replaces the fallback list
		'package list adds php 8.5': [packageList(['8.5', '8.4']), '85', '8.5'],
		'package list adds php 7.2': [packageList(['8.4', '7.2']), '72', '7.2'],
		'package list removes php 8.3': [packageList(['8.5', '8.4']), '83', undefined],
		'package list with one version has that version': [packageList(['8.4']), '84', '8.4'],
		'package list with one version has no other version': [packageList(['8.4']), '82', undefined],

		// Edge cases: the two ends of the fallback list
		'fallback starts at php 7.4': [notInstalled, '74', '7.4'],
		'fallback has no php 7.3': [notInstalled, '73', undefined],
		'fallback has no php 8.5, playground cli 1.x cannot run it': [notInstalled, '85', undefined],
		'fallback has no php 8.6, playground cli 1.x cannot run it': [notInstalled, '86', undefined],
		'fallback also checks the php of a full shortcode': [notInstalled, '8568', undefined],

		// Invalid values: a package list that is not usable
		'empty package list uses the fallback': [packageList([]), '84', '8.4'],
		'undefined package list uses the fallback': [packageList(undefined), '84', '8.4'],
		'null package list uses the fallback': [packageList(null), '84', '8.4'],
		'text package list uses the fallback': [packageList('8.5'), '84', '8.4'],
		'object package list uses the fallback': [packageList({ 0: '8.5' }), '84', '8.4'],

		// Hidden bugs
		'read-only package list works': [packageList(Object.freeze(['8.5', '8.4'])), '84', '8.4'],
		'unsorted package list works': [packageList(['7.4', '8.5', '8.0']), '80', '8.0'],
		'package without the list uses the fallback': [() => ({}), '84', '8.4'],
		'empty package list does not allow php 8.5': [packageList([]), '85', undefined],
		'numbers in the package list do not match': [packageList([8.4]), '84', undefined],
	}

	beforeEach(() => {
		vi.resetModules()
		global.fetch = vi.fn().mockRejectedValue(new Error('offline'))
		vi.spyOn(console, 'warn').mockImplementation(() => {})
	})

	afterEach(() => { vi.doUnmock('@php-wasm/universal') })

	it.each(Object.entries(testCases))('%s', async (name, [universal, shortcode, expected]) => {
		vi.doMock('@php-wasm/universal', universal)
		const { getWpNowConfigs } = await import('./wp-now.js')

		const [config] = await getWpNowConfigs(shortcode, { blueprintBaseFile: null })

		config && await rm(config.blueprint)
		expect(config?.php).toBe(expected)
	})
})

describe('getBlueprintPatch', () => {
	it('resolves "." to the project folder and injects the auto-login fix', async () => {
		const blueprint = await getBlueprintPatch({
			steps: [{ step: 'activatePlugin', pluginPath: '.' }, { step: 'activateTheme', themeFolderName: '.' }],
		}, '/wordpress', '/projects/my-plugin')

		expect(blueprint.steps.map(step => step.path ?? step.pluginPath ?? step.themeFolderName)).toEqual([
			'/wordpress/wp-content/mu-plugins/0-fix-auto-login.php',
			'/wordpress/wp-content/plugins/my-plugin',
			'my-plugin',
		])
	})
})

/*
Which PHP version does the server run? The Playground CLI ignores --php when it gets a Blueprint file,
so the version must be correct inside the file that getWpNowConfigPatch() writes.

| Decision in code                  | Rows                                                      |
|-----------------------------------|-----------------------------------------------------------|
| a PHP version is requested        | text, "true" (reject later) / null, undefined, '', false  |
| base has preferredVersions        | object, {} / missing, null                                |
| base has a php                    | older, newer, same, number / missing, null                |
| base has a wp                     | text / missing, ''                                        |
| a WordPress version is requested  | text, "latest", RC / null                                 |
| php is known but wp is not        | wp becomes "latest"                                       |
*/
describe('getWpNowConfigPatch', () => {
	const testCases = {
		// Obvious use
		'requested versions go into an empty blueprint': [undefined, '8.4', '6.8.13', { php: '8.4', wp: '6.8.13' }],
		'requested php and latest wordpress go into an empty blueprint': [undefined, '8.4', 'latest', { php: '8.4', wp: 'latest' }],
		'requested php replaces an older php in the base blueprint': [{ php: '8.3', wp: 'latest' }, '8.4', 'latest', { php: '8.4', wp: 'latest' }],
		'requested php replaces a newer php in the base blueprint': [{ php: '8.4', wp: 'latest' }, '8.3', 'latest', { php: '8.3', wp: 'latest' }],
		'base blueprint php stays when no php is requested': [{ php: '8.3', wp: '6.8' }, null, null, { php: '8.3', wp: '6.8' }],

		// Overrides
		'--php alone uses latest wordpress': [undefined, '8.4', null, { php: '8.4', wp: 'latest' }],
		'--wp alone adds nothing, the cli reads --wp itself': [undefined, null, '6.8', undefined],
		'--wp alone keeps the base blueprint php': [{ php: '8.3', wp: 'latest' }, null, '6.8', { php: '8.3', wp: 'latest' }],
		'--port alone adds nothing': [undefined, null, null, undefined],
		'base blueprint wp stays, the cli reads --wp itself': [{ php: '8.3', wp: '6.7' }, '8.4', '6.8', { php: '8.4', wp: '6.7' }],

		// Edge cases
		'empty preferredVersions gets the requested versions': [{}, '8.4', '6.8', { php: '8.4', wp: '6.8' }],
		'empty preferredVersions stays empty when nothing is requested': [{}, null, null, {}],
		'base blueprint with only wp gets the requested php': [{ wp: '6.7' }, '8.4', null, { php: '8.4', wp: '6.7' }],
		'base blueprint with only php gets the requested wp': [{ php: '8.3' }, '8.4', '6.8', { php: '8.4', wp: '6.8' }],
		'base blueprint with only php gets latest when nothing is requested': [{ php: '8.3' }, null, null, { php: '8.3', wp: 'latest' }],

		// Invalid values
		'empty text is not a requested php': [{ php: '8.3', wp: 'latest' }, '', null, { php: '8.3', wp: 'latest' }],
		'undefined is not a requested php': [{ php: '8.3', wp: 'latest' }, undefined, null, { php: '8.3', wp: 'latest' }],
		'false is not a requested php': [{ php: '8.3', wp: 'latest' }, false, null, { php: '8.3', wp: 'latest' }],
		'--php with no value passes "true", so the cli can reject it': [{ php: '8.3', wp: 'latest' }, 'true', null, { php: 'true', wp: 'latest' }],
		'null preferredVersions gets the requested versions': [null, '8.4', '6.8', { php: '8.4', wp: '6.8' }],

		// Hidden bugs
		'null php in the base blueprint gets the requested php': [{ php: null, wp: 'latest' }, '8.4', null, { php: '8.4', wp: 'latest' }],
		'php as a number in the base blueprint is replaced': [{ php: 8.3, wp: 'latest' }, '8.4', null, { php: '8.4', wp: 'latest' }],
		'empty wp in the base blueprint becomes latest': [{ php: '8.3', wp: '' }, '8.4', '6.8', { php: '8.4', wp: 'latest' }],
		'release candidate text does not change': [undefined, '8.4', '7.3-RC1', { php: '8.4', wp: '7.3-RC1' }],
		'other preferredVersions keys stay': [{ php: '8.3', wp: 'latest', note: 'mine' }, '8.4', null, { php: '8.4', wp: 'latest', note: 'mine' }],
	}

	it.each(Object.entries(testCases))('%s', async (name, [preferredVersions, php, wp, expected]) => {
		const blueprint = { constants: {}, preferredVersions }

		const config = await getWpNowConfigPatch({ php, wp, port: 8499, blueprint })

		const written = JSON.parse(await readFile(config.blueprint, 'utf8'))
		await rm(config.blueprint)
		expect(written.preferredVersions).toEqual(expected)
	})
})

describe('setHealthCheck', () => {
	it('writes the health check file through the running playground', async () => {
		const playground = { writeFile: vi.fn() }

		await setHealthCheck({ playground })

		expect(playground.writeFile).toHaveBeenCalledWith('/wordpress/health-check.php', expect.stringContaining('<?php'))
	})
})

describe('startServer', () => {
	const argv = process.argv

	afterEach(() => { process.argv = argv })

	it('sets the cli flags, starts the playground cli, then writes the health check', async () => {
		process.argv = ['node', 'script']

		const server = await startServer({ php: '8.4', port: 8499 })

		expect(cli.argv).toEqual(['node', 'script', 'server', '--php=8.4', '--port=8499'])
		expect(cli.server.playground.writeFile).toHaveBeenCalledWith('/wordpress/health-check.php', expect.stringContaining('<?php'))
		expect(server).toBe(cli.server)
	})
})

describe('isValidVersion', () => {
	const currentVersions = ['6.7.9', '6.8.10']
	const testCases = [
		['6.8.10', true],
		['6.7.9', true],
		['6.9-RC1', true],
		['6.9-beta2', true],
		['7.0-RC1', true],
		['6.8.11-RC1', true],
		['6.7.2-RC1', false],
		['6.5', false],
		['latest', false],
	]

	it.each(testCases)('isValidVersion %s is %s', (input, expected) => {
		expect(isValidVersion(input, currentVersions, true)).toBe(expected)
	})
})

describe('setFlagsForCLI', () => {
	const argv = process.argv

	afterEach(() => { process.argv = argv })

	it('adds the server command and replaces existing flags', () => {
		process.argv = ['node', 'script', '--php=7.4', '--blueprint=mine.json', '--login']

		setFlagsForCLI({ php: '8.4', wp: null, port: 8499, blueprint: '/tmp/generated.json' })

		expect(process.argv).toEqual([
			'node', 'script', 'server', '--php=8.4', '--blueprint=/tmp/generated.json', '--login', '--port=8499',
		])
	})
})
