#!/usr/bin/env node
import { getFlag } from '../src/common.js'
import { startServer } from '../src/wp-now.js'

const WP_NOW = getFlag('wp-now') ?? JSON.parse(process.env.WP_NOW ?? '{}')
await startServer(WP_NOW)
