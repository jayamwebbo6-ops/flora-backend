const express = require('express');
const router = express.Router();
const stockReservationController = require('../controller/stockReservationController');
const verifyToken = require('../middleware/authMiddleware');

router.post('/reserve', verifyToken, stockReservationController.reserveStock);
router.post('/release', verifyToken, stockReservationController.handleManualRelease);

module.exports = router;
