<?php

/**
 * Plugin Name: Demo
 * Plugin URI: https://renderdev.com
 * Version: 1.0.0
 * Description: A Demo
 * Author: Phil Faciana
 * Author URI: https://renderdev.com/
 */

defined( 'ABSPATH' ) || exit;

add_action( 'wp_footer', function () {
	echo '<h1>WP Demo Loaded</h1>';
} );