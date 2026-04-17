const { Product, Review, User, Order, OrderItem } = require("../models/association");
const { Op } = require("sequelize");
const path = require("path");
const fs = require("fs");

// Helper to construct image URL
const constructImageUrl = (imagePath, req) => {
    if (!imagePath) return null;
    if (imagePath.startsWith("http")) return imagePath;
    const BACKEND_URL = process.env.BACKEND_URL || `${req.protocol}://${req.get("host")}`;
    return `${BACKEND_URL.replace(/\/+$/, '')}/${imagePath.replace(/^\/+/, '')}`;
};

// Update Product Rating Helper
const updateProductRating = async (productId) => {
    const reviews = await Review.findAll({
        where: { productId },
        attributes: ['rating']
    });

    const count = reviews.length;
    const avgRating = count > 0
        ? reviews.reduce((sum, r) => sum + r.rating, 0) / count
        : 0;

    await Product.update(
        { rating: avgRating, reviewCount: count },
        { where: { id: productId } }
    );
};

const createReview = async (req, res) => {
    try {
        const { productId, orderId, rating, comment } = req.body;
        const userId = req.userId;

        // DEBUG LOGS
        console.log(`[ReviewDebug] Attempting to review: OrderID=${orderId}, UserID=${userId}, ProductID=${productId}`);

        // 1. Check if order is delivered and contains product
        const order = await Order.findOne({
            where: { id: orderId, userId },
            include: [{
                model: OrderItem,
                as: 'items',
                where: { productId }
            }]
        });

        if (!order || order.status !== 'delivered') {
            const validProductIds = order?.items?.map(i => i.productId) || [];
            const reason = !order ? `Order not found or product ${productId} not in order. Order was expected to have items with productIds: [${validProductIds.join(', ')}]` : `Order status is '${order.status}' (Must be 'delivered')`;
            console.log(`[ReviewDebug] Review Blocked: ${reason}`);
            return res.status(403).json({
                success: false,
                message: `You can only review delivered products. ${reason}.`
            });
        }

        // Check if within 1 month (30 days) of order
        const orderDate = new Date(order.createdAt);
        const now = new Date();
        const diffDays = Math.ceil((now - orderDate) / (1000 * 60 * 60 * 24));

        if (diffDays > 30) {
            return res.status(403).json({
                success: false,
                message: "Reviews can only be submitted within 30 days of ordering."
            });
        }

        // 2. Check if already reviewed for this order
        const existingReview = await Review.findOne({
            where: { userId, productId, orderId }
        });

        if (existingReview) {
            return res.status(400).json({
                success: false,
                message: "You have already reviewed this product for this order."
            });
        }

        // 3. Handle images (up to 3)
        let images = [];
        if (req.files && Array.isArray(req.files)) {
            images = req.files.slice(0, 3).map(file => `uploads/reviews/${file.filename}`);
        }

        const review = await Review.create({
            userId,
            productId,
            orderId,
            rating: parseInt(rating),
            comment,
            images
        });

        await updateProductRating(productId);

        res.status(201).json({
            success: true,
            message: "Review submitted successfully",
            data: review
        });

    } catch (error) {
        console.error("Error creating review:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};

const updateReview = async (req, res) => {
    try {
        const { id } = req.params;
        const { rating, comment } = req.body;
        const userId = req.userId;

        const review = await Review.findOne({
            where: { id, userId },
            include: [{ model: Order, as: 'order' }]
        });

        if (!review) {
            return res.status(404).json({ success: false, message: "Review not found" });
        }

        // Check if within 1 month (30 days) of order
        const orderDate = new Date(review.order.createdAt);
        const now = new Date();
        const diffDays = Math.ceil((now - orderDate) / (1000 * 60 * 60 * 24));

        if (diffDays > 30) {
            return res.status(403).json({
                success: false,
                message: "Reviews can only be edited within 30 days of ordering."
            });
        }

        // Handle images if new ones uploaded
        let images = review.images;
        if (req.files && req.files.length > 0) {
            // Delete old images
            images.forEach(img => {
                const fullPath = path.join(__dirname, "..", "..", img);
                if (fs.existsSync(fullPath)) fs.unlink(fullPath, () => { });
            });
            images = req.files.slice(0, 3).map(file => `uploads/reviews/${file.filename}`);
        }

        await review.update({
            rating: rating ? parseInt(rating) : review.rating,
            comment: comment || review.comment,
            images,
            isEdited: true
        });

        await updateProductRating(review.productId);

        res.json({
            success: true,
            message: "Review updated successfully",
            data: review
        });

    } catch (error) {
        console.error("Error updating review:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};

const getProductReviews = async (req, res) => {
    try {
        const { productId } = req.params;
        const reviews = await Review.findAll({
            where: { productId },
            include: [{
                model: User,
                as: 'user',
                attributes: ['id', 'name', 'avatar'] // Matched to User.js model
            }],
            order: [['createdAt', 'DESC']]
        });

        const formattedReviews = reviews.map(r => {
            const data = r.toJSON();

            // Handle case where images might be returned as a JSON string from DB
            if (typeof data.images === 'string') {
                try {
                    data.images = JSON.parse(data.images);
                } catch (e) {
                    data.images = [];
                }
            }

            // Standardize image URLs
            data.images = Array.isArray(data.images)
                ? data.images.map(img => constructImageUrl(img, req))
                : [];

            if (data.user && data.user.avatar) {
                data.user.avatar = constructImageUrl(data.user.avatar, req);
            }
            return data;
        });

        res.json({ success: true, data: formattedReviews });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const getUserReviews = async (req, res) => {
    try {
        const userId = req.userId;
        const reviews = await Review.findAll({
            where: { userId },
            include: [{ model: Product, as: 'product', attributes: ['name', 'id'] }], // Useful for listing
            order: [['createdAt', 'DESC']]
        });

        const formatted = reviews.map(r => {
            const data = r.toJSON();
            
            // Handle images JSON parsing
            if (typeof data.images === 'string') {
                try {
                    data.images = JSON.parse(data.images);
                } catch (e) {
                    data.images = [];
                }
            }
            
            // Ensure data.images is an array before mapping
            data.images = Array.isArray(data.images)
                ? data.images.map(img => constructImageUrl(img, req))
                : [];
            return data;
        });

        res.json({ success: true, data: formatted });
    } catch (error) {
        console.error("Error fetching user reviews:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};

const getAllReviews = async (req, res) => {
    try {
        const reviews = await Review.findAll({
            include: [
                { model: User, as: 'user', attributes: ['name', 'email'] },
                { model: Product, as: 'product', attributes: ['name', 'id'] }
            ],
            order: [['createdAt', 'DESC']]
        });
        res.json({ success: true, data: reviews });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const getRecentReviews = async (req, res) => {
    try {
        const reviews = await Review.findAll({
            where: {
                rating: { [Op.gte]: 4 } // Only show good reviews for testimonials
            },
            include: [
                { model: User, as: 'user', attributes: ['name', 'avatar'] },
                { model: Product, as: 'product', attributes: ['name', 'images'] }
            ],
            order: [['createdAt', 'DESC']],
            limit: 10
        });

        const formatted = reviews.map(r => {
            const data = r.toJSON();
            // User avatar
            if (data.user && data.user.avatar) {
                data.user.avatar = constructImageUrl(data.user.avatar, req);
            }
            // Product image (take first)
            if (data.product && data.product.images && data.product.images.length > 0) {
                data.product.image = constructImageUrl(data.product.images[0], req);
            }
            // Review images
            data.images = data.images.map(img => constructImageUrl(img, req));
            return data;
        });

        res.json({ success: true, data: formatted });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const deleteReview = async (req, res) => {
    try {
        const { id } = req.params;
        const review = await Review.findByPk(id);
        if (!review) return res.status(404).json({ success: false, message: "Review not found" });

        // Delete images
        review.images.forEach(img => {
            const fullPath = path.join(__dirname, "..", "..", img);
            if (fs.existsSync(fullPath)) fs.unlink(fullPath, () => { });
        });

        const productId = review.productId;
        await review.destroy();
        await updateProductRating(productId);

        res.json({ success: true, message: "Review deleted" });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = {
    createReview,
    updateReview,
    getProductReviews,
    getAllReviews,
    deleteReview,
    getUserReviews,
    getRecentReviews
};
