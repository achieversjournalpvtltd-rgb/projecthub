const path = require('path');
const dotenv = require('dotenv');
const connectDB = require('../config/db');
const { User, DEFAULT_ADMIN_PERMISSIONS } = require('../models/User');
const { Company } = require('../models/Company');
const { Project } = require('../models/Project');
const { Task } = require('../models/Task');
const Repository = require('../models/Repository');
const Document = require('../models/Document');
const Notification = require('../models/Notification');
const Activity = require('../models/Activity');
const Settings = require('../models/Settings');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const ADMIN_EMAIL = 'achieversjournalpvtltd@gmail.com';
const INITIAL_ADMIN_PASSWORD = '1234567890';
const TEMP_PASS_FLAG_KEY = 'superadmin_temp_pass_2026_12_30';

async function seedDatabase(force = false) {
  const existingUsers = await User.countDocuments();
  if (existingUsers > 0 && !force) {
    // One-time secure initialization/rotation for Super Admin account
    const flag = await Settings.findOne({ key: TEMP_PASS_FLAG_KEY });
    let owner = await User.findOne({ email: ADMIN_EMAIL });
    if (!flag) {
      if (!owner) {
        owner = new User({
          name: 'Super Administrator',
          email: ADMIN_EMAIL,
          password: INITIAL_ADMIN_PASSWORD,
          role: 'Super Admin',
          jobTitle: 'Super Administrator',
          department: 'Platform Management',
          permissions: { ...DEFAULT_ADMIN_PERMISSIONS },
          mustChangePassword: true,
        });
      } else {
        owner.role = 'Super Admin';
        owner.jobTitle = 'Super Administrator';
        owner.permissions = { ...DEFAULT_ADMIN_PERMISSIONS };
        owner.password = INITIAL_ADMIN_PASSWORD;
        owner.mustChangePassword = true;
      }
      await owner.save();
      await Settings.create({
        key: TEMP_PASS_FLAG_KEY,
        platformName: 'ProjectHub',
      });
    } else if (owner && owner.role === 'Admin') {
      owner.role = 'Super Admin';
      owner.jobTitle = 'Super Administrator';
      owner.permissions = { ...DEFAULT_ADMIN_PERMISSIONS };
      await owner.save();
    }
    return { seeded: false, message: 'Database already initialized.' };
  }

  if (force) {
    await Promise.all([
      User.deleteMany({}),
      Company.deleteMany({}),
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
    name: 'Super Administrator',
    email: ADMIN_EMAIL,
    password: INITIAL_ADMIN_PASSWORD,
    role: 'Super Admin',
    jobTitle: 'Super Administrator',
    department: 'Platform Management',
    permissions: { ...DEFAULT_ADMIN_PERMISSIONS },
    mustChangePassword: true,
  });

  return {
    seeded: true,
    message: `Initialized clean ProjectHub Platform with Super Admin account (${ADMIN_EMAIL}).`,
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
