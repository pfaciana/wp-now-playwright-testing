#!/usr/bin/env node
import { parseOptionsAndRunCLI } from '@wp-playground/cli'
import isPortReachable from 'is-port-reachable'
import { getWpNowConfigs, setFlagsForCLI } from '../index.js'

const wpNowConfigs = await getWpNowConfigs()
for (const wpNowConfig of wpNowConfigs) {
	console.group(`php = ${wpNowConfig.php} | wp = ${wpNowConfig.wp} | port = ${wpNowConfig.port}`)
	if (!await isPortReachable(wpNowConfig.port, { host: 'localhost' })) {
		setFlagsForCLI(wpNowConfig)
		await parseOptionsAndRunCLI()
		console.log('Started...')
	} else {
		console.log(`Skipped, port ${wpNowConfig.port} is already in use...`)
	}
	console.groupEnd()
}