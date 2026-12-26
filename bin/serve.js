#!/usr/bin/env node
import isPortReachable from 'is-port-reachable'
import { getWpNowConfigs, startServer } from '../index.js'

const wpNowConfigs = await getWpNowConfigs()
for (const wpNowConfig of wpNowConfigs) {
	console.group(`php = ${wpNowConfig.php} | wp = ${wpNowConfig.wp} | port = ${wpNowConfig.port}`)
	if (!await isPortReachable(wpNowConfig.port, { host: 'localhost' })) {
		await startServer(wpNowConfig)
		console.log('Started...')
	} else {
		console.log(`Skipped, port ${wpNowConfig.port} is already in use...`)
	}
	console.groupEnd()
}