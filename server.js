require('dotenv').config();
const express = require('express');
const morgan = require('morgan');
const rfs = require('rotating-file-stream');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const sequelize = require('./src/config/db');
const cron = require('node-cron');
const stockReservationController = require('./src/controller/stockReservationController');
const stockReservationRoutes = require('./src/routes/stockReservationRoutes');
const contactRoutes = require('./src/routes/contactRoutes');

// Import Associations and Models
const { Wishlist, Cart, Address, User, Order, OrderItem, Review, StockReservation, Product, Category, Admin, Color, Size, Weight, HomeCMS } = require('./src/models/association');

// Import Route Handlers
const productRoutes = require('./src/routes/productRoutes');
const adminRoutes = require('./src/routes/adminRoutes');
const userRoutes = require('./src/routes/userRoutes');
const categoryRoutes = require('./src/routes/categoryRoutes');
const colorRoutes = require('./src/routes/colorRoutes');
const sizeRoutes = require('./src/routes/sizeRoutes');
const weightRoutes = require('./src/routes/weightRoutes');
const cartRoutes = require('./src/routes/cartRoutes');
const wishlistRoutes = require('./src/routes/wishlistRoutes');
const orderRoutes = require('./src/routes/orderRoutes');
const reviewRoutes = require('./src/routes/reviewRoutes');
const homeCMSRoutes = require('./src/routes/homeCMSRoutes');

// App Initialization
const app = express();
const PORT = process.env.PORT || 5000;

// Multer Static Path
const heroUploadPath = path.join(__dirname, 'uploads/hero');
if (!fs.existsSync(heroUploadPath)) {
  fs.mkdirSync(heroUploadPath, { recursive: true });
}

const cmsUploadPath = path.join(__dirname, 'uploads/cms');
if (!fs.existsSync(cmsUploadPath)) {
  fs.mkdirSync(cmsUploadPath, { recursive: true });
}

app.use('/uploads/hero', express.static(heroUploadPath));
app.use('/uploads/cms', express.static(cmsUploadPath));

// Persistent Log Directory
const logDirectory = path.join(__dirname, 'logs');
if (!fs.existsSync(logDirectory)) {
  fs.mkdirSync(logDirectory, { recursive: true });
}

// Create a rotating write stream
const accessLogStream = rfs.createStream('access.log', {
  interval: '1d', // rotate daily
  size: '10M', // rotate when file size exceeds 10MB
  maxFiles: 14, // keep logs for a maximum of 14 days
  path: logDirectory
});

// Logging Filtering Logic
const isImportantRequest = (req, res) => {
  const url = req.originalUrl || req.url;
  const urlPath = url.toLowerCase();
  const importantKeywords = ['order', 'payment', 'checkout', 'login', 'otp', 'reservation'];
  
  // Log if it fits keywords or if it's an error (4xx, 5xx)
  const isKeywordMatch = importantKeywords.some(keyword => urlPath.includes(keyword));
  const isError = res.statusCode >= 400;
  
  return isKeywordMatch || isError;
};

// Standard Middlewares
app.use(morgan('dev', { 
  skip: (req, res) => !isImportantRequest(req, res) 
})); // Logs to console

app.use(morgan('combined', { 
  stream: accessLogStream,
  skip: (req, res) => !isImportantRequest(req, res)
})); // Logs to file
const frontendUrl = process.env.FRONTEND_URL ? process.env.FRONTEND_URL.replace(/\/$/, '') : 'http://localhost:5173';
app.use(cors({
  origin: [frontendUrl, 'http://localhost:5173','http://localhost:5174', 'http://127.0.0.1:5173'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static Asset Serving
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// API Sub-router Setup
const apiRouter = express.Router();

// Serve static assets via API sub-router as well (so /api/uploads works)
apiRouter.use('/uploads/hero', express.static(heroUploadPath));
apiRouter.use('/uploads/cms', express.static(cmsUploadPath));
apiRouter.use('/uploads', express.static(path.join(__dirname, 'uploads')));

apiRouter.use('/products', productRoutes);
apiRouter.use('/categories', categoryRoutes);
apiRouter.use('/colors', colorRoutes);
apiRouter.use('/sizes', sizeRoutes);
apiRouter.use('/weights', weightRoutes);
apiRouter.use('/admin', adminRoutes);
apiRouter.use('/users', userRoutes);
apiRouter.use('/cart', cartRoutes);
apiRouter.use('/wishlist', wishlistRoutes);
apiRouter.use('/orders', orderRoutes);
apiRouter.use('/reviews', reviewRoutes);
apiRouter.use('/reservations', stockReservationRoutes);
apiRouter.use('/contact', contactRoutes);
apiRouter.use('/cms/home', homeCMSRoutes);

apiRouter.get('/test', (req, res) => res.status(200).json({
  success: true,
  message: 'Flora Backend API is live',
  timestamp: new Date().toISOString()
}));

app.use('/api', apiRouter);
app.use('/flora/api', apiRouter); // Add this specifically for the live proxy which passes the full path


// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[SERVER_ERROR]:', err.stack);
  res.status(500).json({
    success: false,
    message: 'Internal Server Error',
    error: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

/**
 * Server Startup Logic
 */
async function startServer() {
  try {
    await sequelize.authenticate();
    console.log('📦 Database Connected.');

    await sequelize.sync();
    console.log('✅ Database Schema synchronized (Stability Mode).');

    // Initialize Cron Jobs
    cron.schedule('* * * * *', async () => {

      await stockReservationController.releaseExpired();
    });

    app.listen(PORT, () => {
      console.log(`🚀 Flora Server active on: http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('❌ FATAL STARTUP ERROR:', err.message);
    process.exit(1);
  }
}

startServer();
