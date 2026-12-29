const express = require('express');
const { handleVoiceCommand, handleAiChat } = require('../controllers/assistantController');
const { protect } = require('../middleware/auth');

const router = express.Router();

router.use(protect);
router.post('/voice', handleVoiceCommand);
router.post('/chat', handleAiChat);

module.exports = router;
