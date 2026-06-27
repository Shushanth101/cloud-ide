const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const authMiddleware = require('../middlewares/authMiddleware');

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/refresh', authController.refresh);
router.post('/logout', authController.logout);

// Example of a protected route using the middleware
router.get('/protected', authMiddleware, (req, res) => {
  res.json({ message: 'You have accessed a protected route', userId: req.user });
});

module.exports = router;
