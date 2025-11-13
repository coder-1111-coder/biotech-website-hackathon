// server.js
require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { body, validationResult } = require('express-validator');
const cors = require('cors');
const morgan = require('morgan');
const path = require('path');

const { User, Sample, seedInitialData } = require('./models');

const app = express();

app.use(express.json());
app.use(cors());
app.use(morgan('dev'));

const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'change_me';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '8h';

/* Connect to DB and seed */
async function startDb() {
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/sample_tracker', {
    useNewUrlParser: true,
    useUnifiedTopology: true
  });
  console.log('Connected to MongoDB');
  await seedInitialData();
}
startDb().catch(err => {
  console.error('DB connect error', err);
  process.exit(1);
});

/* Helpers for responses */
function success(res, data = null, meta = null, status = 200) {
  const payload = { success: true };
  if (data !== null) payload.data = data;
  if (meta) payload.meta = meta;
  return res.status(status).json(payload);
}
function error(res, message = 'Something went wrong', status = 500) {
  return res.status(status).json({ success: false, error: message });
}

/* Auth middleware */
function authMiddleware(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return error(res, 'Missing authorization token', 401);
  }
  const token = auth.split(' ')[1];
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = { id: payload.id, role: payload.role, email: payload.email, name: payload.name };
    return next();
  } catch (err) {
    return error(res, 'Invalid or expired token', 401);
  }
}
function roleMiddleware(requiredRole) {
  return (req, res, next) => {
    if (!req.user) return error(res, 'Unauthorized', 401);
    if (req.user.role !== requiredRole) return error(res, 'Forbidden: insufficient privileges', 403);
    return next();
  };
}

/* PUBLIC: serve static UI files from /public */
app.use(express.static(path.join(__dirname, 'public')));

/* Auth routes */
app.post('/api/auth/login',
  body('email').isEmail().withMessage('valid email required'),
  body('password').isLength({ min: 4 }).withMessage('password min 4 chars'),
  async (req, res) => {
    const v = validationResult(req);
    if (!v.isEmpty()) return error(res, v.array()[0].msg, 400);
    const { email, password } = req.body;
    try {
      const user = await User.findOne({ email });
      if (!user) return error(res, 'Invalid credentials', 401);
      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) return error(res, 'Invalid credentials', 401);
      const token = jwt.sign({
        id: user._id.toString(),
        role: user.role,
        email: user.email,
        name: user.name
      }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
      return success(res, { token, role: user.role, name: user.name });
    } catch (err) {
      console.error(err);
      return error(res, 'Auth failed', 500);
    }
  });

/* GET /api/me - returns user info from token for frontend convenience */
app.get('/api/me', authMiddleware, async (req, res) => {
  try {
    // NOTE: req.user set by authMiddleware
    return success(res, { id: req.user.id, role: req.user.role, email: req.user.email, name: req.user.name });
  } catch (err) {
    console.error(err);
    return error(res, 'Failed to get user', 500);
  }
});

/* Helper to build filters */
function buildFilterFromQuery(query) {
  const filter = {};
  if (query.patient) filter.patientId = query.patient;
  if (query.experiment) filter.experimentId = query.experiment;
  if (query.type) filter.type = query.type;
  if (query.status) filter.status = query.status;
  if (query.freezer) filter['storage.freezer'] = query.freezer;
  if (query.includeDeleted !== '1') filter.isDeleted = false;
  return filter;
}
function parseSort(sortStr) {
  if (!sortStr) return { createdAt: -1 };
  const [field, dir] = sortStr.split(':');
  return { [field]: dir === 'asc' ? 1 : -1 };
}

/* GET /api/samples - list + filter + sort + pagination (both roles) */
app.get('/api/samples', authMiddleware, async (req, res) => {
  try {
    const filter = buildFilterFromQuery(req.query);
    const sort = parseSort(req.query.sort);
    const page = Math.max(parseInt(req.query.page || '1', 10), 1);
    const limit = Math.max(parseInt(req.query.limit || '10', 10), 1);
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      Sample.find(filter).sort(sort).skip(skip).limit(limit).lean(),
      Sample.countDocuments(filter)
    ]);

    // Transform to frontend-friendly fields
    const mapped = items.map(s => ({
      __backendId: s._id,
      sample_id: s.sampleId,
      patient_name: s.patientId,
      sample_type: s.type,
      experiment_name: s.experimentId,
      storage_location: `${s.storage?.freezer || ''} ${s.storage?.shelf || ''} ${s.storage?.box || ''}`.trim(),
      status: s.status.charAt(0).toUpperCase() + s.status.slice(1),
      notes: s.metadata?.notes || '',
      created_date: s.createdAt ? new Date(s.createdAt).toISOString().split('T')[0] : '',
      custodyLogs: s.custodyLogs || []
    }));

    const meta = { page, limit, total };
    return success(res, mapped, meta);
  } catch (err) {
    console.error(err);
    return error(res, 'Failed to fetch samples', 500);
  }
});

/* GET /api/samples/:id - detail */
app.get('/api/samples/:id', authMiddleware, async (req, res) => {
  try {
    const id = req.params.id;
    const sample = await Sample.findOne({ $or: [{ _id: id }, { sampleId: id }] }).lean();
    if (!sample || sample.isDeleted) return error(res, 'Sample not found', 404);
    const mapped = {
      __backendId: sample._id,
      sample_id: sample.sampleId,
      patient_name: sample.patientId,
      sample_type: sample.type,
      experiment_name: sample.experimentId,
      storage_location: `${sample.storage?.freezer || ''} ${sample.storage?.shelf || ''} ${sample.storage?.box || ''}`.trim(),
      status: sample.status.charAt(0).toUpperCase() + sample.status.slice(1),
      notes: sample.metadata?.notes || '',
      created_date: sample.createdAt ? new Date(sample.createdAt).toISOString().split('T')[0] : '',
      custodyLogs: sample.custodyLogs || []
    };
    return success(res, mapped);
  } catch (err) {
    console.error(err);
    return error(res, 'Failed to fetch sample', 500);
  }
});

/* POST /api/samples - create (admin only) */
app.post('/api/samples', authMiddleware, roleMiddleware('admin'),
  body('sampleId').notEmpty().withMessage('sampleId required'),
  body('patientId').notEmpty().withMessage('patientId required'),
  body('type').notEmpty().withMessage('type required'),
  async (req, res) => {
    const v = validationResult(req);
    if (!v.isEmpty()) return error(res, v.array()[0].msg, 400);

    try {
      const data = req.body;

      const createLog = {
        actorId: req.user.id,
        actorName: req.user.name || req.user.email,
        action: 'created',
        timestamp: new Date(),
        notes: data.initialNotes || 'Created via UI'
      };
      data.custodyLogs = data.custodyLogs || [];
      data.custodyLogs.unshift(createLog);

      const sample = await Sample.create({
        sampleId: data.sampleId,
        patientId: data.patientId,
        experimentId: data.experimentId,
        type: data.type,
        volume: data.volume,
        storage: data.storage,
        status: data.status || 'stored',
        metadata: data.metadata || { notes: data.notes },
        custodyLogs: data.custodyLogs
      });

      return success(res, { message: 'Sample created', id: sample._id }, null, 201);
    } catch (err) {
      console.error(err);
      if (err.code === 11000) return error(res, 'sampleId must be unique', 400);
      return error(res, 'Failed to create sample', 500);
    }
  });

/* PUT /api/samples/:id - admin update */
app.put('/api/samples/:id', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const id = req.params.id;
    const payload = { ...req.body };
    delete payload.custodyLogs;

    const sample = await Sample.findOne({ $or: [{ _id: id }, { sampleId: id }] });
    if (!sample || sample.isDeleted) return error(res, 'Sample not found', 404);

    const updatable = ['patientId', 'experimentId', 'type', 'volume', 'storage', 'status', 'metadata', 'sampleId'];
    updatable.forEach(f => {
      if (payload[f] !== undefined) sample[f] = payload[f];
    });

    if (payload.custodyLogEntry && typeof payload.custodyLogEntry === 'object') {
      const entry = {
        actorId: req.user.id,
        actorName: req.user.name || req.user.email,
        action: payload.custodyLogEntry.action || 'updated',
        timestamp: new Date(),
        notes: payload.custodyLogEntry.notes || ''
      };
      sample.custodyLogs.push(entry);
    }

    await sample.save();
    return success(res, { message: 'Sample updated' });
  } catch (err) {
    console.error(err);
    return error(res, 'Failed to update sample', 500);
  }
});

/* DELETE /api/samples/:id - soft-delete (admin) */
app.delete('/api/samples/:id', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const id = req.params.id;
    const sample = await Sample.findOne({ $or: [{ _id: id }, { sampleId: id }] });
    if (!sample || sample.isDeleted) return error(res, 'Sample not found', 404);

    sample.isDeleted = true;
    sample.custodyLogs.push({
      actorId: req.user.id,
      actorName: req.user.name || req.user.email,
      action: 'deleted',
      timestamp: new Date(),
      notes: req.body.notes || 'Deleted by admin'
    });

    await sample.save();
    return success(res, { message: 'Sample soft-deleted' });
  } catch (err) {
    console.error(err);
    return error(res, 'Failed to delete sample', 500);
  }
});

/* GET /api/audit/:sampleId - admin only */
app.get('/api/audit/:sampleId', authMiddleware, roleMiddleware('admin'), async (req, res) => {
  try {
    const id = req.params.sampleId;
    const sample = await Sample.findOne({ $or: [{ _id: id }, { sampleId: id }] }).lean();
    if (!sample) return error(res, 'Sample not found', 404);
    return success(res, sample.custodyLogs || []);
  } catch (err) {
    console.error(err);
    return error(res, 'Failed to fetch audit logs', 500);
  }
});

/* fallback to index.html for client-side routing */
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

/* start server */
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Open http://localhost:${PORT}`);
});
