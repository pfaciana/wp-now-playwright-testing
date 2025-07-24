#!/usr/bin/env node
import { parseOptionsAndRunCLI } from '@wp-playground/cli'
import { getFlag } from '../src/common.js'
import { setFlagsForCLI } from '../src/wp-now.js'

const WP_NOW = getFlag('wp-now') ?? JSON.parse(process.env.WP_NOW ?? '{}')
setFlagsForCLI(WP_NOW)
await parseOptionsAndRunCLI()
