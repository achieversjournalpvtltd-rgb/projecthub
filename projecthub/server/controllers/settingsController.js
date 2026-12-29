const Settings = require('../models/Settings');
const { logActivity } = require('../utils/activityLogger');

async function getSettings(req, res, next) {
  try {
    let settings = await Settings.findOne({ key: 'global' });
    if (!settings) {
      settings = await Settings.create({ key: 'global' });
    }
    return res.json({ settings });
  } catch (err) {
    next(err);
  }
}

async function updateSettings(req, res, next) {
  try {
    let settings = await Settings.findOne({ key: 'global' });
    if (!settings) {
      settings = new Settings({ key: 'global' });
    }

    const fields = [
      'platformName',
      'allowSelfRegistration',
      'defaultRegistrationRole',
      'maxUploadSizeMB',
      'deadlineWarningDays',
      'enableVoiceAssistant',
      'enableAiAssistant',
    ];

    fields.forEach((f) => {
      if (req.body[f] !== undefined) {
        settings[f] = req.body[f];
      }
    });
    settings.updatedBy = req.user._id;
    await settings.save();

    await logActivity({
      user: req.user,
      action: 'settings_updated',
      description: 'Updated system configuration settings',
    });

    return res.json({ settings });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getSettings,
  updateSettings,
};
