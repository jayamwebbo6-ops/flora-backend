module.exports = (req, res, next) => {
  // Allow if userType is 'admin' OR if the role is 'admin' or 'Administrator'
  const isAdminType = req.userType === "admin";
  const hasAdminRole = req.user?.role === "admin" || req.user?.role === "Administrator";

  if (!req.user || (!isAdminType && !hasAdminRole)) {
    console.log(`❌ Access Denied: Type=${req.userType}, Role=${req.user?.role}`);
    return res.status(403).json({
      success: false,
      message: `Access denied. Admin privileges required. (Current Role: ${req.user?.role || "None"}, Type: ${req.userType || "None"}). Please LOGOUT and LOGIN again.`,
    });
  }

  next();
};