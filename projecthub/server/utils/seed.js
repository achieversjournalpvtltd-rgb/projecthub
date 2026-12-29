const path = require('path');
const dotenv = require('dotenv');
const connectDB = require('../config/db');
const { User } = require('../models/User');
const { Project } = require('../models/Project');
const { Task } = require('../models/Task');
const Repository = require('../models/Repository');
const Document = require('../models/Document');
const Notification = require('../models/Notification');
const Activity = require('../models/Activity');
const Settings = require('../models/Settings');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const ADMIN_EMAIL = 'achieversjournalpvtltd@gmail.com';
const INITIAL_ADMIN_PASSWORD = 'as123';

async function seedDatabase(force = false) {
  const existingUsers = await User.countDocuments();
  if (existingUsers > 0 && !force) {
    return { seeded: false, message: 'Database already initialized.' };
  }

  if (force) {
    await Promise.all([
      User.deleteMany({}),
      Project.deleteMany({}),
      Task.deleteMany({}),
      Repository.deleteMany({}),
      Document.deleteMany({}),
      Notification.deleteMany({}),
      Activity.deleteMany({}),
      Settings.deleteMany({}),
    ]);
  }

  await Settings.create({
    key: 'global',
    platformName: 'ProjectHub',
    allowSelfRegistration: true,
    defaultRegistrationRole: 'Developer',
    maxUploadSizeMB: 25,
    deadlineWarningDays: 5,
    enableVoiceAssistant: true,
    enableAiAssistant: true,
  });

  await User.create({
    name: 'Administrator',
    email: ADMIN_EMAIL,
    password: INITIAL_ADMIN_PASSWORD,
    role: 'Admin',
    jobTitle: 'Administrator',
    department: 'Management',
    mustChangePassword: true,
  });

  return {
    seeded: true,
    message: `Initialized clean ProjectHub workspace with Admin account (${ADMIN_EMAIL}).`,
  };
}

if (require.main === module) {
  connectDB()
    .then(() => seedDatabase(true))
    .then((result) => {
      console.log(result.message);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed error:', err);
      process.exit(1);
    });
}

module.exports = { seedDatabase };
