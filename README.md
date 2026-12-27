# wp-now playwright testing

The purpose of this project is to quickly and easily integrate WordPress [Playground](https://wordpress.github.io/wordpress-playground/) environments with Microsoft's [Playwright](https://playwright.dev/) with minimal setup. It uses [`WordPress Playground CLI`](https://github.com/WordPress/wordpress-playground/tree/trunk/packages/playground/cli) as the bridge for end-to-end testing of WordPress plugins and themes. This runs locally and does not require Docker or other global installs.

## Getting Started

```bash
npm i -D wp-now-playwright-testing @wp-playground/cli @playwright/test
```

NOTE: Both `@wp-playground/cli` and `@playwright/test` are required peer dependencies. Because WordPress Playground is still in active development, these are not automatically included. This allows you to pin specific versions that match your project's compatibility requirements. Version 3.1.72 or newer of `@wp-playground/cli` is required.

For a complete, working plugin project, see the `example/` folder.

## Usage

In its most basic form, all you have to do is import into your `playwright.config.js`, then get the `projects` and `webServer` output from the `getPlaywrightConfig` function and pass it to your Playwright config, shown below. That's it!

1. Add `wp-now-playwright-testing` to your Playwright config...

```js
// playwright.config.js

import { defineConfig } from '@playwright/test'
import { getPlaywrightConfig } from 'wp-now-playwright-testing'

const { projects, webServer } = await getPlaywrightConfig()

// You can modify projects and webServer here, if needed

const config = {
	/* The rest of your config */
	// ...

	/* Configure projects for major browsers */
	projects,

	/* Run your local dev server before starting the tests */
	webServer,
}
/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig(config)
```

2. Run your Playwright tests with additional environment variables...

```bash
cross-env USE_VERSIONS=8472,8471,8372 USE_BROWSERS=chrome,firefox,safari USE_FLAGS="--auto-mount" npx playwright test -c playwright.config.js
```

NOTE: `--auto-mount` loads your plugin or theme from the current folder. Without it, your tests run on an empty WordPress site.

This command uses `cross-env` to set environment variables, but you can set the environment variables any way you'd like. This will spin up multiple environments at once and test them based on your project's Playwright tests. If you don't add the environment variables, it will default to just Chrome with PHP 8.4 and the latest version of WordPress (shortcode `84`, which resolves to port `8499`). For a better understanding of the customizations via environment variables, we'll need to go over some of the basics of how this works, as seen in the next section.

## How it works

### wp-now-serve

This project uses the `@wp-playground/cli` repo to spin up the playground environments in the background. If you go to the `@wp-playground/cli` docs, they show you how to use their code via npx or installed globally. However, we're not going to use it that way. Instead, we're going to programmatically use it in our JavaScript code. The binary command `wp-now-serve`, provided by this project, is just a wrapper and can be used the same way the `@wp-playground/cli` docs outline. Think of it like replacing `npx @wp-playground/cli@latest server` with `wp-now-serve`.

```bash
# Instead of...
npx @wp-playground/cli@latest server --wp=6.8 --php=8.4

# You can...
wp-now-serve --wp=6.8 --php=8.4
```

`wp-now-serve` supports the following optional `@wp-playground/cli` arguments:

- `--php=<version>`: The version of PHP to use.
- `--port=<port>`: The port number on which the server will listen.
- `--wp=<version>`: The version of WordPress to use.

NOTE: `--blueprint` is not passed through. This project generates a Blueprint for each environment. Use `--base-blueprint` to add your own Blueprint steps, as described below.

But, there is one additional optional argument (this is not supported in `@wp-playground/cli`):

- `--versions=<versions[]>`: Comma-delimited set of custom shortcodes to launch multiple environments at once

An example of a `--versions` value is `83721234,8471,84` which gets converted to three environments...

* `83721234` = PHP: `8.3`, WordPress: `7.2` and Port: `1234`
* `8471` = PHP: `8.4`, WordPress: `7.1` and Port: `8471`
* `84` = PHP: `8.4`, WordPress: `Latest` and Port: `8499`

...they all get spun up with that single command.

Let's explain how `--versions` shortcodes work...

- The first 2 digits (required) represent the PHP version
- The next 2 digits (optional) represent the WP version
  - The patch version will always be the latest patch
  - If these 2 digits are missing, it defaults to the latest version of WordPress
- The next 4/5 digits (optional) represent the port
  - Anything less than 4 or more than 5 digits will be ignored
  - If missing, defaults to PHP and WP versions concatenated
    - Missing WordPress version defaults to the number 99 (as seen above)
- RC and beta versions have exceptions
  - You must use the full version (i.e. `7.3-RC1`) in replacement of the 3rd and 4th digits
    - e.g. `847.3-RC1` or `837.3-beta1`
  - The release candidate or beta version MUST be the latest option available
    - If you need an outdated version of WordPress, you must use the previous `--wp` flag

For additional examples of how to use `--versions` shortcodes, see the `src/wp-now.test.js` test file

### Integration with Playwright

Now that you understand how to spin up multiple environments at once, we can integrate into our end-to-end testing. Everything from the last section will be done for you by passing the flags as environment variables to your Playwright test config. With Playwright, use the environment variables. Playwright rejects unknown command line flags, and its worker processes do not receive them. The command line flags work with `wp-now-serve`. Here is the list of all env/flags available.

| CLI Flag           | process.env.*         | Default Value                        | Description                                                        |
|--------------------|-----------------------|--------------------------------------|--------------------------------------------------------------------|
| `--php`            | `PHP`                 | `null`                               | The version of PHP to use                                          |
| `--wp`             | `WP`                  | `null`                               | The version of WordPress to use                                    |
| `--port`           | `PORT`                | `null`                               | The port number on which the server will listen                    |
| `--versions`       | `USE_VERSIONS`        | `84`                                 | PHP/WP/Port shortcodes                                             |
| `--browsers`       | `USE_BROWSERS`        | `chrome`                             | Browsers shortcodes                                                |
|                    | `USE_FLAGS`           | `null`                               | CLI Flags to pass through to the `@wp-playground/cli`              |
| `--login`          | `LOGIN`               | `null`                               | Force `admin` login on server start                                |
| `--local-root`     | `LOCAL_ROOT`          | `process.cwd()`                      | The root location of the WordPress project to use. Defaults to cwd |
| `--base-blueprint` | `BASE_BLUEPRINT_FILE` | `.wp-playground/blueprint.base.json` | Your custom blueprint file                                         |
| `--server-cmd`     | `SERVER_CMD`          | `wp-now-serve-playwright`            | Command to run for the Playwright webserver                        |

With `wp-now-serve`, the command line flags are checked first, then fallback to ENV, then lastly, the default value. This project is designed to work best when most of the options are left to their default values, but it's important to note you do have the option to override things, if needed.

### Additional argument info

#### USE_BROWSERS / `--browsers`

Like USE_VERSIONS/`--versions`, this is a comma-separated list of shortcodes. These are slugified versions of Playwright's device names. You can use the `-l` suffix for landscape and skip the desktop prefix. Some examples of slugified strings are...

* `galaxy-s9+-l` for the  `Galaxy S9+ landscape` device
* `chrome-hidpi` for the `Desktop Chrome HiDPI` device
* For devices with multiple versions (like `iphone`, `ipad` and `pixel`), if no version is specified, the latest version will be used.
  * So if `iPhone 15 Pro Max` is the highest version of the iPhone at the time, `iphone` will be the same as `iphone-15-pro-max`
    This is designed so the most used shortcodes would be... `chrome,firefox,safari,pixel,iphone,ipad`
    You only need more complex shortcodes when your use case is more granular.

For more details on how shortcode works, see the `src/playwright.test.js` test file.

#### SERVER_CMD/`--server-cmd`

This, again, should probably not be altered. It is the command that runs when Playwright spins up a server for testing. Playwright passes the settings for one server in the `process.env.WP_NOW` variable, as JSON.

If you want to make your own script, this is all it needs:

```js
#!/usr/bin/env node
import { startServer } from 'wp-now-playwright-testing'

await startServer(JSON.parse(process.env.WP_NOW))
```

`startServer()` starts WordPress and then writes the `/health-check.php` file. Playwright waits for that file before it runs your tests.

If you start the server yourself with `@wp-playground/cli`, you must call `setHealthCheck()` with the result of `runCLI()`. Without it, Playwright fails with `Timed out waiting ... from config.webServer`.

#### BASE_BLUEPRINT_FILE/`--base-blueprint`

This specifies the path to your base Blueprint file. The default is `.wp-playground/blueprint.base.json` relative to your project root. The Blueprint is processed and enhanced with:

- Auto-resolution of `pluginPath: "."` to your project directory name
- Injection of the `0-fix-auto-login.php` MU-plugin (fixes stale cookie issues)

If your plugin needs another plugin, activate that plugin first. This example downloads WooCommerce, and then activates your plugin:

```json
{
	"login": true,
	"steps": [
		{
			"step": "installPlugin",
			"pluginData": { "resource": "wordpress.org/plugins", "slug": "woocommerce" },
			"options": { "activate": true }
		},
		{ "step": "activatePlugin", "pluginPath": "." }
	]
}
```

If the other plugin is a local folder, load it with `--mount` and use `activatePlugin` with its folder name. The `example/` folder shows this.

See the [WordPress Playground Blueprints documentation](https://wordpress.github.io/wordpress-playground/blueprints/) for Blueprint syntax.

#### Cleanup script

Over time, old and outdated directories can build up on your system. It's best to clean them up from time to time. So this project comes with a script to help clean up old or outdated directories.

```bash
wp-now-clean -bp -wp -pw --simulate
```

| Flag                  | Default Value | Description                                                |
|-----------------------|---------------|------------------------------------------------------------|
| `--wordpress`, `-wp`  | `false`       | Remove outdated WordPress installations                    |
| `--playwright`, `-pw` | `false`       | Remove outdated Playwright browser installations           |
| `--blueprint`, `-bp`  | `false`       | Remove old blueprint.json files stored in the $TEMP dir    |
| `--all`               | `false`       | Force delete ALL directories, even if they're not outdated |
| `--simulate`          | `false`       | Run in simulation mode without actually deleting files     |

You may want to run simulation mode `--simulate` first, to see what will actually get deleted.

#### Example scripts

**Basic server commands:**

```json
{
	"scripts": {
		"serve": "wp-now-serve --auto-mount",
		"serve:env": "cross-env USE_VERSIONS=8472,8471,8372 wp-now-serve --auto-mount",
		"serve:args": "wp-now-serve --versions=8472,8471,8372 --auto-mount"
	}
}
```

**Cleanup commands:**

```json
{
	"scripts": {
		"clean:simulate": "wp-now-clean -wp -pw -bp --simulate",
		"clean": "wp-now-clean -wp -pw -bp"
	}
}
```

### Customizations without ENV and CLI flags

There is a third option that is less flexible. You can configure its usage directly in the `playwright.config.js` file

```js
// playwright.config.js

import { defineConfig } from '@playwright/test'
import { getPlaywrightConfig, getWpNowConfigs } from 'wp-now-playwright-testing'

await getWpNowConfigs({ versions: '8472,8471,8372' })
const { projects, webServer } = await getPlaywrightConfig({ browsers: 'chrome,firefox,safari' })

/* You can modify projects or webServer here for additional control */

const config = {
	/* Configure projects for major browsers */
	projects,
	/* Run your local dev server before starting the tests */
	webServer,
}
export default defineConfig(config)
```

Normally the `getWpNowConfigs()` function is called behind the scenes using the ENV and/or CLI flags. However, if you don't want to use it in that way, or you want to override it, you can call it directly (before calling `getPlaywrightConfig()` as shown above). You can also make customizations to the Playwright options here, as well. However, you may find this to be less flexible when automating different scripts.

## CLI Interface

This package provides binary commands for managing WordPress Playground environments:

### Binary Commands

#### `wp-now-serve`

Starts one or more WordPress Playground servers for development and testing.

```bash
# Start server with default settings
wp-now-serve

# Start server with specific PHP and WordPress versions
wp-now-serve --php=8.4 --wp=6.8

# Start multiple environments using version shortcodes
wp-now-serve --versions=8472,8471,8372
```

#### `wp-now-clean`

Cleans up outdated WordPress, Playwright, and Blueprint files to free up disk space.

```bash
# Simulate cleanup (see what would be deleted)
wp-now-clean -wp -pw -bp --simulate

# Clean up outdated files
wp-now-clean -wp -pw -bp

# Clean up everything (use with caution)
wp-now-clean -wp -pw -bp --all
```

### NPX Usage

You can also use the main CLI router to access any of these commands:

```bash
# These are equivalent to the binary commands above
npx wp-now-playwright-testing serve
npx wp-now-playwright-testing clean

# Pass arguments through the router
npx wp-now-playwright-testing serve --php=8.4 --wp=6.8
npx wp-now-playwright-testing clean -wp -pw -bp --simulate
```

## Quick recap

Install package

```bash
npm i -D wp-now-playwright-testing @wp-playground/cli @playwright/test
```

Call from your Playwright config

```js
import { defineConfig } from '@playwright/test'
import { getPlaywrightConfig } from 'wp-now-playwright-testing'

const { projects, webServer } = await getPlaywrightConfig()
const config = {
	projects,
	webServer,
}
export default defineConfig(config)
```

Run your Playwright tests with environment variables set

```bash
cross-env USE_VERSIONS=8472,8471,8372 USE_BROWSERS=chrome,firefox,safari USE_FLAGS="--auto-mount --login" npx playwright test
```

That's it, you're done!
