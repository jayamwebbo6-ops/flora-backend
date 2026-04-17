const express = require('express');
const router = express.Router();
const sizeController = require('../controller/sizeController');
const authMiddleware = require('../middleware/authMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');

router.get('/', sizeController.getAllSizes);
router.post('/', authMiddleware, adminMiddleware, sizeController.createSize);
router.put('/:id', authMiddleware, adminMiddleware, sizeController.updateSize);
router.delete('/:id', authMiddleware, adminMiddleware, sizeController.deleteSize);

module.exports = router;
