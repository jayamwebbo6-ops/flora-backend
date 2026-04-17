const { HomeCMS } = require("../models/association");
const path = require("path");
const fs = require("fs");

// Helper: safely delete a local uploaded file given its full URL or relative path
const deleteUploadedFile = (imageValue) => {
  if (!imageValue) return;
  try {
    // Extract the relative path from a full URL (e.g. http://localhost:5000/uploads/hero/xxx.jpg)
    let relativePath = imageValue;
    if (imageValue.startsWith("http")) {
      const url = new URL(imageValue);
      relativePath = url.pathname.replace(/^\/+/, ""); // strip leading slash
    } else {
      relativePath = imageValue.replace(/^\/+/, "");
    }
    // Only delete files inside our uploads directory (safety guard)
    if (!relativePath.startsWith("uploads/")) return;
    const absPath = path.resolve(relativePath);
    if (fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
    }
  } catch (e) {
    console.warn("Failed to delete old image file:", e.message);
  }
};

// Fetch the only row of settings or return defaults
exports.getSettings = async (req, res) => {
  try {
    let settings = await HomeCMS.findOne();
    if (!settings) {
      // Create default if not exists
      settings = await HomeCMS.create({
        homeSlider: []
      });
    }

    // Safe JSON parsing for CMS data
    let sliderData = settings.homeSlider || [];
    let categoryData = settings.categoryGrid || [];
    let featuredProducts = settings.featuredProducts || [];

    const parseJSON = (data) => {
      if (typeof data === 'string') {
        try {
          // Recursive parse for extreme double-serialization cases
          let parsed = JSON.parse(data);
          if (typeof parsed === 'string') return JSON.parse(parsed);
          return parsed;
        } catch (e) { return []; }
      }
      return Array.isArray(data) ? data : [];
    };

    sliderData = parseJSON(sliderData);
    categoryData = parseJSON(categoryData);
    featuredProducts = parseJSON(featuredProducts);

    // Standardize URL for images
    const BACKEND_URL = process.env.BACKEND_URL || `${req.protocol}://${req.get("host")}`;
    const cleanBase = BACKEND_URL.replace(/\/+$/, "");

    const slider = sliderData.map(slide => ({
      ...slide,
      image: slide.image && !slide.image.startsWith("http")
        ? `${cleanBase}/${slide.image.replace(/^\/+/, "")}`
        : slide.image,
    }));

    const categoryGrid = categoryData.map(cat => ({
      ...cat,
      image: cat.image && !cat.image.startsWith("http")
        ? `${cleanBase}/${cat.image.replace(/^\/+/, "")}`
        : cat.image,
    }));

    res.status(200).json({
      success: true,
      data: {
        ...settings.toJSON(),
        homeSlider: slider,
        categoryGrid,
        featuredProducts
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Error fetching home CMS settings", error: error.message });
  }
};

// Update Home CMS Settings
exports.updateSettings = async (req, res) => {
  try {
    const { homeSlider, categoryGrid, featuredProducts } = req.body;

    let settings = await HomeCMS.findOne();
    if (!settings) {
      settings = await HomeCMS.create({});
    }

    const parseJSON = (data) => {
      if (typeof data === 'string') {
        try { return JSON.parse(data); } catch (e) { return []; }
      }
      return Array.isArray(data) ? data : [];
    };

    // Load existing data to detect removed/changed images
    const oldSlider = parseJSON(settings.homeSlider);
    const oldCategories = parseJSON(settings.categoryGrid);

    // Normalize image paths before saving (save relative paths only)
    const normalizePaths = (arr, folder) => {
      return parseJSON(arr).map(item => {
        if (item.image && item.image.includes(folder)) {
          const parts = item.image.split(folder);
          item.image = `${folder.replace(/^\/+|\/+$/g, '')}/${parts[parts.length - 1]}`;
        }
        return item;
      });
    };

    const normalizedSlider = normalizePaths(homeSlider, "uploads/hero/");
    const normalizedCategories = normalizePaths(categoryGrid, "uploads/cms/");

    // --- Cleanup orphaned hero images ---
    // 1. Images from deleted slides
    const newSliderIds = new Set(normalizedSlider.map(s => String(s.id)));
    for (const oldSlide of oldSlider) {
      if (!newSliderIds.has(String(oldSlide.id)) && oldSlide.image) {
        deleteUploadedFile(oldSlide.image);
      }
    }
    // 2. Images replaced on existing slides
    const newSliderMap = new Map(normalizedSlider.map(s => [String(s.id), s]));
    for (const oldSlide of oldSlider) {
      const newSlide = newSliderMap.get(String(oldSlide.id));
      if (newSlide && oldSlide.image && newSlide.image !== oldSlide.image) {
        deleteUploadedFile(oldSlide.image);
      }
    }

    // --- Cleanup orphaned category images ---
    for (let i = 0; i < oldCategories.length; i++) {
      const oldCat = oldCategories[i];
      const newCat = normalizedCategories[i];
      if (oldCat && oldCat.image && newCat && newCat.image !== oldCat.image) {
        deleteUploadedFile(oldCat.image);
      }
    }

    await settings.update({
      homeSlider: normalizedSlider,
      categoryGrid: normalizedCategories,
      featuredProducts: parseJSON(featuredProducts)
    });

    res.status(200).json({
      success: true,
      message: "Home settings updated successfully",
      data: settings
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "Error updating home CMS settings",
      error: err.message
    });
  }
};

exports.uploadCMSImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "No file uploaded" });
    }

    // Delete old image if provided
    const oldImagePath = req.body?.oldImagePath;
    if (oldImagePath) deleteUploadedFile(oldImagePath);

    const BACKEND_URL = process.env.BACKEND_URL || `${req.protocol}://${req.get("host")}`;
    const cleanBase = BACKEND_URL.replace(/\/+$/, "");

    // Normalize path for database
    const relativePath = `uploads/cms/${req.file.filename}`;
    const fullUrl = `${cleanBase}/${relativePath}`;

    res.status(200).json({
      success: true,
      message: "CMS image uploaded successfully",
      data: { relativePath, fullUrl }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Error uploading CMS image", error: error.message });
  }
};

// Handle Hero Image Upload
exports.uploadHeroImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "No file uploaded" });
    }

    // Delete old image if provided
    const oldImagePath = req.body?.oldImagePath;
    if (oldImagePath) deleteUploadedFile(oldImagePath);

    const BACKEND_URL = process.env.BACKEND_URL || `${req.protocol}://${req.get("host")}`;
    const cleanBase = BACKEND_URL.replace(/\/+$/, "");
    const relativePath = `uploads/hero/${req.file.filename}`;
    const fullUrl = `${cleanBase}/${relativePath}`;

    res.status(200).json({
      success: true,
      message: "Image uploaded successfully",
      data: { relativePath, fullUrl }
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "Error uploading image",
      error: err.message
    });
  }
};
