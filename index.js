import { resolve } from 'node:path'
import { getFlag, getBooleanInput } from './src/common.js'
import { getPlaywrightConfig as setPlaywrightConfig } from './src/playwright.js'
import { setFlagsForCLI, setHealthCheck, startServer, getWpNowConfigs as setWpNowConfigs } from './src/wp-now.js'

const USE_FLAGS = process.env.USE_FLAGS ?? null

const PHP = getFlag('php', null, false) ?? process.env.PHP ?? null
const WP = getFlag('wp', null, false) ?? process.env.WP ?? null
const PORT = getFlag('port') ?? process.env.PORT ?? null
const LOGIN = getFlag('login') ?? getBooleanInput(process.env.LOGIN)

const USE_VERSIONS = getFlag('versions') ?? process.env.USE_VERSIONS ?? ((PHP || WP || PORT) ? null : '84')
const USE_BROWSERS = getFlag('browsers') ?? process.env.USE_BROWSERS ?? 'chrome'

const LOCAL_ROOT = getFlag('local-root') ?? process.env.LOCAL_ROOT ?? process.cwd()

const BASE_BLUEPRINT_FILE = getFlag('base-blueprint') ?? process.env.BASE_BLUEPRINT_FILE ?? '.wp-playground/blueprint.base.json'

const SERVER_CMD = getFlag('server-cmd') ?? process.env.SERVER_CMD ?? 'wp-now-serve-playwright'

const getWpNowConfigs = (function() {
	let wpNowConfigs = null
	return async function(options = {}) {
		const { useCache, setCache, versions, cliFlags, ...wpConfigOptions } = {
			...{
				useCache: true,
				setCache: true,
				versions: USE_VERSIONS,
				localRoot: resolve(LOCAL_ROOT),
				blueprintBaseFile: BASE_BLUEPRINT_FILE,
				login: LOGIN,
				cliFlags: USE_FLAGS,
				// 9400 is the default port of `@wp-playground/cli`
				override: (PHP || WP || PORT) ? { php: PHP, wp: WP, port: PORT ?? 9400 } : null,
			}, ...options,
		}

		if (useCache && wpNowConfigs) {
			return wpNowConfigs
		}
		let tmpWpNowConfigs = await setWpNowConfigs(versions, wpConfigOptions)
		return setCache ? (wpNowConfigs = tmpWpNowConfigs) : tmpWpNowConfigs
	}
})()
const getPlaywrightConfig = (function() {
	let playwrightConfig = null
	return async function(options = {}) {
		const { useCache, setCache, serverCmd, cliFlags, browsers, addMetadata } = {
			...{
				useCache: true,
				setCache: true,
				serverCmd: SERVER_CMD,
				cliFlags: USE_FLAGS,
				browsers: USE_BROWSERS,
				addMetadata: true,
			}, ...options,
		}

		if (useCache && playwrightConfig) {
			return playwrightConfig
		}
		const tmpPlaywrightConfig = setPlaywrightConfig(await getWpNowConfigs(), serverCmd, {
			devices: browsers,
			cliFlags,
			addMetadata,
		})
		return setCache ? (playwrightConfig = tmpPlaywrightConfig) : tmpPlaywrightConfig
	}
})()

export { getWpNowConfigs, setFlagsForCLI, setHealthCheck, startServer, getPlaywrightConfig }
