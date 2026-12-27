<?php

/**
 * Plugin Name: Render WP Helpers
 * Plugin URI: https://renderdev.com
 * Version: 1.1.2
 * Description: Additional classes and functions to help with writing code for WordPress
 * Author: Phil Faciana
 * Author URI: https://renderdev.com/
 * GitHub URI: pfaciana/wp-helpers
 * Remote File: composer.json
 * Release Asset: wp-helpers.zip
 * Requires PHP: 7.4
 * Requires at least: 5.5.1
 * License: GPLv2 only
 * License URI: https://www.gnu.org/licenses/old-licenses/gpl-2.0.html
 */

//defined( 'ABSPATH' ) || exit;

add_action( 'wp_footer', function () {
	echo '<h1>WP Helpers Loaded!</h1>';
	var_dump( phpversion());
	$slices = explode( '.',  phpversion() );
	echo '<h3>' . $slices[0] . $slices[1] . '</h3>';
	echo '<pre>';
	var_dump( 'PLAYGROUND_INSTANCE_FINGERPRINT: ' . ( defined( 'PLAYGROUND_INSTANCE_FINGERPRINT' ) ? PLAYGROUND_INSTANCE_FINGERPRINT : 'Not defined' ) );

	$dirs = [
		'/',
		'/internal/',
		'/internal/shared/',
		'/internal/shared/preload/',
		'/internal/shared/mu-plugins/',
		'/wordpress/',
		'/wordpress/wp-content/',
		'/wordpress/wp-content/mu-plugins',
		'/wordpress/wp-content/plugins',
	];
	foreach ( $dirs as $dir ) {
		echo '<hr>';
		echo '<h2>' . $dir . '</h2>';
		var_dump( scandir( $dir ) );
		echo '<hr>';
	}

	$files = [
		'/internal/eval.php',
		'/internal/shared/preload/0-sqlite.php',
		'/internal/shared/preload/env.php',
		'/internal/shared/preload/phpinfo.php',
		'/internal/shared/mu-plugins/1-auto-login.php',
		'/internal/shared/consts.json',
		'/wordpress/wp-config.php',
	];
	foreach ( $files as $file ) {
		echo '<hr>';
		echo '<h2>' . $file . '</h2>';
		echo '<textarea style="height: 75vh; width: 90vw; max-width: 1000px;">';
		echo file_get_contents( $file );
		echo '</textarea>';
		echo '<hr>';
	}


	$items = [
		'$_SERVER'  => $_SERVER,
		'$_ENV'     => $_ENV,
		'$_COOKIE'  => $_COOKIE,
		'$_SESSION' => $_SESSION,
	];
	foreach ( $items as $name => $item ) {
		echo '<hr>';
		echo '<h2>' . $name . '</h2>';
		var_dump( $item );
		echo '<hr>';
	}

	echo '</pre>';

	echo phpinfo();
} );