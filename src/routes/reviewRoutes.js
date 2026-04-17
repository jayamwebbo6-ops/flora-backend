const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const { 
    createReview, 
    updateReview, 
    getProductReviews, 
    getAllReviews,
    deleteReview,
    getUserReviews,
    getRecentReviews
} = require('../controller/reviewController');

const authMiddleware = require('../middleware/authMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');

// Multer Storage for Review Photos
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const dir = 'uploads/reviews';
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
        cb(null, 'review-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({ 
    storage,
    limits: { fileSize: 2 * 1024 * 1024 }, // 2MB limit
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|webp/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        if (extname && mimetype) return cb(null, true);
        cb(new Error('Only JPEG, JPG, PNG and WEBP images are allowed.'));
    }
});

// Routes
router.post('/', authMiddleware, upload.array('images', 3), createReview);
router.put('/:id', authMiddleware, upload.array('images', 3), updateReview);
router.get('/user', authMiddleware, getUserReviews);
router.get('/product/:productId', getProductReviews);
router.get('/', getRecentReviews);
router.get('/all', authMiddleware, adminMiddleware, getAllReviews);
router.delete('/:id', authMiddleware, adminMiddleware, deleteReview);

module.exports = router;
