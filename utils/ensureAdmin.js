const bcrypt = require('bcryptjs');
const User = require('../models/User');

// Creates the admin account if it doesn't exist yet.
// When ADMIN_USER / ADMIN_PASS are set (e.g. in Vercel → Environment Variables), the existing admin's
// username / password are updated to match, so the owner can change the login without touching the DB.
// Defaults (admin / admin1212) are only used to create the first admin when the variables are not set.
module.exports = async function ensureAdmin() {
  const envUser = (process.env.ADMIN_USER || '').toLowerCase().trim();
  const envPass = process.env.ADMIN_PASS || '';
  const username = envUser || 'admin';

  // Prefer the admin with the expected username, otherwise the oldest admin (never create a second one)
  let admin = await User.findOne({ role: 'admin', username }).select('+password');
  if (!admin) admin = await User.findOne({ role: 'admin' }).sort({ createdAt: 1 }).select('+password');

  if (!admin) {
    admin = await User.create({
      name: 'Administrator',
      username,
      email: `${username}@theoutfit.local`,
      password: await bcrypt.hash(envPass || 'admin1212', 10),
      role: 'admin',
    });
    console.log(`✔ Admin account created (username: ${username})`);
    return admin;
  }

  let changed = false;
  if (envUser && admin.username !== envUser) {
    const taken = await User.exists({ username: envUser, _id: { $ne: admin._id } });
    if (taken) {
      console.warn(`⚠ ADMIN_USER "${envUser}" is already used by another account - admin username not changed`);
    } else {
      admin.username = envUser;
      changed = true;
    }
  }
  if (envPass && !(await bcrypt.compare(envPass, admin.password))) {
    admin.password = await bcrypt.hash(envPass, 10);
    changed = true;
  }
  if (changed) {
    await admin.save();
    console.log(`✔ Admin credentials updated from environment variables (username: ${admin.username})`);
  }
  return admin;
};
