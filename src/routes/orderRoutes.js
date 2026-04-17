const express = require('express');
const router = express.Router();
const orderController = require('../controller/orderController');
const authMiddleware = require('../middleware/authMiddleware');

/**
 * Customer Order Routes
 */
router.post('/create', authMiddleware, orderController.createOrder);
router.get('/my-orders', authMiddleware, orderController.getUserOrders);
router.put('/cancel/:id', authMiddleware, orderController.cancelOrderUser);

/**
 * Admin Order Management Routes
 * Protected by authMiddleware + userType check
 */
const adminCheck = (req, res, next) => {
    if (req.userType !== 'admin') {
        return res.status(403).json({ success: false, message: 'Admin access required' });
    }
    next();
};

router.get('/admin/all', authMiddleware, adminCheck, orderController.getAllOrdersAdmin);
router.get('/admin/:id', authMiddleware, adminCheck, orderController.getOrderDetailsAdmin);
router.put('/admin/status/:id', authMiddleware, adminCheck, orderController.updateOrderStatusAdmin);
router.put('/admin/payment/:id', authMiddleware, adminCheck, orderController.updatePaymentStatusAdmin);

module.exports = router;
