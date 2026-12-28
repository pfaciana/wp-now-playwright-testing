import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { isAbsolute, basename, dirname, join } from 'node:path'
import { existsSync } from 'node:fs'
import { writeFile, readFile, mkdir, readdir, rm } from 'node:fs/promises'
import { generateServerFingerprint, rmAll, rmContents, loadJsonFile } from './common.js'

// Fallback list, used only when `@php-wasm/universal` is not installed.
// Add a version only if the Playground CLI can run it. The newest PHP in CLI 3 is 8.5.
// https://www.php.net/supported-versions.php
let phpVersions = [
	'7.4', // 2019 - 2022
	'8.0', // 2020 - 2023
	'8.1', // 2021 - 2025
	'8.2', // 2022 - 2026
	'8.3', // 2023 - 2027
	'8.4', // 2024 - 2028
	'8.5', // 2025 - 2029
]
try {
	const { SupportedPHPVersionsList } = await import('@php-wasm/universal')
	if (Array.isArray(SupportedPHPVersionsList) && SupportedPHPVersionsList.length) {
		phpVersions = [...SupportedPHPVersionsList].sort()
	}
} catch {}

// https://wordpress.org/download/releases/ (with RC and beta)
// https://wordpress.org/documentation/article/wordpress-versions/
export const FALLBACK_WP_VERSIONS = {
	'4.9': '4.9.36', // November 15, 2017
	'5.9': '5.9.21', // January 25, 2022
	'6.0': '6.0.19', // May 24, 2022
	'6.1': '6.1.17', // November 1, 2022
	'6.2': '6.2.16', // March 29, 2023
	'6.3': '6.3.15', // August 8, 2023
	'6.4': '6.4.15', // November 7, 2023
	'6.5': '6.5.15', // April 2, 2024
	'6.6': '6.6.12', // July 16, 2024
	'6.7': '6.7.12', // November 12, 2024
	'6.8': '6.8.13', // April 15, 2025
	'6.9': '6.9.12', // December 2, 2025
	'7.0': '7.0.9', // May 20, 2026
	'7.1': '7.1.5', // August 19, 2026
	'7.2': '7.2', // December 8, 2026
	'latest': 'latest',
}

export const getWpVersions = (function() {
	let wpVersions = null
	return async function(options) {
		const { latest, options: fetchOptions } = { ...{ latest: true }, ...options }
		if (!(wpVersions && typeof wpVersions === 'object' && Object.keys(wpVersions).length)) {
			wpVersions = await fetchWordPressVersions(fetchOptions)
		}
		if (!latest) {
			const { latest: removedKey, ...wpVersionsNoLatest } = wpVersions
			return wpVersionsNoLatest
		}
		return wpVersions
	}
})()

export async function fetchWordPressVersions(options = {}) {
	const { timeout, fallback, latest } = { ...{ timeout: 3000, fallback: FALLBACK_WP_VERSIONS, latest: true }, ...options }
	try {

		const controller = new AbortController()
		const timeoutID = setTimeout(() => { controller.abort() }, timeout)
		const response = await fetch('https://api.wordpress.org/core/version-check/1.7/', { signal: controller.signal })
		clearTimeout(timeoutID)

		if (!response.ok) {
			console.warn(`API request failed: ${response.status} ${response.statusText}`)
			return fallback
		}

		const data = await response.json()

		if (!data?.offers?.length) {
			console.warn('API response missing offers data')
			return fallback
		}

		const versions = {}
		data.offers.reverse().forEach(({ version }) => {
			if (!version) return
			const [major, minor] = version.split('.')
			const majorMinor = `${major}.${minor}`
			versions[majorMinor] = version
		})

		if (!Object.keys(versions).length) {
			console.warn('No valid versions found in API response')
			return fallback
		}

		if (latest) {
			versions.latest = 'latest'
		}

		return versions
	} catch (error) {
		console.warn('Unexpected error:', error.message)
		return fallback
	}
}

export function isValidVersion(version, currentVersions, quiet = false) {
	version = /^\d+\.\d+$/.test(version) ? `${version}.0` : version
	const versionLC = version.toLowerCase()

	const hasExactMatch = currentVersions.some(match => versionLC === match.toLowerCase())
	if (hasExactMatch) {
		return true
	}

	const [major, minor, patch] = currentVersions.at(-1).split('.')
	const prefixes = {
		rcMajorVersion: `${+major + 1}.0-RC`,
		rcMinorVersion: `${major}.${+minor + 1}-RC`,
		rcPatchVersion: `${major}.${minor}.${+patch + 1}-RC`,
		betaMajorVersion: `${+major + 1}.0-beta`,
		betaMinorVersion: `${major}.${+minor + 1}-beta`,
	}

	const isValid = Object.values(prefixes).some(prefix => versionLC.startsWith(prefix.toLowerCase()))
	if (!quiet && !isValid && (versionLC && versionLC !== 'latest')) {
		console.warn(`Outdated or invalid version: ${version}\n`)
	}
	return isValid
}

export const versionParser = (shortcode) => {
	const digits = shortcode.replace(/\D/g, '')

	if (digits.length < 2) {
		return false
	}

	let ignore, php, wp, port, hasWpVersion
	const matches = (/^\D*(\d{2})\D*(\d+\.\d+(?:\.\d+)?(?:-rc|-beta)\d)\D*(\d{4,5})?/i).exec(shortcode)
	if (matches) {
		[, php, wp, port] = matches
		port ??= `${php}99`
		php = php.replace(/(\d+)(\d+)/, '$1.$2')
		return { php, wp, port: +port }
	}

	php = `${digits[0]}.${digits[1]}`
	hasWpVersion = digits.length >= 4
	wp = hasWpVersion ? `${digits[2]}.${digits[3]}` : 'latest'

	if (digits.length >= 8) {
		port = +digits.slice(4, 9)
	} else {
		port = +(hasWpVersion ? digits.slice(0, 4) : digits.slice(0, 2) + '99')
	}

	return { php, wp, port }
}

export async function getWpNowConfigs(shortcodes, options = {}) {
	if (!shortcodes && !options.override) {
		return []
	}
	shortcodes ||= []

	let { localRoot, serverRoot, blueprintBaseFile, wpVersions, login, override } = {
		...{
			localRoot: process.cwd(),
			serverRoot: '/wordpress',
			blueprintBaseFile: '.wp-playground/blueprint.base.json',
			wpVersions: await getWpVersions(),
			login: false,
			override: null,
		}, ...options,
	}

	if (typeof shortcodes === 'string' || typeof shortcodes === 'number') {
		shortcodes = String(shortcodes).split(',')
	}
	let wpNowConfigs = shortcodes.map((versions) => {
		const wpNowConfig = versionParser(versions)
		if (!wpNowConfig || !(phpVersions.includes(wpNowConfig.php))) {
			console.warn(`Skipped invalid or unsupported PHP version shortcode: ${versions}\n`)
			return false
		}
		const { latest: removedKey, ...wpVersionsNoLatest } = wpVersions
		if (wpVersionsNoLatest[wpNowConfig.wp]) {
			wpNowConfig.wp = wpVersionsNoLatest[wpNowConfig.wp]
		} else if (!isValidVersion(wpNowConfig.wp, Object.values(wpVersionsNoLatest))) {
			wpNowConfig.wp = 'latest'
		}
		return wpNowConfig
	}).filter(Boolean)
	override && wpNowConfigs.unshift(override)

	let blueprint = {}
	if (blueprintBaseFile) {
		if (!isAbsolute(blueprintBaseFile)) {
			blueprintBaseFile = join(localRoot, blueprintBaseFile)
		}
		if (existsSync(blueprintBaseFile)) {
			blueprint = await loadJsonFile(blueprintBaseFile)
		}
	}
	blueprint = await getBlueprintPatch(blueprint, serverRoot, localRoot)

	wpNowConfigs = await Promise.all(
		wpNowConfigs.map(wpNowConfig => {
			login && (blueprint.login = login)
			wpNowConfig.blueprint = JSON.parse(JSON.stringify(blueprint))
			return getWpNowConfigPatch(wpNowConfig, serverRoot, localRoot)
		}),
	)

	return wpNowConfigs
}

export async function getBlueprintPatch(blueprint, serverDir, localDir) {
	blueprint ??= {}
	blueprint.constants ??= {}
	blueprint.constants.PLAYGROUND_INSTANCE_FINGERPRINT = '{dynamic-per-instance}'

	blueprint.steps ??= []
	blueprint.steps.forEach(step => {
		if (step.step === 'activatePlugin') {
			if (Object.keys(step).length === 1 || step.pluginPath === '.') {
				step.pluginPath = basename(localDir)
			}
			if (step.pluginPath && !step.pluginPath.includes('/')) {
				step.pluginPath = `${serverDir}/wp-content/plugins/${step.pluginPath}`
			}
		} else if (step.step === 'activateTheme') {
			if (Object.keys(step).length === 1 || step.themeFolderName === '.') {
				step.themeFolderName = basename(localDir)
			}
		}
	})
	blueprint.steps.unshift({
		step: 'writeFile',
		path: `${serverDir}/wp-content/mu-plugins/0-fix-auto-login.php`,
		data: await readFile(join(dirname(fileURLToPath(import.meta.url)), 'php', '0-fix-auto-login.php'), 'utf8'),
	})

	return blueprint
}

// Call this after the Playground CLI resolves. The Playground CLI and the Blueprint compiler add steps
// (auto-mount activation, login) after ours, so a Blueprint step cannot signal that the site is ready.
export async function setHealthCheck({ playground }, serverDir = '/wordpress') {
	await playground.writeFile(`${serverDir}/health-check.php`, `<?php echo 'OK';`)
}

// Starts one server and marks it healthy. This is all a server script has to call.
export async function startServer(wpNowConfig) {
	// Imported here, not at the top, so the Playwright config does not load the Playground CLI in every worker
	const { parseOptionsAndRunCLI, internalsKeyForTesting } = await import('@wp-playground/cli')
	setFlagsForCLI(wpNowConfig)
	const result = await parseOptionsAndRunCLI(process.argv.slice(2))
	// No server is running. The CLI already printed the reason, for example a rejected flag
	if ('exitCode' in result) process.exit(result.exitCode)
	// ponytail: the CLI has no public access to its server here, so check this key after each CLI upgrade
	const server = result[internalsKeyForTesting].cliServer
	await setHealthCheck(server)
	return server
}

export async function getWpNowConfigPatch(wpNowConfig, serverDir, localDir) {
	const playgroundFingerprint = generateServerFingerprint(wpNowConfig.port)
	const blueprintFilename = join(os.tmpdir(), `wp-playground`, `blueprint_${playgroundFingerprint.replace(/[~]/g, '_').replace(/[.]/g, '-')}.json`)
	wpNowConfig.blueprint.constants.PLAYGROUND_INSTANCE_FINGERPRINT = playgroundFingerprint
	if (wpNowConfig?.php) {
		wpNowConfig.blueprint.preferredVersions ??= {}
		wpNowConfig.blueprint.preferredVersions.php = wpNowConfig.php
		wpNowConfig.blueprint.preferredVersions.wp ??= wpNowConfig?.wp ?? 'latest'
	}
	if (wpNowConfig?.blueprint?.preferredVersions?.php && !wpNowConfig?.blueprint?.preferredVersions?.wp) {
		wpNowConfig.blueprint.preferredVersions.wp = 'latest'
	}
	await mkdir(dirname(blueprintFilename), { recursive: true })
	await writeFile(blueprintFilename, JSON.stringify(wpNowConfig.blueprint, null, 4))
	wpNowConfig.blueprint = blueprintFilename.replaceAll('\\', '/')
	return wpNowConfig
}

// Flags of this package, not of the Playground CLI. CLI 3 rejects flags that it does not know
const OWN_FLAGS = /^-+(versions|browsers|local-root|base-blueprint|server-cmd|wp-now)(=|$)/

export function setFlagsForCLI(wpNowConfig) {
	process.argv = process.argv.filter(arg => !OWN_FLAGS.test(arg))
	process.argv.splice(2, process.argv[2]?.startsWith('--') ? 0 : 1, 'server')

	const overrideKeys = ['php', 'wp', 'port', 'blueprint']

	overrideKeys.forEach(prefix => {
		if (wpNowConfig?.[prefix]) {
			const flag = `--${prefix}=${wpNowConfig?.[prefix]}`
			const idx = process.argv.findIndex(item => item.startsWith(`--${prefix}=`))
			idx > -1 ? process.argv[idx] = flag : process.argv.push(flag)
		}
	})
}

export async function rmWpPlaygroundTempDir(dryRun = false) {
	const wpPlaygroundDir = join(os.tmpdir(), 'wp-playground')

	if (!existsSync(wpPlaygroundDir.replaceAll('\\', '/'))) {
		return `None. ( Dir: ${wpPlaygroundDir.replaceAll('\\', '/')} )`
	}

	let entries = await readdir(wpPlaygroundDir)
	entries.unshift(wpPlaygroundDir.replaceAll('\\', '/'))

	!dryRun && await rm(wpPlaygroundDir, { recursive: true, force: true })

	return entries.length ? entries : `None. ( Dir: ${wpPlaygroundDir.replaceAll('\\', '/')} )`
}

export async function rmWpNowOutdatedWordPress(wpConfig, dryRun = false) {
	const cacheDir = join(os.homedir(), '.wordpress-playground')

	if (!existsSync(cacheDir)) {
		return `None. ( Dir: ${cacheDir.replaceAll('\\', '/')} )`
	}

	const entries = await readdir(cacheDir)

	if (arguments[0] === '*') {
		!dryRun && await rmContents(cacheDir)
		entries.unshift(cacheDir.replaceAll('\\', '/'))
		return entries.length > 1 ? entries : `None. ( Dir: ${cacheDir.replaceAll('\\', '/')} )`
	}

	const currentVersions = new Set(Object.values(await getWpVersions({ latest: false })))
	const keepFiles = ['sqlite.zip']

	const outdatedFiles = entries.filter(file => {
		if (keepFiles.includes(file)) return false
		const match = file.match(/^(?:prebuilt-wp-content-for-wp-)?(.+)\.zip$/i)
		return match && !currentVersions.has(match[1])
	}).map(file => join(cacheDir, file))

	!dryRun && await rmAll(outdatedFiles)
	return outdatedFiles.length ? outdatedFiles.map(file => file.replaceAll('\\', '/')) : `None. ( Dir: ${cacheDir.replaceAll('\\', '/')} )`
}
