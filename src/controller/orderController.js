const { Order, OrderItem, Cart, Product, User, StockReservation } = require('../models/association');
const sequelize = require('../config/db');
const { Op } = require('sequelize');
const sendEmail = require('../utils/email');
const generateOrderConfirmationEmail = require('../utils/orderConfirmationEmail');

/**
 * Generate Custom Order ID: ORD-YYYY-XXX
 */
const generateOrderId = async (transaction) => {
    try {
        const year = new Date().getFullYear();
        const pattern = `ORD-${year}-%`;

        const lastOrder = await Order.findOne({
            where: { orderId: { [Op.like]: pattern } },
            order: [['id', 'DESC']],
            transaction
        });

        let nextNumber = 1;
        if (lastOrder) {
            const parts = lastOrder.orderId.split('-');
            const lastNum = parseInt(parts[parts.length - 1]);
            if (!isNaN(lastNum)) nextNumber = lastNum + 1;
        }

        return `ORD-${year}-${String(nextNumber).padStart(3, '0')}`;
    } catch (error) {
        console.error('Error generating Order ID:', error);
        throw error;
    }
};

/**
 * Handle Order Placement (Pay Action)
 */
exports.createOrder = async (req, res) => {
    const transaction = await sequelize.transaction();
    try {
        const { shippingAddress, totalAmount, paymentMethod, items } = req.body;
        const userId = req.user.id;

        if (!items || items.length === 0) {
            throw new Error('Order items are required');
        }

        const orderIdStr = await generateOrderId(transaction);

        // 1. Create the base Order record
        // Logic: If 'paid' -> status: processing
        // If 'failed' -> status: cancelled
        // Else -> status: pending
        const order = await Order.create({
            orderId: orderIdStr,
            userId,
            totalAmount,
            shippingAddress: typeof shippingAddress === 'object' ? JSON.stringify(shippingAddress) : shippingAddress,
            paymentMethod: paymentMethod || 'COD',
            status: req.body.paymentStatus === 'paid' ? 'processing' : (req.body.paymentStatus === 'failed' ? 'cancelled' : 'pending'),
            paymentStatus: req.body.paymentStatus || 'pending'
        }, { transaction });

        // 2. Process items
        const { reservationIds } = req.body;

        for (const item of items) {
            const product = await Product.findByPk(item.productId, { transaction });
            if (!product) {
                throw new Error(`Product with ID ${item.productId} no longer exists.`);
            }

            const totalPrice = parseFloat(item.price) * parseInt(item.quantity);

            await OrderItem.create({
                orderId: order.id,
                productId: item.productId,
                color: item.color || 'Standard',
                size: item.size || null,
                weight: item.weight || null,
                quantity: parseInt(item.quantity),
                price: parseFloat(item.price),
                totalPrice: totalPrice,
                image: item.image
            }, { transaction });

            // 3. Mark Reservation as Completed (if provided AND payed)
            if (reservationIds && reservationIds.length > 0 && req.body.paymentStatus === 'paid') {
                await StockReservation.update(
                    { status: 'completed' },
                    {
                        where: {
                            id: reservationIds,
                            productId: item.productId,
                            variantColor: item.color,
                            status: 'pending'
                        },
                        transaction
                    }
                );
                // FALLBACK: Manual stock deduction if reservation system not used (legacy/direct)
                let variants = typeof product.variants === 'string' ? JSON.parse(product.variants) : product.variants;

                const vIdx = variants.findIndex(v => {
                    const normalize = (val) => (val || '').toString().toLowerCase().trim();
                    const placeholders = ['standard', 'n/a', 'na', 'none', 'null', 'default'];

                    const c1 = normalize(v.color);
                    const c2 = normalize(item.color);
                    const colorMatch = (c1 === c2) || (placeholders.includes(c1) && placeholders.includes(c2)) || (!c1 && !c2) || (placeholders.includes(c1) && !c2) || (!c1 && placeholders.includes(c2));

                    const s1 = normalize(v.size);
                    const s2 = normalize(item.size);
                    const sizeMatch = (s1 === s2) || (placeholders.includes(s1) && placeholders.includes(s2)) || (!s1 && !s2) || (placeholders.includes(s1) && !s2) || (!s1 && placeholders.includes(s2));

                    const w1 = normalize(v.weight);
                    const w2 = normalize(item.weight);
                    const weightMatch = (w1 === w2) || (placeholders.includes(w1) && placeholders.includes(w2)) || (!w1 && !w2) || (placeholders.includes(w1) && !w2) || (!w1 && placeholders.includes(w2));

                    return colorMatch && sizeMatch && weightMatch;
                });

                const finalIdx = vIdx === -1 ? 0 : vIdx;

                if (variants.length > 0) {
                    const currentQty = parseInt(variants[finalIdx].quantity) || 0;
                    variants[finalIdx].quantity = Math.max(0, currentQty - parseInt(item.quantity));
                    product.variants = variants;
                    await product.save({ transaction });
                }
            }
        }

        // 4. Clear User Cart
        await Cart.destroy({ where: { userId }, transaction });

        await transaction.commit();

        // ── Send order confirmation email ONLY for paid orders ──
        if (req.body.paymentStatus === 'paid') {
            try {
                const userRecord = await User.findByPk(userId, { attributes: ['name', 'email'] });
                if (userRecord?.email) {
                    // Fetch full items with product names for the email
                    const fullItems = await OrderItem.findAll({
                        where: { orderId: order.id },
                        include: [{ model: Product, as: 'product', attributes: ['name'] }]
                    });

                    const { html, attachments } = generateOrderConfirmationEmail({
                        order: {
                            ...order.toJSON(),
                            orderId: orderIdStr
                        },
                        user: userRecord,
                        items: fullItems.map(i => ({
                            name: i.product?.name || 'Product',
                            color: i.color,
                            size: i.size,
                            weight: i.weight,
                            quantity: i.quantity,
                            price: i.price,
                            image: i.image
                        }))
                    });

                    await sendEmail({
                        email: userRecord.email,
                        subject: `🌿 Order Confirmed – ${orderIdStr} | Flora Flowers`,
                        html: html,
                        attachments: attachments
                    });
                }
            } catch (emailErr) {
                // Don't fail the order if email fails — just log it
                console.error('Order confirmation email failed:', emailErr.message);
            }
        }

        return res.status(201).json({
            success: true,
            orderId: orderIdStr,
            message: 'Your floral order has been placed successfully!'
        });

    } catch (error) {
        if (transaction) await transaction.rollback();
        console.error('Order Creation Error:', error);
        return res.status(400).json({
            success: false,
            message: error.message || 'Failed to place your order. Please try again.',
        });
    }
};

/**
 * Retrieve User Specific Orders
 */
exports.getUserOrders = async (req, res) => {
    try {
        const userId = req.userId; // Use req.userId set in middleware
        const orders = await Order.findAll({
            where: { userId },
            include: [{
                model: OrderItem,
                as: 'items',
                include: [{
                    model: Product,
                    as: 'product',
                    attributes: ['id', 'name', 'slug', 'images', 'categoryId']
                }]
            }],
            order: [['createdAt', 'DESC']]
        });
        res.json({ success: true, orders });
    } catch (error) {
        console.error('Fetch Orders Error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch your orders' });
    }
};

/**
 * ADMIN: Get All Orders (Dynamic Management)
 */
exports.getAllOrdersAdmin = async (req, res) => {
    try {
        const { status, page = 1, limit = 20 } = req.query;
        const offset = (page - 1) * limit;

        const whereClause = {};
        if (status && status !== 'all') {
            whereClause.status = status;
        }

        const { count, rows } = await Order.findAndCountAll({
            where: whereClause,
            include: [
                {
                    model: User,
                    as: 'user',
                    attributes: ['id', 'name', 'email', 'phone']
                },
                {
                    model: OrderItem,
                    as: 'items',
                    attributes: {
                        include: [[sequelize.col('color'), 'variant']] // Add variant as alias for color
                    },
                    include: [{ model: Product, as: 'product', attributes: ['id', 'name', 'images'] }]
                }
            ],
            order: [['createdAt', 'DESC']],
            limit: parseInt(limit),
            offset: parseInt(offset),
            distinct: true // Needed for correct count with includes
        });

        res.json({
            success: true,
            orders: rows,
            pagination: {
                total: count,
                page: parseInt(page),
                limit: parseInt(limit),
                totalPages: Math.ceil(count / limit)
            }
        });
    } catch (error) {
        console.error('Admin Fetch Orders Error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch all orders' });
    }
};

/**
 * ADMIN: Update Order Status
 */
exports.updateOrderStatusAdmin = async (req, res) => {
    try {
        const { id } = req.params;
        const { status, trackingNumber, trackingLink, comment } = req.body;

        const order = await Order.findByPk(id);
        if (!order) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }

        const updateData = {};
        if (status) updateData.status = status;
        if (trackingNumber !== undefined) updateData.trackingNumber = trackingNumber;
        if (trackingLink !== undefined) updateData.trackingLink = trackingLink;

        await order.update(updateData);

        res.json({
            success: true,
            message: `Order #${id} status updated to ${status}`,
            order
        });
    } catch (error) {
        console.error('Admin Update Status Error:', error);
        res.status(500).json({ success: false, message: 'Failed to update order status' });
    }
};

/**
 * ADMIN: Update Payment Status
 */
exports.updatePaymentStatusAdmin = async (req, res) => {
    try {
        const { id } = req.params;
        const { paymentStatus } = req.body;

        const order = await Order.findByPk(id);
        if (!order) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }

        // If marking as paid, and it was pending or cancelled, move to processing
        const currentStatus = order.status.toLowerCase();
        const newStatus = (paymentStatus === 'paid' && ['pending', 'cancelled'].includes(currentStatus))
            ? 'processing'
            : order.status;

        await order.update({
            paymentStatus,
            status: newStatus
        });

        res.json({
            success: true,
            message: `Payment status for Order #${id} updated to ${paymentStatus}`,
            order
        });
    } catch (error) {
        console.error('Admin Update Payment Error:', error);
        res.status(500).json({ success: false, message: 'Failed to update payment status' });
    }
};

/**
 * ADMIN: Get Single Order Detailed Info
 */
exports.getOrderDetailsAdmin = async (req, res) => {
    try {
        const { id } = req.params;
        const order = await Order.findByPk(id, {
            include: [
                { model: User, as: 'user', attributes: ['id', 'name', 'email', 'phone'] },
                {
                    model: OrderItem,
                    as: 'items',
                    attributes: {
                        include: [[sequelize.col('color'), 'variant']] // Add variant as alias
                    },
                    include: [{ model: Product, as: 'product' }]
                }
            ]
        });

        if (!order) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }

        res.json({ success: true, order });
    } catch (error) {
        console.error('Admin Get Details Error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch order details' });
    }
};/**
 * CUSTOMER: Cancel Order (Only if not shipped)
 */
exports.cancelOrderUser = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user.id; // User identity from authMiddleware

        const order = await Order.findOne({
            where: { orderId: id, userId }
        });

        if (!order) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }

        // Prevent cancellation if ALREADY shipped, delivered, or already cancelled
        const currentStatus = order.status.toLowerCase();
        if (['shipped', 'delivered', 'cancelled'].includes(currentStatus)) {
            return res.status(400).json({
                success: false,
                message: `Order cannot be cancelled. It is already ${currentStatus}.`
            });
        }

        // Proceed with cancellation
        await order.update({ status: 'cancelled' });

        // Restore Stock Logic (Recommended but optional depending on requirements)
        // I will skip for now to match the user's specific text but can add it back later

        res.json({
            success: true,
            message: 'Your order has been successfully cancelled.',
            order
        });

    } catch (error) {
        console.error('User Cancel Order Error:', error);
        res.status(500).json({ success: false, message: 'Failed to cancel the order' });
    }
};
