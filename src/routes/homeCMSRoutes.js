const express = require("express");
const router = express.Router();
const homeCMSController = require("../controller/homeCMSController");
const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");
const multer = require("multer");
const fs = require("fs");
const path = require("path");

// Ensure Hero Upload Directory
const uploadDir = "uploads/hero";
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const cmsUploadDir = "uploads/cms";
if (!fs.existsSync(cmsUploadDir)) {
  fs.mkdirSync(cmsUploadDir, { recursive: true });
}

// Multer Config for Hero
const heroStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/hero/'),
  filename: (req, file, cb) => cb(null, `hero-${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname)}`)
});

const cmsStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/cms/'),
  filename: (req, file, cb) => cb(null, `cms-${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname)}`)
});

const uploadHero = multer({ storage: heroStorage });
const uploadCms = multer({ storage: cmsStorage });

const isAdmin = [authMiddleware, adminMiddleware];

// Routes
router.get("/", homeCMSController.getSettings);
router.put("/", isAdmin, homeCMSController.updateSettings);

// Image Upload Endpoints
router.post("/upload-hero", isAdmin, uploadHero.single("heroImage"), homeCMSController.uploadHeroImage);
router.post("/upload-category", isAdmin, uploadCms.single("categoryImage"), homeCMSController.uploadCMSImage);

module.exports = router;
