<?php

/**
 * Fix auto-login issue with old cookies persisting
 */
function playground_manage_instance_fingerprint ()
{
	// Check if the fingerprint constant is available
	if ( !defined( 'PLAYGROUND_INSTANCE_FINGERPRINT' ) ) {
		return error_log( 'Playground Fingerprint Manager: PLAYGROUND_INSTANCE_FINGERPRINT constant not defined' );
	}

	$current_fingerprint = PLAYGROUND_INSTANCE_FINGERPRINT;
	$cookie_name         = 'playground_instance_fingerprint';
	$stored_fingerprint  = $_COOKIE[$cookie_name] ?? NULL;

	if ( empty( $stored_fingerprint ) || $stored_fingerprint !== $current_fingerprint ) {
		$prefixes = [
			'playground_auto_login_',
			'playground_instance_',
			'wordpress_logged_in_',
		];
		foreach ( $prefixes as $prefix ) {
			foreach ( $_COOKIE as $cookie_name_key => $cookie_value ) {
				if ( strncmp( $cookie_name_key, $prefix, strlen( $prefix ) ) === 0 ) {
					setcookie( $cookie_name_key, '', time() - 3600, '/' );
					unset( $_COOKIE[$cookie_name_key] );
				}
			}
		}

		setcookie( $cookie_name, $current_fingerprint, 0, '/' );
		$_COOKIE[$cookie_name] = $current_fingerprint;
	}
}

// Hook into WordPress initialization to run our fingerprint management
// Priority 0 ensures this runs BEFORE the built-in auto-login functionality (priority 1)
add_action( 'init', 'playground_manage_instance_fingerprint', 0 );