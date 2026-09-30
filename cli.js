#!/usr/bin/env node
const command = process.argv[2] ?? 'serve'
const remainingArgs = process.argv.slice(3)
const originalArgv = process.argv

// Pass-through arguments to the target script
process.argv = [process.argv[0], process.argv[1], ...remainingArgs]

async function routeCommand() {
	try {
		await import(`./bin/${command}.js`)
	} catch (error) {
		if (error.code === 'ERR_MODULE_NOT_FOUND') {
			console.error(`Command '${command}' not found. Available commands are in ./bin/\n${error.message}`)
		} else {
			console.error('Error executing command:', error.message)
		}
		process.exit(1)
	} finally {
		// Restore original argv
		process.argv = originalArgv
	}
}

await routeCommand()