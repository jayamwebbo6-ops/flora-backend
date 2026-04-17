const express = require('express');
const router = express.Router();
const colorController = require('../controller/colorController');
const authMiddleware = require('../middleware/authMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');

router.get('/', colorController.getAllColors);
router.post('/', authMiddleware, adminMiddleware, colorController.createColor);
router.put('/:id', authMiddleware, adminMiddleware, colorController.updateColor);
router.delete('/:id', authMiddleware, adminMiddleware, colorController.deleteColor);

module.exports = router;
