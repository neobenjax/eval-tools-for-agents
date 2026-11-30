<?php
/**
 * Enqueue front-end scripts outside post content so unfiltered_html never strips them.
 */
add_action('wp_enqueue_scripts', function () {
    wp_enqueue_script(
        'northstar-faq',
        get_theme_file_uri('assets/faq.js'),
        [],
        '1.0.0',
        true
    );
});
