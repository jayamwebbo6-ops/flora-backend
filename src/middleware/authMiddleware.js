const jwt = require('jsonwebtoken');
const { User, Admin } = require('../models/association');

const authMiddleware = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ success: false, message: 'No token provided' });

    const token = authHeader.split(' ')[1];
 
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        
        // Robustness Check: Ensure the user still exists in the DB (Avoids FK errors after cleanup)
        let model = decoded.userType === 'admin' ? Admin : User;
        const exists = await model.findByPk(decoded.id);

        if (!exists) {
            console.log(`[AUTH_FAILURE]: User ${decoded.id} (${decoded.userType}) not found in database.`);
            return res.status(401).json({ success: false, message: 'User session no longer exists. Please login again.' });
        }

        req.user = decoded;
        req.userId = decoded.id; 
        req.userType = decoded.userType;
        next();
    } catch (err) {
        console.log('JWT Error:', err.message);
        res.status(401).json({ success: false, message: 'Invalid token' });
    }
};

module.exports = authMiddleware;
