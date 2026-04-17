const express = require('express');
const router = express.Router();
const adminController = require('../controller/adminController');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Ensure absolute directory exists
const uploadDir = path.resolve(__dirname, '../../uploads/avatars');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Multer Storage Configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, `admin-profile-${Date.now()}${path.extname(file.originalname)}`);
  }
});

const upload = multer({ storage });

// Admin Routes
router.post('/login', adminController.adminLogin);
router.get('/profile', adminController.getAdminProfile);
router.put('/profile', adminController.updateAdminProfile);
router.put('/password', adminController.changeAdminPassword);

// Important: Avatar route
router.post('/avatar', upload.single('avatar'), adminController.uploadAvatar);
router.post('/forgot-password', adminController.forgotPassword);
router.post('/verify-otp', adminController.verifyOTP);
router.post('/reset-password', adminController.resetPassword);
router.get('/public-email', adminController.getPublicEmail);
router.get('/dashboard-stats', adminController.getDashboardStats);
router.get('/customers', adminController.getAllCustomers);
router.put('/customers/:id', adminController.updateCustomer);
router.delete('/customers/:id', adminController.deleteCustomer);

module.exports = router;
