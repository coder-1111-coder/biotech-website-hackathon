// models.js
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const { Schema } = mongoose;

/**
 * User schema - tiny and simple for demo
 */
const userSchema = new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['admin', 'technician'], required: true },
}, { timestamps: true });

/**
 * Custody log embedded schema
 */
const custodyLogSchema = new Schema({
  actorId: { type: String, required: true },
  actorName: { type: String, required: true },
  action: { type: String, required: true },
  timestamp: { type: Date, default: Date.now },
  notes: { type: String }
}, { _id: false });

/**
 * Sample schema
 */
const sampleSchema = new Schema({
  sampleId: { type: String, required: true, unique: true },
  patientId: { type: String, required: true },
  experimentId: { type: String },
  type: { type: String, required: true },
  volume: { type: String },
  storage: {
    freezer: String,
    shelf: String,
    box: String
  },
  status: { type: String, default: 'stored' },
  metadata: { type: Schema.Types.Mixed },
  custodyLogs: { type: [custodyLogSchema], default: [] },
  isDeleted: { type: Boolean, default: false }
}, { timestamps: true });

const User = mongoose.model('User', userSchema);
const Sample = mongoose.model('Sample', sampleSchema);

/**
 * Seed sample users and samples if DB is empty.
 */
async function seedInitialData() {
  const userCount = await User.countDocuments({});
  if (userCount > 0) return;

  const saltRounds = parseInt(process.env.BCRYPT_SALT_ROUNDS || '10', 10);

  const adminPass = await bcrypt.hash('adminpass', saltRounds);
  const techPass = await bcrypt.hash('techpass', saltRounds);

  const admin = new User({
    name: 'Alice Admin',
    email: 'alice.admin@example.com',
    passwordHash: adminPass,
    role: 'admin'
  });

  const tech = new User({
    name: 'Tom Technician',
    email: 'tom.tech@example.com',
    passwordHash: techPass,
    role: 'technician'
  });

  await User.create([admin, tech]);

  // Sample documents
  const samples = [
    {
      sampleId: 'S-2025-0001',
      patientId: 'P-100',
      experimentId: 'EXP-01',
      type: 'blood',
      volume: '4ml',
      storage: { freezer: 'FZ-1', shelf: 'A3', box: 'B12' },
      status: 'stored',
      metadata: { collectedAt: new Date('2025-11-01T09:00:00Z'), collector: 'Nurse A' },
      custodyLogs: [
        { actorId: admin._id.toString(), actorName: admin.name, action: 'created', timestamp: new Date('2025-11-01T09:05:00Z'), notes: 'Initial intake' }
      ]
    },
    {
      sampleId: 'S-2025-0002',
      patientId: 'P-101',
      experimentId: 'EXP-02',
      type: 'tissue',
      volume: 'n/a',
      storage: { freezer: 'FZ-2', shelf: 'B1', box: 'C3' },
      status: 'in-transit',
      metadata: { collectedAt: new Date('2025-10-29T14:20:00Z'), collector: 'Dr B' },
      custodyLogs: [
        { actorId: admin._id.toString(), actorName: admin.name, action: 'created', timestamp: new Date('2025-10-29T14:30:00Z'), notes: 'Submitted for histo' },
        { actorId: tech._id.toString(), actorName: tech.name, action: 'checked-out', timestamp: new Date('2025-10-30T08:00:00Z'), notes: 'Transport to histo' }
      ]
    },
    {
      sampleId: 'S-2025-0003',
      patientId: 'P-100',
      experimentId: 'EXP-01',
      type: 'DNA',
      volume: '10 µg',
      storage: { freezer: 'FZ-1', shelf: 'A1', box: 'B1' },
      status: 'stored',
      metadata: { extractedAt: new Date('2025-10-15T10:00:00Z'), protocol: 'QIAamp' },
      custodyLogs: [
        { actorId: admin._id.toString(), actorName: admin.name, action: 'created', timestamp: new Date('2025-10-15T10:05:00Z'), notes: 'DNA extracted' }
      ]
    }
  ];

  await Sample.create(samples);

  console.log('Seeded initial users and samples:');
  console.log(' - Admin login: alice.admin@example.com / adminpass');
  console.log(' - Technician login: tom.tech@example.com / techpass');
}

module.exports = {
  User,
  Sample,
  seedInitialData
};
