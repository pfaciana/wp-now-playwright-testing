<?php

if ( !defined( 'HEALTH_CHECK_DELAY' ) ) {
	define( 'HEALTH_CHECK_DELAY', 3 );
}

sleep( HEALTH_CHECK_DELAY );

echo 'OK(', HEALTH_CHECK_DELAY, ')';

exit;