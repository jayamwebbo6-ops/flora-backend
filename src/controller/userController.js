const User = require('../models/User');
const Address = require('../models/Address');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const fs = require('fs');
const path = require('path');

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const sendEmail = require('../utils/email');
const crypto = require('crypto');

exports.googleLogin = async (req, res) => {
    const { tokenId, accessToken, userInfo: clientUserInfo } = req.body;

    try {
        let sub, email, name, picture;

        if (accessToken && clientUserInfo) {
            // ✅ PRIMARY FLOW: access_token + userinfo (no JWT expiry issue ever)
            const https = require('https');
            const googleUser = await new Promise((resolve, reject) => {
                const request = https.get(
                    { hostname: 'www.googleapis.com', path: '/oauth2/v3/userinfo', headers: { Authorization: `Bearer ${accessToken}` } },
                    (resp) => {
                        let data = '';
                        resp.on('data', chunk => data += chunk);
                        resp.on('end', () => {
                            if (resp.statusCode === 200) resolve(JSON.parse(data));
                            else reject(new Error(`Google userinfo ${resp.statusCode}: ${data}`));
                        });
                    }
                );
                request.on('error', reject);
            });
            sub = googleUser.sub;
            email = googleUser.email;
            name = googleUser.name;
            picture = googleUser.picture;

        } else if (tokenId) {
            // 🔄 LEGACY FALLBACK: ID token verification
            const ticket = await client.verifyIdToken({
                idToken: tokenId,
                audience: process.env.GOOGLE_CLIENT_ID
            });
            const payload = ticket.getPayload();
            sub = payload.sub;
            email = payload.email;
            name = payload.name;
            picture = payload.picture;
        } else {
            return res.status(400).json({ success: false, message: 'No authentication credentials provided' });
        }

        let user = await User.findOne({ where: { email } });
        if (!user) {
            user = await User.create({ googleId: sub, email, name, avatar: picture });
        } else if (!user.googleId) {
            await user.update({ googleId: sub, avatar: user.avatar || picture });
        }

        const token = jwt.sign(
            { id: user.id, email: user.email, role: 'customer' },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.json({ success: true, token, user });
    } catch (err) {
        if (err.message?.includes('Token used too late')) {
            console.error(`[GoogleLogin] Token expired. Server UTC: ${new Date().toISOString()}`);
            return res.status(401).json({ success: false, message: 'Session expired. Please refresh and try again.' });
        }
        console.error('Google login error:', err);
        res.status(500).json({ success: false, message: 'Google authentication failed' });
    }
};

exports.sendOtp = async (req, res) => {
    const { email } = req.body;
    if (!email) return res.status(400).json({ success: false, message: 'Email is required' });

    try {
        const otp = Math.floor(1000 + Math.random() * 9000).toString(); // 4-digit OTP
        const otpExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes from now

        let user = await User.findOne({ where: { email } });
        if (!user) {
            // Pre-create user or just store OTP ? 
            // In many flows, we only create on verify. 
            // But here we'll pre-create as a placeholder if it doesn't exist
            user = await User.create({
                email,
                name: email.split('@')[0], // placeholder name
                otp,
                otpExpiry
            });
        } else {
            await user.update({ otp, otpExpiry });
        }

        // Send Email
        await sendEmail({
            email,
            subject: 'Your FloraFlowers Verification Code',
            message: `Your verification code is ${otp}. It will expire in 10 minutes.`,
            html: `
                <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #eee; border-radius: 10px; max-width: 400px; margin: auto;">
                    <h2 style="color: #42613E; text-align: center;">Email Verification</h2>
                    <p>Hello,</p>
                    <p>Your verification code for FloraFlowers is:</p>
                    <div style="background: #f4f4f4; padding: 15px; text-align: center; font-size: 24px; font-weight: bold; border-radius: 5px; color: #333; margin: 20px 0;">
                        ${otp}
                    </div>
                    <p style="font-size: 13px; color: #999;">This code will expire in 10 minutes. If you did not request this code, please ignore this email.</p>
                </div>
            `
        });

        res.json({ success: true, message: 'OTP sent to your email' });
    } catch (err) {
        console.error("OTP Error:", err);
        res.status(500).json({ success: false, message: 'Failed to send OTP. Please check your credentials.' });
    }
};

exports.verifyOtp = async (req, res) => {
    const { email, otp } = req.body;
    if (!email || !otp) return res.status(400).json({ success: false, message: 'Email and OTP are required' });

    try {
        const user = await User.findOne({ where: { email, otp } });

        if (!user || user.otpExpiry < new Date()) {
            return res.status(400).json({ success: false, message: 'Invalid or expired OTP' });
        }

        // Clear OTP
        await user.update({ otp: null, otpExpiry: null });

        const token = jwt.sign(
            { id: user.id, email: user.email, role: 'customer' },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.json({ success: true, token, user });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.getUserProfile = async (req, res) => {
    try {
        const user = await User.findByPk(req.user.id);
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });
        res.json({ success: true, user });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateProfile = async (req, res) => {
    const { name, phone } = req.body;
    try {
        if (phone && phone.length < 10) {
            return res.status(400).json({ success: false, message: 'Phone number must be at least 10 digits' });
        }

        const user = await User.findByPk(req.user.id);
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });

        await user.update({ name, phone });
        res.json({ success: true, message: 'Profile updated successfully', user });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.uploadAvatar = async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ success: false, message: 'No file uploaded' });

        const user = await User.findByPk(req.user.id);
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });

        // Delete old avatar if it's local (standard upload, not google picture url)
        if (user.avatar && user.avatar.startsWith('uploads/')) {
            const oldPath = path.resolve(__dirname, '../../', user.avatar);
            if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        }

        const filePath = `uploads/avatars/${req.file.filename}`;
        await user.update({ avatar: filePath });

        res.json({ success: true, message: 'Avatar uploaded successfully', avatar: filePath });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

// --- Address Management ---

exports.getAddresses = async (req, res) => {
    try {
        const addresses = await Address.findAll({
            where: { userId: req.user.id },
            order: [['isDefault', 'DESC'], ['createdAt', 'DESC']]
        });
        res.json({ success: true, data: addresses });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.addAddress = async (req, res) => {
    try {
        const { name, phone, street, city, state, zip, country, isDefault } = req.body;

        // If setting as default, unset others first
        if (isDefault) {
            await Address.update({ isDefault: false }, { where: { userId: req.user.id } });
        }

        const address = await Address.create({
            userId: req.user.id,
            name,
            phone,
            street,
            city,
            state,
            zip,
            country: country || 'India',
            isDefault: isDefault || false
        });

        res.status(201).json({ success: true, message: 'Address added successfully', data: address });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.updateAddress = async (req, res) => {
    try {
        const { addressId } = req.params;
        const { isDefault } = req.body;

        const address = await Address.findOne({ where: { id: addressId, userId: req.user.id } });
        if (!address) return res.status(404).json({ success: false, message: 'Address not found' });

        if (isDefault) {
            await Address.update({ isDefault: false }, { where: { userId: req.user.id } });
        }

        await address.update(req.body);
        res.json({ success: true, message: 'Address updated successfully', data: address });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

exports.deleteAddress = async (req, res) => {
    try {
        const { addressId } = req.params;
        const address = await Address.findOne({ where: { id: addressId, userId: req.user.id } });

        if (!address) return res.status(404).json({ success: false, message: 'Address not found' });

        await address.destroy();
        res.json({ success: true, message: 'Address deleted successfully' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
};

