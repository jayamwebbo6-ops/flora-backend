const Admin = require('../models/Admin');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const User = require('../models/User');
const Order = require('../models/Order');
const Address = require('../models/Address');
const sequelize = require('../config/db');
const { Op } = require('sequelize');

// Transporter for emails
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

exports.adminLogin = async (req, res) => {
  const { username, password } = req.body;
  try {
    const admin = await Admin.findOne({ where: { username } });
    
    if (admin) {
      const isMatch = await bcrypt.compare(password, admin.password);
      if (isMatch) {
        const token = jwt.sign(
          { id: admin.id, username: admin.username, role: admin.role || 'admin', userType: 'admin' },
          process.env.JWT_SECRET,
          { expiresIn: '7d' }
        );
        
        // Remove password from returned admin object
        const { password: _, ...adminData } = admin.toJSON();
        res.json({ success: true, token, user: adminData });
      } else {
        res.status(401).json({ success: false, message: 'Invalid credentials' });
      }
    } else {
      res.status(401).json({ success: false, message: 'Invalid credentials' });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getAdminProfile = async (req, res) => {
  try {
    const admin = await Admin.findOne();
    if (!admin) return res.status(404).json({ success: false, message: 'Admin not found' });
    
    const { password: _, ...adminData } = admin.toJSON();
    res.json({ success: true, user: adminData });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.updateAdminProfile = async (req, res) => {
  try {
    const admin = await Admin.findOne();
    if (!admin) return res.status(404).json({ success: false, message: 'Admin not found' });
    
    await admin.update(req.body);
    const { password: _, ...adminData } = admin.toJSON();
    res.json({ success: true, user: adminData });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.changeAdminPassword = async (req, res) => {
  const { currentPassword, password } = req.body;
  try {
    const admin = await Admin.findOne();
    if (!admin) return res.status(404).json({ success: false, message: 'Admin not found' });
    
    const isMatch = await bcrypt.compare(currentPassword, admin.password);
    if (!isMatch) return res.status(401).json({ success: false, message: 'Current password incorrect' });
    
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);
    
    await admin.update({ password: hashedPassword });
    res.json({ success: true, message: 'Password updated' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.uploadAvatar = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: "No file uploaded" });
    }

    const admin = await Admin.findOne();
    if (!admin) return res.status(404).json({ success: false, message: 'Admin not found' });

    // Delete old avatar if it exists
    if (admin.avatar) {
       const oldPath = path.join(__dirname, '..', '..', admin.avatar);
       if (fs.existsSync(oldPath)) {
         fs.unlinkSync(oldPath);
       }
    }

    // Relative path for database
    const avatarPath = `uploads/avatars/${req.file.filename}`;
    
    await admin.update({ avatar: avatarPath });

    const { password: _, ...adminData } = admin.toJSON();
    res.json({ success: true, user: adminData, avatar: avatarPath });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.forgotPassword = async (req, res) => {
  const { email } = req.body;
  try {
    const admin = await Admin.findOne({ where: { email } });
    if (!admin) return res.status(404).json({ success: false, message: 'Admin not found' });

    // Generate 6 digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiry = new Date(Date.now() + 10 * 60 * 1000); // 10 mins

    await admin.update({ resetOTP: otp, resetOTPExpiry: expiry });

    // Send email
    const mailOptions = {
        from: process.env.EMAIL_USER,
        to: email,
        subject: 'Flora Admin Password Reset OTP',
        html: `
            <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #e0e0e0; border-radius: 10px;">
                <h2 style="color: #42613E;">Flora Admin Panel</h2>
                <p>Hello ${admin.name},</p>
                <p>You requested a password reset. Use the following OTP to proceed:</p>
                <div style="background: #f9f9f9; padding: 15px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 5px; color: #42613E; border-radius: 5px;">
                    ${otp}
                </div>
                <p>This OTP is valid for 10 minutes.</p>
                <p>If you didn't request this, please ignore this email.</p>
            </div>
        `
    };

    await transporter.sendMail(mailOptions);
    res.json({ success: true, message: 'OTP sent to your email' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.verifyOTP = async (req, res) => {
  const { email, otp } = req.body;
  try {
    const admin = await Admin.findOne({ 
        where: { email, resetOTP: otp } 
    });
    
    if (!admin) return res.status(400).json({ success: false, message: 'Invalid OTP' });
    
    if (new Date() > new Date(admin.resetOTPExpiry)) {
        return res.status(400).json({ success: false, message: 'OTP expired' });
    }

    res.json({ success: true, message: 'OTP verified' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.resetPassword = async (req, res) => {
  const { email, otp, password } = req.body;
  try {
    const admin = await Admin.findOne({ 
        where: { email, resetOTP: otp } 
    });
    
    if (!admin) return res.status(400).json({ success: false, message: 'Invalid request' });
    
    if (new Date() > new Date(admin.resetOTPExpiry)) {
        return res.status(400).json({ success: false, message: 'Link expired' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);
    
    await admin.update({ 
        password: hashedPassword, 
        resetOTP: null, 
        resetOTPExpiry: null 
    });
    
    res.json({ success: true, message: 'Password reset successful' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getPublicEmail = async (req, res) => {
  try {
    const admin = await Admin.findOne();
    if (!admin) return res.status(404).json({ success: false, message: 'Admin not found' });
    res.json({ success: true, email: admin.email });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/admin/customers
 * Retrieves all registered customers with their order stats and profiles
 */
exports.getAllCustomers = async (req, res) => {
  try {
    const customers = await User.findAll({
      where: { role: 'customer' },
      include: [
        { model: Address, as: 'addresses' }, 
      ],
      attributes: {
        include: [
          [
            sequelize.literal(`(
              SELECT COUNT(*)
              FROM orders AS o
              WHERE o.userId = User.id
            )`),
            'totalOrders'
          ],
          [
            sequelize.literal(`(
              SELECT COALESCE(SUM(totalAmount), 0)
              FROM orders AS o
              WHERE o.userId = User.id
            )`),
            'totalSpent'
          ],
          [
            sequelize.literal(`(
              SELECT MAX(createdAt)
              FROM orders AS o
              WHERE o.userId = User.id
            )`),
            'lastOrderDate'
          ]
        ]
      },
      order: [['createdAt', 'DESC']]
    });

    const mappedCustomers = customers.map(user => {
      const u = user.toJSON();
      return {
        ...u,
        joinDate: new Date(u.createdAt).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }),
        status: u.status || 'Active' // Default if not in DB
      };
    });

    res.json({
      success: true,
      data: { customers: mappedCustomers }
    });
  } catch (err) {
    console.error('[ADMIN_GET_CUSTOMERS_ERROR]:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * PUT /api/admin/customers/:id
 * Updates customer details (Admin Only)
 */
exports.updateCustomer = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findByPk(id);
    if (!user) return res.status(404).json({ success: false, message: 'Customer not found' });

    await user.update(req.body);
    res.json({ success: true, message: 'Customer updated successfully', data: user });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * DELETE /api/admin/customers/:id
 * Deletes a customer account (Admin Only)
 */
exports.deleteCustomer = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findByPk(id);
    if (!user) return res.status(404).json({ success: false, message: 'Customer not found' });

    // Note: You might want to soft delete or handle related orders first
    await user.destroy();
    res.json({ success: true, message: 'Customer deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/admin/dashboard-stats
 * Retrieves summary metrics and recent activity for the overview dashboard
 */
exports.getDashboardStats = async (req, res) => {
  try {
    const Product = require('../models/Product');
    const { filter, startDate, endDate } = req.query;

    let dateFilter = {};
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    if (filter === 'today') {
      dateFilter = {
        createdAt: {
          [Op.gte]: today
        }
      };
    } else if (filter === 'yesterday') {
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      dateFilter = {
        createdAt: {
          [Op.gte]: yesterday,
          [Op.lt]: today
        }
      };
    } else if (filter === 'week') {
      const lastWeek = new Date(today);
      lastWeek.setDate(lastWeek.getDate() - 7);
      dateFilter = {
        createdAt: {
          [Op.gte]: lastWeek
        }
      };
    } else if (filter === 'month') {
      const lastMonth = new Date(today);
      lastMonth.setMonth(lastMonth.getMonth() - 1);
      dateFilter = {
        createdAt: {
          [Op.gte]: lastMonth
        }
      };
    } else if (filter === 'year') {
      const lastYear = new Date(today);
      lastYear.setFullYear(lastYear.getFullYear() - 1);
      dateFilter = {
        createdAt: {
          [Op.gte]: lastYear
        }
      };
    } else if (filter === 'custom' && startDate && endDate) {
      dateFilter = {
        createdAt: {
          [Op.gte]: new Date(startDate),
          [Op.lte]: new Date(new Date(endDate).setHours(23, 59, 59, 999))
        }
      };
    }

    // 1. Core Metrics
    const totalSales = await Order.sum('totalAmount', { 
      where: { 
        paymentStatus: 'paid',
        ...dateFilter
      } 
    }) || 0;

    const totalOrders = await Order.count({
      where: dateFilter
    });

    const totalProducts = await Product.count({ where: { status: 'active' } });
    const totalCustomers = await User.count({ 
      where: { 
        role: 'customer',
        ...dateFilter 
      } 
    });

    // 2. Recent Sales (Last 5)
    const recentOrders = await Order.findAll({
      where: dateFilter,
      limit: 5,
      order: [['createdAt', 'DESC']],
      include: [
        { model: User, as: 'user', attributes: ['name', 'email', 'avatar'] }
      ]
    });

    res.json({
      success: true,
      data: {
        stats: {
          totalSales: parseFloat(totalSales),
          totalOrders,
          totalProducts,
          totalCustomers
        },
        recentOrders
      }
    });
  } catch (err) {
    console.error('[DASHBOARD_STATS_ERROR]:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};
