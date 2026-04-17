const express = require('express');
const router = express.Router();
const contactController = require('../controller/contactController');

/**
 * Handle Contact Us request
 */
router.post('/submit', contactController.submitContactForm);

module.exports = router;
