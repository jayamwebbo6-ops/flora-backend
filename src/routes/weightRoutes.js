const express = require('express');
const router = express.Router();
const weightController = require('../controller/weightController');
const authMiddleware = require('../middleware/authMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');

router.get('/', weightController.getAllWeights);
router.post('/', authMiddleware, adminMiddleware, weightController.createWeight);
router.put('/:id', authMiddleware, adminMiddleware, weightController.updateWeight);
router.delete('/:id', authMiddleware, adminMiddleware, weightController.deleteWeight);

module.exports = router;
